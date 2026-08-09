import { useState, useMemo, useRef, useEffect } from 'react';
import { ScanLine, Search, Plus, Minus, Trash2, ShoppingCart, X, Printer, FileDown, CheckCircle2, UserRound, CreditCard } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { supabase } from '@/lib/supabase';
import { formatMoney, formatDateTime } from '@/lib/format';
import type { Product, Customer, Invoice, InvoiceItem } from '@/lib/types';
import { PageHeader, SearchInput, Spinner } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

interface CartLine {
  product_id: string;
  name: string;
  price: number;
  quantity: number;
  tax_rate: number;
  discount: number;
}

const METHODS = ['cash', 'card', 'bank', 'credit'] as const;
type Method = typeof METHODS[number];

export function POSPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const { toast } = useToast();
  const { data: products, loading } = useBusinessQuery<Product & { category?: { name: string } }>(
    (s, bid) => s.from('products').select('*, category:categories(name)').eq('business_id', bid).eq('is_active', true).order('name', { ascending: true }),
  );
  const { data: customers } = useBusinessQuery<Customer>((s, bid) => s.from('customers').select('*').eq('business_id', bid).order('name', { ascending: true }));
  const { data: inventory } = useBusinessQuery<{ product_id: string; quantity: number }>(
    (s, bid, brId) => s.from('inventory').select('product_id, quantity').eq('business_id', bid).eq('branch_id', brId ?? ''),
  );

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [method, setMethod] = useState<Method>('cash');
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState<number | ''>('');
  const [processing, setProcessing] = useState(false);
  const [completedInvoice, setCompletedInvoice] = useState<(Invoice & { invoice_items?: InvoiceItem[]; customer?: Customer }) | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const symbol = activeBusiness?.currency_symbol ?? '$';
  const taxLabel = activeBusiness?.tax_label ?? 'Tax';
  const defaultTax = Number(activeBusiness?.default_tax_rate ?? 0);

  const stockMap = useMemo(() => {
    const m: Record<string, number> = {};
    (inventory ?? []).forEach((i) => { m[i.product_id] = Number(i.quantity); });
    return m;
  }, [inventory]);

  const filteredProducts = useMemo(() => {
    let list = products ?? [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || (p.barcode ?? '').includes(q));
    }
    return list;
  }, [products, search]);

  const addToCart = (p: Product) => {
    const stock = stockMap[p.id] ?? 0;
    setCart((c) => {
      const existing = c.find((l) => l.product_id === p.id);
      if (existing) {
        if (existing.quantity + 1 > stock && stock > 0) {
          toast('warning', `Only ${stock} in stock`);
          return c;
        }
        return c.map((l) => (l.product_id === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...c, {
        product_id: p.id,
        name: p.name,
        price: Number(p.selling_price),
        quantity: 1,
        tax_rate: Number(p.tax_rate) || defaultTax,
        discount: 0,
      }];
    });
  };

  const updateLine = (id: string, field: keyof CartLine, value: number) => {
    setCart((c) => c.map((l) => (l.product_id === id ? { ...l, [field]: value } : l)));
  };

  const removeLine = (id: string) => setCart((c) => c.filter((l) => l.product_id !== id));

  const clearCart = () => { setCart([]); setCustomerId(''); setGlobalDiscount(0); setPaidAmount(''); };

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, l) => s + l.price * l.quantity - l.discount, 0);
    const taxable = cart.reduce((s, l) => {
      const lineNet = l.price * l.quantity - l.discount;
      return s + lineNet * (l.tax_rate / 100);
    }, 0);
    const afterDiscount = Math.max(0, subtotal - globalDiscount);
    const tax = cart.reduce((s, l) => {
      const lineNet = l.price * l.quantity - l.discount;
      return s + lineNet * (l.tax_rate / 100);
    }, 0);
    const total = afterDiscount + tax;
    return { subtotal, tax, total, afterDiscount };
  }, [cart, globalDiscount]);

  const handleBarcode = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && search) {
      const found = (products ?? []).find((p) => p.barcode === search || p.sku?.toLowerCase() === search.toLowerCase());
      if (found) { addToCart(found); setSearch(''); }
      else toast('warning', 'No product found');
    }
  };

  // Keyboard shortcut: focus search on '/'
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const handleCheckout = async () => {
    if (cart.length === 0 || !activeBusiness || !activeBranch) { toast('warning', 'Cart is empty'); return; }
    setProcessing(true);
    try {
      const invoiceNumber = `${activeBusiness.invoice_prefix}${String(activeBusiness.invoice_counter).padStart(5, '0')}`;
      const paid = method === 'credit' ? 0 : (paidAmount !== '' ? Number(paidAmount) : totals.total);
      const status: Invoice['status'] = method === 'credit' ? 'unpaid' : paid >= totals.total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

      const { data: inv, error: invErr } = await supabase.from('invoices').insert({
        business_id: activeBusiness.id,
        branch_id: activeBranch.id,
        customer_id: customerId || null,
        invoice_number: invoiceNumber,
        status,
        subtotal: totals.subtotal,
        discount: globalDiscount,
        tax: totals.tax,
        total: totals.total,
        paid_amount: paid,
        payment_method: method,
      }).select().single();
      if (invErr) throw invErr;

      const items = cart.map((l) => ({
        invoice_id: inv.id,
        product_id: l.product_id,
        name: l.name,
        quantity: l.quantity,
        unit_price: l.price,
        discount: l.discount,
        tax_rate: l.tax_rate,
        line_total: l.price * l.quantity - l.discount,
      }));
      const { error: itemsErr } = await supabase.from('invoice_items').insert(items);
      if (itemsErr) throw itemsErr;

      // Record payment (if not credit-only)
      if (method !== 'credit' && paid > 0) {
        await supabase.from('payments').insert({
          business_id: activeBusiness.id,
          branch_id: activeBranch.id,
          invoice_id: inv.id,
          customer_id: customerId || null,
          amount: paid,
          method,
        });
      }

      // Update credit balance for credit sales
      if (method === 'credit' && customerId) {
        await supabase.from('customers').update({
          credit_balance: (customers ?? []).find((c) => c.id === customerId)?.credit_balance ? Number((customers ?? []).find((c) => c.id === customerId)!.credit_balance) + totals.total : totals.total,
        }).eq('id', customerId);
      }

      // Decrement inventory
      for (const l of cart) {
        const invRow = (inventory ?? []).find((i) => i.product_id === l.product_id);
        if (invRow) {
          await supabase.from('inventory').update({ quantity: Math.max(0, Number(invRow.quantity) - l.quantity) }).eq('product_id', l.product_id).eq('branch_id', activeBranch.id);
        }
        await insertRow('stock_movements', {
          business_id: activeBusiness.id,
          branch_id: activeBranch.id,
          product_id: l.product_id,
          type: 'out',
          quantity: l.quantity,
          reference_type: 'sale',
          reference_id: inv.id,
        });
      }

      // Increment invoice counter
      await updateRow('businesses', activeBusiness.id, { invoice_counter: activeBusiness.invoice_counter + 1 });

      // Fetch complete invoice for display
      const { data: fullInv } = await supabase
        .from('invoices')
        .select('*, invoice_items(*), customer:customers(*)')
        .eq('id', inv.id)
        .single();

      toast('success', `Invoice ${invoiceNumber} created`);
      setCompletedInvoice(fullInv as (Invoice & { invoice_items?: InvoiceItem[]; customer?: Customer }) | null);
      clearCart();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return <div className="space-y-6"><PageHeader title="POS / New Bill" icon={<ScanLine className="h-5 w-5" />} /><div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div></div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="POS / New Bill" subtitle={activeBranch ? `Selling at ${activeBranch.name}` : 'Point of sale'} icon={<ScanLine className="h-5 w-5" />} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        {/* Product grid */}
        <div className="lg:col-span-3 space-y-4">
          <Card className="p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcode}
                placeholder="Search products, scan barcode, or press '/'…"
                className="h-11 w-full rounded-lg border border-brand-border bg-white pl-9 pr-3.5 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/15"
              />
            </div>
          </Card>

          <div className="grid max-h-[calc(100vh-260px)] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((p) => {
              const stock = stockMap[p.id] ?? 0;
              const out = stock <= 0;
              return (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  disabled={out}
                  className={`group flex flex-col rounded-xl border border-brand-border bg-white p-3 text-left transition-all hover:border-primary-300 hover:shadow-card-hover ${out ? 'opacity-50' : ''}`}
                >
                  <div className="mb-2 flex h-16 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                    <ShoppingCart className="h-6 w-6" />
                  </div>
                  <p className="line-clamp-2 text-xs font-semibold text-brand-text">{p.name}</p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-sm font-bold text-primary-600">{formatMoney(p.selling_price, symbol)}</span>
                    <span className={`text-[10px] ${stock <= (p.low_stock_threshold ?? 0) ? 'text-amber-600' : 'text-brand-muted'}`}>{stock} {p.unit}</span>
                  </div>
                </button>
              );
            })}
            {filteredProducts.length === 0 && <p className="col-span-full py-12 text-center text-sm text-brand-muted">No products found</p>}
          </div>
        </div>

        {/* Cart panel */}
        <div className="lg:col-span-2">
          <Card className="flex max-h-[calc(100vh-220px)] flex-col">
            <div className="flex items-center justify-between border-b border-brand-border px-4 py-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-primary-600" />
                <span className="text-sm font-semibold text-brand-text">Cart ({cart.length})</span>
              </div>
              {cart.length > 0 && <button onClick={clearCart} className="text-xs text-brand-muted hover:text-red-600">Clear</button>}
            </div>

            <div className="flex-1 overflow-y-auto">
              {cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <ShoppingCart className="mb-3 h-10 w-10 text-slate-300" />
                  <p className="text-sm text-brand-muted">Scan or click products to add to cart</p>
                </div>
              ) : (
                <div className="divide-y divide-brand-border/60">
                  {cart.map((l) => (
                    <div key={l.product_id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-brand-text">{l.name}</p>
                        <button onClick={() => removeLine(l.product_id)} className="rounded p-0.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex items-center rounded-lg border border-brand-border">
                          <button onClick={() => updateLine(l.product_id, 'quantity', Math.max(1, l.quantity - 1))} className="px-2 py-1 text-brand-muted hover:text-brand-text"><Minus className="h-3 w-3" /></button>
                          <input
                            type="number"
                            min="1"
                            value={l.quantity}
                            onChange={(e) => updateLine(l.product_id, 'quantity', Math.max(1, parseFloat(e.target.value) || 1))}
                            className="h-7 w-12 border-0 text-center text-sm focus:outline-none"
                          />
                          <button onClick={() => updateLine(l.product_id, 'quantity', l.quantity + 1)} className="px-2 py-1 text-brand-muted hover:text-brand-text"><Plus className="h-3 w-3" /></button>
                        </div>
                        <span className="text-xs text-brand-muted">{formatMoney(l.price, symbol)}</span>
                        <span className="ml-auto text-sm font-semibold text-brand-text">{formatMoney(l.price * l.quantity, symbol)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-brand-border p-4 space-y-3">
                {/* Customer */}
                <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="h-9 text-xs">
                  <option value="">Walk-in customer</option>
                  {(customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>

                {/* Discount */}
                <div className="flex items-center gap-2">
                  <Input label="" type="number" step="0.01" placeholder="Discount" value={globalDiscount || ''} onChange={(e) => setGlobalDiscount(parseFloat(e.target.value) || 0)} className="h-9 text-xs" />
                </div>

                {/* Payment method */}
                <div>
                  <p className="mb-1.5 text-xs font-medium text-brand-text">Payment Method</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {METHODS.map((m) => (
                      <button key={m} onClick={() => setMethod(m)} className={`rounded-lg border py-2 text-xs font-medium capitalize transition-colors ${method === m ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-brand-border text-brand-muted hover:bg-slate-50'}`}>{m}</button>
                    ))}
                  </div>
                </div>

                {/* Paid amount (for cash) */}
                {method === 'cash' && (
                  <Input label="" type="number" step="0.01" placeholder={`Paid amount (total: ${formatMoney(totals.total, symbol)})`} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value === '' ? '' : parseFloat(e.target.value))} className="h-9 text-xs" />
                )}

                {/* Totals */}
                <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
                  <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{formatMoney(totals.subtotal, symbol)}</span></div>
                  {globalDiscount > 0 && <div className="flex justify-between text-emerald-600"><span>Discount</span><span>-{formatMoney(globalDiscount, symbol)}</span></div>}
                  <div className="flex justify-between"><span className="text-brand-muted">{taxLabel}</span><span>{formatMoney(totals.tax, symbol)}</span></div>
                  <div className="flex justify-between border-t border-brand-border pt-1 text-base font-bold"><span>Total</span><span className="text-primary-600">{formatMoney(totals.total, symbol)}</span></div>
                  {method === 'cash' && paidAmount !== '' && Number(paidAmount) > totals.total && (
                    <div className="flex justify-between text-emerald-600"><span>Change</span><span>{formatMoney(Number(paidAmount) - totals.total, symbol)}</span></div>
                  )}
                </div>

                <Button onClick={handleCheckout} loading={processing} size="lg" className="w-full">
                  {!processing && <CheckCircle2 className="h-4 w-4" />}
                  {method === 'credit' ? 'Create Credit Sale' : 'Complete Sale'}
                </Button>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Invoice completion modal */}
      {completedInvoice && (
        <InvoiceModal
          invoice={completedInvoice}
          symbol={symbol}
          taxLabel={taxLabel}
          business={activeBusiness}
          branch={activeBranch}
          onClose={() => setCompletedInvoice(null)}
        />
      )}
    </div>
  );
}

function InvoiceModal({
  invoice,
  symbol,
  taxLabel,
  business,
  branch,
  onClose,
}: {
  invoice: Invoice & { invoice_items?: InvoiceItem[]; customer?: Customer };
  symbol: string;
  taxLabel: string;
  business: { name: string; address?: string | null; city?: string | null; phone?: string | null; email?: string | null; tax_id?: string | null } | null;
  branch: { name: string; address?: string | null; phone?: string | null } | null;
  onClose: () => void;
}) {
  const handlePrint = () => window.print();
  const handlePDF = () => {
    // Open print dialog which allows "Save as PDF"
    window.print();
  };

  const change = Number(invoice.paid_amount) - Number(invoice.total);

  return (
    <Modal open={true} onClose={onClose} title="Sale Complete" size="md">
      <div className="print-area space-y-4">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 no-print">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h3 className="text-lg font-bold text-brand-text">{invoice.invoice_number}</h3>
          <p className="text-xs text-brand-muted">{formatDateTime(invoice.created_at)}</p>
        </div>

        {/* Invoice content */}
        <div className="rounded-xl border border-brand-border p-4">
          <div className="flex justify-between border-b border-brand-border pb-3">
            <div>
              <p className="text-sm font-bold text-brand-text">{business?.name}</p>
              <p className="text-[10px] text-brand-muted">{branch?.name}</p>
              <p className="text-[10px] text-brand-muted">{business?.address}{business?.city ? `, ${business.city}` : ''}</p>
              <p className="text-[10px] text-brand-muted">{business?.phone}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-brand-muted">Customer</p>
              <p className="text-xs font-medium">{invoice.customer?.name ?? 'Walk-in'}</p>
              <p className="text-[10px] text-brand-muted capitalize mt-1">Paid via {invoice.payment_method}</p>
            </div>
          </div>

          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="text-brand-muted">
                <th className="pb-1 text-left font-medium">Item</th>
                <th className="pb-1 text-right font-medium">Qty</th>
                <th className="pb-1 text-right font-medium">Price</th>
                <th className="pb-1 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {(invoice.invoice_items ?? []).map((it) => (
                <tr key={it.id} className="border-t border-brand-border/40">
                  <td className="py-1.5">{it.name}</td>
                  <td className="py-1.5 text-right">{it.quantity}</td>
                  <td className="py-1.5 text-right">{formatMoney(it.unit_price, symbol)}</td>
                  <td className="py-1.5 text-right font-medium">{formatMoney(it.line_total, symbol)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3 space-y-1 border-t border-brand-border pt-3 text-xs">
            <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{formatMoney(invoice.subtotal, symbol)}</span></div>
            {Number(invoice.discount) > 0 && <div className="flex justify-between text-emerald-600"><span>Discount</span><span>-{formatMoney(invoice.discount, symbol)}</span></div>}
            <div className="flex justify-between"><span className="text-brand-muted">{taxLabel}</span><span>{formatMoney(invoice.tax, symbol)}</span></div>
            <div className="flex justify-between border-t border-brand-border pt-1 text-sm font-bold"><span>Total</span><span>{formatMoney(invoice.total, symbol)}</span></div>
            <div className="flex justify-between"><span className="text-brand-muted">Paid</span><span>{formatMoney(invoice.paid_amount, symbol)}</span></div>
            {change > 0 && <div className="flex justify-between text-emerald-600"><span>Change</span><span>{formatMoney(change, symbol)}</span></div>}
          </div>

          <div className="mt-4 text-center">
            <Badge tone={invoice.status === 'paid' ? 'success' : 'warning'}>{invoice.status.toUpperCase()}</Badge>
            <p className="mt-2 text-[10px] text-brand-muted">Thank you for your business!</p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex justify-end gap-2 no-print">
        <Button variant="outline" onClick={handlePDF}><FileDown className="h-4 w-4" /> Save PDF</Button>
        <Button variant="outline" onClick={handlePrint}><Printer className="h-4 w-4" /> Print</Button>
        <Button onClick={onClose}>Done</Button>
      </div>
    </Modal>
  );
}
