// Server-verified Paystack checkout client.
// Never sends prices, amounts, currencies, or payment statuses from the browser.

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const VALID_REFERENCE_REGEX = /^[A-Za-z0-9._-]{6,120}$/;

export interface CheckoutInitializeResponse {
  reference: string;
  authorizationUrl: string;
  authorization_url?: string;
  accessCode: string;
  amountKobo: number;
  currency: string;
}

export function isValidPaystackCheckoutUrl(urlStr: string): boolean {
  if (typeof urlStr !== 'string' || !urlStr.trim()) {
    return false;
  }
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === 'checkout.paystack.com' || host === 'paystack.com' || host.endsWith('.paystack.com');
  } catch {
    return false;
  }
}

export function extractCallbackReference(search: string): string | null {
  if (typeof search !== 'string' || !search.trim()) {
    return null;
  }
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawRef = params.get('reference') || params.get('trxref');
  if (!rawRef) {
    return null;
  }
  const trimmed = rawRef.trim();
  return VALID_REFERENCE_REGEX.test(trimmed) ? trimmed : null;
}

export interface CheckoutVerifyResponse {
  verified: boolean;
  reference: string;
  bookId: string;
  bookTitle: string;
  emailSent: boolean;
  downloadToken: string;
}

export interface BookDownloadResponse {
  downloadUrl: string;
  expiresInSeconds: number;
  bookTitle: string;
}

export async function initializeServerCheckout({
  bookId,
  email,
  name,
  website,
  turnstileToken,
}: {
  bookId: string;
  email: string;
  name?: string;
  website?: string;
  turnstileToken?: string;
}): Promise<CheckoutInitializeResponse> {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const response = await fetch(`${API_BASE}/api/checkout/initialize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bookId,
      email,
      ...(trimmedName ? { name: trimmedName } : {}),
      ...(website ? { website } : {}),
      ...(turnstileToken ? { turnstileToken } : {}),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Could not initialize payment.');
  }

  const resolvedAuthUrl =
    typeof data.authorization_url === 'string' && data.authorization_url.trim()
      ? data.authorization_url.trim()
      : typeof data.authorizationUrl === 'string' && data.authorizationUrl.trim()
        ? data.authorizationUrl.trim()
        : '';

  if (!isValidPaystackCheckoutUrl(resolvedAuthUrl)) {
    throw new Error('Invalid payment authorization URL returned by server.');
  }

  return {
    ...(data as CheckoutInitializeResponse),
    authorizationUrl: resolvedAuthUrl,
    authorization_url: resolvedAuthUrl,
  };
}

export async function verifyServerPayment(reference: string): Promise<CheckoutVerifyResponse> {
  const response = await fetch(`${API_BASE}/api/checkout/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reference }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.verified) {
    throw new Error(data.error || 'Payment verification failed.');
  }

  return data as CheckoutVerifyResponse;
}

export async function requestSignedDownloadUrl(downloadToken: string): Promise<BookDownloadResponse> {
  const response = await fetch(`${API_BASE}/api/books/download`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token: downloadToken }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.downloadUrl) {
    throw new Error(data.error || 'Could not generate download link.');
  }

  return data as BookDownloadResponse;
}

export function redirectToPaystackCheckout(authorizationUrl: string): void {
  if (!isValidPaystackCheckoutUrl(authorizationUrl)) {
    throw new Error('Invalid payment authorization URL.');
  }
  // Full-page redirect to the exact URL returned by Paystack (required for OPay / 3DS banks
  // that block iframe embedding via X-Frame-Options or CSP frame-ancestors).
  window.location.assign(authorizationUrl);
}
