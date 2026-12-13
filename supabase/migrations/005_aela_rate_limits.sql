-- =============================================================================
-- Migration 005: Standalone Aela AI Assistant Rate Limiting
-- Completely isolated from bookstore, order, webhook, and payment objects.
-- Safe, additive, transactional, and idempotent. Does not touch 001-004 objects.
-- =============================================================================

BEGIN;

-- 1. Dedicated table strictly for Aela AI chat rate-limit windows
CREATE TABLE IF NOT EXISTS public.aela_rate_limits (
  rate_key TEXT PRIMARY KEY CHECK (
    pg_catalog.char_length(rate_key) BETWEEN 6 AND 128
    AND rate_key LIKE 'aela\_%' ESCAPE '\'
  ),
  request_count INTEGER NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  window_start TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 2. Dedicated atomic rate-limit check RPC exclusively for Aela rate_key records
CREATE OR REPLACE FUNCTION public.check_aela_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_clean_key TEXT;
  v_window_start TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  v_clean_key := pg_catalog.btrim(COALESCE(p_key, ''));

  IF v_clean_key = ''
     OR pg_catalog.char_length(v_clean_key) < 6
     OR pg_catalog.char_length(v_clean_key) > 128
     OR v_clean_key NOT LIKE 'aela\_%' ESCAPE '\' THEN
    RAISE EXCEPTION 'p_key must be an Aela-scoped key starting with "aela_"' USING ERRCODE = '22023';
  END IF;

  IF p_max_requests IS NULL OR p_max_requests < 1 OR p_max_requests > 10000 THEN
    RAISE EXCEPTION 'p_max_requests must be between 1 and 10000' USING ERRCODE = '22023';
  END IF;

  IF p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'p_window_seconds must be between 1 and 86400' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.aela_rate_limits (rate_key, request_count, window_start)
  VALUES (v_clean_key, 1, v_now)
  ON CONFLICT (rate_key) DO UPDATE SET
    request_count = CASE
      WHEN public.aela_rate_limits.window_start + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
        THEN 1
      ELSE public.aela_rate_limits.request_count + 1
    END,
    window_start = CASE
      WHEN public.aela_rate_limits.window_start + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
        THEN v_now
      ELSE public.aela_rate_limits.window_start
    END
  RETURNING public.aela_rate_limits.request_count, public.aela_rate_limits.window_start
  INTO v_count, v_window_start;

  RETURN QUERY SELECT
    (v_count <= p_max_requests),
    pg_catalog.GREATEST(0, p_max_requests - v_count),
    v_window_start + pg_catalog.make_interval(secs => p_window_seconds);
END;
$$;

-- 3. Lock down table and RPC exclusively to backend service_role
ALTER TABLE public.aela_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.aela_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.aela_rate_limits TO service_role;

REVOKE ALL ON FUNCTION public.check_aela_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_aela_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

COMMIT;

