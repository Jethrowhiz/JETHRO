import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applySecurityHeaders,
  getClientIp,
  hashIp,
  isValidReference,
  logSecurityEvent,
  normalizeEmail,
  readRawBody,
} from '../_lib/security.js';
import { getServiceSupabase, getTrustedBook, type OrderRecord } from '../_lib/supabase.js';
import type { TrustedBook } from '../_lib/catalogue.js';
import {
  verifyPaystackLegacySignature,
  verifyPaystackModernSignature,
  verifyPaystackRefund,
  verifyPaystackTransaction,
} from '../_lib/paystack.js';
import { fulfillPaidOrderIdempotently } from '../_lib/delivery.js';

// Disable Vercel's automatic JSON body parsing so we always verify the exact raw payload bytes
export const config = {
  api: {
    bodyParser: false,
  },
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseStrictPositiveInteger(
  rawValue: unknown
): { ok: true; value: number | null } | { ok: false } {
  if (rawValue === undefined || rawValue === null) {
    return { ok: true, value: null };
  }
  if (typeof rawValue === 'number') {
    if (!Number.isSafeInteger(rawValue) || rawValue <= 0) {
      return { ok: false };
    }
    return { ok: true, value: rawValue };
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (!/^[0-9]+$/.test(trimmed)) {
      return { ok: false };
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return { ok: false };
    }
    return { ok: true, value: parsed };
  }
  return { ok: false };
}

function extractRefundOrderReference(data: {
  transaction_reference?: unknown;
  transaction?: unknown;
} | undefined): { ok: true; reference: string } | { ok: false } {
  if (!data) return { ok: true, reference: '' };
  const topRef =
    typeof data.transaction_reference === 'string' && data.transaction_reference.trim()
      ? data.transaction_reference.trim()
      : '';
  let nestedRef = '';
  if (data.transaction && typeof data.transaction === 'object' && !Array.isArray(data.transaction)) {
    const rawNested = (data.transaction as { reference?: unknown }).reference;
    if (typeof rawNested === 'string' && rawNested.trim()) {
      nestedRef = rawNested.trim();
    }
  }
  if (topRef && nestedRef && topRef !== nestedRef) {
    return { ok: false };
  }
  return { ok: true, reference: topRef || nestedRef };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  applySecurityHeaders(res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const ipHash = hashIp(getClientIp(req));

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req, 262144); // 256 KB max webhook body
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'PAYLOAD_TOO_LARGE') {
      res.status(413).json({ error: 'Payload too large' });
      return;
    }
    res.status(400).json({ error: 'Invalid request body' });
    return;
  }

  const rawModernSigHeader = req.headers['paystack-signature'];
  const hasModernSigHeader = rawModernSigHeader !== undefined;
  const rawLegacySigHeader = req.headers['x-paystack-signature'];

  // Prefer Paystack-Signature whenever the header is present (even if array-valued or malformed);
  // never fall back to X-Paystack-Signature unless Paystack-Signature is genuinely absent.
  const sigCheck = hasModernSigHeader
    ? Array.isArray(rawModernSigHeader)
      ? { valid: false, secretVersion: null, reason: 'duplicate_modern_signature_header' }
      : verifyPaystackModernSignature(
          rawBody,
          typeof rawModernSigHeader === 'string' ? rawModernSigHeader : undefined
        )
    : Array.isArray(rawLegacySigHeader)
      ? { valid: false, secretVersion: null, reason: 'duplicate_legacy_signature_header' }
      : verifyPaystackLegacySignature(
          rawBody,
          typeof rawLegacySigHeader === 'string' ? rawLegacySigHeader : undefined
        );
  if (!sigCheck.valid) {
    logSecurityEvent('webhook_invalid_signature', 'critical', ipHash, {
      reason: sigCheck.reason || 'invalid',
    });
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }

  let event: {
    event?: unknown;
    data?: {
      id?: unknown;
      reference?: unknown;
      transaction_reference?: unknown;
      transaction?: unknown;
      amount?: unknown;
      deducted_amount?: unknown;
      fully_deducted?: unknown;
      currency?: unknown;
      status?: unknown;
      paid_at?: unknown;
      created_at?: unknown;
      metadata?: unknown;
    };
  };

  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    res.status(400).json({ error: 'Malformed JSON payload' });
    return;
  }

  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    res.status(400).json({ error: 'Invalid webhook payload' });
    return;
  }

  const eventType = typeof event.event === 'string' ? event.event.trim() : '';
  if (!eventType || eventType.length > 100) {
    logSecurityEvent('webhook_invalid_event_type', 'warn', ipHash, {});
    res.status(400).json({ error: 'Invalid webhook event type' });
    return;
  }

  const refundOrderRefCheck =
    eventType === 'refund.processed' ? extractRefundOrderReference(event.data) : null;
  if (refundOrderRefCheck && !refundOrderRefCheck.ok) {
    logSecurityEvent('webhook_refund_conflicting_references', 'critical', ipHash, { eventType });
    res.status(400).json({ error: 'Conflicting refund transaction references' });
    return;
  }

  const rawReference =
    refundOrderRefCheck !== null
      ? refundOrderRefCheck.reference
      : typeof event.data?.reference === 'string'
        ? event.data.reference.trim()
        : '';

  const rawEventDataId = event.data?.id;
  let eventIdSuffix: string;
  if (rawEventDataId === undefined || rawEventDataId === null) {
    eventIdSuffix = crypto.createHash('sha256').update(rawBody).digest('hex');
  } else if (typeof rawEventDataId === 'number') {
    if (!Number.isSafeInteger(rawEventDataId)) {
      logSecurityEvent('webhook_invalid_event_id', 'warn', ipHash, { eventType });
      res.status(400).json({ error: 'Invalid webhook event ID' });
      return;
    }
    eventIdSuffix = String(rawEventDataId);
  } else if (typeof rawEventDataId === 'string') {
    const trimmedId = rawEventDataId.trim();
    if (!trimmedId) {
      logSecurityEvent('webhook_invalid_event_id', 'warn', ipHash, { eventType });
      res.status(400).json({ error: 'Invalid webhook event ID' });
      return;
    }
    eventIdSuffix = trimmedId;
  } else {
    logSecurityEvent('webhook_invalid_event_id', 'warn', ipHash, { eventType });
    res.status(400).json({ error: 'Invalid webhook event ID' });
    return;
  }

  const eventId = `${eventType}:${eventIdSuffix}`;
  if (eventId.length > 255) {
    logSecurityEvent('webhook_oversized_event_id', 'warn', ipHash, {
      eventType,
      length: eventId.length,
    });
    res.status(400).json({ error: 'Invalid webhook event ID' });
    return;
  }

  let supabase: ReturnType<typeof getServiceSupabase>;
  try {
    supabase = getServiceSupabase();
  } catch (err: unknown) {
    logSecurityEvent('webhook_supabase_init_error', 'high', ipHash, {
      eventId,
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  // Atomically claim event in PostgreSQL before processing so concurrent identical
  // webhooks cannot double-process and failed attempts can be safely retried.
  let claimData: unknown;
  let claimError: unknown;
  try {
    const claimRes = await supabase.rpc('claim_webhook_event', {
      p_event_id: eventId,
      p_event_type: eventType,
      p_reference: rawReference || null,
      p_signature_version: sigCheck.secretVersion,
      p_stale_seconds: 300,
    });
    claimData = claimRes.data;
    claimError = claimRes.error;
  } catch (err: unknown) {
    logSecurityEvent('webhook_claim_exception', 'high', ipHash, {
      eventId,
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  const claimRow = Array.isArray(claimData) ? claimData[0] : claimData;
  const claimResult =
    claimRow && typeof claimRow === 'object' ? (claimRow as { claim_status?: unknown }).claim_status : claimRow;
  const claimToken =
    claimRow && typeof claimRow === 'object' && typeof (claimRow as { claim_token?: unknown }).claim_token === 'string'
      ? (claimRow as { claim_token: string }).claim_token.trim()
      : '';

  if (
    claimError ||
    (claimResult !== 'claimed' && claimResult !== 'already_processed' && claimResult !== 'in_progress')
  ) {
    logSecurityEvent('webhook_claim_error', 'high', ipHash, { eventId });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  if (claimResult === 'already_processed') {
    logSecurityEvent('webhook_duplicate_ignored', 'info', ipHash, { eventId });
    res.status(200).json({ received: true, duplicate: true });
    return;
  }

  if (claimResult === 'in_progress') {
    logSecurityEvent('webhook_concurrent_in_progress', 'warn', ipHash, { eventId });
    res.status(409).json({ error: 'Event is already being processed' });
    return;
  }

  if (!claimToken || !UUID_REGEX.test(claimToken)) {
    logSecurityEvent('webhook_claim_invalid_token', 'high', ipHash, { eventId });
    res.status(500).json({ error: 'Temporary database error' });
    return;
  }

  const markEventFailed = async (): Promise<boolean> => {
    try {
      const { data: markedFailed, error: markFailError } = await supabase.rpc('fail_webhook_event', {
        p_event_id: eventId,
        p_claim_token: claimToken,
      });
      if (markFailError || markedFailed !== true) {
        logSecurityEvent('webhook_mark_failed_error', 'high', ipHash, {
          eventId,
          hasError: Boolean(markFailError),
          returnedFalse: !markFailError && markedFailed !== true,
        });
        return false;
      }
      return true;
    } catch (err: unknown) {
      logSecurityEvent('webhook_mark_failed_exception', 'high', ipHash, {
        eventId,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      });
      return false;
    }
  };

  try {
    if (eventType === 'charge.success') {
    if (!isValidReference(rawReference)) {
      await markEventFailed();
      res.status(400).json({ error: 'Invalid transaction reference' });
      return;
    }

    const { data: order, error: orderFetchError } = await supabase
      .from('orders')
      .select('*')
      .eq('reference', rawReference)
      .maybeSingle<OrderRecord>();

    if (orderFetchError) {
      await markEventFailed();
      logSecurityEvent('webhook_order_fetch_error', 'high', ipHash, { reference: rawReference });
      res.status(500).json({ error: 'Temporary database error' });
      return;
    }

    if (!order) {
      await markEventFailed();
      logSecurityEvent('webhook_unknown_reference', 'warn', ipHash, { reference: rawReference });
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (order.status !== 'pending' && order.status !== 'paid') {
      await markEventFailed();
      logSecurityEvent('webhook_invalid_order_state', 'warn', ipHash, { status: order.status });
      res.status(409).json({ error: 'Order is in a non-payable state' });
      return;
    }

    let book: TrustedBook | null;
    try {
      book = await getTrustedBook(order.book_id);
    } catch (err: unknown) {
      await markEventFailed();
      const code = err instanceof Error ? err.message : '';
      if (code === 'BOOK_LOOKUP_UNAVAILABLE' || code === 'BOOK_LOOKUP_FAILED') {
        logSecurityEvent('webhook_book_lookup_unavailable', 'high', ipHash, { code });
        res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
        return;
      }
      if (code === 'BOOK_RECORD_INVALID') {
        logSecurityEvent('webhook_book_record_invalid', 'critical', ipHash, {
          bookId: order.book_id,
        });
        res.status(500).json({ error: 'Internal server error' });
        return;
      }
      logSecurityEvent('webhook_book_lookup_unexpected_error', 'high', ipHash, {
        bookId: order.book_id,
      });
      res.status(500).json({ error: 'Internal server error' });
      return;
    }

    if (!book) {
      await markEventFailed();
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    // Independently verify transaction with Paystack API; never trust webhook payload alone
    let tx;
    try {
      tx = await verifyPaystackTransaction(rawReference);
    } catch {
      await markEventFailed();
      logSecurityEvent('webhook_paystack_verify_error', 'high', ipHash, { reference: rawReference });
      res.status(502).json({ error: 'Unable to verify payment with provider' });
      return;
    }

    if (tx.reference !== order.reference || tx.status !== 'success') {
      await markEventFailed();
      logSecurityEvent('webhook_verify_not_success', 'warn', ipHash, {
        reference: rawReference,
        status: tx.status,
      });
      res.status(400).json({ error: 'Verified transaction is not successful' });
      return;
    }

    if (tx.amount !== order.amount_kobo || tx.currency !== order.currency) {
      await markEventFailed();
      logSecurityEvent('webhook_amount_currency_mismatch', 'critical', ipHash, {
        expectedAmount: order.amount_kobo,
        actualAmount: tx.amount,
        expectedCurrency: order.currency,
        actualCurrency: tx.currency,
      });
      res.status(400).json({ error: 'Payment amount or currency mismatch' });
      return;
    }

    const normalizedOrderEmail = normalizeEmail(order.customer_email);
    const normalizedTxEmail = normalizeEmail(tx.customerEmail);
    if (!normalizedTxEmail || normalizedTxEmail !== normalizedOrderEmail) {
      await markEventFailed();
      logSecurityEvent('webhook_email_mismatch', 'critical', ipHash, { reference: rawReference });
      res.status(400).json({ error: 'Transaction customer mismatch' });
      return;
    }

    const txBookId = typeof tx.metadata?.book_id === 'string' ? tx.metadata.book_id.trim() : '';
    if (!txBookId || txBookId !== order.book_id) {
      await markEventFailed();
      logSecurityEvent('webhook_book_mismatch', 'critical', ipHash, {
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
        await markEventFailed();
        logSecurityEvent('webhook_order_update_error', 'high', ipHash, { reference: rawReference });
        res.status(500).json({ error: 'Unable to finalize order status' });
        return;
      }

      if (updatedOrder) {
        verifiedOrder = updatedOrder;
      } else {
        const { data: refetchedOrder, error: refetchError } = await supabase
          .from('orders')
          .select('*')
          .eq('reference', order.reference)
          .maybeSingle<OrderRecord>();

        if (refetchError || !refetchedOrder) {
          await markEventFailed();
          logSecurityEvent('webhook_refetch_failed', 'high', ipHash, { reference: rawReference });
          res.status(500).json({ error: 'Unable to confirm order status' });
          return;
        }
        verifiedOrder = refetchedOrder;
      }
    }

    if (verifiedOrder.status !== 'paid') {
      await markEventFailed();
      logSecurityEvent('webhook_invalid_post_transition_state', 'high', ipHash, {
        status: verifiedOrder.status,
      });
      res.status(409).json({ error: 'Order is not in a paid state' });
      return;
    }

    if (
      !verifiedOrder.paystack_transaction_id ||
      verifiedOrder.paystack_transaction_id !== tx.transactionId
    ) {
      await markEventFailed();
      logSecurityEvent('webhook_transaction_id_conflict', 'critical', ipHash, {
        reference: rawReference,
      });
      res.status(409).json({ error: 'Transaction ID mismatch for paid order' });
      return;
    }

    const fulfillment = await fulfillPaidOrderIdempotently(verifiedOrder, book);
    if (!fulfillment.emailSent && !fulfillment.alreadyDelivered && !fulfillment.emailSkipped) {
      await markEventFailed();
      logSecurityEvent('webhook_fulfillment_failed', 'high', ipHash, {
        reference: rawReference,
      });
      res.status(502).json({ error: 'Order payment recorded, but fulfillment failed' });
      return;
    }
  } else if (eventType === 'refund.processed') {
    // 1. Require a valid positive refund ID from event.data.id before any lookup
    const refundIdParsed = parseStrictPositiveInteger(event.data?.id);
    if (!refundIdParsed.ok || refundIdParsed.value === null) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_invalid_id', 'warn', ipHash, {
        reference: rawReference || 'missing',
      });
      res.status(400).json({ error: 'Invalid refund ID' });
      return;
    }

    // 2. Independently verify the refund from Paystack API before looking up any order
    let verifiedRefund;
    try {
      verifiedRefund = await verifyPaystackRefund(refundIdParsed.value);
    } catch {
      await markEventFailed();
      logSecurityEvent('webhook_paystack_refund_verify_error', 'high', ipHash, {
        reference: rawReference || 'missing',
        refundId: refundIdParsed.value,
      });
      res.status(502).json({ error: 'Unable to verify refund with provider' });
      return;
    }

    // 3. Require a valid, non-empty verified transactionReference
    const verifiedRef = verifiedRefund.transactionReference;
    if (!isValidReference(verifiedRef)) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_invalid_verified_reference', 'high', ipHash, {
        refundId: refundIdParsed.value,
      });
      res.status(502).json({ error: 'Unable to verify refund with provider' });
      return;
    }

    // 4. If the webhook supplied a transaction reference, it must match the verified reference
    if (rawReference && rawReference !== verifiedRef) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_reference_mismatch', 'critical', ipHash, {
        expectedReference: verifiedRef,
        actualReference: rawReference,
      });
      res.status(400).json({ error: 'Refund reference mismatch' });
      return;
    }

    // 5. Look up the order using the Paystack-verified transaction reference
    const { data: order, error: orderFetchError } = await supabase
      .from('orders')
      .select('*')
      .eq('reference', verifiedRef)
      .maybeSingle<OrderRecord>();

    if (orderFetchError) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_fetch_error', 'high', ipHash, { reference: verifiedRef });
      res.status(500).json({ error: 'Temporary database error' });
      return;
    }

    if (!order) {
      await markEventFailed();
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (verifiedRefund.status !== 'processed') {
      await markEventFailed();
      logSecurityEvent('webhook_refund_invalid_event_status', 'warn', ipHash, {
        reference: verifiedRef,
        refundStatus: verifiedRefund.status,
      });
      res.status(409).json({ error: 'Refund event status is not processed' });
      return;
    }

    if (verifiedRefund.currency !== order.currency) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_currency_mismatch', 'critical', ipHash, {
        reference: verifiedRef,
        expectedCurrency: order.currency,
        actualCurrency: verifiedRefund.currency,
      });
      res.status(400).json({ error: 'Refund currency mismatch' });
      return;
    }

    // Require both verified refund transaction ID and order transaction ID to match reliably
    if (!verifiedRefund.transactionId || !order.paystack_transaction_id) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_missing_tx_identifier', 'high', ipHash, {
        reference: verifiedRef,
        hasRefundTxId: Boolean(verifiedRefund.transactionId),
        hasOrderTxId: Boolean(order.paystack_transaction_id),
      });
      res.status(409).json({ error: 'Refund transaction identifier missing; manual reconciliation required' });
      return;
    }

    if (verifiedRefund.transactionId !== order.paystack_transaction_id) {
      await markEventFailed();
      logSecurityEvent('webhook_refund_tx_mismatch', 'critical', ipHash, {
        reference: verifiedRef,
      });
      res.status(409).json({ error: 'Refund transaction ID mismatch' });
      return;
    }

    // Fail closed: only accept full refunds when amount, deductedAmount, and fullyDeducted
    // unambiguously confirm a full refund matching order.amount_kobo.
    const isConfirmedFullRefund =
      verifiedRefund.fullyDeducted === true &&
      verifiedRefund.amount === order.amount_kobo &&
      verifiedRefund.deductedAmount === order.amount_kobo;

    if (!isConfirmedFullRefund) {
      await markEventFailed();
      logSecurityEvent('webhook_partial_refund_unsupported', 'high', ipHash, {
        reference: verifiedRef,
        orderAmountKobo: order.amount_kobo,
        refundAmountKobo: verifiedRefund.amount,
        deductedAmountKobo: verifiedRefund.deductedAmount,
        fullyDeducted: verifiedRefund.fullyDeducted,
      });
      res.status(409).json({ error: 'Refund requires manual reconciliation' });
      return;
    }

    // Idempotent refund handling: only after all validations pass, acknowledge already-refunded orders safely
    if (order.status === 'refunded') {
      logSecurityEvent('webhook_refund_already_processed', 'info', ipHash, {
        reference: verifiedRef,
      });
    } else if (order.status !== 'paid') {
      await markEventFailed();
      logSecurityEvent('webhook_refund_invalid_state', 'warn', ipHash, { status: order.status });
      res.status(409).json({ error: 'Order cannot be refunded in its current state' });
      return;
    } else {
      const { data: refundedOrder, error: refundUpdateError } = await supabase
        .from('orders')
        .update({ status: 'refunded', updated_at: new Date().toISOString() })
        .eq('reference', order.reference)
        .eq('status', 'paid')
        .select('*')
        .maybeSingle<OrderRecord>();

      if (refundUpdateError) {
        await markEventFailed();
        logSecurityEvent('webhook_refund_update_error', 'high', ipHash, {
          reference: verifiedRef,
        });
        res.status(500).json({ error: 'Unable to update refund status' });
        return;
      }

      let confirmedRefundOrder = refundedOrder;
      if (!confirmedRefundOrder) {
        const { data: refetchedOrder, error: refetchError } = await supabase
          .from('orders')
          .select('*')
          .eq('reference', order.reference)
          .maybeSingle<OrderRecord>();

        if (refetchError || !refetchedOrder) {
          await markEventFailed();
          logSecurityEvent('webhook_refund_refetch_failed', 'high', ipHash, {
            reference: verifiedRef,
          });
          res.status(500).json({ error: 'Unable to confirm refund status' });
          return;
        }
        confirmedRefundOrder = refetchedOrder;
      }

      if (confirmedRefundOrder.status !== 'refunded') {
        await markEventFailed();
        logSecurityEvent('webhook_refund_post_transition_invalid_state', 'high', ipHash, {
          reference: verifiedRef,
          status: confirmedRefundOrder.status,
        });
        res.status(409).json({ error: 'Order could not be transitioned to refunded' });
        return;
      }
    }
  } else {
    logSecurityEvent('webhook_unsupported_event_ignored', 'info', ipHash, {
      eventId,
      eventType,
    });
  }

  let completed: unknown;
  let markProcessedError: unknown;
  try {
    const completeRes = await supabase.rpc('complete_webhook_event', {
      p_event_id: eventId,
      p_claim_token: claimToken,
    });
    completed = completeRes.data;
    markProcessedError = completeRes.error;
  } catch (err: unknown) {
    await markEventFailed();
    logSecurityEvent('webhook_mark_processed_exception', 'high', ipHash, {
      eventId,
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to finalize webhook event state' });
    }
    return;
  }

  if (markProcessedError || completed !== true) {
    await markEventFailed();
    logSecurityEvent('webhook_mark_processed_error', 'high', ipHash, { eventId });
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to finalize webhook event state' });
    }
    return;
  }

  res.status(200).json({ received: true });
  } catch (err: unknown) {
    await markEventFailed();
    logSecurityEvent('webhook_unexpected_processing_error', 'high', ipHash, {
      eventId,
      eventType,
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
    return;
  }
}
