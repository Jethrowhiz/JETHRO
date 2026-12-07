-- =============================================================================
-- Migration 004: Additive Reconciliation for Executed Migrations 001 & 002
-- Safe, additive, transactional, and idempotent. Does not mutate or delete orders.
-- Run in Supabase Dashboard -> SQL Editor after 001, 002, and 003.
-- =============================================================================

BEGIN;

-- 1. Enforce consistent whitespace-trimmed uniqueness on public.orders.paystack_transaction_id
DO $$
DECLARE
  v_dup_count INTEGER := 0;
  v_has_untrimmed BOOLEAN := false;
  v_tx_attnum SMALLINT;
  v_tx_collation OID;
  v_idx RECORD;
  v_expr_norm TEXT;
  v_pred_norm TEXT;
BEGIN
  SELECT a.attnum, a.attcollation
  INTO v_tx_attnum, v_tx_collation
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.orders'::regclass
    AND a.attname = 'paystack_transaction_id'
    AND NOT a.attisdropped;

  IF v_tx_attnum IS NULL THEN
    RAISE EXCEPTION 'Column public.orders.paystack_transaction_id not found. Ensure Migration 001 ran cleanly.' USING ERRCODE = '42703';
  END IF;

  -- Fail clearly if any non-empty rows have leading/trailing whitespace or whitespace-only values
  SELECT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE paystack_transaction_id IS NOT NULL
      AND paystack_transaction_id <> ''
      AND (
        pg_catalog.btrim(paystack_transaction_id) = ''
        OR paystack_transaction_id <> pg_catalog.btrim(paystack_transaction_id)
      )
  ) INTO v_has_untrimmed;

  IF v_has_untrimmed THEN
    RAISE EXCEPTION 'Untrimmed or whitespace-only paystack_transaction_id values exist in public.orders. Reconcile manually before enforcing trimmed uniqueness.' USING ERRCODE = '23514';
  END IF;

  -- Check for duplicate trimmed non-empty Paystack transaction IDs; never silently continue without uniqueness
  SELECT COUNT(*) INTO v_dup_count
  FROM (
    SELECT pg_catalog.btrim(paystack_transaction_id)
    FROM public.orders
    WHERE paystack_transaction_id IS NOT NULL
      AND pg_catalog.btrim(paystack_transaction_id) <> ''
    GROUP BY pg_catalog.btrim(paystack_transaction_id)
    HAVING COUNT(*) > 1
  ) dups;

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION '% duplicate trimmed paystack_transaction_id group(s) exist in public.orders. Resolve duplicates manually before creating unique index.',
      v_dup_count USING ERRCODE = '23505';
  END IF;

  -- Inspect any existing relation/index named idx_orders_unique_paystack_tx structurally via PostgreSQL catalogs
  SELECT
    c.oid AS rel_oid,
    c.relkind,
    am.amname AS access_method,
    i.indexrelid,
    i.indrelid,
    i.indisunique,
    i.indisvalid,
    i.indisready,
    i.indimmediate,
    i.indnatts,
    i.indnkeyatts,
    i.indkey[0] AS indkey0,
    i.indcollation[0] AS indcollation0,
    ocn.nspname AS opclass_schema,
    oc.opcname AS opclass_name,
    pg_catalog.pg_get_expr(i.indexprs, i.indrelid, false) AS index_expr,
    pg_catalog.pg_get_expr(i.indpred, i.indrelid, false) AS index_pred,
    pg_catalog.pg_get_indexdef(i.indexrelid) AS indexdef
  INTO v_idx
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_am am ON am.oid = c.relam
  LEFT JOIN pg_catalog.pg_index i ON i.indexrelid = c.oid
  LEFT JOIN pg_catalog.pg_opclass oc ON oc.oid = i.indclass[0]
  LEFT JOIN pg_catalog.pg_namespace ocn ON ocn.oid = oc.opcnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'idx_orders_unique_paystack_tx';

  IF v_idx.rel_oid IS NOT NULL THEN
    IF v_idx.relkind IS DISTINCT FROM 'i'
       OR v_idx.indexrelid IS NULL
       OR v_idx.indrelid IS DISTINCT FROM 'public.orders'::regclass THEN
      RAISE EXCEPTION 'Object public.idx_orders_unique_paystack_tx is not an index on public.orders. Resolve manually.' USING ERRCODE = '42P07';
    END IF;

    IF v_idx.access_method IS DISTINCT FROM 'btree' THEN
      RAISE EXCEPTION 'Existing index public.idx_orders_unique_paystack_tx uses unsupported access method "%" (expected "btree"). Resolve manually.',
        COALESCE(v_idx.access_method, 'unknown') USING ERRCODE = '42P07';
    END IF;

    v_expr_norm := pg_catalog.lower(pg_catalog.regexp_replace(COALESCE(v_idx.index_expr, ''), '\s+', ' ', 'g'));
    v_pred_norm := pg_catalog.lower(pg_catalog.regexp_replace(COALESCE(v_idx.index_pred, ''), '\s+', ' ', 'g'));

    IF v_idx.indisunique
       AND v_idx.indisvalid
       AND v_idx.indisready
       AND v_idx.indimmediate
       AND v_idx.indnatts = 1
       AND v_idx.indnkeyatts = 1
       AND v_idx.indkey0 = 0
       AND v_idx.access_method = 'btree'
       AND v_idx.opclass_schema = 'pg_catalog'
       AND v_idx.opclass_name = 'text_ops'
       AND v_idx.indcollation0 = v_tx_collation
       AND v_expr_norm = 'btrim(paystack_transaction_id)'
       AND v_pred_norm IN (
         '((paystack_transaction_id is not null) and (btrim(paystack_transaction_id) <> ''''::text))',
         '(paystack_transaction_id is not null) and (btrim(paystack_transaction_id) <> ''''::text)'
       ) THEN
      -- Already has the canonical trimmed unique index
      NULL;
    ELSIF v_idx.indisunique
       AND v_idx.indisvalid
       AND v_idx.indisready
       AND v_idx.indimmediate
       AND v_idx.indnatts = 1
       AND v_idx.indnkeyatts = 1
       AND v_idx.indkey0 = v_tx_attnum
       AND v_idx.index_expr IS NULL
       AND v_idx.access_method = 'btree'
       AND v_idx.opclass_schema = 'pg_catalog'
       AND v_idx.opclass_name = 'text_ops'
       AND v_idx.indcollation0 = v_tx_collation
       AND v_pred_norm IN (
         '((paystack_transaction_id is not null) and (paystack_transaction_id <> ''''::text))',
         '(paystack_transaction_id is not null) and (paystack_transaction_id <> ''''::text)'
       ) THEN
      -- Upgrade Migration 002's untrimmed unique index to the canonical trimmed definition
      DROP INDEX public.idx_orders_unique_paystack_tx;
      CREATE UNIQUE INDEX idx_orders_unique_paystack_tx
        ON public.orders (pg_catalog.btrim(paystack_transaction_id))
        WHERE paystack_transaction_id IS NOT NULL AND pg_catalog.btrim(paystack_transaction_id) <> '';
    ELSE
      RAISE EXCEPTION 'Existing index public.idx_orders_unique_paystack_tx has an unexpected structural definition: %. Resolve manually.',
        COALESCE(v_idx.indexdef, 'unknown') USING ERRCODE = '42P07';
    END IF;
  ELSE
    CREATE UNIQUE INDEX idx_orders_unique_paystack_tx
      ON public.orders (pg_catalog.btrim(paystack_transaction_id))
      WHERE paystack_transaction_id IS NOT NULL AND pg_catalog.btrim(paystack_transaction_id) <> '';
  END IF;
