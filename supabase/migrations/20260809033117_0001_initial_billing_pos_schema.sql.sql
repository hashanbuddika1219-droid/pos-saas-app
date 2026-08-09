/*
# Advanced Billing & POS SaaS — initial schema

## Overview
Creates the complete foundation for a multi-tenant cloud billing & POS SaaS.
Each business is an isolated tenant. Users belong to one or more businesses
as members with a role that defines module-level permissions. Businesses
operate across multiple branches; inventory is tracked per branch.

## New Tables
1. `businesses` — tenant root: company profile, currency, tax & invoice settings.
2. `branches` — business locations (one can be headquarters).
3. `roles` — per-business role definitions with a JSON permission map.
4. `business_members` — user↔business membership with assigned role & branch.
5. `categories` — product categories per business.
6. `products` — catalog with SKU, barcode, cost/selling price, tax, low-stock threshold.
7. `inventory` — stock-on-hand per branch per product (unique per branch+product).
8. `stock_movements` — append-only ledger of stock in/out/adjustment/transfer.
9. `customers` — customer directory with running credit balance.
10. `suppliers` — supplier directory.
11. `purchases` / `purchase_items` — purchase orders with line items.
12. `invoices` / `invoice_items` — sales invoices with line items.
13. `payments` — payments (cash/card/bank/credit), optionally linked to an invoice.
14. `returns` — return/refund records against an invoice (items stored as JSON snapshot).
15. `expenses` — business/branch expenses with category and payment method.

## Security
- RLS enabled on every table.
- Access is scoped to the authenticated user's membership in the owning business.
  A row is visible/editable only when a `business_members` row exists linking
  `auth.uid()` to the row's `business_id`.
- Owner columns (`businesses.owner_id`, `business_members.user_id`) default to
  `auth.uid()` so inserts that omit them still satisfy WITH CHECK.
- Four policies (select/insert/update/delete) per table, `TO authenticated`.

## Notes
- `businesses.owner_id` is the creating user and receives an implicit owner role
  via the `trg_new_business` trigger (creates Owner role + member row).
- All monetary columns use `numeric(14,2)` to avoid floating-point errors.
- Stock quantity uses `numeric(14,3)` to support fractional units (kg, litres).
- `roles.permissions` is a JSON map of module→boolean.
- Order matters: `businesses` is created first (table only, no policies), then
  `business_members`, after which cross-referencing policies are safe to add.
*/

-- ============ businesses (table only; policies added after business_members) ============
CREATE TABLE IF NOT EXISTS businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  legal_name text,
  tax_id text,
  email text,
  phone text,
  address text,
  city text,
  state text,
  postal_code text,
  country text DEFAULT 'United States',
  currency text NOT NULL DEFAULT 'USD',
  currency_symbol text NOT NULL DEFAULT '$',
  tax_label text NOT NULL DEFAULT 'Tax',
  default_tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  logo_url text,
  invoice_prefix text NOT NULL DEFAULT 'INV-',
  invoice_counter integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;

-- ============ branches ============
CREATE TABLE IF NOT EXISTS branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  address text,
  city text,
  phone text,
  email text,
  is_headquarters boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;

-- ============ roles ============
CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;

-- ============ business_members ============
CREATE TABLE IF NOT EXISTS business_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id uuid REFERENCES roles(id) ON DELETE SET NULL,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  display_name text,
  is_active boolean NOT NULL DEFAULT true,
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, user_id)
);
ALTER TABLE business_members ENABLE ROW LEVEL SECURITY;

-- ============ helper: membership predicate function ============
-- Returns true if the current user is an active member of the given business.
-- Centralizes the membership check used by every table's RLS policies.
CREATE OR REPLACE FUNCTION user_is_member(_business_id uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM business_members m
    WHERE m.business_id = _business_id AND m.user_id = auth.uid() AND m.is_active
  );
$$;

-- ============ businesses policies (now safe; business_members exists) ============
DROP POLICY IF EXISTS "biz_select_own" ON businesses;
CREATE POLICY "biz_select_own" ON businesses FOR SELECT TO authenticated
  USING (user_is_member(businesses.id) OR owner_id = auth.uid());
