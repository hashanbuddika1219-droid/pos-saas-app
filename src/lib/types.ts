export interface Business {
  id: string;
  owner_id: string;
  name: string;
  legal_name: string | null;
  tax_id: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string;
  currency: string;
  currency_symbol: string;
  tax_label: string;
  default_tax_rate: number;
  logo_url: string | null;
  invoice_prefix: string;
  invoice_counter: number;
  created_at: string;
}

export interface Branch {
  id: string;
  business_id: string;
  name: string;
  code: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  is_headquarters: boolean;
  is_active: boolean;
  created_at: string;
}

export type PermissionMap = Record<string, boolean>;

export interface Role {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  permissions: PermissionMap;
  is_system: boolean;
  created_at: string;
}

export interface BusinessMember {
  id: string;
  business_id: string;
  user_id: string;
  role_id: string | null;
  branch_id: string | null;
  display_name: string | null;
  is_active: boolean;
  joined_at: string;
  created_at: string;
  role?: Role | null;
  branch?: Branch | null;
}

export interface Category {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  color: string;
  created_at: string;
}

export interface Product {
  id: string;
  business_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  sku: string | null;
  barcode: string | null;
  unit: string;
  cost_price: number;
  selling_price: number;
  tax_rate: number;
  low_stock_threshold: number;
  is_active: boolean;
  image_url: string | null;
  created_at: string;
  category?: Category | null;
}

export interface InventoryRow {
  id: string;
  business_id: string;
  branch_id: string;
  product_id: string;
  quantity: number;
  product?: Product;
  branch?: Branch;
}

export interface StockMovement {
  id: string;
  business_id: string;
  branch_id: string;
  destination_branch_id: string | null;
  product_id: string;
  type: 'in' | 'out' | 'adjustment' | 'transfer';
  quantity: number;
  reference_type: string | null;
  reference_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  product?: Product;
  branch?: Branch;
  destination_branch?: Branch;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  tax_id: string | null;
  credit_balance: number;
  notes: string | null;
  created_at: string;
}

export interface Supplier {
  id: string;
  business_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  contact_person: string | null;
  notes: string | null;
  created_at: string;
}

export interface PurchaseItem {
  id: string;
  purchase_id: string;
  product_id: string | null;
  name: string;
  quantity: number;
  cost_price: number;
  tax_rate: number;
  line_total: number;
}

export interface Purchase {
  id: string;
  business_id: string;
  branch_id: string;
  supplier_id: string | null;
  purchase_number: string;
  status: 'draft' | 'received' | 'paid';
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
  supplier?: Supplier | null;
  branch?: Branch;
  purchase_items?: PurchaseItem[];
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  product_id: string | null;
  name: string;
  quantity: number;
  unit_price: number;
  discount: number;
  tax_rate: number;
  line_total: number;
}

export interface Invoice {
  id: string;
  business_id: string;
  branch_id: string;
  customer_id: string | null;
  invoice_number: string;
  status: 'draft' | 'paid' | 'partial' | 'unpaid' | 'void';
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid_amount: number;
  payment_method: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  customer?: Customer | null;
  branch?: Branch;
  invoice_items?: InvoiceItem[];
  payments?: Payment[];
}

export interface Payment {
  id: string;
  business_id: string;
  branch_id: string;
  invoice_id: string | null;
  customer_id: string | null;
  amount: number;
  method: 'cash' | 'card' | 'bank' | 'credit';
  reference: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  invoice?: Invoice | null;
  customer?: Customer | null;
}

export interface Expense {
  id: string;
  business_id: string;
  branch_id: string;
  category: string;
  description: string | null;
  amount: number;
  expense_date: string;
  payment_method: 'cash' | 'card' | 'bank' | 'credit';
  created_by: string | null;
  created_at: string;
  branch?: Branch;
}

export interface ReturnRecord {
  id: string;
  business_id: string;
  branch_id: string;
  invoice_id: string;
  return_number: string;
  total: number;
  reason: string | null;
  items: InvoiceItem[];
  created_by: string | null;
  created_at: string;
  invoice?: Invoice | null;
}
