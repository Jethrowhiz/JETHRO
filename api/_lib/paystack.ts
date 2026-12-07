import crypto from 'node:crypto';
import { getServerConfig, requireEnvValue } from './env.js';
import { constantTimeEqual, isValidEmail, isValidReference } from './security.js';

const PAYSTACK_REQUEST_TIMEOUT_MS = 10_000;
const MAX_MODERN_SIGNATURE_HEADER_LENGTH = 4096;
const MAX_V1_SIGNATURES = 5;
const MODERN_KEY_ID_REGEX = /^whk_[a-zA-Z0-9_-]+$/;

export interface PaystackInitializeResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export interface PaystackVerifyResult {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paidAt: string | null;
  transactionId: string;
  customerEmail: string;
  metadata?: Record<string, unknown>;
}

export interface PaystackRefundVerifyResult {
  id: string;
  status: string;
  transactionId: string;
  transactionReference: string;
  amount: number;
  deductedAmount: number;
  currency: string;
  fullyDeducted: boolean;
}

function parsePositiveIntegerValue(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^[0-9]+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function extractTransactionIdAndRef(rawTx: unknown): {
  transactionId: string | null;
  transactionReference: string | null;
} {
  const primitiveId = parsePositiveIntegerValue(rawTx);
  if (primitiveId !== null) {
    return { transactionId: String(primitiveId), transactionReference: null };
  }
  if (rawTx && typeof rawTx === 'object' && !Array.isArray(rawTx)) {
    const obj = rawTx as { id?: unknown; reference?: unknown };
    const nestedId = parsePositiveIntegerValue(obj.id);
    const transactionId = nestedId !== null ? String(nestedId) : null;
    const transactionReference =
      typeof obj.reference === 'string' && obj.reference.trim() ? obj.reference.trim() : null;
    return { transactionId, transactionReference };
  }
  return { transactionId: null, transactionReference: null };
}

function isValidHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function initializePaystackTransaction({
  email,
  amountKobo,
  currency,
  reference,
  bookId,
  bookTitle,
  callbackUrl,
}: {
  email: string;
  amountKobo: number;
  currency: string;
  reference: string;
  bookId: string;
  bookTitle: string;
  callbackUrl?: string;
}): Promise<PaystackInitializeResult> {
  const secretKey = requireEnvValue(getServerConfig().paystackSecretKey, 'PAYSTACK_SECRET_KEY');

  const payload: Record<string, unknown> = {
    email,
    amount: amountKobo,
    currency,
    reference,
    metadata: {
      book_id: bookId,
      book_title: bookTitle,
    },
  };

  if (callbackUrl) {
    payload.callback_url = callbackUrl;
  }

  let response: Response;
  try {
    response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Error('Failed to initialize payment transaction');
  }

  let json: {
    status?: unknown;
    data?: {
      authorization_url?: unknown;
      access_code?: unknown;
      reference?: unknown;
    };
  };

  try {
    json = (await response.json()) as typeof json;
  } catch {
    throw new Error('Failed to initialize payment transaction');
  }

  if (
    !response.ok ||
    json?.status !== true ||
    !json.data ||
    typeof json.data !== 'object' ||
    !isValidHttpsUrl(json.data.authorization_url) ||
    typeof json.data.access_code !== 'string' ||
    json.data.access_code.trim().length === 0 ||
    typeof json.data.reference !== 'string' ||
    json.data.reference !== reference
  ) {
    throw new Error('Failed to initialize payment transaction');
  }

  return {
    authorizationUrl: json.data.authorization_url.trim(),
    accessCode: json.data.access_code.trim(),
    reference: json.data.reference,
  };
}

export async function verifyPaystackTransaction(reference: string): Promise<PaystackVerifyResult> {
  const secretKey = requireEnvValue(getServerConfig().paystackSecretKey, 'PAYSTACK_SECRET_KEY');

  let response: Response;
  try {
    response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
      }
    );
  } catch {
    throw new Error('Transaction verification failed');
  }

  let json: {
    status?: unknown;
    data?: {
      id?: unknown;
      status?: unknown;
      reference?: unknown;
      amount?: unknown;
      currency?: unknown;
      paid_at?: unknown;
      customer?: { email?: unknown };
      metadata?: unknown;
    };
  };

  try {
    json = (await response.json()) as typeof json;
  } catch {
    throw new Error('Transaction verification failed');
  }

  if (!response.ok || json?.status !== true || !json.data || typeof json.data !== 'object') {
    throw new Error('Transaction verification failed');
  }

  const { id, status, reference: txRef, amount, currency, paid_at: paidAt, customer, metadata } = json.data;

  const parsedId = parsePositiveIntegerValue(id);
  const validStatus = typeof status === 'string' && status.trim().length > 0;
  const trimmedRef = typeof txRef === 'string' ? txRef.trim() : '';
  const validRef = isValidReference(trimmedRef);
  const validAmount =
    typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0;
  const normalizedCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  const validCurrency = /^[A-Z]{3}$/.test(normalizedCurrency);
  const rawEmail = customer && typeof customer === 'object' ? customer.email : undefined;
  const validEmail = isValidEmail(rawEmail);

  if (parsedId === null || !validStatus || !validRef || !validAmount || !validCurrency || !validEmail) {
    throw new Error('Transaction verification failed');
  }

  return {
    status: status.trim().toLowerCase(),
    reference: trimmedRef,
    amount,
    currency: normalizedCurrency,
    paidAt: typeof paidAt === 'string' && paidAt.trim() ? paidAt.trim() : null,
    transactionId: String(parsedId),
    customerEmail: rawEmail.trim().toLowerCase(),
    metadata: metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {},
  };
}