END $$;

-- 2. Verify public.orders.email_status values and CHECK constraint definition + convalidated state
DO $$
DECLARE
  v_has_unexpected_email_status BOOLEAN := false;
  v_con_oid OID;
  v_con_validated BOOLEAN := false;
  v_con_def TEXT;
  v_other_con RECORD;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE email_status IS NULL
       OR email_status NOT IN ('pending', 'sending', 'sent', 'failed', 'skipped')
  ) INTO v_has_unexpected_email_status;

  IF v_has_unexpected_email_status THEN
    RAISE EXCEPTION 'Unexpected email_status values exist in public.orders. Resolve manually.' USING ERRCODE = '23514';
  END IF;

  FOR v_other_con IN
    SELECT c.conname, c.convalidated, pg_catalog.pg_get_constraintdef(c.oid, false) AS condef
    FROM pg_catalog.pg_constraint c
    WHERE c.conrelid = 'public.orders'::regclass
      AND c.contype = 'c'
      AND c.conname <> 'orders_email_status_check'
      AND pg_catalog.pg_get_constraintdef(c.oid, false) ~* '\memail_status\M'
  LOOP
    IF pg_catalog.lower(pg_catalog.regexp_replace(v_other_con.condef, '\s+', ' ', 'g')) NOT IN (
      'check ((email_status = any (array[''pending''::text, ''sending''::text, ''sent''::text, ''failed''::text, ''skipped''::text])))',
      'check (email_status = any (array[''pending''::text, ''sending''::text, ''sent''::text, ''failed''::text, ''skipped''::text]))',
      'check (email_status in (''pending'', ''sending'', ''sent'', ''failed'', ''skipped''))'
    ) THEN
      RAISE EXCEPTION 'Incompatible email_status check constraint "%" exists on public.orders: %',
        v_other_con.conname, v_other_con.condef USING ERRCODE = '23514';
    ELSIF NOT v_other_con.convalidated THEN
      EXECUTE pg_catalog.format('ALTER TABLE public.orders VALIDATE CONSTRAINT %I', v_other_con.conname);
    END IF;
  END LOOP;

  SELECT c.oid, c.convalidated, pg_catalog.pg_get_constraintdef(c.oid, false)
  INTO v_con_oid, v_con_validated, v_con_def
  FROM pg_catalog.pg_constraint c
  WHERE c.conrelid = 'public.orders'::regclass
    AND c.contype = 'c'
    AND c.conname = 'orders_email_status_check';

  IF v_con_oid IS NULL THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_email_status_check
      CHECK (email_status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));
  ELSIF pg_catalog.lower(pg_catalog.regexp_replace(v_con_def, '\s+', ' ', 'g')) NOT IN (
    'check ((email_status = any (array[''pending''::text, ''sending''::text, ''sent''::text, ''failed''::text, ''skipped''::text])))',
    'check (email_status = any (array[''pending''::text, ''sending''::text, ''sent''::text, ''failed''::text, ''skipped''::text]))',
    'check (email_status in (''pending'', ''sending'', ''sent'', ''failed'', ''skipped''))'
  ) THEN
    RAISE EXCEPTION 'Existing constraint "orders_email_status_check" on public.orders has an unexpected definition: %. Resolve manually.',
      v_con_def USING ERRCODE = '23514';
  ELSIF NOT v_con_validated THEN
    ALTER TABLE public.orders
      VALIDATE CONSTRAINT orders_email_status_check;
  END IF;
END $$;

-- 3. Enforce private ebooks storage bucket settings including 50 MB file_size_limit on ON CONFLICT DO UPDATE
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ebooks',
  'ebooks',
  false,
  52428800,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY['application/pdf'];

COMMIT;