DROP POLICY IF EXISTS "biz_insert_own" ON businesses;
CREATE POLICY "biz_insert_own" ON businesses FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
DROP POLICY IF EXISTS "biz_update_own" ON businesses;
CREATE POLICY "biz_update_own" ON businesses FOR UPDATE TO authenticated
  USING (user_is_member(businesses.id))
  WITH CHECK (user_is_member(businesses.id));
DROP POLICY IF EXISTS "biz_delete_own" ON businesses;
CREATE POLICY "biz_delete_own" ON businesses FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- ============ branches policies ============
DROP POLICY IF EXISTS "br_select_own" ON branches;
CREATE POLICY "br_select_own" ON branches FOR SELECT TO authenticated
  USING (user_is_member(branches.business_id));
DROP POLICY IF EXISTS "br_insert_own" ON branches;
CREATE POLICY "br_insert_own" ON branches FOR INSERT TO authenticated
  WITH CHECK (user_is_member(branches.business_id));
DROP POLICY IF EXISTS "br_update_own" ON branches;
CREATE POLICY "br_update_own" ON branches FOR UPDATE TO authenticated
  USING (user_is_member(branches.business_id))
  WITH CHECK (user_is_member(branches.business_id));
DROP POLICY IF EXISTS "br_delete_own" ON branches;
CREATE POLICY "br_delete_own" ON branches FOR DELETE TO authenticated
  USING (user_is_member(branches.business_id));

-- ============ roles policies ============
DROP POLICY IF EXISTS "role_select_own" ON roles;
CREATE POLICY "role_select_own" ON roles FOR SELECT TO authenticated
  USING (user_is_member(roles.business_id));
DROP POLICY IF EXISTS "role_insert_own" ON roles;
CREATE POLICY "role_insert_own" ON roles FOR INSERT TO authenticated
  WITH CHECK (user_is_member(roles.business_id));
DROP POLICY IF EXISTS "role_update_own" ON roles;
CREATE POLICY "role_update_own" ON roles FOR UPDATE TO authenticated
  USING (user_is_member(roles.business_id))
  WITH CHECK (user_is_member(roles.business_id));
DROP POLICY IF EXISTS "role_delete_own" ON roles;
CREATE POLICY "role_delete_own" ON roles FOR DELETE TO authenticated
  USING (user_is_member(roles.business_id));

-- ============ business_members policies ============
DROP POLICY IF EXISTS "bm_select_own" ON business_members;
CREATE POLICY "bm_select_own" ON business_members FOR SELECT TO authenticated
  USING (user_is_member(business_members.business_id) OR user_id = auth.uid());
DROP POLICY IF EXISTS "bm_insert_own" ON business_members;
CREATE POLICY "bm_insert_own" ON business_members FOR INSERT TO authenticated
  WITH CHECK (user_is_member(business_members.business_id));
DROP POLICY IF EXISTS "bm_update_own" ON business_members;
CREATE POLICY "bm_update_own" ON business_members FOR UPDATE TO authenticated
  USING (user_is_member(business_members.business_id))
  WITH CHECK (user_is_member(business_members.business_id));
DROP POLICY IF EXISTS "bm_delete_own" ON business_members;
CREATE POLICY "bm_delete_own" ON business_members FOR DELETE TO authenticated
  USING (user_is_member(business_members.business_id));

-- ============ categories ============
CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  color text DEFAULT '#0ea5e9',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cat_select_own" ON categories;
CREATE POLICY "cat_select_own" ON categories FOR SELECT TO authenticated
  USING (user_is_member(categories.business_id));
DROP POLICY IF EXISTS "cat_insert_own" ON categories;
CREATE POLICY "cat_insert_own" ON categories FOR INSERT TO authenticated
  WITH CHECK (user_is_member(categories.business_id));
DROP POLICY IF EXISTS "cat_update_own" ON categories;
CREATE POLICY "cat_update_own" ON categories FOR UPDATE TO authenticated
  USING (user_is_member(categories.business_id))
  WITH CHECK (user_is_member(categories.business_id));
