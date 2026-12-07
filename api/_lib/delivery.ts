import { getServerConfig, requireEnvValue } from './env.js';
import { createSignedBookUrl, getServiceSupabase, type OrderRecord } from './supabase.js';
import { isValidEmail, logSecurityEvent } from './security.js';
import type { TrustedBook } from './catalogue.js';

const MAX_EMAIL_ATTEMPTS = 5;
const SENDING_LOCK_TIMEOUT_MS = 5 * 60 * 1000;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendBookDeliveryEmail({
  toEmail,
  bookTitle,
  author,
  reference,
  signedDownloadUrl,
  maxRetries = 2,
}: {
  toEmail: string;
  bookTitle: string;
  author: string;
  reference: string;
  signedDownloadUrl: string;
  maxRetries?: number;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isValidEmail(toEmail)) {
    return { ok: false, error: 'Invalid recipient email' };
  }

  const config = getServerConfig();
  const apiKey = requireEnvValue(config.resendApiKey, 'RESEND_API_KEY');
  const fromEmail = requireEnvValue(config.resendFromEmail, 'RESEND_FROM_EMAIL');

  const safeTitle = escapeHtml(bookTitle);
  const safeAuthor = escapeHtml(author);
  const safeRef = escapeHtml(reference);

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #111827;">
      <h2 style="margin: 0 0 12px; color: #111827;">Your copy of ${safeTitle} is ready</h2>
      <p style="font-size: 15px; line-height: 1.6; color: #374151;">
        Thank you for purchasing <strong>${safeTitle}</strong> by ${safeAuthor}.
      </p>
      <p style="font-size: 13px; color: #6B7280;">
        Order Reference: <code>${safeRef}</code>
      </p>
      <div style="margin: 24px 0;">
        <a href="${signedDownloadUrl}" style="display: inline-block; background: #70160D; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 9999px; font-weight: 600; font-size: 14px;">
          Download E-Book (PDF)
        </a>
      </div>
      <p style="font-size: 12px; color: #6B7280; line-height: 1.5;">
        For your security, this temporary download link expires in 15 minutes. If it expires, you can request a fresh link on the website using your order reference.
      </p>
    </div>
  `;

  let lastError = 'Email delivery failed';
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject: `Your E-Book: ${bookTitle}`,
          html,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (resp.ok) {
        return { ok: true };
      }
      lastError = `Resend HTTP ${resp.status}`;
    } catch {
      lastError = 'Network error sending email';
    }

    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }

  return { ok: false, error: lastError };
}

export function isEmailDeliveryConfigured(): boolean {
  const config = getServerConfig();
  return Boolean(config.resendApiKey && config.resendFromEmail);
}

export async function fulfillPaidOrderIdempotently(
  order: OrderRecord,
  book: TrustedBook
): Promise<{ emailSent: boolean; alreadyDelivered: boolean; emailSkipped?: boolean }> {
  // Never deliver for unpaid orders
  if (order.status !== 'paid') {
    return { emailSent: false, alreadyDelivered: false };
  }

  const supabase = getServiceSupabase();

  // Email delivery is optional (postponed until Resend is configured).
  // Never fail or block checkout/download when Resend credentials are absent.
  if (!isEmailDeliveryConfigured()) {
    if (order.email_status === 'pending') {
      const { error: skipError } = await supabase
        .from('orders')
        .update({
          email_status: 'skipped',
          updated_at: new Date().toISOString(),
        })
        .eq('reference', order.reference)
        .eq('status', 'paid')
        .eq('email_status', 'pending');

      if (skipError) {
        logSecurityEvent('delivery_skip_update_error', 'warn', 'system', {
          reference: order.reference,
        });
      }
    }
    return { emailSent: false, alreadyDelivered: false, emailSkipped: true };
  }

  if ((order.email_attempts || 0) >= MAX_EMAIL_ATTEMPTS) {
    return { emailSent: false, alreadyDelivered: order.email_status === 'sent' };
  }

  // Recover stuck 'sending' orders only if lock is older than SENDING_LOCK_TIMEOUT_MS
  const staleBefore = new Date(Date.now() - SENDING_LOCK_TIMEOUT_MS).toISOString();
  const { data: claimed, error: claimError } = await supabase
    .from('orders')
    .update({
      email_status: 'sending',
      email_attempts: (order.email_attempts || 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('reference', order.reference)
    .eq('status', 'paid')
    .or(
      `email_status.in.(pending,failed,skipped),and(email_status.eq.sending,updated_at.lte.${staleBefore})`
    )
    .select('*')
    .maybeSingle<OrderRecord>();

  if (claimError || !claimed) {
    if (claimError) {
      logSecurityEvent('delivery_claim_error', 'high', 'system', {
        reference: order.reference,
      });
    }
    return { emailSent: false, alreadyDelivered: order.email_status === 'sent' };
  }

  try {
    // Generate temporary signed URL from private Supabase Storage bucket (15-min TTL for email)
    const signedUrl = await createSignedBookUrl(book.storagePath, 900);
    const result = await sendBookDeliveryEmail({
      toEmail: order.customer_email,
      bookTitle: book.title,
      author: book.author,
      reference: order.reference,
      signedDownloadUrl: signedUrl,
    });

    if (result.ok) {
      const { error: sentUpdateError } = await supabase
        .from('orders')
        .update({
          email_status: 'sent',
          email_sent_at: new Date().toISOString(),
          email_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('reference', order.reference)
        .eq('status', 'paid');

      if (sentUpdateError) {
        logSecurityEvent('delivery_sent_update_error', 'high', 'system', {
          reference: order.reference,
        });
      }
      return { emailSent: true, alreadyDelivered: false };
    }

    const { error: failUpdateError } = await supabase
      .from('orders')
      .update({
        email_status: 'failed',
        email_error: result.error || 'Delivery failed',
        updated_at: new Date().toISOString(),
      })
      .eq('reference', order.reference);

    if (failUpdateError) {
      logSecurityEvent('delivery_fail_update_error', 'high', 'system', {
        reference: order.reference,
      });
    }
    return { emailSent: false, alreadyDelivered: false };
  } catch {
    const { error: catchUpdateError } = await supabase
      .from('orders')
      .update({
        email_status: 'failed',
        email_error: 'Internal email delivery error',
        updated_at: new Date().toISOString(),
      })
      .eq('reference', order.reference);

    if (catchUpdateError) {
      logSecurityEvent('delivery_catch_update_error', 'high', 'system', {
        reference: order.reference,
      });
    }
    return { emailSent: false, alreadyDelivered: false };
  }
}
