-- ============================================================================
-- Chocolate House — Final Idempotent Database Migration
-- Safe to run once (or re-run) in the Supabase SQL Editor.
-- Does NOT modify RLS/policies and does NOT DROP, DELETE, or TRUNCATE data.
-- ============================================================================


-- ============================================================================
-- 1. Columns Used by Application Code (products, orders, order_items,
--    expenses, shift_reports, cashier_staff)
-- ============================================================================

-- 1a. public.products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS name_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS name_ar TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS description_en TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS description_ar TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS price NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_price NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Hot coffee',
  ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS image TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_new BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS has_variants BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS variant_options JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS has_multiple_sizes BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS price_small NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS price_large NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS size_label_small TEXT,
  ADD COLUMN IF NOT EXISTS size_label_large TEXT,
  ADD COLUMN IF NOT EXISTS size_type TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- 1b. public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_number TEXT,
  ADD COLUMN IF NOT EXISTS order_type TEXT NOT NULL DEFAULT 'on-site',
  ADD COLUMN IF NOT EXISTS customer_name TEXT NOT NULL DEFAULT 'Guest',
  ADD COLUMN IF NOT EXISTS customer_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS staff_name TEXT,
  ADD COLUMN IF NOT EXISTS table_number TEXT,
  ADD COLUMN IF NOT EXISTS delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS pickup_time TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cod',
  ADD COLUMN IF NOT EXISTS transfer_from_phone TEXT,
  ADD COLUMN IF NOT EXISTS amount_transferred NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_total NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS shift_id TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_monthly_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS stock_restored BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- 1c. public.order_items
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS order_id TEXT,
  ADD COLUMN IF NOT EXISTS product_id TEXT,
  ADD COLUMN IF NOT EXISTS product_name_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS product_name_ar TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS unit_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS image TEXT,
  ADD COLUMN IF NOT EXISTS variant_id TEXT,
  ADD COLUMN IF NOT EXISTS variant_label TEXT,
  ADD COLUMN IF NOT EXISTS selected_addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS addon_total NUMERIC(10, 2) NOT NULL DEFAULT 0;

-- 1d. public.expenses
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'supplies',
  ADD COLUMN IF NOT EXISTS amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS cashier_name TEXT NOT NULL DEFAULT 'Cashier',
  ADD COLUMN IF NOT EXISTS staff_name TEXT,
  ADD COLUMN IF NOT EXISTS shift_id TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- 1e. public.shift_reports
ALTER TABLE public.shift_reports
  ADD COLUMN IF NOT EXISTS shift_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cashier_id UUID,
  ADD COLUMN IF NOT EXISTS cashier_name TEXT NOT NULL DEFAULT 'Cashier',
  ADD COLUMN IF NOT EXISTS start_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS end_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS total_orders_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_sales NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cash_sales NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS digital_sales NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expenses_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS system_expected_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cashier_reported_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discrepancy NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- 1f. public.cashier_staff
ALTER TABLE public.cashier_staff
  ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());


-- ============================================================================
-- 2. Performance Indexes for Filtered Queries & Archival Lookups
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON public.expenses (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_staff_name ON public.expenses (staff_name);
CREATE INDEX IF NOT EXISTS idx_expenses_is_archived ON public.expenses (is_archived);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_staff_name ON public.orders (staff_name);
CREATE INDEX IF NOT EXISTS idx_orders_is_archived ON public.orders (is_archived);
CREATE INDEX IF NOT EXISTS idx_orders_is_monthly_archived ON public.orders (is_monthly_archived);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_products_has_variants ON public.products (has_variants);


-- ============================================================================
-- 3. Numeric Validation CHECK Constraints (Added NOT VALID for legacy rows;
--    No constraints added on products.price or products.stock)
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expenses_amount_range_chk'
  ) THEN
    ALTER TABLE public.expenses
      ADD CONSTRAINT expenses_amount_range_chk
      CHECK (amount > 0 AND amount <= 100000) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_delivery_fee_range_chk'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_fee_range_chk
      CHECK (delivery_fee >= 0 AND delivery_fee <= 1000) NOT VALID;
  END IF;
END $$;


-- ============================================================================
-- 4. Supabase Realtime Publication & REPLICA IDENTITY FULL for expenses
-- ============================================================================
ALTER TABLE public.expenses REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'expenses'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.expenses;
    END IF;
  END IF;
END $$;


-- ============================================================================
-- 5. Enable Cup (+0) / Can (+25) Variants on Iced / Cold-Drink Products
--    Matches exact category values from src/config/menuStructure.ts and
--    src/utils/productVariants.ts (Iced Coffee, Frappe, Mojito, Milk Shakes).
--    Only updates rows where has_variants = FALSE AND variant_options = '[]',
--    so already-configured products are never overwritten.
-- ============================================================================
UPDATE public.products
SET
  has_variants = TRUE,
  variant_options = '[
    {"id":"cup","label_ar":"كوباية","label_en":"Cup","price_mode":"delta","price_delta":0,"sort_order":0},
    {"id":"can","label_ar":"كان","label_en":"Can","price_mode":"delta","price_delta":25,"sort_order":1}
  ]'::jsonb,
  updated_at = timezone('utc'::text, now())
WHERE lower(trim(category)) IN (
  'iced coffee', 'iced-coffee', 'cold brew',
  'frappe', 'coffee frappe', 'coffee-frappe',
  'mojito', 'iced mojito', 'iced-mojito',
  'milk check', 'milk shakes', 'milkshake', 'milkshakes', 'milk shake', 'milk-shake'
)
  AND has_variants = FALSE
  AND variant_options = '[]'::jsonb;
