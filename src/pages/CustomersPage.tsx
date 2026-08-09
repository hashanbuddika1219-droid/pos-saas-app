import { useState, useMemo } from 'react';
import { UserRound, Plus, Pencil, Trash2, Mail, Phone, MapPin } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { formatMoney, formatDate } from '@/lib/format';
import type { Customer } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

const empty = { name: '', email: '', phone: '', address: '', city: '', tax_id: '', notes: '' };

export function CustomersPage() {
  const { activeBusiness } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Customer>(
    (s, bid) => s.from('customers').select('*').eq('business_id', bid).order('created_at', { ascending: false }),
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(empty);

  const symbol = activeBusiness?.currency_symbol ?? '$';
  const filtered = useMemo(() => {
    if (!search) return data ?? [];
    const q = search.toLowerCase();
    return (data ?? []).filter((c) => c.name.toLowerCase().includes(q) || (c.email ?? '').toLowerCase().includes(q) || (c.phone ?? '').includes(q));
  }, [data, search]);

  const openNew = () => { setEditing(null); setForm(empty); setModalOpen(true); };
  const openEdit = (c: Customer) => { setEditing(c); setForm({ name: c.name, email: c.email ?? '', phone: c.phone ?? '', address: c.address ?? '', city: c.city ?? '', tax_id: c.tax_id ?? '', notes: c.notes ?? '' }); setModalOpen(true); };

  const handleSave = async () => {
    if (!form.name || !activeBusiness) return;
    setSaving(true);
    try {
      if (editing) {
        await updateRow('customers', editing.id, form);
        toast('success', 'Customer updated');
      } else {
        await insertRow('customers', { ...form, business_id: activeBusiness.id });
        toast('success', 'Customer added');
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
      await deleteRow('customers', deleteTarget.id);
      toast('success', 'Customer deleted');
      setDeleteTarget(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Customer>[] = [
    {
      key: 'name',
      header: 'Customer',
      sortable: true,
      sortValue: (c) => c.name,
      render: (c) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-50 text-sm font-semibold text-primary-700">{c.name[0].toUpperCase()}</div>
          <div>
            <p className="font-semibold text-brand-text">{c.name}</p>
            <p className="text-xs text-brand-muted">{c.email ?? 'No email'}</p>
          </div>
        </div>
      ),
    },
    { key: 'phone', header: 'Phone', render: (c) => c.phone ?? '—' },
    { key: 'city', header: 'City', render: (c) => c.city ?? '—' },
    {
      key: 'credit_balance',
      header: 'Credit Balance',
      align: 'right',
      sortable: true,
      sortValue: (c) => Number(c.credit_balance),
      render: (c) => {
        const bal = Number(c.credit_balance);
        if (bal > 0) return <Badge tone="warning">{formatMoney(bal, symbol)}</Badge>;
        if (bal < 0) return <Badge tone="success">{formatMoney(Math.abs(bal), symbol)}</Badge>;
        return <span className="text-brand-muted">—</span>;
      },
    },
    { key: 'created_at', header: 'Added', sortable: true, sortValue: (c) => c.created_at, render: (c) => <span className="text-xs text-brand-muted">{formatDate(c.created_at)}</span> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (c) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => openEdit(c)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
          <button onClick={() => setDeleteTarget(c)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Customers" subtitle="Your customer directory" icon={<UserRound className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Customer</Button>} />
      <Card className="p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search customers…" className="max-w-sm" /></Card>
      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
        <EmptyState icon={<UserRound className="h-7 w-7" />} title="No customers yet" description="Add customers to track sales, credit balances, and contact info." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add Customer</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(c) => c.id} pageSize={12} />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Customer' : 'New Customer'} size="md" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Save</Button></>}>
        <div className="space-y-4">
          <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            <Input label="Tax ID" value={form.tax_id} onChange={(e) => setForm({ ...form, tax_id: e.target.value })} />
          </div>
          <Textarea label="Address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Textarea label="Notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteTarget} title="Delete customer" message={`Delete "${deleteTarget?.name}"? Their invoices will remain but be unlinked.`} confirmLabel="Delete" destructive onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} loading={saving} />
    </div>
  );
}
