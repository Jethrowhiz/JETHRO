import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerConfig } from './env.js';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const REFERENCE_REGEX = /^[A-Za-z0-9_-]{12,80}$/;

// In-memory rate limit fallback for local dev/tests when Supabase RPC is unavailable
const memoryRateLimits = new Map<string, { count: number; resetAt: number }>();

export function clearMemoryRateLimits(): void {
  memoryRateLimits.clear();
}

export function hashIp(ip: string): string {
  return crypto.createHash('sha256').update(`ip:${ip}`).digest('hex').slice(0, 24);
}

function extractFirstHeaderIp(headerValue: string | string[] | undefined): string {
  if (typeof headerValue === 'string' && headerValue.trim()) {
    return headerValue.split(',')[0].trim();
  }
  if (Array.isArray(headerValue) && headerValue.length > 0 && headerValue[0].trim()) {
    return headerValue[0].split(',')[0].trim();
  }
  return '';
}

export function getClientIp(req: VercelRequest): string {
  // Prefer Vercel's edge-set headers first to prevent client-spoofed X-Forwarded-For bypasses
  const vercelForwarded = extractFirstHeaderIp(req.headers['x-vercel-forwarded-for']);
  if (vercelForwarded) return vercelForwarded;

  const realIp = extractFirstHeaderIp(req.headers['x-real-ip']);
  if (realIp) return realIp;

  const forwarded = extractFirstHeaderIp(req.headers['x-forwarded-for']);
  if (forwarded) return forwarded;

  return req.socket?.remoteAddress || '0.0.0.0';
}

export function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length >= 5 && trimmed.length <= 254 && EMAIL_REGEX.test(trimmed);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidReference(ref: unknown): ref is string {
  return typeof ref === 'string' && REFERENCE_REGEX.test(ref.trim());
}

export function sanitizeText(input: unknown, maxLen = 120): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function generatePaymentReference(): string {
  return `JTH-${crypto.randomBytes(16).toString('hex')}`;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Perform a dummy comparison to keep timing uniform
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function applySecurityHeaders(res: VercelResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none';");
}

export function applyCors(req: VercelRequest, res: VercelResponse): boolean {
  const config = getServerConfig();
  const originHeader =
    typeof req.headers.origin === 'string' ? req.headers.origin.trim().replace(/\/+$/, '') : '';

  res.setHeader('Vary', 'Origin');

  if (!originHeader) {
    // Allow server-to-server requests without an Origin header (e.g. Paystack webhooks)
    return true;
  }

  // Strictly match configured ALLOWED_ORIGIN entries (exact scheme + host + optional port)
  if (!config.allowedOrigins.includes(originHeader)) {
    return false;
  }

  res.setHeader('Access-Control-Allow-Origin', originHeader);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-MFA');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

export function handlePreflightAndMethod(
  req: VercelRequest,
  res: VercelResponse,
  allowedMethods: string[]
): boolean {
  applySecurityHeaders(res);
  const corsAllowed = applyCors(req, res);

  if (req.method === 'OPTIONS') {
    res.status(corsAllowed ? 204 : 403).end();
    return false;
  }

  if (!corsAllowed) {
    res.status(403).json({ error: 'Origin not allowed' });
    return false;
  }

  if (!req.method || !allowedMethods.includes(req.method)) {
    res.setHeader('Allow', allowedMethods.join(', '));
    res.status(405).json({ error: 'Method not allowed' });
    return false;
  }

  return true;
}

export async function readRawBody(req: VercelRequest, maxBytes = 65536): Promise<Buffer> {
  // If test harness or runtime already attached rawBody Buffer
  const anyReq = req as VercelRequest & { rawBody?: Buffer | string };
  if (Buffer.isBuffer(anyReq.rawBody)) {
    if (anyReq.rawBody.length > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    return anyReq.rawBody;
  }
  if (typeof anyReq.rawBody === 'string') {
    const buf = Buffer.from(anyReq.rawBody, 'utf8');
    if (buf.length > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    return buf;
  }

  // Fallback if body parser already ran in Vercel without rawBody
  if (typeof req.body === 'string') {
    const buf = Buffer.from(req.body, 'utf8');
    if (buf.length > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    return buf;
  }

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
      total += buf.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', (err) => reject(err));
  });
}

export async function parseJsonBody<T extends Record<string, unknown>>(
  req: VercelRequest,
  maxBytes = 16384
): Promise<T> {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error('INVALID_CONTENT_TYPE');
  }

  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const serializedLen = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (serializedLen > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    return req.body as T;
  }

  const raw = await readRawBody(req, maxBytes);
  if (raw.length === 0) {
    return {} as T;
  }

  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('INVALID_JSON');
    }
    return parsed as T;
  } catch {
    throw new Error('INVALID_JSON');
  }
}

