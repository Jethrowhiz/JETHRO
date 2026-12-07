-- =============================================================================
-- Migration 003: Atomic Webhook Event Claiming & Stuck Email Recovery Support
-- Safe, additive, transactional, and idempotent. Does not drop or alter existing records.
-- Run in Supabase Dashboard -> SQL Editor after 001 and 002.
-- =============================================================================

BEGIN;

-- Ensure pgcrypto is available and verify pg_catalog.gen_random_uuid() (Supabase PostgreSQL 13+)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
  v_has_builtin_gen_random_uuid BOOLEAN := false;
  v_pgcrypto_schema TEXT;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'pg_catalog'
      AND p.proname = 'gen_random_uuid'
      AND p.pronargs = 0
  ) INTO v_has_builtin_gen_random_uuid;

  IF NOT v_has_builtin_gen_random_uuid THEN
    SELECT n.nspname INTO v_pgcrypto_schema
    FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pgcrypto';

    RAISE EXCEPTION 'pg_catalog.gen_random_uuid() is required (PostgreSQL 13+ / Supabase). pgcrypto schema found: %',
      COALESCE(v_pgcrypto_schema, 'none') USING ERRCODE = '0A000';
  END IF;
END $$;

-- 1. Extend webhook_events to track processing state, lock timestamp, attempts, and claim ownership
ALTER TABLE public.webhook_events
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'processed',
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS claim_token UUID;

-- Allow processed_at to be NULL while an event is in 'processing' or 'failed' state.
-- Keep DEFAULT now() so any legacy insert omitting processed_at continues to work.
ALTER TABLE public.webhook_events
  ALTER COLUMN processed_at DROP NOT NULL;

-- Verify column types, nullability, and actual default expressions (via pg_attrdef + pg_get_expr)
-- for all webhook_events columns (ADD COLUMN IF NOT EXISTS does not validate existing columns).
DO $$
DECLARE
  v_col RECORD;
  v_expected_type TEXT;
  v_expected_notnull BOOLEAN;
  v_expected_default_mode TEXT; -- 'none', 'now', 'processed_text', 'one_int'
  v_actual_type TEXT;
  v_default_expr TEXT;
  v_found_count INTEGER := 0;
