import { useState } from 'react';
import { Tags, Plus, Pencil, Trash2 } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import type { Category } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

const COLORS = ['#0d7c66', '#0ea5e9', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#6366f1'];

export function CategoriesPage() {
  const { activeBusiness } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Category>(
    (s, bid) => s.from('categories').select('*').eq('business_id', bid).order('name', { ascending: true }),
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', color: COLORS[0] });

  const filtered = (data ?? []).filter((c) => c.name.toLowerCase().includes(search.toLowerCase()));

  const openNew = () => { setEditing(null); setForm({ name: '', description: '', color: COLORS[0] }); setModalOpen(true); };
  const openEdit = (c: Category) => { setEditing(c); setForm({ name: c.name, description: c.description ?? '', color: c.color }); setModalOpen(true); };

  const handleSave = async () => {
    if (!form.name || !activeBusiness) return;
    setSaving(true);
    try {
      if (editing) {
        await updateRow('categories', editing.id, form);
        toast('success', 'Category updated');
      } else {
        await insertRow('categories', { ...form, business_id: activeBusiness.id });
        toast('success', 'Category created');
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
      await deleteRow('categories', deleteTarget.id);
      toast('success', 'Category deleted');
      setDeleteTarget(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Categories" subtitle="Organize your products into categories" icon={<Tags className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Category</Button>} />

      <Card className="p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search categories…" className="max-w-sm" /></Card>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Tags className="h-7 w-7" />} title="No categories yet" description="Create categories to organize your product catalog." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add Category</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((c) => (
            <Card key={c.id} hover className="p-5">
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: c.color }}>
                  <Tags className="h-5 w-5" />
                </div>
                <div className="flex gap-1">
                  <button onClick={() => openEdit(c)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => setDeleteTarget(c)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <p className="mt-3 text-sm font-bold text-brand-text">{c.name}</p>
              <p className="mt-1 text-xs text-brand-muted">{c.description ?? 'No description'}</p>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Category' : 'New Category'} size="md" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Save</Button></>}>
        <div className="space-y-4">
          <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Electronics" />
          <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div>
            <p className="mb-2 text-xs font-medium text-brand-text">Color</p>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((color) => (
                <button key={color} onClick={() => setForm({ ...form, color })} className={`h-8 w-8 rounded-lg transition-transform ${form.color === color ? 'ring-2 ring-offset-2 ring-brand-text scale-110' : ''}`} style={{ backgroundColor: color }} />
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteTarget} title="Delete category" message={`Delete "${deleteTarget?.name}"? Products in this category will be uncategorized but not deleted.`} confirmLabel="Delete" destructive onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} loading={saving} />
    </div>
  );
}
