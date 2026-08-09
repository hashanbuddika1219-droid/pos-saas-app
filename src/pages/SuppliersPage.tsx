import { useState, useMemo } from 'react';
import { Truck, Plus, Pencil, Trash2 } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { formatDate } from '@/lib/format';
import type { Supplier } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

const empty = { name: '', email: '', phone: '', address: '', city: '', contact_person: '', notes: '' };

export function SuppliersPage() {
  const { activeBusiness } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Supplier>(
    (s, bid) => s.from('suppliers').select('*').eq('business_id', bid).order('created_at', { ascending: false }),
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(empty);

  const filtered = useMemo(() => {
    if (!search) return data ?? [];
    const q = search.toLowerCase();
    return (data ?? []).filter((s) => s.name.toLowerCase().includes(q) || (s.email ?? '').toLowerCase().includes(q));
  }, [data, search]);

  const openNew = () => { setEditing(null); setForm(empty); setModalOpen(true); };
  const openEdit = (s: Supplier) => { setEditing(s); setForm({ name: s.name, email: s.email ?? '', phone: s.phone ?? '', address: s.address ?? '', city: s.city ?? '', contact_person: s.contact_person ?? '', notes: s.notes ?? '' }); setModalOpen(true); };

  const handleSave = async () => {
    if (!form.name || !activeBusiness) return;
    setSaving(true);
    try {
      if (editing) {
        await updateRow('suppliers', editing.id, form);
        toast('success', 'Supplier updated');
      } else {
        await insertRow('suppliers', { ...form, business_id: activeBusiness.id });
        toast('success', 'Supplier added');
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
      await deleteRow('suppliers', deleteTarget.id);
      toast('success', 'Supplier deleted');
      setDeleteTarget(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Supplier>[] = [
    {
      key: 'name',
      header: 'Supplier',
      sortable: true,
      sortValue: (s) => s.name,
      render: (s) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600"><Truck className="h-4 w-4" /></div>
          <div>
            <p className="font-semibold text-brand-text">{s.name}</p>
            <p className="text-xs text-brand-muted">{s.contact_person ?? 'No contact'}</p>
          </div>
        </div>
      ),
    },
    { key: 'email', header: 'Email', render: (s) => s.email ?? '—' },
    { key: 'phone', header: 'Phone', render: (s) => s.phone ?? '—' },
    { key: 'city', header: 'City', render: (s) => s.city ?? '—' },
    { key: 'created_at', header: 'Added', sortable: true, sortValue: (s) => s.created_at, render: (s) => <span className="text-xs text-brand-muted">{formatDate(s.created_at)}</span> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (s) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => openEdit(s)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
          <button onClick={() => setDeleteTarget(s)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Suppliers" subtitle="Manage your supplier directory" icon={<Truck className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Supplier</Button>} />
      <Card className="p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search suppliers…" className="max-w-sm" /></Card>
      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
        <EmptyState icon={<Truck className="h-7 w-7" />} title="No suppliers yet" description="Add suppliers to track your purchase orders and contacts." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add Supplier</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(s) => s.id} pageSize={12} />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Supplier' : 'New Supplier'} size="md" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Save</Button></>}>
        <div className="space-y-4">
          <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Contact person" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <Input label="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          <Textarea label="Address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Textarea label="Notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteTarget} title="Delete supplier" message={`Delete "${deleteTarget?.name}"? Their purchases will remain but be unlinked.`} confirmLabel="Delete" destructive onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} loading={saving} />
    </div>
  );
}
