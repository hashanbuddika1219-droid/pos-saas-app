import { useState, useMemo } from 'react';
import { Package, Plus, Pencil, Trash2, Barcode, Search } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { formatMoney, formatNumber } from '@/lib/format';
import type { Product, Category } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner, StatCard } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

const emptyForm = {
  name: '', description: '', sku: '', barcode: '', unit: 'pcs',
  cost_price: 0, selling_price: 0, tax_rate: 0, low_stock_threshold: 10,
  category_id: '', is_active: true,
};

export function ProductsPage() {
  const { activeBusiness } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Product & { category?: Category }>(
    (s, bid) => s.from('products').select('*, category:categories(*)').eq('business_id', bid).order('name', { ascending: true }),
  );
  const { data: categories } = useBusinessQuery<Category>((s, bid) => s.from('categories').select('*').eq('business_id', bid));
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [barcodeScan, setBarcodeScan] = useState('');

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || (p.barcode ?? '').includes(q));
    }
    if (categoryFilter) list = list.filter((p) => p.category_id === categoryFilter);
    return list;
  }, [data, search, categoryFilter]);

  const openNew = () => { setEditing(null); setForm(emptyForm); setModalOpen(true); };
  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name, description: p.description ?? '', sku: p.sku ?? '', barcode: p.barcode ?? '',
      unit: p.unit, cost_price: Number(p.cost_price), selling_price: Number(p.selling_price),
      tax_rate: Number(p.tax_rate), low_stock_threshold: p.low_stock_threshold,
      category_id: p.category_id ?? '', is_active: p.is_active,
    });
    setModalOpen(true);
  };

  const handleBarcodeScan = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && barcodeScan) {
      const found = (data ?? []).find((p) => p.barcode === barcodeScan);
      if (found) { openEdit(found); setBarcodeScan(''); }
      else toast('warning', 'No product with that barcode');
    }
  };

  const handleSave = async () => {
    if (!form.name || !activeBusiness) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        cost_price: Number(form.cost_price),
        selling_price: Number(form.selling_price),
        tax_rate: Number(form.tax_rate),
        category_id: form.category_id || null,
        business_id: activeBusiness.id,
      };
      if (editing) {
        const { id, ...rest } = payload;
        void id;
        await updateRow('products', editing.id, rest);
        toast('success', 'Product updated');
      } else {
        await insertRow('products', payload);
        toast('success', 'Product created');
      }
      setModalOpen(false);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteRow('products', deleteTarget.id);
      toast('success', 'Product deleted');
      setDeleteTarget(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const symbol = activeBusiness?.currency_symbol ?? '$';
  const totalProducts = (data ?? []).length;
  const avgPrice = totalProducts > 0 ? (data ?? []).reduce((s, p) => s + Number(p.selling_price), 0) / totalProducts : 0;
  const avgMargin = totalProducts > 0
    ? (data ?? []).reduce((s, p) => {
        const cost = Number(p.cost_price);
        const sell = Number(p.selling_price);
        return s + (sell > 0 ? ((sell - cost) / sell) * 100 : 0);
      }, 0) / totalProducts
    : 0;

  const columns: Column<Product & { category?: Category }>[] = [
    {
      key: 'name',
      header: 'Product',
      sortable: true,
      sortValue: (p) => p.name,
      render: (p) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><Package className="h-4 w-4" /></div>
          <div>
            <p className="font-semibold text-brand-text">{p.name}</p>
            <p className="text-xs text-brand-muted">{p.sku ?? 'No SKU'} · {p.unit}</p>
          </div>
        </div>
      ),
    },
    { key: 'category', header: 'Category', render: (p) => p.category ? <Badge tone="info">{p.category.name}</Badge> : <span className="text-brand-muted">—</span> },
    { key: 'barcode', header: 'Barcode', render: (p) => p.barcode ? <span className="font-mono text-xs">{p.barcode}</span> : '—' },
    { key: 'cost_price', header: 'Cost', align: 'right', sortable: true, sortValue: (p) => Number(p.cost_price), render: (p) => formatMoney(p.cost_price, symbol) },
    { key: 'selling_price', header: 'Price', align: 'right', sortable: true, sortValue: (p) => Number(p.selling_price), render: (p) => <span className="font-semibold">{formatMoney(p.selling_price, symbol)}</span> },
    {
      key: 'margin',
      header: 'Margin',
      align: 'right',
      render: (p) => {
        const margin = Number(p.selling_price) > 0 ? ((Number(p.selling_price) - Number(p.cost_price)) / Number(p.selling_price)) * 100 : 0;
        return <Badge tone={margin >= 30 ? 'success' : margin >= 15 ? 'warning' : 'danger'}>{margin.toFixed(1)}%</Badge>;
      },
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (p) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => openEdit(p)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100 hover:text-brand-text"><Pencil className="h-4 w-4" /></button>
          <button onClick={() => setDeleteTarget(p)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Products" subtitle="Manage your product catalog" icon={<Package className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Product</Button>} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total Products" value={formatNumber(totalProducts)} icon={<Package className="h-5 w-5" />} tone="primary" />
        <StatCard label="Avg. Selling Price" value={formatMoney(avgPrice, symbol)} icon={<Package className="h-5 w-5" />} tone="sky" />
        <StatCard label="Avg. Profit Margin" value={`${avgMargin.toFixed(1)}%`} icon={<Package className="h-5 w-5" />} tone="emerald" />
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, SKU, or barcode…" className="flex-1" />
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
            <input
              type="text"
              value={barcodeScan}
              onChange={(e) => setBarcodeScan(e.target.value)}
              onKeyDown={handleBarcodeScan}
              placeholder="Scan barcode & press Enter…"
              className="h-10 w-full rounded-lg border border-brand-border bg-white pl-9 pr-3.5 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/15 sm:w-56"
            />
          </div>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="sm:w-48">
            <option value="">All categories</option>
            {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
      </Card>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Package className="h-7 w-7" />} title="No products yet" description="Add your first product to start selling." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add Product</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(p) => p.id} pageSize={15} />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Product' : 'New Product'} size="lg" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Save</Button></>}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select label="Category" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
              <option value="">Uncategorized</option>
              {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Input label="SKU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            <Input label="Barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
            <Input label="Unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            <Input label="Low-stock alert" type="number" value={form.low_stock_threshold} onChange={(e) => setForm({ ...form, low_stock_threshold: parseInt(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Cost price" type="number" step="0.01" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: parseFloat(e.target.value) || 0 })} />
            <Input label="Selling price" type="number" step="0.01" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: parseFloat(e.target.value) || 0 })} />
            <Input label="Tax rate (%)" type="number" step="0.01" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: parseFloat(e.target.value) || 0 })} />
          </div>
          {form.selling_price > 0 && form.cost_price > 0 && (
            <div className="rounded-lg bg-primary-50 px-4 py-3 text-sm text-primary-700">
              Profit per unit: <strong>{formatMoney(Number(form.selling_price) - Number(form.cost_price), symbol)}</strong>
              {' · '}Margin: <strong>{(((Number(form.selling_price) - Number(form.cost_price)) / Number(form.selling_price)) * 100).toFixed(1)}%</strong>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteTarget} title="Delete product" message={`Delete "${deleteTarget?.name}"? This cannot be undone.`} confirmLabel="Delete" destructive onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} loading={saving} />
    </div>
  );
}
