import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerConfig } from './env.js';
import { constantTimeEqual, getClientIp, hashIp, logSecurityEvent } from './security.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1000000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const now = Date.now();
  // Allow +/- 1 30-second window for clock drift
  for (const offset of [-30000, 0, 30000]) {
    const expected = generateTotpCode(secretBase32, now + offset);
    if (constantTimeEqual(code, expected)) {
      return true;
    }
  }
  return false;
}

export function requireAdminAuth(req: VercelRequest, res: VercelResponse): boolean {
  const config = getServerConfig();
  const ipHash = hashIp(getClientIp(req));

  if (!config.adminApiSecret || config.adminApiSecret.length < 24) {
    logSecurityEvent('admin_auth_misconfigured', 'critical', ipHash);
    res.status(503).json({ error: 'Admin authentication is not configured' });
    return false;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  if (!authHeader.startsWith('Bearer ')) {
    logSecurityEvent('admin_unauthorized_missing_bearer', 'warn', ipHash);
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!constantTimeEqual(token, config.adminApiSecret)) {
    logSecurityEvent('admin_unauthorized_invalid_token', 'high', ipHash);
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }

  // Enforce MFA when ADMIN_TOTP_SECRET is configured
  if (config.adminTotpSecret) {
    const mfaHeader = typeof req.headers['x-admin-mfa'] === 'string' ? req.headers['x-admin-mfa'].trim() : '';
    if (!verifyTotpCode(config.adminTotpSecret, mfaHeader)) {
      logSecurityEvent('admin_mfa_failed', 'high', ipHash);
      res.status(403).json({ error: 'MFA verification required' });
      return false;
    }
  }

  return true;
}