DROP POLICY IF EXISTS "cat_delete_own" ON categories;
CREATE POLICY "cat_delete_own" ON categories FOR DELETE TO authenticated
  USING (user_is_member(categories.business_id));

-- ============ products ============
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  sku text,
  barcode text,
  unit text NOT NULL DEFAULT 'pcs',
  cost_price numeric(14,2) NOT NULL DEFAULT 0,
  selling_price numeric(14,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 10,
  is_active boolean NOT NULL DEFAULT true,
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_products_business ON products(business_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(business_id, barcode);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(business_id, sku);

DROP POLICY IF EXISTS "prod_select_own" ON products;
CREATE POLICY "prod_select_own" ON products FOR SELECT TO authenticated
  USING (user_is_member(products.business_id));
DROP POLICY IF EXISTS "prod_insert_own" ON products;
CREATE POLICY "prod_insert_own" ON products FOR INSERT TO authenticated
  WITH CHECK (user_is_member(products.business_id));
DROP POLICY IF EXISTS "prod_update_own" ON products;
CREATE POLICY "prod_update_own" ON products FOR UPDATE TO authenticated
  USING (user_is_member(products.business_id))
  WITH CHECK (user_is_member(products.business_id));
DROP POLICY IF EXISTS "prod_delete_own" ON products;
CREATE POLICY "prod_delete_own" ON products FOR DELETE TO authenticated
  USING (user_is_member(products.business_id));

-- ============ inventory ============
CREATE TABLE IF NOT EXISTS inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity numeric(14,3) NOT NULL DEFAULT 0,
  UNIQUE (branch_id, product_id)
);
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_inv_business ON inventory(business_id);
CREATE INDEX IF NOT EXISTS idx_inv_product ON inventory(product_id);

DROP POLICY IF EXISTS "inv_select_own" ON inventory;
CREATE POLICY "inv_select_own" ON inventory FOR SELECT TO authenticated
  USING (user_is_member(inventory.business_id));
DROP POLICY IF EXISTS "inv_insert_own" ON inventory;
CREATE POLICY "inv_insert_own" ON inventory FOR INSERT TO authenticated
  WITH CHECK (user_is_member(inventory.business_id));
DROP POLICY IF EXISTS "inv_update_own" ON inventory;
CREATE POLICY "inv_update_own" ON inventory FOR UPDATE TO authenticated
  USING (user_is_member(inventory.business_id))
  WITH CHECK (user_is_member(inventory.business_id));
DROP POLICY IF EXISTS "inv_delete_own" ON inventory;
CREATE POLICY "inv_delete_own" ON inventory FOR DELETE TO authenticated
  USING (user_is_member(inventory.business_id));

-- ============ stock_movements (append-only; no update/delete) ============
CREATE TABLE IF NOT EXISTS stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  destination_branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('in','out','adjustment','transfer')),
  quantity numeric(14,3) NOT NULL,
  reference_type text,
  reference_id uuid,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_sm_business ON stock_movements(business_id);
CREATE INDEX IF NOT EXISTS idx_sm_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_sm_branch ON stock_movements(branch_id);

DROP POLICY IF EXISTS "sm_select_own" ON stock_movements;
CREATE POLICY "sm_select_own" ON stock_movements FOR SELECT TO authenticated
  USING (user_is_member(stock_movements.business_id));
DROP POLICY IF EXISTS "sm_insert_own" ON stock_movements;
CREATE POLICY "sm_insert_own" ON stock_movements FOR INSERT TO authenticated
  WITH CHECK (user_is_member(stock_movements.business_id));
DROP POLICY IF EXISTS "sm_update_own" ON stock_movements;
CREATE POLICY "sm_update_own" ON stock_movements FOR UPDATE TO authenticated
  USING (false);
DROP POLICY IF EXISTS "sm_delete_own" ON stock_movements;
CREATE POLICY "sm_delete_own" ON stock_movements FOR DELETE TO authenticated
  USING (false);

