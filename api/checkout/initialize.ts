import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  generatePaymentReference,
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  isValidEmail,
  logSecurityEvent,
  normalizeEmail,
  parseJsonBody,
  sanitizeText,
  verifyBotProtection,
} from '../_lib/security.js';
import { enforceRateLimit, getServiceSupabase, getTrustedBook } from '../_lib/supabase.js';
import { getServerConfig } from '../_lib/env.js';
import { initializePaystackTransaction } from '../_lib/paystack.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!handlePreflightAndMethod(req, res, ['POST'])) return;

  const ipHash = hashIp(getClientIp(req));

  // Rate limit: max 8 checkout initializations per 5 minutes per IP
  const rate = await enforceRateLimit(`checkout_init:${ipHash}`, 8, 300);
  if (!rate.allowed) {
    logSecurityEvent('checkout_rate_limited', 'warn', ipHash);
    res.status(429).json({ error: 'Too many checkout attempts. Please wait a few minutes.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 8192);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'PAYLOAD_TOO_LARGE') {
      res.status(413).json({ error: 'Request payload too large' });
      return;
    }
    if (code === 'INVALID_CONTENT_TYPE') {
      res.status(415).json({ error: 'Content-Type must be application/json' });
      return;
    }
    res.status(400).json({ error: 'Invalid JSON request body' });
    return;
  }

  // Reject any attempt to tamper with price, amount, currency, or payment status from client
  const forbiddenKeys = ['amount', 'amountInKobo', 'price', 'priceKobo', 'currency', 'status', 'storagePath'];
  for (const key of forbiddenKeys) {
    if (key in body) {
      logSecurityEvent('checkout_tamper_attempt', 'high', ipHash, { field: key });
      res.status(400).json({ error: 'Invalid request parameters' });
      return;
    }
  }

  // Bot protection (honeypot + optional Turnstile)
  const botCheck = await verifyBotProtection(req, body);
  if (!botCheck.ok) {
    logSecurityEvent('checkout_bot_blocked', 'warn', ipHash, { reason: botCheck.reason || 'unknown' });
    res.status(403).json({ error: 'Verification failed' });
    return;
  }

  const bookId = typeof body.bookId === 'string' ? body.bookId.trim() : '';
  const rawEmail = body.email;
  const customerName = sanitizeText(body.name, 80);

  if (!bookId || !isValidEmail(rawEmail)) {
    res.status(400).json({ error: 'Valid bookId and email address are required' });
    return;
  }

  const customerEmail = normalizeEmail(rawEmail);

  // Per-email rate limit to prevent order flooding for a single email
  const emailRate = await enforceRateLimit(`checkout_email:${customerEmail}`, 5, 300);
  if (!emailRate.allowed) {
    logSecurityEvent('checkout_email_rate_limited', 'warn', ipHash);
    res.status(429).json({ error: 'Too many requests for this email. Please try again shortly.' });
    return;
  }

  // Lookup authoritative price & currency from server-side catalogue / database
  let book;
  try {
    book = await getTrustedBook(bookId);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'BOOK_LOOKUP_UNAVAILABLE' || code === 'BOOK_LOOKUP_FAILED') {
      logSecurityEvent('checkout_book_lookup_unavailable', 'high', ipHash, { code });
      res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
      return;
    }
    logSecurityEvent('checkout_book_record_invalid', 'critical', ipHash, {
      bookId,
      code: code === 'BOOK_RECORD_INVALID' ? code : 'unexpected_error',
    });
    res.status(500).json({ error: 'Internal server error' });
    return;
  }

  if (!book) {
    logSecurityEvent('checkout_invalid_book', 'warn', ipHash, { bookId });
    res.status(404).json({ error: 'Book not found' });
    return;
  }

  let supabase: ReturnType<typeof getServiceSupabase>;
  try {
    supabase = getServiceSupabase();
  } catch (err: unknown) {
    logSecurityEvent('checkout_supabase_init_error', 'high', ipHash, {
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  // Prevent duplicate pending order spam within the last 60 seconds for the same email & book
  const sixtySecondsAgo = new Date(Date.now() - 60_000).toISOString();
  const { data: recentPending, error: recentPendingError } = await supabase
    .from('orders')
    .select('reference, created_at')
    .eq('customer_email', customerEmail)
    .eq('book_id', book.id)
    .eq('status', 'pending')
    .gte('created_at', sixtySecondsAgo)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (recentPendingError) {
    logSecurityEvent('checkout_duplicate_check_error', 'high', ipHash);
    res.status(500).json({ error: 'Unable to verify checkout status' });
    return;
  }

  if (recentPending) {
    logSecurityEvent('checkout_duplicate_prevented', 'warn', ipHash, { bookId: book.id });
    res.status(429).json({
      error: 'A checkout session was recently started. Please complete it or wait a minute.',
    });
    return;
  }

  // Generate unpredictable server-side payment reference
  const reference = generatePaymentReference();

  try {
    // Store pending order BEFORE calling Paystack so webhook/verify always has a matching record
    const { error: insertError } = await supabase.from('orders').insert({
      reference,
      book_id: book.id,
      customer_email: customerEmail,
      customer_name: customerName || null,
      amount_kobo: book.priceKobo,
      currency: book.currency,
      status: 'pending',
      email_status: 'pending',
      email_attempts: 0,
      download_count: 0,
      ip_hash: ipHash,
    });

    if (insertError) {
      logSecurityEvent('order_insert_failed', 'high', ipHash);
      res.status(500).json({ error: 'Unable to create order' });
      return;
    }

    // Use trusted ALLOWED_ORIGIN configuration for callback_url, never untrusted request Origin/Host
    const trustedOrigin = getServerConfig().allowedOrigins[0];
    const callbackUrl = trustedOrigin
      ? `${trustedOrigin}/?reference=${encodeURIComponent(reference)}`
      : undefined;

    const paystackInit = await initializePaystackTransaction({
      email: customerEmail,
      amountKobo: book.priceKobo,
      currency: book.currency,
      reference,
      bookId: book.id,
      bookTitle: book.title,
      callbackUrl,
    });

    logSecurityEvent('checkout_initialized', 'info', ipHash, { bookId: book.id });

    res.status(200).json({
      reference: paystackInit.reference,
      authorizationUrl: paystackInit.authorizationUrl,
      authorization_url: paystackInit.authorizationUrl,
      accessCode: paystackInit.accessCode,
      amountKobo: book.priceKobo,
      currency: book.currency,
    });
  } catch {
    // Mark order failed if Paystack initialization failed
    const { error: failUpdateError } = await supabase
      .from('orders')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('reference', reference)
      .eq('status', 'pending');

    if (failUpdateError) {
      logSecurityEvent('checkout_fail_cleanup_error', 'high', ipHash);
    }

    logSecurityEvent('checkout_init_error', 'high', ipHash, { bookId: book.id });
    res.status(502).json({ error: 'Payment provider unavailable. Please try again.' });
  }
}