export async function verifyPaystackRefund(
  refundId: string | number
): Promise<PaystackRefundVerifyResult> {
  const parsedRefundId = parsePositiveIntegerValue(refundId);
  if (parsedRefundId === null) {
    throw new Error('Invalid refund ID');
  }
  const normalizedRefundId = String(parsedRefundId);

  const secretKey = requireEnvValue(getServerConfig().paystackSecretKey, 'PAYSTACK_SECRET_KEY');

  let response: Response;
  try {
    response = await fetch(
      `https://api.paystack.co/refund/${encodeURIComponent(normalizedRefundId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
      }
    );
  } catch {
    throw new Error('Refund verification failed');
  }

  let json: {
    status?: unknown;
    data?: {
      id?: unknown;
      status?: unknown;
      transaction?: unknown;
      transaction_reference?: unknown;
      amount?: unknown;
      deducted_amount?: unknown;
      currency?: unknown;
      fully_deducted?: unknown;
    };
  };

  try {
    json = (await response.json()) as typeof json;
  } catch {
    throw new Error('Refund verification failed');
  }

  if (
    !response.ok ||
    json?.status !== true ||
    !json.data ||
    typeof json.data !== 'object' ||
    Array.isArray(json.data)
  ) {
    throw new Error('Refund verification failed');
  }

  const data = json.data;
  const verifiedId = parsePositiveIntegerValue(data.id);
  const status = typeof data.status === 'string' ? data.status.trim().toLowerCase() : '';
  const { transactionId, transactionReference: nestedTxRef } = extractTransactionIdAndRef(
    data.transaction
  );
  const topLevelTxRef =
    typeof data.transaction_reference === 'string' && data.transaction_reference.trim()
      ? data.transaction_reference.trim()
      : null;
  if (topLevelTxRef && nestedTxRef && topLevelTxRef !== nestedTxRef) {
    throw new Error('Refund verification failed');
  }
  const transactionReference = topLevelTxRef ?? nestedTxRef;
  const amount = parsePositiveIntegerValue(data.amount);
  const deductedAmount = parsePositiveIntegerValue(data.deducted_amount);
  const currency = typeof data.currency === 'string' ? data.currency.trim().toUpperCase() : '';
  const validCurrency = /^[A-Z]{3}$/.test(currency);
  const fullyDeducted = data.fully_deducted;

  if (
    verifiedId === null ||
    String(verifiedId) !== normalizedRefundId ||
    !status ||
    !transactionId ||
    !transactionReference ||
    transactionReference.length > 120 ||
    amount === null ||
    deductedAmount === null ||
    !validCurrency ||
    typeof fullyDeducted !== 'boolean'
  ) {
    throw new Error('Refund verification failed');
  }

  return {
    id: String(verifiedId),
    status,
    transactionId,
    transactionReference,
    amount,
    deductedAmount,
    currency,
    fullyDeducted,
  };
}

export interface WebhookSignatureCheck {
  valid: boolean;
  secretVersion: string | null;
  reason?: string;
}

export function verifyPaystackModernSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secretsOverride?: string[],
  toleranceSeconds = 300
): WebhookSignatureCheck {
  if (!Number.isSafeInteger(toleranceSeconds) || toleranceSeconds < 0 || toleranceSeconds > 3600) {
    return { valid: false, secretVersion: null, reason: 'invalid_tolerance_config' };
  }

  if (!signatureHeader || typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    return { valid: false, secretVersion: null, reason: 'missing_signature' };
  }

  if (signatureHeader.length > MAX_MODERN_SIGNATURE_HEADER_LENGTH) {
    return { valid: false, secretVersion: null, reason: 'header_too_long' };
  }

  const parts = signatureHeader
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  let timestampStr: string | null = null;
  const v1Signatures: string[] = [];

  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      return { valid: false, secretVersion: null, reason: 'malformed_signature' };
    }
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();

    if (key === 't') {
      if (timestampStr !== null || !/^\d+$/.test(val)) {
        return { valid: false, secretVersion: null, reason: 'malformed_timestamp' };
      }
      timestampStr = val;
    } else if (key === 'v1') {
      // Expected format: v1=KEY_ID:SIGNATURE (128-char hex HMAC-SHA512)
      const colonIndex = val.indexOf(':');
      if (colonIndex <= 0) {
        return { valid: false, secretVersion: null, reason: 'malformed_signature' };
      }
      const keyId = val.slice(0, colonIndex).trim();
      const sigHex = val.slice(colonIndex + 1).trim().toLowerCase();
      if (!MODERN_KEY_ID_REGEX.test(keyId) || !/^[a-f0-9]{128}$/.test(sigHex)) {
        return { valid: false, secretVersion: null, reason: 'malformed_signature' };
      }
      if (v1Signatures.length >= MAX_V1_SIGNATURES) {
        return { valid: false, secretVersion: null, reason: 'too_many_signatures' };
      }
      v1Signatures.push(sigHex);
    } else {
      return { valid: false, secretVersion: null, reason: 'unexpected_signature_field' };
    }
  }

  if (timestampStr === null) {
    return { valid: false, secretVersion: null, reason: 'missing_timestamp' };
  }

  const timestampSeconds = Number(timestampStr);
  if (!Number.isSafeInteger(timestampSeconds) || timestampSeconds <= 0) {
    return { valid: false, secretVersion: null, reason: 'malformed_timestamp' };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const ageSeconds = nowSeconds - timestampSeconds;
  if (ageSeconds > toleranceSeconds) {
    return { valid: false, secretVersion: null, reason: 'expired_timestamp' };
  }
  if (ageSeconds < -toleranceSeconds) {
    return { valid: false, secretVersion: null, reason: 'future_timestamp' };
  }

  if (v1Signatures.length === 0) {
    return { valid: false, secretVersion: null, reason: 'malformed_signature' };
  }

  const secrets = secretsOverride ?? getServerConfig().paystackWebhookSecrets;
  if (!secrets || secrets.length === 0) {
    return { valid: false, secretVersion: null, reason: 'missing_server_webhook_secret' };
  }

  const signedPayload = Buffer.concat([Buffer.from(`${timestampStr}.`, 'utf8'), rawBody]);

  for (let i = 0; i < secrets.length; i++) {
    const expected = crypto
      .createHmac('sha512', secrets[i])
      .update(signedPayload)
      .digest('hex')
      .toLowerCase();

    for (const sigHex of v1Signatures) {
      if (constantTimeEqual(sigHex, expected)) {
        return {
          valid: true,
          secretVersion: `paystack-signature:${i === 0 ? 'primary' : `rotated_${i}`}`,
        };
      }
    }
  }

  return { valid: false, secretVersion: null, reason: 'signature_mismatch' };
}

export function verifyPaystackLegacySignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secretOverride?: string
): WebhookSignatureCheck {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, secretVersion: null, reason: 'missing_signature' };
  }

  const normalizedSig = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(normalizedSig)) {
    return { valid: false, secretVersion: null, reason: 'malformed_signature' };
  }

  const secret = secretOverride ?? getServerConfig().paystackSecretKey;
  if (!secret) {
    return { valid: false, secretVersion: null, reason: 'missing_server_secret_key' };
  }

  const expected = crypto
    .createHmac('sha512', secret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  if (constantTimeEqual(normalizedSig, expected)) {
    return {
      valid: true,
      secretVersion: 'x-paystack-signature:legacy',
    };
  }

  return { valid: false, secretVersion: null, reason: 'signature_mismatch' };
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secretsOverride?: string[],
  headerType: 'paystack-signature' | 'x-paystack-signature' = 'x-paystack-signature'
): WebhookSignatureCheck {
  if (headerType === 'paystack-signature') {
    return verifyPaystackModernSignature(rawBody, signatureHeader, secretsOverride);
  }
  return verifyPaystackLegacySignature(rawBody, signatureHeader, secretsOverride?.[0]);
}

export function isWebhookTimestampFresh(
  eventCreatedAt: unknown,
  maxAgeSeconds = 300
): boolean {
  if (typeof eventCreatedAt !== 'string' && typeof eventCreatedAt !== 'number') {
    return false;
  }
  const tsMs = typeof eventCreatedAt === 'number'
    ? (eventCreatedAt < 1e12 ? eventCreatedAt * 1000 : eventCreatedAt)
    : Date.parse(eventCreatedAt);

  if (Number.isNaN(tsMs)) return false;

  const ageSeconds = (Date.now() - tsMs) / 1000;
  // Reject stale events older than maxAgeSeconds and events too far in the future (> 60s clock skew)
  return ageSeconds <= maxAgeSeconds && ageSeconds >= -60;
}
