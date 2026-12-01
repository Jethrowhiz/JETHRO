// Paystack inline integration helper

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: PaystackOptions) => {
        openIframe: () => void;
      };
    };
  }
}

export interface PaystackOptions {
  key: string;
  email: string;
  amount: number; // in kobo (e.g. 5000 * 100)
  currency?: string;
  ref?: string;
  metadata?: Record<string, any>;
  callback: (response: { reference: string; status: string; trans?: string }) => void;
  onClose: () => void;
}

export function loadPaystackScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.PaystackPop) {
      resolve(true);
      return;
    }

    const existingScript = document.getElementById('paystack-script');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.id = 'paystack-script';
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function initializePaystackPayment({
  email,
  amountInKobo,
  bookTitle,
  publicKey,
  onSuccess,
  onClose,
}: {
  email: string;
  amountInKobo: number;
  bookTitle: string;
  publicKey?: string;
  onSuccess: (reference: string) => void;
  onClose?: () => void;
}) {
  const isLoaded = await loadPaystackScript();
  if (!isLoaded || !window.PaystackPop) {
    throw new Error('Could not load Paystack checkout SDK. Please check your internet connection.');
  }

  // Use configured key or environment variable
  const key =
    publicKey ||
    (import.meta as any).env?.VITE_PAYSTACK_PUBLIC_KEY ||
    'pk_test_placeholder';

  const ref = `THD-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

  const handler = window.PaystackPop.setup({
    key,
    email,
    amount: amountInKobo,
    currency: 'NGN',
    ref,
    metadata: {
      custom_fields: [
        {
          display_name: 'Product',
          variable_name: 'product_title',
          value: bookTitle,
        },
      ],
    },
    callback: function (response) {
      onSuccess(response.reference);
    },
    onClose: function () {
      if (onClose) onClose();
    },
  });

  handler.openIframe();
}