-- ============ customers ============
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  address text,
  city text,
  tax_id text,
  credit_balance numeric(14,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_cust_business ON customers(business_id);

DROP POLICY IF EXISTS "cust_select_own" ON customers;
CREATE POLICY "cust_select_own" ON customers FOR SELECT TO authenticated
  USING (user_is_member(customers.business_id));
DROP POLICY IF EXISTS "cust_insert_own" ON customers;
CREATE POLICY "cust_insert_own" ON customers FOR INSERT TO authenticated
  WITH CHECK (user_is_member(customers.business_id));
DROP POLICY IF EXISTS "cust_update_own" ON customers;
CREATE POLICY "cust_update_own" ON customers FOR UPDATE TO authenticated
  USING (user_is_member(customers.business_id))
  WITH CHECK (user_is_member(customers.business_id));
DROP POLICY IF EXISTS "cust_delete_own" ON customers;
CREATE POLICY "cust_delete_own" ON customers FOR DELETE TO authenticated
  USING (user_is_member(customers.business_id));

-- ============ suppliers ============
CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  address text,
  city text,
  contact_person text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_sup_business ON suppliers(business_id);

DROP POLICY IF EXISTS "sup_select_own" ON suppliers;
CREATE POLICY "sup_select_own" ON suppliers FOR SELECT TO authenticated
  USING (user_is_member(suppliers.business_id));
DROP POLICY IF EXISTS "sup_insert_own" ON suppliers;
CREATE POLICY "sup_insert_own" ON suppliers FOR INSERT TO authenticated
  WITH CHECK (user_is_member(suppliers.business_id));
DROP POLICY IF EXISTS "sup_update_own" ON suppliers;
CREATE POLICY "sup_update_own" ON suppliers FOR UPDATE TO authenticated
  USING (user_is_member(suppliers.business_id))
  WITH CHECK (user_is_member(suppliers.business_id));
DROP POLICY IF EXISTS "sup_delete_own" ON suppliers;
CREATE POLICY "sup_delete_own" ON suppliers FOR DELETE TO authenticated
  USING (user_is_member(suppliers.business_id));

-- ============ purchases ============
CREATE TABLE IF NOT EXISTS purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES suppliers(id) ON DELETE SET NULL,
  purchase_number text NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('draft','received','paid')),
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  tax numeric(14,2) NOT NULL DEFAULT 0,
  discount numeric(14,2) NOT NULL DEFAULT 0,
  total numeric(14,2) NOT NULL DEFAULT 0,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_pur_business ON purchases(business_id);

DROP POLICY IF EXISTS "pur_select_own" ON purchases;
CREATE POLICY "pur_select_own" ON purchases FOR SELECT TO authenticated
  USING (user_is_member(purchases.business_id));
DROP POLICY IF EXISTS "pur_insert_own" ON purchases;
CREATE POLICY "pur_insert_own" ON purchases FOR INSERT TO authenticated
  WITH CHECK (user_is_member(purchases.business_id));
DROP POLICY IF EXISTS "pur_update_own" ON purchases;
CREATE POLICY "pur_update_own" ON purchases FOR UPDATE TO authenticated
  USING (user_is_member(purchases.business_id))
  WITH CHECK (user_is_member(purchases.business_id));
DROP POLICY IF EXISTS "pur_delete_own" ON purchases;
CREATE POLICY "pur_delete_own" ON purchases FOR DELETE TO authenticated
  USING (user_is_member(purchases.business_id));

CREATE TABLE IF NOT EXISTS purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  name text NOT NULL,
  quantity numeric(14,3) NOT NULL DEFAULT 0,
  cost_price numeric(14,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  line_total numeric(14,2) NOT NULL DEFAULT 0
);
ALTER TABLE purchase_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pi_select_own" ON purchase_items;
CREATE POLICY "pi_select_own" ON purchase_items FOR SELECT TO authenticated
  USING (user_is_member((SELECT p.business_id FROM purchases p WHERE p.id = purchase_items.purchase_id)));
DROP POLICY IF EXISTS "pi_insert_own" ON purchase_items;
CREATE POLICY "pi_insert_own" ON purchase_items FOR INSERT TO authenticated
  WITH CHECK (user_is_member((SELECT p.business_id FROM purchases p WHERE p.id = purchase_items.purchase_id)));
