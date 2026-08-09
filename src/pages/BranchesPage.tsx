import { useState } from 'react';
import { Store, Plus, Pencil, Trash2, Star } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import type { Branch } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export function BranchesPage() {
  const { activeBusiness } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Branch>(
    (s, bid) => s.from('branches').select('*').eq('business_id', bid).order('is_headquarters', { ascending: false }),
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Branch | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', code: '', address: '', city: '', phone: '', email: '', is_headquarters: false });

  const filtered = (data ?? []).filter((b) =>
    b.name.toLowerCase().includes(search.toLowerCase()) || (b.city ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', code: '', address: '', city: '', phone: '', email: '', is_headquarters: false });
    setModalOpen(true);
  };

  const openEdit = (b: Branch) => {
    setEditing(b);
    setForm({ name: b.name, code: b.code ?? '', address: b.address ?? '', city: b.city ?? '', phone: b.phone ?? '', email: b.email ?? '', is_headquarters: b.is_headquarters });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name || !activeBusiness) return;
    setSaving(true);
    try {
      if (editing) {
        await updateRow('branches', editing.id, { ...form, is_headquarters: form.is_headquarters });
        toast('success', 'Branch updated');
      } else {
        await insertRow('branches', { ...form, business_id: activeBusiness.id });
        toast('success', 'Branch created');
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
      await deleteRow('branches', deleteTarget.id);
      toast('success', 'Branch deleted');
      setDeleteTarget(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Branch>[] = [
    {
      key: 'name',
      header: 'Branch',
      sortable: true,
      render: (b) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-600"><Store className="h-4 w-4" /></div>
          <div>
            <p className="font-semibold text-brand-text">{b.name}</p>
            <p className="text-xs text-brand-muted">{b.code || '—'}</p>
          </div>
        </div>
      ),
    },
    { key: 'city', header: 'City', sortable: true, render: (b) => b.city || '—' },
    { key: 'phone', header: 'Phone', render: (b) => b.phone || '—' },
    {
      key: 'is_headquarters',
      header: 'Type',
      render: (b) => (b.is_headquarters ? <Badge tone="primary"><Star className="h-3 w-3" /> Headquarters</Badge> : <Badge tone="neutral">Branch</Badge>),
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (b) => <Badge tone={b.is_active ? 'success' : 'neutral'}>{b.is_active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (b) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => openEdit(b)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100 hover:text-brand-text"><Pencil className="h-4 w-4" /></button>
          {!b.is_headquarters && (
            <button onClick={() => setDeleteTarget(b)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        subtitle="Manage your business locations"
        icon={<Store className="h-5 w-5" />}
        actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Branch</Button>}
      />

      <Card className="p-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search branches…" className="max-w-sm" />
      </Card>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Store className="h-7 w-7" />} title="No branches yet" description="Add your first branch to start managing inventory and sales across locations." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add Branch</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(b) => b.id} />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Branch' : 'New Branch'}
        size="md"
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Save</Button></>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Downtown Branch" />
            <Input label="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="DT-01" />
          </div>
          <Textarea label="Address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <label className="flex items-center gap-2 text-sm text-brand-text">
            <input type="checkbox" checked={form.is_headquarters} onChange={(e) => setForm({ ...form, is_headquarters: e.target.checked })} className="h-4 w-4 rounded border-brand-border text-primary-600 focus:ring-primary-500" />
            Set as headquarters
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete branch"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? All inventory and transactions for this branch will also be removed.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={saving}
      />
    </div>
  );
}
