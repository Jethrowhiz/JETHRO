import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerConfig } from './_lib/env.js';
import {
  checkMemoryRateLimit,
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  isValidEmail,
  logSecurityEvent,
  normalizeEmail,
  parseJsonBody,
} from './_lib/security.js';

const DEFAULT_RECIPIENT_EMAIL = 'jethrosamson13@gmail.com';
const CONTACT_RATE_LIMIT_MAX = 5;
const CONTACT_RATE_LIMIT_WINDOW_SECONDS = 600;
const RESEND_TIMEOUT_MS = 8_000;

const ALLOWED_INQUIRY_TYPES = new Set([
  'Engineering Role / Opportunity',
  'Full-Stack / Web App Project',
  'Frontend Engineering',
  'AI Integration',
  'Web3 / Smart Contracts',
  'General / Collaboration',
]);

function cleanSingleLine(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

function cleanMessage(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!handlePreflightAndMethod(req, res, ['POST'])) return;

  const ipHash = hashIp(getClientIp(req));
  const rate = checkMemoryRateLimit(
    `contact:${ipHash}`,
    CONTACT_RATE_LIMIT_MAX,
    CONTACT_RATE_LIMIT_WINDOW_SECONDS
  );

  if (!rate.allowed) {
    res.setHeader(
      'Retry-After',
      String(Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000)))
    );
    logSecurityEvent('contact_rate_limited', 'warn', ipHash);
    res.status(429).json({
      ok: false,
      delivered: false,
      code: 'RATE_LIMITED',
      error: 'Too many messages sent recently. Please wait a few minutes and try again.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 16384);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'PAYLOAD_TOO_LARGE') {
      res.status(413).json({ ok: false, delivered: false, error: 'Request payload is too large.' });
      return;
    }
    if (code === 'INVALID_CONTENT_TYPE') {
      res
        .status(415)
        .json({ ok: false, delivered: false, error: 'Content-Type must be application/json' });
      return;
    }
    res.status(400).json({ ok: false, delivered: false, error: 'Invalid JSON request body.' });
    return;
  }

  // Silent honeypot protection against automated bots
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    logSecurityEvent('contact_bot_blocked', 'warn', ipHash);
    res
      .status(403)
      .json({ ok: false, delivered: false, code: 'BOT_BLOCKED', error: 'Verification failed.' });
    return;
  }

  const name = cleanSingleLine(body.name, 100);
  const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
  const rawSubject = cleanSingleLine(body.subject, 120);
  const message = cleanMessage(body.message, 2000);

  if (name.length < 2) {
    res.status(400).json({
      ok: false,
      delivered: false,
      code: 'INVALID_NAME',
      error: 'Please enter your name (at least 2 characters).',
    });
    return;
  }

  if (!isValidEmail(rawEmail)) {
    res.status(400).json({
      ok: false,
      delivered: false,
      code: 'INVALID_EMAIL',
      error: 'Please enter a valid email address.',
    });
    return;
  }

  const subject =
    rawSubject && (ALLOWED_INQUIRY_TYPES.has(rawSubject) || rawSubject.length >= 2)
      ? rawSubject
      : 'General / Collaboration';
  const safeLogCategory = ALLOWED_INQUIRY_TYPES.has(subject) ? subject : 'Custom Inquiry';

  if (message.length < 10) {
    res.status(400).json({
      ok: false,
      delivered: false,
      code: 'INVALID_MESSAGE',
      error:
        'Please include a short message (at least 10 characters) describing your inquiry.',
    });
    return;
  }

  const serverConfig = getServerConfig();
  if (!serverConfig.resendApiKey || !serverConfig.resendFromEmail) {
    logSecurityEvent('contact_email_not_configured', 'warn', ipHash, {
      inquiryType: safeLogCategory,
    });
    res.status(503).json({
      ok: false,
      delivered: false,
      code: 'EMAIL_NOT_CONFIGURED',
      error:
        'Contact email delivery is currently unavailable. Please try again shortly or email jethrosamson13@gmail.com directly.',
    });
    return;
  }

  const senderEmail = normalizeEmail(rawEmail);
  const configuredRecipient = (process.env.CONTACT_TO_EMAIL || DEFAULT_RECIPIENT_EMAIL).trim();
  const recipientEmail = isValidEmail(configuredRecipient)
    ? normalizeEmail(configuredRecipient)
    : DEFAULT_RECIPIENT_EMAIL;

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(senderEmail);
  const safeSubject = escapeHtml(subject);
  const safeMessageHtml = escapeHtml(message).replace(/\r?\n/g, '<br />');

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serverConfig.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: serverConfig.resendFromEmail,
        to: [recipientEmail],
        reply_to: senderEmail,
        subject: `[Portfolio Inquiry] ${subject} — ${name}`,
        text: `Name: ${name}\nEmail: ${senderEmail}\nSubject: ${subject}\n\nMessage:\n${message}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #0F172A;">
            <p style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #8B1E13; margin: 0 0 8px;">Portfolio Inquiry</p>
            <h2 style="margin: 0 0 16px; font-size: 20px;">${safeSubject}</h2>
            <p style="margin: 0 0 6px; font-size: 14px;"><strong>From:</strong> ${safeName} (${safeEmail})</p>
            <div style="margin-top: 16px; padding: 16px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 14px; line-height: 1.6;">
              ${safeMessageHtml}
            </div>
          </div>
        `,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });

    const resendBody = (await resp.json().catch(() => null)) as { id?: unknown } | null;

    if (!resp.ok || !resendBody || typeof resendBody.id !== 'string' || !resendBody.id.trim()) {
      const upstreamStatus = resp.status;
      logSecurityEvent('contact_upstream_error', upstreamStatus === 401 ? 'critical' : 'high', ipHash, {
        status: upstreamStatus,
        inquiryType: safeLogCategory,
      });

      if (upstreamStatus === 429) {
        res.status(503).json({
          ok: false,
          delivered: false,
          code: 'EMAIL_RATE_LIMITED',
          error: 'Email service is temporarily busy. Please wait a moment and try again.',
        });
        return;
      }

      res.status(502).json({
        ok: false,
        delivered: false,
        code: 'EMAIL_DELIVERY_FAILED',
        error: 'Unable to send your message right now. Please try again in a moment.',
      });
      return;
    }

    logSecurityEvent('contact_submitted', 'info', ipHash, {
      inquiryType: safeLogCategory,
    });
    res.status(200).json({
      ok: true,
      delivered: true,
      messageId: resendBody.id,
      message: "Your message has been sent successfully. I'll get back to you soon.",
    });
  } catch (err: unknown) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    logSecurityEvent(isTimeout ? 'contact_timeout' : 'contact_network_error', 'high', ipHash);
    res.status(isTimeout ? 504 : 502).json({
      ok: false,
      delivered: false,
      code: isTimeout ? 'EMAIL_TIMEOUT' : 'EMAIL_DELIVERY_FAILED',
      error: isTimeout
        ? 'The email service took too long to respond. Please try sending your message again.'
        : 'A network error occurred while sending your message. Please check your connection and try again.',
    });
  }
}