DROP POLICY IF EXISTS "pi_update_own" ON purchase_items;
CREATE POLICY "pi_update_own" ON purchase_items FOR UPDATE TO authenticated
  USING (user_is_member((SELECT p.business_id FROM purchases p WHERE p.id = purchase_items.purchase_id)))
  WITH CHECK (user_is_member((SELECT p.business_id FROM purchases p WHERE p.id = purchase_items.purchase_id)));
DROP POLICY IF EXISTS "pi_delete_own" ON purchase_items;
CREATE POLICY "pi_delete_own" ON purchase_items FOR DELETE TO authenticated
  USING (user_is_member((SELECT p.business_id FROM purchases p WHERE p.id = purchase_items.purchase_id)));

-- ============ invoices (sales) ============
CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  invoice_number text NOT NULL,
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('draft','paid','partial','unpaid','void')),
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  discount numeric(14,2) NOT NULL DEFAULT 0,
  tax numeric(14,2) NOT NULL DEFAULT 0,
  total numeric(14,2) NOT NULL DEFAULT 0,
  paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  payment_method text,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_inv_business ON invoices(business_id);
CREATE INDEX IF NOT EXISTS idx_inv_created ON invoices(created_at);

DROP POLICY IF EXISTS "inv_select_own" ON invoices;
CREATE POLICY "inv_select_own" ON invoices FOR SELECT TO authenticated
  USING (user_is_member(invoices.business_id));
DROP POLICY IF EXISTS "inv_insert_own" ON invoices;
CREATE POLICY "inv_insert_own" ON invoices FOR INSERT TO authenticated
  WITH CHECK (user_is_member(invoices.business_id));
DROP POLICY IF EXISTS "inv_update_own" ON invoices;
CREATE POLICY "inv_update_own" ON invoices FOR UPDATE TO authenticated
  USING (user_is_member(invoices.business_id))
  WITH CHECK (user_is_member(invoices.business_id));
DROP POLICY IF EXISTS "inv_delete_own" ON invoices;
CREATE POLICY "inv_delete_own" ON invoices FOR DELETE TO authenticated
  USING (user_is_member(invoices.business_id));

CREATE TABLE IF NOT EXISTS invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  name text NOT NULL,
  quantity numeric(14,3) NOT NULL DEFAULT 0,
  unit_price numeric(14,2) NOT NULL DEFAULT 0,
  discount numeric(14,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  line_total numeric(14,2) NOT NULL DEFAULT 0
);
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ii_select_own" ON invoice_items;
CREATE POLICY "ii_select_own" ON invoice_items FOR SELECT TO authenticated
  USING (user_is_member((SELECT i.business_id FROM invoices i WHERE i.id = invoice_items.invoice_id)));
DROP POLICY IF EXISTS "ii_insert_own" ON invoice_items;
CREATE POLICY "ii_insert_own" ON invoice_items FOR INSERT TO authenticated
  WITH CHECK (user_is_member((SELECT i.business_id FROM invoices i WHERE i.id = invoice_items.invoice_id)));
DROP POLICY IF EXISTS "ii_update_own" ON invoice_items;
CREATE POLICY "ii_update_own" ON invoice_items FOR UPDATE TO authenticated
  USING (user_is_member((SELECT i.business_id FROM invoices i WHERE i.id = invoice_items.invoice_id)))
  WITH CHECK (user_is_member((SELECT i.business_id FROM invoices i WHERE i.id = invoice_items.invoice_id)));
DROP POLICY IF EXISTS "ii_delete_own" ON invoice_items;
CREATE POLICY "ii_delete_own" ON invoice_items FOR DELETE TO authenticated
  USING (user_is_member((SELECT i.business_id FROM invoices i WHERE i.id = invoice_items.invoice_id)));

-- ============ payments ============
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  amount numeric(14,2) NOT NULL DEFAULT 0,
  method text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','card','bank','credit')),
  reference text,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_pay_business ON payments(business_id);
CREATE INDEX IF NOT EXISTS idx_pay_created ON payments(created_at);

DROP POLICY IF EXISTS "pay_select_own" ON payments;
CREATE POLICY "pay_select_own" ON payments FOR SELECT TO authenticated
  USING (user_is_member(payments.business_id));
