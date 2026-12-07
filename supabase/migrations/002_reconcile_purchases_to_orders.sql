-- =============================================================================
-- Reconciliation Migration: Reconcile legacy public.purchases into canonical
-- public.books + public.orders without dropping or mutating existing data.
-- Safe & idempotent: can be run multiple times against an existing database
-- (including when public.purchases is empty or does not exist).
-- =============================================================================

-- 1. Ensure orders.email_status supports 'skipped' when email delivery is disabled
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.orders'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%email_status%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_email_status_check
    CHECK (email_status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Tighten check_rate_limit function permissions on existing databases
REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- 3. Check for duplicate non-null Paystack transaction IDs before creating unique index
DO $$
DECLARE
  v_dup_rec RECORD;
  v_has_dups BOOLEAN := false;
BEGIN
  FOR v_dup_rec IN
    SELECT paystack_transaction_id, COUNT(*) AS cnt
    FROM public.orders
    WHERE paystack_transaction_id IS NOT NULL
      AND TRIM(paystack_transaction_id) <> ''
    GROUP BY paystack_transaction_id
    HAVING COUNT(*) > 1
  LOOP
    v_has_dups := true;
    RAISE WARNING 'Duplicate paystack_transaction_id found in public.orders: % (% rows). Resolve manually before creating unique index.',
      v_dup_rec.paystack_transaction_id, v_dup_rec.cnt;
  END LOOP;

  IF NOT v_has_dups THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_unique_paystack_tx
      ON public.orders(paystack_transaction_id)
      WHERE paystack_transaction_id IS NOT NULL AND paystack_transaction_id <> '';
  END IF;
END $$;

-- 4. Lock down legacy public.purchases table & safely import ONLY verifiable pending records.
--    - NEVER marks historical purchases as 'paid' based on the old payment_status column.
--    - NEVER invents missing amounts or guesses Naira vs kobo from numeric size.
--    - Preserves public.purchases and all unmigrated rows intact for manual review.
DO $$
DECLARE
  v_total_legacy INTEGER := 0;
  v_imported INTEGER := 0;
  v_skipped_review INTEGER := 0;
BEGIN
  IF to_regclass('public.purchases') IS NOT NULL THEN
    -- Immediately lock down legacy table with RLS and revoke all public/client privileges
    ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.purchases FROM PUBLIC, anon, authenticated;

    SELECT COUNT(*) INTO v_total_legacy FROM public.purchases;

    -- Import only rows with valid reference, email, exact book title match,
    -- explicit 'NGN' currency, and exact kobo match against public.books.price_kobo.
    -- All imported rows are set to status = 'pending' (never 'paid' without Paystack verification).
    WITH inserted AS (
      INSERT INTO public.orders (
        reference,
        book_id,
        customer_email,
        amount_kobo,
        currency,
        status,
        paid_at,
        email_status,
        created_at,
        updated_at
      )
      SELECT
        TRIM(p.paystack_reference),
        b.id,
        LOWER(TRIM(p.customer_email)),
        b.price_kobo,
        'NGN',
        'pending',
        NULL,
        'skipped',
        COALESCE(p.created_at, now()),
        now()
      FROM public.purchases p
      INNER JOIN public.books b
        ON LOWER(TRIM(b.title)) = LOWER(TRIM(p.book_title))
      WHERE p.paystack_reference IS NOT NULL
        AND TRIM(p.paystack_reference) <> ''
        AND p.customer_email IS NOT NULL
        AND TRIM(p.customer_email) <> ''
        AND UPPER(TRIM(COALESCE(p.currency, ''))) = 'NGN'
        AND p.amount IS NOT NULL
        AND p.amount > 0
        AND p.amount = b.price_kobo
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    )
    SELECT COUNT(*) INTO v_imported FROM inserted;

    v_skipped_review := GREATEST(0, v_total_legacy - v_imported);
    IF v_skipped_review > 0 THEN
      RAISE NOTICE '% row(s) in public.purchases were left in the legacy table for manual review (missing/ambiguous amount unit, unmatched book_title, or already present).',
        v_skipped_review;
    END IF;
  END IF;
END $$;
