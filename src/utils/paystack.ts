// Server-verified Paystack checkout client.
// Never sends prices, amounts, currencies, or payment statuses from the browser.

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export interface CheckoutInitializeResponse {
  reference: string;
  authorizationUrl: string;
  accessCode: string;
  amountKobo: number;
  currency: string;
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
  website,
  turnstileToken,
}: {
  bookId: string;
  email: string;
  website?: string;
  turnstileToken?: string;
}): Promise<CheckoutInitializeResponse> {
  const response = await fetch(`${API_BASE}/api/checkout/initialize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bookId,
      email,
      ...(website ? { website } : {}),
      ...(turnstileToken ? { turnstileToken } : {}),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Could not initialize payment.');
  }

  return data as CheckoutInitializeResponse;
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

declare global {
  interface Window {
    PaystackPop?: new () => {
      resumeTransaction: (
        accessCode: string,
        callbacks?: {
          onSuccess?: (transaction: { reference: string }) => void;
          onCancel?: () => void;
          onError?: (error: { message?: string }) => void;
        }
      ) => void;
    };
  }
}

export function openPaystackCheckout({
  accessCode,
  authorizationUrl,
  onSuccess,
  onCancel,
  onError,
}: {
  accessCode: string;
  authorizationUrl: string;
  onSuccess: (reference: string) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}): void {
  // Prefer Paystack v2 resumeTransaction(accessCode) so no public key or price is used client-side
  if (typeof window !== 'undefined' && typeof window.PaystackPop === 'function') {
    try {
      const popup = new window.PaystackPop();
      popup.resumeTransaction(accessCode, {
        onSuccess: (tx) => onSuccess(tx.reference),
        onCancel,
        onError: (err) => onError(err?.message || 'Payment could not be completed.'),
      });
      return;
    } catch {
      // Fallback to hosted authorization URL redirect below
    }
  }

  // Fallback: redirect to Paystack's server-initialized authorization_url
  window.location.href = authorizationUrl;
}