DROP POLICY IF EXISTS "pay_insert_own" ON payments;
CREATE POLICY "pay_insert_own" ON payments FOR INSERT TO authenticated
  WITH CHECK (user_is_member(payments.business_id));
DROP POLICY IF EXISTS "pay_update_own" ON payments;
CREATE POLICY "pay_update_own" ON payments FOR UPDATE TO authenticated
  USING (user_is_member(payments.business_id))
  WITH CHECK (user_is_member(payments.business_id));
DROP POLICY IF EXISTS "pay_delete_own" ON payments;
CREATE POLICY "pay_delete_own" ON payments FOR DELETE TO authenticated
  USING (user_is_member(payments.business_id));

-- ============ returns ============
CREATE TABLE IF NOT EXISTS returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  return_number text NOT NULL,
  total numeric(14,2) NOT NULL DEFAULT 0,
  reason text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ret_select_own" ON returns;
CREATE POLICY "ret_select_own" ON returns FOR SELECT TO authenticated
  USING (user_is_member(returns.business_id));
DROP POLICY IF EXISTS "ret_insert_own" ON returns;
CREATE POLICY "ret_insert_own" ON returns FOR INSERT TO authenticated
  WITH CHECK (user_is_member(returns.business_id));
DROP POLICY IF EXISTS "ret_update_own" ON returns;
CREATE POLICY "ret_update_own" ON returns FOR UPDATE TO authenticated
  USING (user_is_member(returns.business_id))
  WITH CHECK (user_is_member(returns.business_id));
DROP POLICY IF EXISTS "ret_delete_own" ON returns;
CREATE POLICY "ret_delete_own" ON returns FOR DELETE TO authenticated
  USING (user_is_member(returns.business_id));

-- ============ expenses ============
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  category text NOT NULL,
  description text,
  amount numeric(14,2) NOT NULL DEFAULT 0,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  payment_method text DEFAULT 'cash' CHECK (payment_method IN ('cash','card','bank','credit')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_exp_business ON expenses(business_id);
CREATE INDEX IF NOT EXISTS idx_exp_date ON expenses(expense_date);

DROP POLICY IF EXISTS "exp_select_own" ON expenses;
CREATE POLICY "exp_select_own" ON expenses FOR SELECT TO authenticated
  USING (user_is_member(expenses.business_id));
DROP POLICY IF EXISTS "exp_insert_own" ON expenses;
CREATE POLICY "exp_insert_own" ON expenses FOR INSERT TO authenticated
  WITH CHECK (user_is_member(expenses.business_id));
DROP POLICY IF EXISTS "exp_update_own" ON expenses;
CREATE POLICY "exp_update_own" ON expenses FOR UPDATE TO authenticated
  USING (user_is_member(expenses.business_id))
  WITH CHECK (user_is_member(expenses.business_id));
DROP POLICY IF EXISTS "exp_delete_own" ON expenses;
CREATE POLICY "exp_delete_own" ON expenses FOR DELETE TO authenticated
  USING (user_is_member(expenses.business_id));

-- ============ Trigger: auto-provision Owner role + membership on business insert ============
CREATE OR REPLACE FUNCTION handle_new_business() RETURNS trigger AS $$
DECLARE
  role_id uuid;
BEGIN
  INSERT INTO roles (business_id, name, description, permissions, is_system)
  VALUES (NEW.id, 'Owner', 'Full access to all modules', (
    '{"dashboard":true,"business":true,"branches":true,"team":true,"products":true,"categories":true,"inventory":true,"customers":true,"suppliers":true,"purchases":true,"pos":true,"invoices":true,"payments":true,"expenses":true,"reports":true,"settings":true,"assistant":true}'::jsonb
  ), true)
  RETURNING id INTO role_id;

  INSERT INTO business_members (business_id, user_id, role_id, is_active)
  VALUES (NEW.id, NEW.owner_id, role_id, true)
  ON CONFLICT (business_id, user_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_new_business ON businesses;
CREATE TRIGGER trg_new_business AFTER INSERT ON businesses
FOR EACH ROW EXECUTE FUNCTION handle_new_business();
