export interface TrustedBook {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  priceKobo: number;
  currency: 'NGN';
  storagePath: string;
  isActive: boolean;
}

// Trusted server-side catalogue (fallback/authoritative definition).
// Prices, currencies, and private storage paths are NEVER accepted from the frontend.
export const TRUSTED_BOOK_CATALOGUE: Record<string, TrustedBook> = {
  'the-human-dimension': {
    id: 'the-human-dimension',
    title: 'The Human Dimension',
    subtitle: 'An Exploration of the Mind, Power, and the Human Condition',
    author: 'Jethro Samson',
    priceKobo: 300000, // ₦3,000.00 in kobo
    currency: 'NGN',
    storagePath: 'the-human-dimension.pdf',
    isActive: true,
  },
};

export function getTrustedBookFromStaticCatalogue(bookId: string): TrustedBook | null {
  if (typeof bookId !== 'string') return null;
  const trimmed = bookId.trim();
  if (!/^[a-z0-9-]{3,80}$/.test(trimmed)) return null;
  const book = TRUSTED_BOOK_CATALOGUE[trimmed];
  return book && book.isActive ? book : null;
}

