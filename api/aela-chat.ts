import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  AelaProviderError,
  enforceAelaRateLimit,
  generateAelaReply,
  validateAelaChatRequest,
} from './_lib/aela.js';
import { getServerConfig } from './_lib/env.js';
import {
  checkMemoryRateLimit,
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  logSecurityEvent,
  parseJsonBody,
} from './_lib/security.js';

const BURST_MAX_REQUESTS = 12;
const BURST_WINDOW_SECONDS = 60;
const SUSTAINED_MAX_REQUESTS = 30;
const SUSTAINED_WINDOW_SECONDS = 300;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!handlePreflightAndMethod(req, res, ['POST'])) return;

  const ipHash = hashIp(getClientIp(req));

  // Fast per-instance burst limiter so repeated spam does not hammer Supabase or Gemini
  const burstRate = checkMemoryRateLimit(`aela_burst:${ipHash}`, BURST_MAX_REQUESTS, BURST_WINDOW_SECONDS);
  if (!burstRate.allowed) {
    logSecurityEvent('aela_burst_rate_limited', 'warn', ipHash);
    res.status(429).json({
      error: 'You are sending messages too quickly. Please pause a moment before trying again.',
    });
    return;
  }

  // Dedicated Aela Supabase rate limiter using check_aela_rate_limit & public.aela_rate_limits
  const serverConfig = getServerConfig();
  if (serverConfig.supabaseUrl && serverConfig.supabaseServiceRoleKey) {
    const sustainedRate = await enforceAelaRateLimit(
      `aela_chat:${ipHash}`,
      SUSTAINED_MAX_REQUESTS,
      SUSTAINED_WINDOW_SECONDS
    );
    if (!sustainedRate.allowed) {
      logSecurityEvent('aela_rate_limited', 'warn', ipHash);
      res.status(429).json({
        error: 'Rate limit reached for now. Please wait a few minutes and try again.',
      });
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
      ipHash,
      validation.detail ? { field: validation.detail } : {}
    );
    res.status(validation.status).json({ error: validation.error });
    return;
  }

  try {
    const result = await generateAelaReply(validation.data);
    res.status(200).json({
      reply: result.reply,
      actions: result.actions,
    });
  } catch (err: unknown) {
    if (err instanceof AelaProviderError) {
      logSecurityEvent(
        `aela_${err.code.toLowerCase()}`,
        err.code === 'AI_NOT_CONFIGURED' || err.code === 'AI_PROVIDER_ERROR' ? 'high' : 'warn',
        ipHash
      );
      res.status(err.httpStatus).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    logSecurityEvent('aela_unexpected_error', 'high', ipHash);
    res.status(502).json({
      error: 'Aela could not process your request right now. Please try again shortly.',
      code: 'AI_PROVIDER_ERROR',
    });
  }
}

