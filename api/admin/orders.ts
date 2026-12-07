import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdminAuth } from '../_lib/adminAuth.js';
import {
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  isValidReference,
  logSecurityEvent,
  parseJsonBody,
} from '../_lib/security.js';
import { getServiceSupabase, getTrustedBook, type OrderRecord } from '../_lib/supabase.js';
import type { TrustedBook } from '../_lib/catalogue.js';
import { fulfillPaidOrderIdempotently } from '../_lib/delivery.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!handlePreflightAndMethod(req, res, ['GET', 'POST'])) return;
  if (!requireAdminAuth(req, res)) return;

  const ipHash = hashIp(getClientIp(req));
  const supabase = getServiceSupabase();

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('orders')
      .select('id, reference, book_id, customer_email, amount_kobo, currency, status, email_status, email_attempts, download_count, paid_at, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      res.status(500).json({ error: 'Failed to load orders' });
      return;
    }

    res.status(200).json({ orders: data || [] });
    return;
  }

  // POST: safely retry failed email delivery for a verified paid order
  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 4096);
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body' });
    return;
  }

  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  if (!isValidReference(reference)) {
    res.status(400).json({ error: 'Invalid reference' });
    return;
  }

  const { data: order, error: fetchError } = await supabase
    .from('orders')
    .select('*')
    .eq('reference', reference)
    .maybeSingle<OrderRecord>();

  if (fetchError) {
    logSecurityEvent('admin_order_fetch_error', 'high', ipHash, { reference });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  if (!order || order.status !== 'paid') {
    res.status(404).json({ error: 'Paid order not found' });
    return;
  }

  let book: TrustedBook | null;
  try {
    book = await getTrustedBook(order.book_id);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'BOOK_LOOKUP_UNAVAILABLE' || code === 'BOOK_LOOKUP_FAILED') {
      logSecurityEvent('admin_book_lookup_unavailable', 'high', ipHash, { code });
      res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
      return;
    }
    logSecurityEvent('admin_book_lookup_error', 'critical', ipHash, { bookId: order.book_id });
    res.status(500).json({ error: 'Internal server error' });
    return;
  }

  if (!book) {
    res.status(404).json({ error: 'Book not found' });
    return;
  }

  const result = await fulfillPaidOrderIdempotently(order, book);
  logSecurityEvent('admin_retry_email', 'info', ipHash, { reference });
  res.status(200).json(result);
}