export function checkMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const current = memoryRateLimits.get(key);

  if (!current || current.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowMs };
    memoryRateLimits.set(key, next);
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), resetAt: next.resetAt };
  }

  current.count += 1;
  memoryRateLimits.set(key, current);
  return {
    allowed: current.count <= maxRequests,
    remaining: Math.max(0, maxRequests - current.count),
    resetAt: current.resetAt,
  };
}

export interface DownloadTokenPayload {
  reference: string;
  bookId: string;
  email: string;
  exp: number;
}

export function createSignedDownloadToken(
  payload: Omit<DownloadTokenPayload, 'exp'>,
  ttlSeconds = 900,
  secretOverride?: string
): string {
  const secret = secretOverride || getServerConfig().downloadTokenSecret;
  if (!secret || secret.length < 16) {
    throw new Error('Missing or weak DOWNLOAD_TOKEN_SECRET');
  }

  const fullPayload: DownloadTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedDownloadToken(
  token: string,
  secretOverride?: string
): DownloadTokenPayload | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  const secret = secretOverride || getServerConfig().downloadTokenSecret;
  if (!secret || secret.length < 16) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  if (!constantTimeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as DownloadTokenPayload;
    if (
      !parsed ||
      !isValidReference(parsed.reference) ||
      typeof parsed.bookId !== 'string' ||
      !parsed.bookId.trim() ||
      !isValidEmail(parsed.email) ||
      typeof parsed.exp !== 'number' ||
      !Number.isSafeInteger(parsed.exp) ||
      parsed.exp <= 0
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function verifyBotProtection(
  req: VercelRequest,
  body: Record<string, unknown>
): Promise<{ ok: boolean; reason?: string }> {
  // 1. Honeypot field check (bots often fill hidden fields)
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { ok: false, reason: 'honeypot_triggered' };
  }

  // 2. Optional Cloudflare Turnstile verification if TURNSTILE_SECRET_KEY is configured
  const turnstileSecret = getServerConfig().turnstileSecretKey;
  if (turnstileSecret) {
    const token = typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : '';
    if (!token) {
      return { ok: false, reason: 'missing_turnstile_token' };
    }
    try {
      const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: token,
          remoteip: getClientIp(req),
        }),
        signal: AbortSignal.timeout(5_000),
      });
      const data = (await resp.json()) as { success?: boolean };
      if (!data.success) {
        return { ok: false, reason: 'turnstile_failed' };
      }
    } catch {
      return { ok: false, reason: 'turnstile_error' };
    }
  }

  return { ok: true };
}

export function logSecurityEvent(
  eventType: string,
  severity: 'info' | 'warn' | 'high' | 'critical',
  ipHash: string,
  details: Record<string, string | number | boolean | null> = {}
): void {
  // Never log secrets, authorization headers, or full payment credentials
  const safePayload = {
    ts: new Date().toISOString(),
    eventType,
    severity,
    ipHash,
    details,
  };
  if (severity === 'high' || severity === 'critical') {
    console.error('[SECURITY]', JSON.stringify(safePayload));
  } else {
    console.info('[SECURITY]', JSON.stringify(safePayload));
  }
}

