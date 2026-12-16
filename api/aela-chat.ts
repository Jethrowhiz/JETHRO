import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  AelaProviderError,
  type AelaRateLimitResult,
  checkAelaMemoryRateLimit,
  enforceAelaRateLimit,
  generateAelaReply,
  resolveAelaVisitorIdentity,
  validateAelaChatRequest,
} from './_lib/aela.js';
import { getServerConfig, type ServerConfig } from './_lib/env.js';
import {
  handlePreflightAndMethod,
  logSecurityEvent,
  parseJsonBody,
} from './_lib/security.js';

const BURST_MAX_REQUESTS = 15;
const BURST_WINDOW_SECONDS = 60;
const SUSTAINED_MAX_REQUESTS = 60;
const SUSTAINED_WINDOW_SECONDS = 300;
const UNVERIFIED_POOL_BURST_MAX = 90;
const UNVERIFIED_POOL_SUSTAINED_MAX = 300;
// Keep handler total execution strictly below Vercel's 30s maxDuration (vercel.json)
const VERCEL_HANDLER_DEADLINE_MS = 22000;

function getRetryAfterSeconds(resetAt: number, maxWindowSeconds: number): number {
  const diffSeconds = Math.ceil((resetAt - Date.now()) / 1000);
  if (!Number.isFinite(diffSeconds) || diffSeconds < 1) {
    return 1;
  }
  return Math.min(maxWindowSeconds, diffSeconds);
}