BEGIN
  FOR v_col IN
    SELECT
      a.attname,
      a.atttypid,
      a.atttypmod,
      a.attnotnull,
      a.atthasdef,
      pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS default_expr
    FROM pg_catalog.pg_attribute a
    LEFT JOIN pg_catalog.pg_attrdef d
      ON d.adrelid = a.attrelid
     AND d.adnum = a.attnum
    WHERE a.attrelid = 'public.webhook_events'::regclass
      AND a.attnum > 0
      AND NOT a.attisdropped
      AND a.attname IN (
        'event_id',
        'event_type',
        'reference',
        'signature_version',
        'processed_at',
        'status',
        'locked_at',
        'attempts',
        'claim_token'
      )
  LOOP
    v_found_count := v_found_count + 1;
    v_actual_type := pg_catalog.format_type(v_col.atttypid, v_col.atttypmod);
    v_default_expr := pg_catalog.lower(pg_catalog.btrim(COALESCE(v_col.default_expr, '')));

    IF v_col.attname = 'event_id' THEN
      v_expected_type := 'text';
      v_expected_notnull := NULL; -- Verified and enforced below after NULL/blank row check
      v_expected_default_mode := 'none';
    ELSIF v_col.attname = 'event_type' THEN
      v_expected_type := 'text';
      v_expected_notnull := true;
      v_expected_default_mode := 'none';
    ELSIF v_col.attname = 'reference' THEN
      v_expected_type := 'text';
      v_expected_notnull := false;
      v_expected_default_mode := 'none';
    ELSIF v_col.attname = 'signature_version' THEN
      v_expected_type := 'text';
      v_expected_notnull := false;
      v_expected_default_mode := 'none';
    ELSIF v_col.attname = 'processed_at' THEN
      v_expected_type := 'timestamp with time zone';
      v_expected_notnull := false;
      v_expected_default_mode := 'now';
    ELSIF v_col.attname = 'status' THEN
      v_expected_type := 'text';
      v_expected_notnull := true;
      v_expected_default_mode := 'processed_text';
    ELSIF v_col.attname = 'locked_at' THEN
      v_expected_type := 'timestamp with time zone';
      v_expected_notnull := true;
      v_expected_default_mode := 'now';
    ELSIF v_col.attname = 'attempts' THEN
      v_expected_type := 'integer';
      v_expected_notnull := true;
      v_expected_default_mode := 'one_int';
    ELSIF v_col.attname = 'claim_token' THEN
      v_expected_type := 'uuid';
      v_expected_notnull := false;
      v_expected_default_mode := 'none';
    END IF;

    IF v_actual_type IS DISTINCT FROM v_expected_type THEN
      RAISE EXCEPTION 'Column public.webhook_events.% has type "%" (expected "%"). Resolve manually before running Migration 003.',
        v_col.attname, v_actual_type, v_expected_type USING ERRCODE = '42804';
    END IF;

    IF v_expected_notnull IS NOT NULL AND v_col.attnotnull IS DISTINCT FROM v_expected_notnull THEN
      RAISE EXCEPTION 'Column public.webhook_events.% has unexpected NOT NULL=% (expected %). Resolve manually before running Migration 003.',
        v_col.attname, v_col.attnotnull, v_expected_notnull USING ERRCODE = '23514';
    END IF;

    IF v_expected_default_mode = 'none' THEN
      IF v_col.atthasdef THEN
        RAISE EXCEPTION 'Column public.webhook_events.% has an unexpected DEFAULT (%). Resolve manually before running Migration 003.',
          v_col.attname, v_col.default_expr USING ERRCODE = '23514';
      END IF;
    ELSIF v_expected_default_mode = 'now' THEN
      IF NOT v_col.atthasdef OR v_default_expr NOT IN ('now()', 'pg_catalog.now()') THEN
        RAISE EXCEPTION 'Column public.webhook_events.% has unexpected DEFAULT (%) (expected now()). Resolve manually before running Migration 003.',
          v_col.attname, COALESCE(v_col.default_expr, 'NULL') USING ERRCODE = '23514';
      END IF;
    ELSIF v_expected_default_mode = 'processed_text' THEN
      IF NOT v_col.atthasdef OR v_default_expr NOT IN ('''processed''::text', '''processed''') THEN
        RAISE EXCEPTION 'Column public.webhook_events.% has unexpected DEFAULT (%) (expected ''processed''). Resolve manually before running Migration 003.',
          v_col.attname, COALESCE(v_col.default_expr, 'NULL') USING ERRCODE = '23514';
      END IF;
    ELSIF v_expected_default_mode = 'one_int' THEN
      IF NOT v_col.atthasdef OR v_default_expr NOT IN ('1', '(1)', '1::integer') THEN
        RAISE EXCEPTION 'Column public.webhook_events.% has unexpected DEFAULT (%) (expected 1). Resolve manually before running Migration 003.',
          v_col.attname, COALESCE(v_col.default_expr, 'NULL') USING ERRCODE = '23514';
      END IF;
    END IF;
  END LOOP;

  IF v_found_count <> 9 THEN
    RAISE EXCEPTION 'public.webhook_events is missing one or more required columns (expected 9, found %). Ensure Migration 001 ran cleanly.',
      v_found_count USING ERRCODE = '42703';
  END IF;
END $$;

-- Verify existing status values before adding or replacing the CHECK constraint; never silently rewrite rows.
DO $$
DECLARE
  v_has_unexpected_status BOOLEAN := false;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.webhook_events
    WHERE status IS NULL
       OR status NOT IN ('processing', 'processed', 'failed')
  ) INTO v_has_unexpected_status;

  IF v_has_unexpected_status THEN
    RAISE EXCEPTION 'Unexpected status values exist in public.webhook_events. Resolve manually before adding status constraint.' USING ERRCODE = '23514';
  END IF;
END $$;

-- Verify existing status CHECK constraint by definition and convalidated state (never silently drop).
DO $$
DECLARE
  v_con_oid OID;
  v_con_def TEXT;
  v_con_validated BOOLEAN := false;
  v_other_status_con RECORD;
BEGIN
  FOR v_other_status_con IN
    SELECT c.conname, c.convalidated, pg_catalog.pg_get_constraintdef(c.oid, false) AS condef
    FROM pg_catalog.pg_constraint c
    WHERE c.conrelid = 'public.webhook_events'::regclass
      AND c.contype = 'c'
      AND c.conname <> 'webhook_events_status_check'
      AND pg_catalog.pg_get_constraintdef(c.oid, false) ~* '\mstatus\M'
  LOOP
    IF pg_catalog.lower(pg_catalog.regexp_replace(v_other_status_con.condef, '\s+', ' ', 'g')) NOT IN (
      'check ((status = any (array[''processing''::text, ''processed''::text, ''failed''::text])))',
      'check (status = any (array[''processing''::text, ''processed''::text, ''failed''::text]))',
      'check (status in (''processing'', ''processed'', ''failed''))'
    ) THEN
      RAISE EXCEPTION 'Incompatible status check constraint "%" exists on public.webhook_events: %',
        v_other_status_con.conname, v_other_status_con.condef USING ERRCODE = '23514';
    ELSIF NOT v_other_status_con.convalidated THEN
      EXECUTE pg_catalog.format('ALTER TABLE public.webhook_events VALIDATE CONSTRAINT %I', v_other_status_con.conname);
    END IF;
  END LOOP;

  SELECT c.oid, c.convalidated, pg_catalog.pg_get_constraintdef(c.oid, false)
  INTO v_con_oid, v_con_validated, v_con_def
  FROM pg_catalog.pg_constraint c
  WHERE c.conrelid = 'public.webhook_events'::regclass
    AND c.contype = 'c'
    AND c.conname = 'webhook_events_status_check';

  IF v_con_oid IS NULL THEN
    ALTER TABLE public.webhook_events
      ADD CONSTRAINT webhook_events_status_check
      CHECK (status IN ('processing', 'processed', 'failed'));
  ELSIF pg_catalog.lower(pg_catalog.regexp_replace(v_con_def, '\s+', ' ', 'g')) NOT IN (
    'check ((status = any (array[''processing''::text, ''processed''::text, ''failed''::text])))',
    'check (status = any (array[''processing''::text, ''processed''::text, ''failed''::text]))',
    'check (status in (''processing'', ''processed'', ''failed''))'
  ) THEN
    RAISE EXCEPTION 'Existing constraint "webhook_events_status_check" on public.webhook_events has an unexpected definition: %. Resolve manually before re-running migration.',
      v_con_def USING ERRCODE = '23514';
  ELSIF NOT v_con_validated THEN
    ALTER TABLE public.webhook_events
      VALIDATE CONSTRAINT webhook_events_status_check;
  END IF;
END $$;

-- Verify existing attempts values (>= 1) and enforce/validate webhook_events_attempts_check.
DO $$
DECLARE
  v_has_invalid_attempts BOOLEAN := false;
  v_con_oid OID;
  v_con_def TEXT;
  v_con_validated BOOLEAN := false;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.webhook_events
    WHERE attempts IS NULL
       OR attempts < 1
  ) INTO v_has_invalid_attempts;

  IF v_has_invalid_attempts THEN
    RAISE EXCEPTION 'Invalid attempts values (< 1 or NULL) exist in public.webhook_events. Resolve manually before adding attempts constraint.' USING ERRCODE = '23514';
  END IF;

  SELECT c.oid, c.convalidated, pg_catalog.pg_get_constraintdef(c.oid, false)
  INTO v_con_oid, v_con_validated, v_con_def
  FROM pg_catalog.pg_constraint c
  WHERE c.conrelid = 'public.webhook_events'::regclass
    AND c.contype = 'c'
    AND c.conname = 'webhook_events_attempts_check';

  IF v_con_oid IS NULL THEN
    ALTER TABLE public.webhook_events
      ADD CONSTRAINT webhook_events_attempts_check
      CHECK (attempts >= 1);
  ELSIF pg_catalog.lower(pg_catalog.regexp_replace(v_con_def, '\s+', ' ', 'g')) NOT IN (
    'check ((attempts >= 1))',
    'check (attempts >= 1)'
  ) THEN
    RAISE EXCEPTION 'Existing constraint "webhook_events_attempts_check" on public.webhook_events has an unexpected definition: %. Resolve manually before re-running migration.',
      v_con_def USING ERRCODE = '23514';
  ELSIF NOT v_con_validated THEN
    ALTER TABLE public.webhook_events
      VALIDATE CONSTRAINT webhook_events_attempts_check;
  END IF;
END $$;

-- Verify event_id has no NULL/blank rows and is NOT NULL, then ensure a valid, non-partial,
-- non-expression, non-deferrable, single-column unique/PK index with matching collation & text_ops
-- exists for ON CONFLICT (event_id).
DO $$
DECLARE
  v_has_null_or_blank BOOLEAN := false;
  v_is_not_null BOOLEAN := false;
  v_has_unique BOOLEAN := false;
  v_dup_count INTEGER := 0;
  v_existing_key_oid OID;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.webhook_events
    WHERE event_id IS NULL
       OR pg_catalog.btrim(event_id) = ''
  ) INTO v_has_null_or_blank;

  IF v_has_null_or_blank THEN
    RAISE EXCEPTION 'NULL or blank event_id rows exist in public.webhook_events. Resolve manually before enforcing uniqueness.' USING ERRCODE = '23502';
  END IF;

  SELECT a.attnotnull INTO v_is_not_null
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.webhook_events'::regclass
    AND a.attname = 'event_id'
    AND NOT a.attisdropped;

  IF v_is_not_null IS DISTINCT FROM true THEN
    ALTER TABLE public.webhook_events
      ALTER COLUMN event_id SET NOT NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_attribute a
      ON a.attrelid = i.indrelid
     AND a.attnum = i.indkey[0]
    JOIN pg_catalog.pg_opclass oc
      ON oc.oid = i.indclass[0]
    JOIN pg_catalog.pg_namespace ocn
      ON ocn.oid = oc.opcnamespace
    WHERE i.indrelid = 'public.webhook_events'::regclass
      AND (i.indisprimary OR i.indisunique)
      AND i.indisvalid
      AND i.indisready
      AND i.indimmediate
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
      AND i.indnatts = 1
      AND i.indnkeyatts = 1
      AND NOT a.attisdropped
      AND a.attname = 'event_id'
      AND ocn.nspname = 'pg_catalog'
      AND oc.opcname = 'text_ops'
      AND i.indcollation[0] = a.attcollation
  ) INTO v_has_unique;

  IF NOT v_has_unique THEN
    SELECT COUNT(*) INTO v_dup_count
    FROM (
      SELECT event_id
      FROM public.webhook_events
      GROUP BY event_id
      HAVING COUNT(*) > 1
    ) dups;

    IF v_dup_count > 0 THEN
      RAISE EXCEPTION '% duplicate event_id group(s) exist in public.webhook_events. Resolve manually before adding unique constraint.',
        v_dup_count USING ERRCODE = '23505';
    END IF;

    SELECT c.oid INTO v_existing_key_oid
    FROM pg_catalog.pg_constraint c
    WHERE c.conrelid = 'public.webhook_events'::regclass
      AND c.conname = 'webhook_events_event_id_key';

    IF v_existing_key_oid IS NOT NULL THEN
      RAISE EXCEPTION 'Constraint "webhook_events_event_id_key" already exists on public.webhook_events but is not a valid ON CONFLICT (event_id) arbiter. Resolve manually.' USING ERRCODE = '42P07';
    END IF;

    ALTER TABLE public.webhook_events
      ADD CONSTRAINT webhook_events_event_id_key UNIQUE (event_id);
  END IF;
END $$;

-- 2. Inspect ALL existing overloads, parameter names (proargnames), argument modes (proargmodes),
-- return types & dependencies before replacing claim_webhook_event. PostgreSQL cannot change a function's
-- return type or input parameter names via CREATE OR REPLACE FUNCTION, so drop with RESTRICT only when
-- an incompatible 5-arg signature exists and no dependent objects reference it. Reject any unexpected overloads.
DO $$
DECLARE
  v_proc RECORD;
  v_has_deps BOOLEAN := false;
BEGIN
  FOR v_proc IN
    SELECT
      p.oid,
      p.prokind,
      p.proargnames,
      p.proargmodes,
      pg_catalog.oidvectortypes(p.proargtypes) AS arg_types,
      pg_catalog.pg_get_function_result(p.oid) AS result_type
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'claim_webhook_event'
  LOOP
    IF v_proc.prokind IS DISTINCT FROM 'f' THEN
      RAISE EXCEPTION 'Unexpected routine kind "%" for public.claim_webhook_event (oid %). Expected ordinary function (prokind = f).',
        v_proc.prokind, v_proc.oid USING ERRCODE = '42809';
    END IF;
    IF v_proc.arg_types IS DISTINCT FROM 'text, text, text, text, integer' THEN
      RAISE EXCEPTION 'Unexpected overload of public.claim_webhook_event(%) exists (oid %). Resolve manually to prevent PostgREST RPC ambiguity.',
        v_proc.arg_types, v_proc.oid USING ERRCODE = '42723';
    END IF;

    IF pg_catalog.lower(pg_catalog.regexp_replace(v_proc.result_type, '\s+', ' ', 'g'))
        IS DISTINCT FROM 'table(claim_status text, claim_token uuid)'
      OR v_proc.proargmodes IS DISTINCT FROM ARRAY['i', 'i', 'i', 'i', 'i', 't', 't']::"char"[]
      OR v_proc.proargnames IS DISTINCT FROM ARRAY[
        'p_event_id',
        'p_event_type',
        'p_reference',
        'p_signature_version',
        'p_stale_seconds',
        'claim_status',
        'claim_token'
      ]::TEXT[]
    THEN
      SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_depend d
        WHERE d.refclassid = 'pg_catalog.pg_proc'::regclass
          AND d.refobjid = v_proc.oid
          AND d.deptype IN ('n', 'a', 'i')
          AND NOT (d.classid = 'pg_catalog.pg_proc'::regclass AND d.objid = v_proc.oid)
      ) INTO v_has_deps;

      IF v_has_deps THEN
        RAISE EXCEPTION 'Cannot replace public.claim_webhook_event because dependent database objects exist.' USING ERRCODE = '2BP01';
      END IF;

      DROP FUNCTION public.claim_webhook_event(TEXT, TEXT, TEXT, TEXT, INTEGER) RESTRICT;
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.claim_webhook_event(
  p_event_id TEXT,
  p_event_type TEXT,
  p_reference TEXT DEFAULT NULL,
  p_signature_version TEXT DEFAULT NULL,
  p_stale_seconds INTEGER DEFAULT 300
)
RETURNS TABLE(claim_status TEXT, claim_token UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_new_token UUID := pg_catalog.gen_random_uuid();
  v_claimed_token UUID;
  v_existing_status TEXT;
  v_clean_event_id TEXT;
  v_clean_event_type TEXT;
  v_clean_ref TEXT;
  v_clean_sig_version TEXT;
BEGIN
  v_clean_event_id := pg_catalog.btrim(COALESCE(p_event_id, ''));
  IF v_clean_event_id = '' OR pg_catalog.char_length(v_clean_event_id) > 255 THEN
    RAISE EXCEPTION 'p_event_id must be a non-empty string (<= 255 chars)' USING ERRCODE = '22023';
  END IF;

  v_clean_event_type := pg_catalog.btrim(COALESCE(p_event_type, ''));
  IF v_clean_event_type = '' OR pg_catalog.char_length(v_clean_event_type) > 100 THEN
    RAISE EXCEPTION 'p_event_type must be a non-empty string (<= 100 chars)' USING ERRCODE = '22023';
  END IF;

  v_clean_ref := NULLIF(pg_catalog.btrim(COALESCE(p_reference, '')), '');
  IF v_clean_ref IS NOT NULL AND pg_catalog.char_length(v_clean_ref) > 120 THEN
    RAISE EXCEPTION 'p_reference exceeds maximum length (120 chars)' USING ERRCODE = '22023';
  END IF;

  v_clean_sig_version := NULLIF(pg_catalog.btrim(COALESCE(p_signature_version, '')), '');
  IF v_clean_sig_version IS NOT NULL AND (
    pg_catalog.char_length(v_clean_sig_version) > 64
    OR v_clean_sig_version !~ '^(paystack-signature:(primary|rotated_[0-9]+)|x-paystack-signature:legacy)$'
  ) THEN
    RAISE EXCEPTION 'p_signature_version is invalid or exceeds maximum length (64 chars)' USING ERRCODE = '22023';
  END IF;

  IF p_stale_seconds IS NULL OR p_stale_seconds < 30 OR p_stale_seconds > 3600 THEN
    RAISE EXCEPTION 'p_stale_seconds must be between 30 and 3600' USING ERRCODE = '22023';
  END IF;

  -- Try inserting a new processing claim (processed_at = NULL, fresh claim_token),
  -- or reclaim only if the previous attempt failed or its processing lock is stale.
  INSERT INTO public.webhook_events (
    event_id,
    event_type,
    reference,
    signature_version,
    status,
    locked_at,
    attempts,
    processed_at,
    claim_token
  )
  VALUES (
    v_clean_event_id,
    v_clean_event_type,
    v_clean_ref,
    v_clean_sig_version,
    'processing',
    v_now,
    1,
    NULL,
    v_new_token
  )
  ON CONFLICT (event_id) DO UPDATE SET
    status = 'processing',
    locked_at = v_now,
    processed_at = NULL,
    claim_token = v_new_token,
    attempts = COALESCE(public.webhook_events.attempts, 0) + 1,
    reference = COALESCE(EXCLUDED.reference, public.webhook_events.reference),
    signature_version = COALESCE(EXCLUDED.signature_version, public.webhook_events.signature_version)
  WHERE public.webhook_events.status = 'failed'
     OR (
       public.webhook_events.status = 'processing'
       AND public.webhook_events.locked_at + pg_catalog.make_interval(secs => p_stale_seconds) <= v_now
     )
  RETURNING public.webhook_events.claim_token INTO v_claimed_token;

  IF v_claimed_token IS NOT NULL THEN
    RETURN QUERY SELECT 'claimed'::TEXT, v_claimed_token;
    RETURN;
  END IF;

  SELECT we.status INTO v_existing_status
  FROM public.webhook_events we
  WHERE we.event_id = v_clean_event_id;

  IF v_existing_status = 'processed' THEN
    RETURN QUERY SELECT 'already_processed'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  RETURN QUERY SELECT 'in_progress'::TEXT, NULL::UUID;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_webhook_event(TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;

-- 3. Atomic completion and failure transition RPCs (require current 'processing' state AND matching claim_token).
-- Drop legacy 1-argument (TEXT) overloads only if present (after checking dependencies), because
-- PostgreSQL treats (TEXT) and (TEXT, UUID) as separate overloads and leaving (TEXT) would bypass claim_token.
-- Also check any existing 2-argument (TEXT, UUID) overload for incompatible parameter names or return type.
DO $$
DECLARE
  v_proc RECORD;
  v_has_deps BOOLEAN := false;
BEGIN
  FOR v_proc IN
    SELECT
      p.oid,
      p.proname,
      p.prokind,
      p.proargnames,
      p.proargmodes,
      pg_catalog.oidvectortypes(p.proargtypes) AS arg_types,
      pg_catalog.pg_get_function_result(p.oid) AS result_type
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('complete_webhook_event', 'fail_webhook_event')
  LOOP
    IF v_proc.prokind IS DISTINCT FROM 'f' THEN
      RAISE EXCEPTION 'Unexpected routine kind "%" for public.% (oid %). Expected ordinary function (prokind = f).',
        v_proc.prokind, v_proc.proname, v_proc.oid USING ERRCODE = '42809';
    END IF;
    IF v_proc.arg_types NOT IN ('text', 'text, uuid') THEN
      RAISE EXCEPTION 'Unexpected overload of public.%(%) exists (oid %). Resolve manually to prevent PostgREST RPC ambiguity or claim-token bypass.',
        v_proc.proname, v_proc.arg_types, v_proc.oid USING ERRCODE = '42723';
    END IF;
    IF v_proc.arg_types = 'text'
       OR pg_catalog.lower(pg_catalog.regexp_replace(v_proc.result_type, '\s+', ' ', 'g')) IS DISTINCT FROM 'boolean'
       OR (v_proc.proargmodes IS NOT NULL AND v_proc.proargmodes IS DISTINCT FROM ARRAY['i', 'i']::"char"[])
       OR v_proc.proargnames IS DISTINCT FROM ARRAY['p_event_id', 'p_claim_token']::TEXT[] THEN
      SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_depend d
        WHERE d.refclassid = 'pg_catalog.pg_proc'::regclass
          AND d.refobjid = v_proc.oid
          AND d.deptype IN ('n', 'a', 'i')
          AND NOT (d.classid = 'pg_catalog.pg_proc'::regclass AND d.objid = v_proc.oid)
      ) INTO v_has_deps;

      IF v_has_deps THEN
        RAISE EXCEPTION 'Cannot drop/replace webhook RPC "%" (oid %) because dependent objects exist.', v_proc.proname, v_proc.oid USING ERRCODE = '2BP01';
      END IF;

      IF v_proc.arg_types = 'text' THEN
        EXECUTE pg_catalog.format('DROP FUNCTION public.%I(TEXT) RESTRICT', v_proc.proname);
      ELSE
        EXECUTE pg_catalog.format('DROP FUNCTION public.%I(TEXT, UUID) RESTRICT', v_proc.proname);
      END IF;
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.complete_webhook_event(
  p_event_id TEXT,
  p_claim_token UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_updated INTEGER := 0;
  v_clean_event_id TEXT;
BEGIN
  v_clean_event_id := pg_catalog.btrim(COALESCE(p_event_id, ''));
  IF v_clean_event_id = '' OR pg_catalog.char_length(v_clean_event_id) > 255 THEN
    RAISE EXCEPTION 'p_event_id must be a non-empty string (<= 255 chars)' USING ERRCODE = '22023';
  END IF;

  IF p_claim_token IS NULL THEN
    RAISE EXCEPTION 'p_claim_token must not be null' USING ERRCODE = '22023';
  END IF;

  UPDATE public.webhook_events
  SET status = 'processed',
      processed_at = pg_catalog.now(),
      claim_token = NULL
  WHERE event_id = v_clean_event_id
    AND status = 'processing'
    AND claim_token = p_claim_token;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_webhook_event(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_webhook_event(TEXT, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.fail_webhook_event(
  p_event_id TEXT,
  p_claim_token UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_updated INTEGER := 0;
  v_clean_event_id TEXT;
BEGIN
  v_clean_event_id := pg_catalog.btrim(COALESCE(p_event_id, ''));
  IF v_clean_event_id = '' OR pg_catalog.char_length(v_clean_event_id) > 255 THEN
    RAISE EXCEPTION 'p_event_id must be a non-empty string (<= 255 chars)' USING ERRCODE = '22023';
  END IF;

  IF p_claim_token IS NULL THEN
    RAISE EXCEPTION 'p_claim_token must not be null' USING ERRCODE = '22023';
  END IF;

  UPDATE public.webhook_events
  SET status = 'failed',
      processed_at = NULL,
      claim_token = NULL
  WHERE event_id = v_clean_event_id
    AND status = 'processing'
    AND claim_token = p_claim_token;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.fail_webhook_event(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_webhook_event(TEXT, UUID) TO service_role;

COMMIT;
