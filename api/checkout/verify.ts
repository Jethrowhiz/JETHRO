import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  createSignedDownloadToken,
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  isValidReference,
  logSecurityEvent,
  normalizeEmail,
  parseJsonBody,
} from '../_lib/security.js';
import { enforceRateLimit, getServiceSupabase, getTrustedBook, type OrderRecord } from '../_lib/supabase.js';
import type { TrustedBook } from '../_lib/catalogue.js';
import { verifyPaystackTransaction } from '../_lib/paystack.js';
import { fulfillPaidOrderIdempotently } from '../_lib/delivery.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!handlePreflightAndMethod(req, res, ['POST'])) return;

  const ipHash = hashIp(getClientIp(req));

  // Rate limit: max 15 verification calls per 5 minutes per IP
  const rate = await enforceRateLimit(`checkout_verify:${ipHash}`, 15, 300);
  if (!rate.allowed) {
    logSecurityEvent('verify_rate_limited', 'warn', ipHash);
    res.status(429).json({ error: 'Too many verification attempts. Please wait a moment.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 4096);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'INVALID_CONTENT_TYPE') {
      res.status(415).json({ error: 'Content-Type must be application/json' });
      return;
    }
    res.status(400).json({ error: 'Invalid request body' });
    return;
  }

  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  if (!isValidReference(reference)) {
    res.status(400).json({ error: 'Invalid transaction reference' });
    return;
  }

  let supabase: ReturnType<typeof getServiceSupabase>;
  try {
    supabase = getServiceSupabase();
  } catch (err: unknown) {
    logSecurityEvent('verify_supabase_init_error', 'high', ipHash, {
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  const { data: order, error: fetchError } = await supabase
    .from('orders')
    .select('*')
    .eq('reference', reference)
    .maybeSingle<OrderRecord>();

  if (fetchError) {
    logSecurityEvent('verify_order_fetch_error', 'high', ipHash, { reference });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  if (!order) {
    logSecurityEvent('verify_unknown_reference', 'warn', ipHash, { reference });
    res.status(404).json({ error: 'Order not found' });
    return;
  }

  // Only pending or already-paid orders may be verified/fulfilled
  if (order.status !== 'pending' && order.status !== 'paid') {
    logSecurityEvent('verify_invalid_order_state', 'warn', ipHash, { status: order.status });
    res.status(409).json({ error: 'Order is in a non-payable state' });
    return;
  }

  let book: TrustedBook | null;
  try {
    book = await getTrustedBook(order.book_id);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'BOOK_LOOKUP_UNAVAILABLE' || code === 'BOOK_LOOKUP_FAILED') {
      logSecurityEvent('verify_book_lookup_unavailable', 'high', ipHash, { code });
      res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
      return;
    }
    if (code === 'BOOK_RECORD_INVALID') {
      logSecurityEvent('verify_book_record_invalid', 'critical', ipHash, {
        bookId: order.book_id,
      });
      res.status(500).json({ error: 'Internal server error' });
      return;
    }
    logSecurityEvent('verify_book_lookup_unexpected_error', 'high', ipHash, {
      bookId: order.book_id,
    });
    res.status(500).json({ error: 'Internal server error' });
    return;
  }

  if (!book) {
    res.status(404).json({ error: 'Book not found' });
    return;
  }

  // Never trust any client-passed status; always verify directly with Paystack API
  let tx;
  try {
    tx = await verifyPaystackTransaction(reference);
  } catch {
    logSecurityEvent('verify_paystack_error', 'high', ipHash, { reference });
    res.status(502).json({ error: 'Unable to verify payment with provider' });
    return;
  }

  // Strict server-side checks: reference, status, exact amount, currency, email, and metadata book_id
  if (tx.reference !== order.reference) {
    logSecurityEvent('verify_reference_mismatch', 'critical', ipHash, { reference });
    res.status(400).json({ error: 'Transaction reference mismatch' });
    return;
  }

  if (tx.status !== 'success') {
    const isStillPending =
      tx.status === 'pending' || tx.status === 'ongoing' || tx.status === 'queued';
    const mappedStatus = isStillPending
      ? 'pending'
      : tx.status === 'abandoned' || tx.status === 'failed' || tx.status === 'refunded'
        ? tx.status
        : 'failed';
    if (!isStillPending && order.status === 'pending') {
      const { error: failUpdateError } = await supabase
        .from('orders')
        .update({ status: mappedStatus, updated_at: new Date().toISOString() })
        .eq('reference', order.reference)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle<OrderRecord>();

      if (failUpdateError) {
        logSecurityEvent('verify_order_update_error', 'high', ipHash, { reference });
      }
    }
    logSecurityEvent('verify_unpaid_status', 'warn', ipHash, { status: tx.status });
    res.status(402).json({ error: 'Payment has not been completed', status: mappedStatus });
    return;
  }

  if (tx.amount !== order.amount_kobo || tx.currency !== order.currency) {
    logSecurityEvent('verify_amount_or_currency_mismatch', 'critical', ipHash, {
      expectedAmount: order.amount_kobo,
      actualAmount: tx.amount,
      expectedCurrency: order.currency,
      actualCurrency: tx.currency,
    });
    res.status(400).json({ error: 'Payment amount or currency mismatch' });
    return;
  }

  // Validate customer email matches the stored order email (never log either email)
  const normalizedOrderEmail = normalizeEmail(order.customer_email);
  const normalizedTxEmail = normalizeEmail(tx.customerEmail);
  if (!normalizedTxEmail || normalizedTxEmail !== normalizedOrderEmail) {
    logSecurityEvent('verify_email_mismatch', 'critical', ipHash, { reference });
    res.status(400).json({ error: 'Transaction customer mismatch' });
    return;
  }

  // Require non-empty metadata.book_id matching the order's book_id
  const txBookId = typeof tx.metadata?.book_id === 'string' ? tx.metadata.book_id.trim() : '';
  if (!txBookId || txBookId !== order.book_id) {
    logSecurityEvent('verify_book_mismatch', 'critical', ipHash, {
      expectedBook: order.book_id,
      actualBook: txBookId || 'missing',
    });
    res.status(400).json({ error: 'Order book mismatch' });
    return;
  }

  // Atomic conditional transition from pending -> paid, or re-fetch on concurrent update
  let verifiedOrder: OrderRecord = order;
  if (verifiedOrder.status === 'pending') {
    const { data: updatedOrder, error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'paid',
        paystack_transaction_id: tx.transactionId,
        paid_at: tx.paidAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('reference', order.reference)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle<OrderRecord>();

    if (updateError) {
      logSecurityEvent('verify_order_update_error', 'high', ipHash, { reference });
      res.status(500).json({ error: 'Unable to finalize order status' });
      return;
    }

    if (updatedOrder) {
      verifiedOrder = updatedOrder;
    } else {
      // Another concurrent request updated the row; re-fetch authoritative state
      const { data: refetchedOrder, error: refetchError } = await supabase
        .from('orders')
        .select('*')
        .eq('reference', order.reference)
        .maybeSingle<OrderRecord>();

      if (refetchError || !refetchedOrder) {
        logSecurityEvent('verify_refetch_failed', 'high', ipHash, { reference });
        res.status(500).json({ error: 'Unable to confirm order status' });
        return;
      }
      verifiedOrder = refetchedOrder;
    }
  }

  // Never fulfill or issue download token unless DB confirms status is paid
  if (verifiedOrder.status !== 'paid') {
    logSecurityEvent('verify_invalid_post_transition_state', 'high', ipHash, {
      status: verifiedOrder.status,
    });
    res.status(409).json({ error: 'Order is not in a paid state' });
    return;
  }

  // For existing/concurrently paid orders, verify paystack_transaction_id matches
  if (
    !verifiedOrder.paystack_transaction_id ||
    verifiedOrder.paystack_transaction_id !== tx.transactionId
  ) {
    logSecurityEvent('verify_transaction_id_conflict', 'critical', ipHash, { reference });
    res.status(409).json({ error: 'Transaction ID mismatch for paid order' });
    return;
  }

  // Idempotent email delivery
  const delivery = await fulfillPaidOrderIdempotently(verifiedOrder, book);

  // Issue short-lived signed download token bound to this reference, book, and customer email
  const downloadToken = createSignedDownloadToken(
    {
      reference: verifiedOrder.reference,
      bookId: verifiedOrder.book_id,
      email: verifiedOrder.customer_email,
    },
    900
  );

  res.status(200).json({
    verified: true,
    reference: verifiedOrder.reference,
    bookId: verifiedOrder.book_id,
    bookTitle: book.title,
    emailSent: delivery.emailSent || delivery.alreadyDelivered,
    downloadToken,
  });
}
