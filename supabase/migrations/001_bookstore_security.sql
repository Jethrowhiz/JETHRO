-- =============================================================================
-- Bookstore & Paystack Security Hardening Migration
-- Run this in Supabase SQL Editor (Dashboard -> SQL Editor)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Trusted Server-Side Book Catalogue
CREATE TABLE IF NOT EXISTS public.books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL,
  price_kobo INTEGER NOT NULL CHECK (price_kobo > 0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  storage_path TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed "The Human Dimension" with trusted server price (3000 NGN = 300000 kobo)
INSERT INTO public.books (id, title, subtitle, author, price_kobo, currency, storage_path, is_active)
VALUES (
  'the-human-dimension',
  'The Human Dimension',
  'An Exploration of the Mind, Power, and the Human Condition',
  'Jethro Samson',
  300000,
  'NGN',
  'the-human-dimension.pdf',
  true
)
ON CONFLICT (id) DO UPDATE SET
  price_kobo = EXCLUDED.price_kobo,
  currency = EXCLUDED.currency,
  storage_path = EXCLUDED.storage_path,
  updated_at = now();

-- 2. Orders Table (Strict constraints, unique payment reference)
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  book_id TEXT NOT NULL REFERENCES public.books(id) ON DELETE RESTRICT,
  customer_email TEXT NOT NULL,
  customer_name TEXT,
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'abandoned', 'refunded')),
  paystack_transaction_id TEXT,
  paid_at TIMESTAMPTZ,
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  email_attempts INTEGER NOT NULL DEFAULT 0 CHECK (email_attempts >= 0),
  email_sent_at TIMESTAMPTZ,
  email_error TEXT,
  download_count INTEGER NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  last_download_at TIMESTAMPTZ,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_reference ON public.orders(reference);
CREATE INDEX IF NOT EXISTS idx_orders_email_book ON public.orders(customer_email, book_id, status);

-- 3. Webhook Idempotency Table
CREATE TABLE IF NOT EXISTS public.webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  reference TEXT,
  signature_version TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Security Audit Logs (No secrets or raw payment credentials stored)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warn', 'high', 'critical')),
  ip_hash TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Distributed Rate Limiting Table & Atomic Check Function
CREATE TABLE IF NOT EXISTS public.rate_limits (
  rate_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_window_start TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  IF p_key IS NULL OR BTRIM(p_key) = '' THEN
    RAISE EXCEPTION 'p_key must be a non-empty string' USING ERRCODE = '22023';
  END IF;

  IF p_max_requests IS NULL OR p_max_requests < 1 THEN
    RAISE EXCEPTION 'p_max_requests must be >= 1' USING ERRCODE = '22023';
  END IF;

  IF p_window_seconds IS NULL OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'p_window_seconds must be >= 1' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.rate_limits (rate_key, request_count, window_start)
  VALUES (p_key, 1, v_now)
  ON CONFLICT (rate_key) DO UPDATE SET
    request_count = CASE
      WHEN public.rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
        THEN 1
      ELSE public.rate_limits.request_count + 1
    END,
    window_start = CASE
      WHEN public.rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
        THEN v_now
      ELSE public.rate_limits.window_start
    END
  RETURNING public.rate_limits.request_count, public.rate_limits.window_start
  INTO v_count, v_window_start;

  RETURN QUERY SELECT
    (v_count <= p_max_requests),
    GREATEST(0, p_max_requests - v_count),
    v_window_start + make_interval(secs => p_window_seconds);
END;
$$;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) - Deny all anonymous/client writes and reads
-- Only Vercel backend functions using SUPABASE_SERVICE_ROLE_KEY can access.
-- =============================================================================

ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Revoke all default privileges from PUBLIC, anon & authenticated roles
REVOKE ALL ON public.books FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.orders FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.security_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.rate_limits FROM PUBLIC, anon, authenticated;

-- Explicitly grant table privileges exclusively to service_role
GRANT ALL ON public.books TO service_role;
GRANT ALL ON public.orders TO service_role;
GRANT ALL ON public.webhook_events TO service_role;
GRANT ALL ON public.security_audit_logs TO service_role;
GRANT ALL ON public.rate_limits TO service_role;

-- Tighten check_rate_limit function permissions exclusively to service_role
REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- Optional: Public read-only view for catalogue (excludes private storage_path)
CREATE OR REPLACE VIEW public.public_books AS
SELECT id, title, subtitle, author, price_kobo, currency, is_active
FROM public.books
WHERE is_active = true;

GRANT SELECT ON public.public_books TO anon, authenticated;

-- =============================================================================
-- PRIVATE SUPABASE STORAGE BUCKET FOR E-BOOK PDFs
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ebooks',
  'ebooks',
  false, -- Strictly private: never expose permanent public URLs
  52428800, -- 50 MB max
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  allowed_mime_types = ARRAY['application/pdf'];

-- Remove any previously created misleading policy on storage.objects.
-- With public = false and no anon/authenticated policies on the 'ebooks' bucket,
-- Supabase Storage denies all unauthenticated/client reads, uploads, updates,
-- and deletes by default. Only service_role (backend) can generate signed URLs.
DROP POLICY IF EXISTS "Deny public access to ebooks bucket" ON storage.objects;

-- Safe verification check: inspect pg_policies on storage.objects for any policy
-- targeting public/anon/authenticated that references 'ebooks' or lacks a bucket_id
-- filter (without touching policies belonging to other storage buckets).
DO $$
DECLARE
  v_pol RECORD;
BEGIN
  FOR v_pol IN
    SELECT policyname, cmd, roles, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND (
        'public' = ANY(roles)
        OR 'anon' = ANY(roles)
        OR 'authenticated' = ANY(roles)
      )
      AND (
        COALESCE(qual, '') ILIKE '%ebooks%'
        OR COALESCE(with_check, '') ILIKE '%ebooks%'
        OR (
          COALESCE(qual, '') NOT ILIKE '%bucket_id%'
          AND COALESCE(with_check, '') NOT ILIKE '%bucket_id%'
        )
      )
  LOOP
    RAISE WARNING 'Review storage.objects policy "%" (cmd: %, roles: %) — may grant anon/authenticated access to private ebooks bucket.',
      v_pol.policyname, v_pol.cmd, v_pol.roles;
  END LOOP;
END $$;
