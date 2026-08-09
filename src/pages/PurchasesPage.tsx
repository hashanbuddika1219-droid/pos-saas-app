import { useState, useMemo } from 'react';
import { ShoppingCart, Plus, Trash2, Eye } from 'lucide-react';
import { useBusinessQuery, insertRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { supabase } from '@/lib/supabase';
import { formatMoney, formatDate, formatDateTime } from '@/lib/format';
import type { Purchase, Supplier, Product, PurchaseItem } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner, StatCard } from '@/components/ui/index';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Badge, StatusBadge } from '@/components/ui/Badge';

interface CartLine { product_id: string; name: string; quantity: number; cost_price: number; tax_rate: number; }

export function PurchasesPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Purchase & { supplier?: Supplier; purchase_items?: PurchaseItem[] }>(
    (s, bid, brId) => s.from('purchases').select('*, supplier:suppliers(*), purchase_items(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const { data: suppliers } = useBusinessQuery<Supplier>((s, bid) => s.from('suppliers').select('*').eq('business_id', bid));
  const { data: products } = useBusinessQuery<Product>((s, bid) => s.from('products').select('*').eq('business_id', bid).order('name', { ascending: true }));

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewItem, setViewItem] = useState<(Purchase & { supplier?: Supplier; purchase_items?: PurchaseItem[] }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<'draft' | 'received' | 'paid'>('received');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [productSearch, setProductSearch] = useState('');

  const symbol = activeBusiness?.currency_symbol ?? '$';

  const filtered = useMemo(() => {
    if (!search) return data ?? [];
    const q = search.toLowerCase();
    return (data ?? []).filter((p) => p.purchase_number.toLowerCase().includes(q) || (p.supplier?.name ?? '').toLowerCase().includes(q));
  }, [data, search]);

  const totalThisMonth = useMemo(() => {
    const now = new Date();
    const ms = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return (data ?? []).filter((p) => new Date(p.created_at).getTime() >= ms).reduce((s, p) => s + Number(p.total), 0);
  }, [data]);

  const filteredProducts = useMemo(() => {
    if (!productSearch) return (products ?? []).slice(0, 20);
    const q = productSearch.toLowerCase();
    return (products ?? []).filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q)).slice(0, 20);
  }, [products, productSearch]);

  const addToCart = (p: Product) => {
    setCart((c) => {
      const existing = c.find((l) => l.product_id === p.id);
      if (existing) return c.map((l) => (l.product_id === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      return [...c, { product_id: p.id, name: p.name, quantity: 1, cost_price: Number(p.cost_price), tax_rate: Number(p.tax_rate) }];
    });
  };

  const updateCartLine = (id: string, field: keyof CartLine, value: number) => {
    setCart((c) => c.map((l) => (l.product_id === id ? { ...l, [field]: value } : l)));
  };

  const removeFromCart = (id: string) => setCart((c) => c.filter((l) => l.product_id !== id));

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, l) => s + l.quantity * l.cost_price, 0);
    const tax = cart.reduce((s, l) => s + l.quantity * l.cost_price * (l.tax_rate / 100), 0);
    return { subtotal, tax, total: subtotal + tax };
  }, [cart]);

  const openNew = () => { setCart([]); setSupplierId(''); setNote(''); setStatus('received'); setProductSearch(''); setModalOpen(true); };

  const handleSave = async () => {
    if (cart.length === 0 || !activeBusiness || !activeBranch) { toast('warning', 'Add at least one product'); return; }
    setSaving(true);
    try {
      const purchaseNumber = `PO-${Date.now().toString().slice(-6)}`;
      const { data: pur, error: purErr } = await supabase.from('purchases').insert({
        business_id: activeBusiness.id,
        branch_id: activeBranch.id,
        supplier_id: supplierId || null,
        purchase_number: purchaseNumber,
        status,
        subtotal: totals.subtotal,
        tax: totals.tax,
        discount: 0,
        total: totals.total,
        note,
      }).select().single();
      if (purErr) throw purErr;

      const items = cart.map((l) => ({
        purchase_id: pur.id,
        product_id: l.product_id,
        name: l.name,
        quantity: l.quantity,
        cost_price: l.cost_price,
        tax_rate: l.tax_rate,
        line_total: l.quantity * l.cost_price,
      }));
      const { error: itemsErr } = await supabase.from('purchase_items').insert(items);
      if (itemsErr) throw itemsErr;

      // If received, add stock
      if (status === 'received' || status === 'paid') {
        for (const l of cart) {
          const { data: inv } = await supabase
            .from('inventory')
            .select('*')
            .eq('branch_id', activeBranch.id)
            .eq('product_id', l.product_id)
            .maybeSingle();
          if (inv) {
            await supabase.from('inventory').update({ quantity: Number(inv.quantity) + l.quantity }).eq('id', inv.id);
          } else {
            await supabase.from('inventory').insert({
              business_id: activeBusiness.id,
              branch_id: activeBranch.id,
              product_id: l.product_id,
              quantity: l.quantity,
            });
          }
          await insertRow('stock_movements', {
            business_id: activeBusiness.id,
            branch_id: activeBranch.id,
            product_id: l.product_id,
            type: 'in',
            quantity: l.quantity,
            reference_type: 'purchase',
            reference_id: pur.id,
          });
        }
      }

      toast('success', `Purchase ${purchaseNumber} created`);
      setModalOpen(false);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to create purchase');
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Purchase & { supplier?: Supplier; purchase_items?: PurchaseItem[] }>[] = [
    { key: 'purchase_number', header: 'PO Number', sortable: true, render: (p) => <span className="font-semibold text-brand-text">{p.purchase_number}</span> },
    { key: 'supplier', header: 'Supplier', render: (p) => p.supplier?.name ?? '—' },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, sortValue: (p) => Number(p.total), render: (p) => <span className="font-semibold">{formatMoney(p.total, symbol)}</span> },
    { key: 'items', header: 'Items', align: 'right', render: (p) => <span className="text-brand-muted">{p.purchase_items?.length ?? 0}</span> },
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (p) => p.created_at, render: (p) => <span className="text-xs text-brand-muted">{formatDate(p.created_at)}</span> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (p) => <button onClick={() => setViewItem(p)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100"><Eye className="h-4 w-4" /></button>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Purchases" subtitle={activeBranch ? `Purchase orders at ${activeBranch.name}` : 'Purchase orders'} icon={<ShoppingCart className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Purchase</Button>} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="This Month" value={formatMoney(totalThisMonth, symbol)} icon={<ShoppingCart className="h-5 w-5" />} tone="primary" />
        <StatCard label="Total Orders" value={String((data ?? []).length)} icon={<ShoppingCart className="h-5 w-5" />} tone="sky" />
        <StatCard label="Branch" value={activeBranch?.name ?? '—'} icon={<ShoppingCart className="h-5 w-5" />} tone="emerald" />
      </div>

      <Card className="p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search purchases…" className="max-w-sm" /></Card>

      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
        <EmptyState icon={<ShoppingCart className="h-7 w-7" />} title="No purchases yet" description="Create a purchase order to restock your inventory from suppliers." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Purchase</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(p) => p.id} pageSize={12} />
      )}

      {/* New Purchase Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Purchase Order" size="xl" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving} disabled={cart.length === 0}>Create Purchase ({formatMoney(totals.total, symbol)})</Button></>}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Product picker */}
          <div className="space-y-3">
            <Select label="Supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">No supplier</option>
              {(suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Input label="Search products" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Type to search…" />
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-brand-border">
              {filteredProducts.map((p) => (
                <button key={p.id} onClick={() => addToCart(p)} className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-slate-50">
                  <div>
                    <p className="text-sm font-medium text-brand-text">{p.name}</p>
                    <p className="text-xs text-brand-muted">{p.sku ?? 'No SKU'}</p>
                  </div>
                  <span className="text-xs text-brand-muted">{formatMoney(p.cost_price, symbol)}</span>
                </button>
              ))}
              {filteredProducts.length === 0 && <p className="px-3 py-6 text-center text-sm text-brand-muted">No products found</p>}
            </div>
          </div>

          {/* Cart */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-brand-text">Order Items ({cart.length})</p>
              <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-32 h-8 text-xs">
                <option value="draft">Draft</option>
                <option value="received">Received</option>
                <option value="paid">Paid</option>
              </Select>
            </div>
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {cart.length === 0 ? <p className="py-8 text-center text-sm text-brand-muted">Add products to the order</p> : cart.map((l) => (
                <div key={l.product_id} className="flex items-center gap-2 rounded-lg border border-brand-border p-2">
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium text-brand-text">{l.name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <input type="number" min="0" step="0.001" value={l.quantity} onChange={(e) => updateCartLine(l.product_id, 'quantity', parseFloat(e.target.value) || 0)} className="h-7 w-16 rounded border border-brand-border px-2 text-xs" />
                      <span className="text-xs text-brand-muted">×</span>
                      <input type="number" min="0" step="0.01" value={l.cost_price} onChange={(e) => updateCartLine(l.product_id, 'cost_price', parseFloat(e.target.value) || 0)} className="h-7 w-20 rounded border border-brand-border px-2 text-xs" />
                    </div>
                  </div>
                  <span className="text-sm font-semibold">{formatMoney(l.quantity * l.cost_price, symbol)}</span>
                  <button onClick={() => removeFromCart(l.product_id)} className="rounded p-1 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
            <Textarea label="Note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
              <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{formatMoney(totals.subtotal, symbol)}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Tax</span><span>{formatMoney(totals.tax, symbol)}</span></div>
              <div className="flex justify-between border-t border-brand-border pt-1 font-bold"><span>Total</span><span>{formatMoney(totals.total, symbol)}</span></div>
            </div>
            {status !== 'draft' && <p className="text-xs text-primary-600">Stock will be added to {activeBranch?.name} on creation.</p>}
          </div>
        </div>
      </Modal>

      {/* View Purchase Modal */}
      <Modal open={!!viewItem} onClose={() => setViewItem(null)} title={viewItem?.purchase_number} size="md">
        {viewItem && (
          <div className="space-y-4">
            <div className="flex justify-between">
              <div>
                <p className="text-xs text-brand-muted">Supplier</p>
                <p className="text-sm font-medium">{viewItem.supplier?.name ?? '—'}</p>
              </div>
              <StatusBadge status={viewItem.status} />
            </div>
            <div className="rounded-lg border border-brand-border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50"><tr><th className="px-3 py-2 text-left text-xs font-semibold text-brand-muted">Item</th><th className="px-3 py-2 text-right text-xs">Qty</th><th className="px-3 py-2 text-right text-xs">Cost</th><th className="px-3 py-2 text-right text-xs">Total</th></tr></thead>
                <tbody>
                  {(viewItem.purchase_items ?? []).map((it) => (
                    <tr key={it.id} className="border-t border-brand-border/60">
                      <td className="px-3 py-2">{it.name}</td>
                      <td className="px-3 py-2 text-right">{it.quantity}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(it.cost_price, symbol)}</td>
                      <td className="px-3 py-2 text-right font-medium">{formatMoney(it.line_total, symbol)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{formatMoney(viewItem.subtotal, symbol)}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Tax</span><span>{formatMoney(viewItem.tax, symbol)}</span></div>
              <div className="flex justify-between border-t border-brand-border pt-1 font-bold"><span>Total</span><span>{formatMoney(viewItem.total, symbol)}</span></div>
            </div>
            <p className="text-xs text-brand-muted">Created {formatDateTime(viewItem.created_at)}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
