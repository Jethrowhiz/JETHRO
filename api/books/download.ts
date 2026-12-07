import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  logSecurityEvent,
  normalizeEmail,
  parseJsonBody,
  verifySignedDownloadToken,
} from '../_lib/security.js';
import {
  createSignedBookUrl,
  enforceRateLimit,
  getServiceSupabase,
  getTrustedBook,
  type OrderRecord,
} from '../_lib/supabase.js';
import type { TrustedBook } from '../_lib/catalogue.js';

const DEFAULT_MAX_DOWNLOADS_PER_ORDER = 5;

function getMaxDownloadsPerOrder(): number {
  const parsed = Number(process.env.MAX_BOOK_DOWNLOADS_PER_ORDER || '');
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 100) {
    return parsed;
  }
  return DEFAULT_MAX_DOWNLOADS_PER_ORDER;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  // Accept POST only; reject GET and all other methods
  if (!handlePreflightAndMethod(req, res, ['POST'])) return;

  const ipHash = hashIp(getClientIp(req));

  // Rate limit: max 10 download URL generations per 5 minutes per IP
  const rate = await enforceRateLimit(`book_download:${ipHash}`, 10, 300);
  if (!rate.allowed) {
    logSecurityEvent('download_rate_limited', 'warn', ipHash);
    res.status(429).json({ error: 'Too many download requests. Please try again shortly.' });
    return;
  }

  // Reject tokens or arbitrary storage path parameters in query strings
  if (
    req.query &&
    ('token' in req.query || 'storagePath' in req.query || 'path' in req.query || 'file' in req.query)
  ) {
    logSecurityEvent('download_invalid_query_params', 'high', ipHash);
    res.status(400).json({ error: 'Invalid download parameters' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 4096);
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

  // Never accept storagePath, file, or path parameters from customers
  if ('storagePath' in body || 'path' in body || 'file' in body) {
    logSecurityEvent('download_arbitrary_path_attempt', 'high', ipHash);
    res.status(400).json({ error: 'Invalid download parameters' });
    return;
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const payload = verifySignedDownloadToken(token);
  if (!payload) {
    logSecurityEvent('download_invalid_or_expired_token', 'warn', ipHash);
    res.status(401).json({ error: 'Invalid or expired download authorization' });
    return;
  }

  // Validate trusted book existence and storage path before claiming any download slot
  let book: TrustedBook | null;

  try {
    book = await getTrustedBook(payload.bookId);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';

    if (code === 'BOOK_LOOKUP_UNAVAILABLE' || code === 'BOOK_LOOKUP_FAILED') {
      logSecurityEvent('download_book_lookup_unavailable', 'high', ipHash, { code });
      res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
      return;
    }

    if (code === 'BOOK_RECORD_INVALID') {
      logSecurityEvent('download_book_record_invalid', 'critical', ipHash, {
        bookId: payload.bookId,
      });
      res.status(500).json({ error: 'Internal server error' });
      return;
    }

    logSecurityEvent('download_book_lookup_unexpected_error', 'high', ipHash, {
      bookId: payload.bookId,
    });
    res.status(500).json({ error: 'Internal server error' });
    return;
  }

  if (!book) {
    res.status(404).json({ error: 'Book not found' });
    return;
  }

  let supabase: ReturnType<typeof getServiceSupabase>;
  try {
    supabase = getServiceSupabase();
  } catch (err: unknown) {
    logSecurityEvent('download_supabase_init_error', 'high', ipHash, {
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }
  const maxDownloads = getMaxDownloadsPerOrder();

  // Atomically claim a download slot using optimistic compare-and-swap on download_count
  let claimedOrder: OrderRecord | null = null;
  let previousCount = 0;
  let claimedCount = 0;

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: order, error: fetchError } = await supabase
      .from('orders')
      .select('*')
      .eq('reference', payload.reference)
      .maybeSingle<OrderRecord>();

    if (fetchError) {
      logSecurityEvent('download_order_fetch_error', 'high', ipHash);
      res.status(500).json({ error: 'Unable to verify order status' });
      return;
    }

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (order.status !== 'paid') {
      logSecurityEvent('download_unpaid_order_attempt', 'high', ipHash, { status: order.status });
      res.status(403).json({ error: 'Payment not confirmed for this order' });
      return;
    }

    if (
      order.book_id !== payload.bookId ||
      order.book_id !== book.id ||
      normalizeEmail(order.customer_email) !== normalizeEmail(payload.email)
    ) {
      logSecurityEvent('download_idor_attempt', 'critical', ipHash, {
        orderBook: order.book_id,
        tokenBook: payload.bookId,
      });
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const currentCount = Number.isInteger(order.download_count) ? order.download_count : 0;
    if (currentCount >= maxDownloads) {
      logSecurityEvent('download_limit_exceeded', 'warn', ipHash, {
        bookId: order.book_id,
      });
      res.status(403).json({ error: 'Maximum download limit reached for this order' });
      return;
    }

    const nextCount = currentCount + 1;
    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({
        download_count: nextCount,
        last_download_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('reference', order.reference)
      .eq('status', 'paid')
      .eq('download_count', currentCount)
      .select('*')
      .maybeSingle<OrderRecord>();

    if (updateError) {
      logSecurityEvent('download_count_update_error', 'high', ipHash);
      res.status(500).json({ error: 'Unable to process download request' });
      return;
    }

    if (updated) {
      claimedOrder = updated;
      previousCount = currentCount;
      claimedCount = nextCount;
      break;
    }
  }

  if (!claimedOrder) {
    logSecurityEvent('download_concurrent_conflict', 'warn', ipHash);
    res.status(409).json({ error: 'Concurrent download conflict. Please try again.' });
    return;
  }

  try {
    // Generate temporary 5-minute signed URL from private Supabase Storage bucket
    const signedUrl = await createSignedBookUrl(book.storagePath, 300);

    res.status(200).json({
      downloadUrl: signedUrl,
      expiresInSeconds: 300,
      bookTitle: book.title,
    });
  } catch {
    // Conditional rollback: only restore previousCount if download_count still equals claimedCount
    const { error: rollbackError } = await supabase
      .from('orders')
      .update({
        download_count: previousCount,
        updated_at: new Date().toISOString(),
      })
      .eq('reference', claimedOrder.reference)
      .eq('status', 'paid')
      .eq('download_count', claimedCount)
      .select('*')
      .maybeSingle<OrderRecord>();

    if (rollbackError) {
      logSecurityEvent('download_rollback_error', 'high', ipHash);
    }

    logSecurityEvent('download_signed_url_error', 'high', ipHash);
    res.status(500).json({ error: 'Unable to generate download link' });
  }
}
