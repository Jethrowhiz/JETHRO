import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig, requireEnvValue } from './env.js';
import { getTrustedBookFromStaticCatalogue, type TrustedBook } from './catalogue.js';

if (typeof (globalThis as { window?: unknown }).window !== 'undefined') {
  throw new Error('Supabase service-role client must never be imported in the browser.');
}

export interface OrderRecord {
  id?: string;
  reference: string;
  book_id: string;
  customer_email: string;
  customer_name?: string | null;
  amount_kobo: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'abandoned' | 'refunded';
  paystack_transaction_id?: string | null;
  paid_at?: string | null;
  email_status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped';
  email_attempts: number;
  email_sent_at?: string | null;
  email_error?: string | null;
  download_count: number;
  last_download_at?: string | null;
  ip_hash?: string | null;
  created_at?: string;
}

const BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/;
const PATH_SEGMENT_REGEX = /^[A-Za-z0-9._-]+$/;

function isSafePdfStoragePath(storagePath: unknown): storagePath is string {
  if (typeof storagePath !== 'string') return false;
  const trimmed = storagePath.trim();
  if (!trimmed || trimmed.length > 255) return false;
  if (
    trimmed.startsWith('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('://') ||
    trimmed.includes(':') ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return false;
  }
  if (!trimmed.toLowerCase().endsWith('.pdf')) return false;

  const segments = trimmed.split('/');
  return segments.every(
    (seg) => seg.length > 0 && seg !== '.' && seg !== '..' && PATH_SEGMENT_REGEX.test(seg)
  );
}

let cachedClient: SupabaseClient | null = null;

export function getServiceSupabase(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const config = getServerConfig();
  const url = requireEnvValue(config.supabaseUrl, 'SUPABASE_URL');
  const key = requireEnvValue(config.supabaseServiceRoleKey, 'SUPABASE_SERVICE_ROLE_KEY');

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedClient;
}

export async function enforceRateLimit(
  rateKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number }> {
  // Validate rate-limit arguments before calling RPC; fail closed on invalid inputs
  if (
    typeof rateKey !== 'string' ||
    !rateKey.trim() ||
    !Number.isInteger(maxRequests) ||
    maxRequests < 1 ||
    !Number.isInteger(windowSeconds) ||
    windowSeconds < 1
  ) {
    return { allowed: false, remaining: 0 };
  }

  const config = getServerConfig();
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    return { allowed: false, remaining: 0 };
  }

  try {
    const supabase = getServiceSupabase();
    const { data, error } = await supabase.rpc('check_rate_limit', {
      p_key: rateKey.trim(),
      p_max_requests: maxRequests,
      p_window_seconds: windowSeconds,
    });

    if (
      error ||
      !Array.isArray(data) ||
      data.length === 0 ||
      !data[0] ||
      typeof data[0].allowed !== 'boolean'
    ) {
      return { allowed: false, remaining: 0 };
    }

    const remaining =
      typeof data[0].remaining === 'number' && Number.isFinite(data[0].remaining)
        ? Math.max(0, Math.floor(data[0].remaining))
        : 0;

    return {
      allowed: data[0].allowed,
      remaining,
    };
  } catch {
    // Fail closed if Supabase or RPC is unavailable
    return { allowed: false, remaining: 0 };
  }
}

export async function getTrustedBook(bookId: string): Promise<TrustedBook | null> {
  if (typeof bookId !== 'string') return null;
  const normalizedId = bookId.trim();
  if (!/^[a-z0-9-]{3,80}$/.test(normalizedId)) return null;

  const config = getServerConfig();
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    // Allow static catalogue fallback only in explicit non-production local development
    if (process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production') {
      return getTrustedBookFromStaticCatalogue(normalizedId);
    }
    throw new Error('BOOK_LOOKUP_UNAVAILABLE');
  }

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('books')
    .select('id, title, subtitle, author, price_kobo, currency, storage_path, is_active')
    .eq('id', normalizedId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    // Propagate database failures so handlers return 500/503 instead of masking errors
    throw new Error('BOOK_LOOKUP_FAILED');
  }

  if (!data) {
    return null;
  }

  if (
    data.id !== normalizedId ||
    typeof data.title !== 'string' ||
    !data.title.trim() ||
    typeof data.author !== 'string' ||
    !data.author.trim() ||
    typeof data.price_kobo !== 'number' ||
    !Number.isInteger(data.price_kobo) ||
    data.price_kobo <= 0 ||
    data.currency !== 'NGN' ||
    data.is_active !== true ||
    !isSafePdfStoragePath(data.storage_path)
  ) {
    throw new Error('BOOK_RECORD_INVALID');
  }

  return {
    id: data.id,
    title: data.title.trim(),
    subtitle: typeof data.subtitle === 'string' ? data.subtitle.trim() : '',
    author: data.author.trim(),
    priceKobo: data.price_kobo,
    currency: 'NGN',
    storagePath: data.storage_path.trim(),
    isActive: true,
  };
}

export async function createSignedBookUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string> {
  if (!isSafePdfStoragePath(storagePath)) {
    throw new Error('Invalid storage path');
  }

  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 60 || expiresInSeconds > 900) {
    throw new Error('Invalid signed URL expiry');
  }

  const config = getServerConfig();
  const bucket = config.supabaseStorageBucket;
  if (!bucket || !BUCKET_NAME_REGEX.test(bucket)) {
    throw new Error('Invalid storage bucket configuration');
  }

  const normalizedPath = storagePath.trim();
  const supabase = getServiceSupabase();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(normalizedPath, expiresInSeconds, {
      download: normalizedPath.split('/').pop() || 'ebook.pdf',
    });

  if (error || !data?.signedUrl) {
    throw new Error('Failed to generate signed download URL');
  }

  return data.signedUrl;
}
