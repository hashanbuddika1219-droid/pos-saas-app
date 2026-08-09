import { useState, useMemo } from 'react';
import { Wallet, Plus, Pencil, Trash2 } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { formatMoney, formatDate, todayISO } from '@/lib/format';
import type { Expense } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner, StatCard } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { BarChart } from '@/components/ui/Charts';

const CATEGORIES = ['Rent', 'Utilities', 'Salaries', 'Supplies', 'Marketing', 'Transport', 'Maintenance', 'Insurance', 'Taxes', 'Other'];
const METHODS = ['cash', 'card', 'bank', 'credit'];

const empty = { category: 'Rent', description: '', amount: 0, expense_date: todayISO(), payment_method: 'cash' };

export function ExpensesPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Expense>(
    (s, bid, brId) => s.from('expenses').select('*, branch:branches(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('expense_date', { ascending: false }),
  );
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(empty);

  const symbol = activeBusiness?.currency_symbol ?? '$';

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (search) list = list.filter((e) => (e.description ?? '').toLowerCase().includes(search.toLowerCase()) || e.category.toLowerCase().includes(search.toLowerCase()));
    if (catFilter) list = list.filter((e) => e.category === catFilter);
    return list;
  }, [data, search, catFilter]);

  const totalThisMonth = useMemo(() => {
    const now = new Date();
    const ms = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return (data ?? []).filter((e) => new Date(e.expense_date).getTime() >= ms).reduce((s, e) => s + Number(e.amount), 0);
  }, [data]);

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    (data ?? []).forEach((e) => { map[e.category] = (map[e.category] || 0) + Number(e.amount); });
    return Object.entries(map).map(([label, value]) => ({ label: label.slice(0, 10), value })).sort((a, b) => b.value - a.value).slice(0, 8);
  }, [data]);

  const openNew = () => { setEditing(null); setForm(empty); setModalOpen(true); };
  const openEdit = (e: Expense) => { setEditing(e); setForm({ category: e.category, description: e.description ?? '', amount: Number(e.amount), expense_date: e.expense_date, payment_method: e.payment_method }); setModalOpen(true); };

  const handleSave = async () => {
    if (!form.amount || !activeBusiness || !activeBranch) return;
    setSaving(true);
    try {
      const payload = { ...form, amount: Number(form.amount), business_id: activeBusiness.id, branch_id: activeBranch.id };
      if (editing) {
        await updateRow('expenses', editing.id, payload);
        toast('success', 'Expense updated');
      } else {
        await insertRow('expenses', payload);
        toast('success', 'Expense recorded');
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
      await deleteRow('expenses', deleteTarget.id);
      toast('success', 'Expense deleted');
      setDeleteTarget(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Expense>[] = [
    { key: 'expense_date', header: 'Date', sortable: true, sortValue: (e) => e.expense_date, render: (e) => <span className="text-sm">{formatDate(e.expense_date)}</span> },
    {
      key: 'category',
      header: 'Category',
      sortable: true,
      render: (e) => <Badge tone="info">{e.category}</Badge>,
    },
    { key: 'description', header: 'Description', render: (e) => e.description ?? '—' },
    { key: 'payment_method', header: 'Method', render: (e) => <span className="capitalize text-brand-muted">{e.payment_method}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, sortValue: (e) => Number(e.amount), render: (e) => <span className="font-semibold text-brand-text">{formatMoney(e.amount, symbol)}</span> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => openEdit(e)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
          <button onClick={() => setDeleteTarget(e)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Expenses" subtitle={activeBranch ? `Expenses at ${activeBranch.name}` : 'Track business expenses'} icon={<Wallet className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Expense</Button>} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="This Month" value={formatMoney(totalThisMonth, symbol)} icon={<Wallet className="h-5 w-5" />} tone="accent" />
        <StatCard label="Total Records" value={String((data ?? []).length)} icon={<Wallet className="h-5 w-5" />} tone="primary" />
        <StatCard label="Branch" value={activeBranch?.name ?? '—'} icon={<Wallet className="h-5 w-5" />} tone="sky" />
      </div>

      {byCategory.length > 0 && (
        <Card>
          <div className="px-5 py-4 border-b border-brand-border"><h3 className="text-sm font-semibold text-brand-text">Expenses by Category</h3></div>
          <div className="p-5"><BarChart data={byCategory} height={200} color="#f59e0b" formatValue={(v) => formatMoney(v, symbol)} /></div>
        </Card>
      )}

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchInput value={search} onChange={setSearch} placeholder="Search expenses…" className="flex-1" />
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="sm:w-48">
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </div>
      </Card>

      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
        <EmptyState icon={<Wallet className="h-7 w-7" />} title="No expenses yet" description="Record your business expenses to track profitability." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add Expense</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(e) => e.id} pageSize={12} />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Expense' : 'New Expense'} size="md" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Save</Button></>}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Input label="Date" type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
          </div>
          <Input label="Amount" type="number" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
          <Select label="Payment method" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
            {METHODS.map((m) => <option key={m} value={m} className="capitalize">{m}</option>)}
          </Select>
          <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteTarget} title="Delete expense" message="Delete this expense record? This cannot be undone." confirmLabel="Delete" destructive onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} loading={saving} />
    </div>
  );
}