function formatWaitDuration(seconds: number): string {
  if (seconds <= 5) return 'a few seconds';
  if (seconds < 60) return `about ${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? 'about 1 minute' : `about ${minutes} minutes`;
}

function sendRateLimitedResponse(
  res: VercelResponse,
  eventType: 'aela_burst_rate_limited' | 'aela_rate_limited',
  visitorHash: string,
  ipSource: string,
  limitResult: AelaRateLimitResult,
  windowSeconds: number,
  messagePrefix: string
): void {
  const retryAfterSeconds = getRetryAfterSeconds(limitResult.resetAt, windowSeconds);
  res.setHeader('Retry-After', String(retryAfterSeconds));
  logSecurityEvent(eventType, 'warn', visitorHash, {
    limiter: limitResult.limiter,
    ipSource,
    count: limitResult.count,
    limit: limitResult.limit,
    remaining: limitResult.remaining,
    resetAt: new Date(limitResult.resetAt).toISOString(),
    retryAfterSeconds,
  });
  res.status(429).json({
    error: `${messagePrefix} Please wait ${formatWaitDuration(retryAfterSeconds)} and try again, or reach Jethro via Contact below.`,
    code: 'RATE_LIMITED',
    retryAfterSeconds,
  });
}

async function checkSustainedLimit(
  rateKey: string,
  maxRequests: number,
  windowSeconds: number,
  serverConfig: ServerConfig,
  visitorHash: string,
  ipSource: string,
  dbLimiterName: string,
  memoryLimiterName: string,
  rpcState: { skipFurtherRpc: boolean }
): Promise<AelaRateLimitResult> {
  let result: AelaRateLimitResult;

  if (!rpcState.skipFurtherRpc && serverConfig.supabaseUrl && serverConfig.supabaseServiceRoleKey) {
    const dbResult = await enforceAelaRateLimit(
      rateKey,
      maxRequests,
      windowSeconds,
      dbLimiterName
    );
    if (!dbResult.unavailable) {
      result = dbResult;
    } else {
      rpcState.skipFurtherRpc = true;
      // Fail gracefully to in-memory limiting rather than locking out all portfolio visitors on RPC failure
      logSecurityEvent('aela_rate_limit_rpc_fallback', 'high', visitorHash, {
        limiter: dbLimiterName,
        fallbackLimiter: memoryLimiterName,
        ipSource,
        reason: dbResult.errorCode || 'unavailable',
      });
      result = checkAelaMemoryRateLimit(rateKey, maxRequests, windowSeconds, memoryLimiterName);
    }
  } else {
    result = checkAelaMemoryRateLimit(rateKey, maxRequests, windowSeconds, memoryLimiterName);
  }

  logSecurityEvent('aela_rate_limit_check', 'info', visitorHash, {
    limiter: result.limiter,
    ipSource,
    count: result.count,
    limit: result.limit,
    remaining: result.remaining,
    resetAt: new Date(result.resetAt).toISOString(),
    allowed: result.allowed,
  });

  return result;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const requestStartedAt = Date.now();
  const requestDeadlineAt = requestStartedAt + VERCEL_HANDLER_DEADLINE_MS;

  if (!handlePreflightAndMethod(req, res, ['POST'])) return;

  const identity = resolveAelaVisitorIdentity(req);
  const visitorHash = identity.visitorHash;

  // Fast per-instance burst limiter (15 requests / 60s per visitor key)
  const burstRate = checkAelaMemoryRateLimit(
    `aela_burst:${visitorHash}`,
    BURST_MAX_REQUESTS,
    BURST_WINDOW_SECONDS,
    'aela_memory_burst'
  );
  if (!burstRate.allowed) {
    sendRateLimitedResponse(
      res,
      'aela_burst_rate_limited',
      visitorHash,
      identity.ipSource,
      burstRate,
      BURST_WINDOW_SECONDS,
      "You're sending messages pretty quickly."
    );
    return;
  }

  if (!identity.hasVerifiedIp) {
    const poolBurst = checkAelaMemoryRateLimit(
      'aela_burst:unverified_pool',
      UNVERIFIED_POOL_BURST_MAX,
      BURST_WINDOW_SECONDS,
      'aela_memory_unverified_pool_burst'
    );
    if (!poolBurst.allowed) {
      sendRateLimitedResponse(
        res,
        'aela_burst_rate_limited',
        visitorHash,
        identity.ipSource,
        poolBurst,
        BURST_WINDOW_SECONDS,
        'Aela is receiving many requests right now.'
      );
      return;
    }
  }

  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 16384);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'PAYLOAD_TOO_LARGE') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (code === 'INVALID_CONTENT_TYPE') {
      res.status(415).json({ error: 'Content-Type must be application/json' });
      return;
    }
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

  const validation = validateAelaChatRequest(body);
  if (!validation.ok) {
    logSecurityEvent(
      validation.code,
      validation.code === 'aela_tamper_attempt' ? 'high' : 'warn',
      visitorHash,
      validation.detail ? { field: validation.detail } : {}
    );
    res.status(validation.status).json({ error: validation.error });
    return;
  }

  const serverConfig = getServerConfig();
  if (!serverConfig.openrouterApiKey) {
    logSecurityEvent('aela_ai_not_configured', 'high', visitorHash, {
      provider: 'openrouter',
    });
    res.status(503).json({
      error: 'Aela assistant is currently unavailable because the AI service is not configured yet.',
      code: 'AI_NOT_CONFIGURED',
    });
    return;
  }

  // Dedicated sustained limiter (60 requests / 5 minutes): Supabase check_aela_rate_limit RPC with
  // automatic in-memory fallback when unconfigured or RPC unavailable
  const rpcState = { skipFurtherRpc: false };
  const sustainedRate = await checkSustainedLimit(
    `aela_chat:${visitorHash}`,
    SUSTAINED_MAX_REQUESTS,
    SUSTAINED_WINDOW_SECONDS,
    serverConfig,
    visitorHash,
    identity.ipSource,
    'aela_supabase_sustained',
    'aela_memory_sustained_fallback',
    rpcState
  );
  if (!sustainedRate.allowed) {
    sendRateLimitedResponse(
      res,
      'aela_rate_limited',
      visitorHash,
      identity.ipSource,
      sustainedRate,
      SUSTAINED_WINDOW_SECONDS,
      "You've reached Aela's message limit for now."
    );
    return;
  }

  if (!identity.hasVerifiedIp) {
    const poolSustained = await checkSustainedLimit(
      'aela_chat:unverified_pool',
      UNVERIFIED_POOL_SUSTAINED_MAX,
      SUSTAINED_WINDOW_SECONDS,
      serverConfig,
      visitorHash,
      identity.ipSource,
      'aela_supabase_unverified_pool_sustained',
      'aela_memory_unverified_pool_sustained',
      rpcState
    );
    if (!poolSustained.allowed) {
      sendRateLimitedResponse(
        res,
        'aela_rate_limited',
        visitorHash,
        identity.ipSource,
        poolSustained,
        SUSTAINED_WINDOW_SECONDS,
        "You've reached Aela's message limit for now."
      );
      return;
    }
  }

  try {
    const result = await generateAelaReply(validation.data, { deadlineAt: requestDeadlineAt });
    res.status(200).json({
      reply: result.reply,
      actions: result.actions,
    });
  } catch (err: unknown) {
    const elapsedMs = Date.now() - requestStartedAt;
    if (err instanceof AelaProviderError) {
      const retryAfterSeconds = err.code === 'AI_RATE_LIMITED' ? 30 : undefined;
      logSecurityEvent(
        `aela_${err.code.toLowerCase()}`,
        err.code === 'AI_NOT_CONFIGURED' || err.code === 'AI_PROVIDER_ERROR' ? 'high' : 'warn',
        visitorHash,
        err.code === 'AI_RATE_LIMITED'
          ? {
              provider: 'openrouter',
              limiter: 'aela_openrouter_upstream',
              ipSource: identity.ipSource,
              model: err.model ?? null,
              upstreamStatus: err.upstreamStatus ?? 429,
              reason: err.reason ?? 'upstream_rate_limited',
              retryAfterSeconds: 30,
              attempts: err.attempts ?? null,
              elapsedMs,
            }
          : {
              provider: 'openrouter',
              ipSource: identity.ipSource,
              model: err.model ?? null,
              upstreamStatus: err.upstreamStatus ?? null,
              reason: err.reason ?? null,
              attempts: err.attempts ?? null,
              elapsedMs,
            }
      );
      if (retryAfterSeconds) {
        res.setHeader('Retry-After', String(retryAfterSeconds));
      }
      res.status(err.httpStatus).json({
        error: err.message,
        code: err.code,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      });
      return;
    }

    logSecurityEvent('aela_unexpected_error', 'high', visitorHash, {
      ipSource: identity.ipSource,
      elapsedMs,
    });
    res.status(502).json({
      error: 'Aela could not process your request right now. Please try again shortly.',
      code: 'AI_PROVIDER_ERROR',
    });
  }
}

