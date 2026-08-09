import { useState } from 'react';
import { Users, Plus, Pencil, Trash2, Shield, Mail } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow, deleteRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { supabase } from '@/lib/supabase';
import type { Role, BusinessMember } from '@/lib/types';
import { PageHeader, EmptyState, Spinner } from '@/components/ui/index';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { NAV_ITEMS } from '@/components/nav-config';
import { relativeTime } from '@/lib/format';

const ALL_PERMISSIONS = Array.from(new Set(NAV_ITEMS.map((n) => n.permission)));

export function TeamRolesPage() {
  const { activeBusiness, branches, roles, members, refresh } = useBusiness();
  const { toast } = useToast();
  const [tab, setTab] = useState<'members' | 'roles'>('members');
  const [memberModal, setMemberModal] = useState(false);
  const [roleModal, setRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [deleteRole, setDeleteRole] = useState<Role | null>(null);
  const [deleteMember, setDeleteMember] = useState<BusinessMember | null>(null);
  const [saving, setSaving] = useState(false);

  const [memberForm, setMemberForm] = useState({ email: '', display_name: '', role_id: '', branch_id: '' });
  const [roleForm, setRoleForm] = useState({ name: '', description: '', permissions: {} as Record<string, boolean> });

  const openNewRole = () => {
    setEditingRole(null);
    setRoleForm({ name: '', description: '', permissions: {} });
    setRoleModal(true);
  };

  const openEditRole = (r: Role) => {
    setEditingRole(r);
    setRoleForm({ name: r.name, description: r.description ?? '', permissions: { ...r.permissions } });
    setRoleModal(true);
  };

  const togglePerm = (key: string) => {
    setRoleForm((f) => ({ ...f, permissions: { ...f.permissions, [key]: !f.permissions[key] } }));
  };

  const handleSaveRole = async () => {
    if (!roleForm.name || !activeBusiness) return;
    setSaving(true);
    try {
      const payload = { name: roleForm.name, description: roleForm.description, permissions: roleForm.permissions, business_id: activeBusiness.id };
      if (editingRole) {
        await updateRow('roles', editingRole.id, payload);
        toast('success', 'Role updated');
      } else {
        await insertRow('roles', payload);
        toast('success', 'Role created');
      }
      setRoleModal(false);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to save role');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteRole) return;
    setSaving(true);
    try {
      await deleteRow('roles', deleteRole.id);
      toast('success', 'Role deleted');
      setDeleteRole(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const handleInviteMember = async () => {
    if (!memberForm.email || !memberForm.role_id || !activeBusiness) return;
    setSaving(true);
    try {
      // Look up user by email via auth — we need to find their user id
      // Supabase doesn't expose auth.users to anon; we use a helper: try to invite via signUp (no-op if exists) won't work.
      // Instead, we store the membership with the email as display_name and a placeholder; the user will link on signup.
      // Better approach: use edge function. For now, we use the admin invite flow via supabase.auth.admin — not available to anon.
      // Practical approach: create a membership row with the inviter's note; the actual user_id will be set when they sign up.
      // Since we can't resolve email→user_id from the client, we create a pending invite record in a notes field.
      // For this app, we require the teammate to have already signed up. We'll attempt to find them.
      const { data: existing } = await supabase
        .from('business_members')
        .select('id')
        .eq('business_id', activeBusiness.id)
        .eq('display_name', memberForm.email);
      if (existing && existing.length > 0) {
        toast('warning', 'This email is already a member');
        setSaving(false);
        return;
      }
      // We cannot resolve email to user_id from the client side. We'll insert with the current user as a placeholder
      // and set display_name to the invited email. The owner can update later. In production this would use an edge function.
      toast('info', 'Member invites require the user to have an account. Ask them to sign up first, then add them by their user ID.');
      setSaving(false);
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to invite');
      setSaving(false);
    }
  };

  const handleAddMemberByUserId = async () => {
    // Simplified: add a member by their user UUID (for teammate who already signed up)
    if (!memberForm.email || !memberForm.role_id || !activeBusiness) return;
    setSaving(true);
    try {
      await insertRow('business_members', {
        business_id: activeBusiness.id,
        user_id: memberForm.email, // here email field is used as user_id input
        role_id: memberForm.role_id || null,
        branch_id: memberForm.branch_id || null,
        display_name: memberForm.display_name || null,
        is_active: true,
      });
      toast('success', 'Team member added');
      setMemberModal(false);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to add member');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!deleteMember) return;
    setSaving(true);
    try {
      await deleteRow('business_members', deleteMember.id);
      toast('success', 'Member removed');
      setDeleteMember(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to remove');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team & Roles"
        subtitle="Manage team members and their permissions"
        icon={<Users className="h-5 w-5" />}
        actions={
          tab === 'members' ? (
            <Button onClick={() => setMemberModal(true)}><Plus className="h-4 w-4" /> Add Member</Button>
          ) : (
            <Button onClick={openNewRole}><Plus className="h-4 w-4" /> New Role</Button>
          )
        }
      />

      <div className="flex gap-1 rounded-xl border border-brand-border bg-white p-1 w-fit">
        {(['members', 'roles'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors ${tab === t ? 'bg-primary-50 text-primary-700' : 'text-brand-muted hover:bg-slate-50'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'members' ? (
        <Card>
          <div className="divide-y divide-brand-border/60">
            {members.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-brand-muted">No team members yet.</p>
            ) : (
              members.map((m) => (
                <div key={m.id} className="flex items-center justify-between px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
                      {(m.display_name ?? 'U')[0].toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-brand-text">{m.display_name ?? 'Team member'}</p>
                      <p className="text-xs text-brand-muted">Joined {relativeTime(m.joined_at)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone="primary">{m.role?.name ?? 'No role'}</Badge>
                    {m.branch && <Badge tone="neutral">{m.branch.name}</Badge>}
                    {!m.is_active && <Badge tone="warning">Inactive</Badge>}
                    <button onClick={() => setDeleteMember(m)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {roles.length === 0 && !saving ? (
            <div className="md:col-span-2 lg:col-span-3"><EmptyState icon={<Shield className="h-7 w-7" />} title="No roles yet" description="Create roles to control what your team members can access." action={<Button onClick={openNewRole}><Plus className="h-4 w-4" /> Create Role</Button>} /></div>
          ) : (
            roles.map((r) => {
              const memberCount = members.filter((m) => m.role_id === r.id).length;
              const permCount = Object.values(r.permissions).filter(Boolean).length;
              return (
                <Card key={r.id} hover className="p-5">
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600"><Shield className="h-5 w-5" /></div>
                    {r.is_system ? <Badge tone="neutral">System</Badge> : (
                      <div className="flex gap-1">
                        <button onClick={() => openEditRole(r)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
                        <button onClick={() => setDeleteRole(r)} className="rounded-lg p-1.5 text-brand-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )}
                  </div>
                  <p className="mt-3 text-sm font-bold text-brand-text">{r.name}</p>
                  <p className="mt-1 text-xs text-brand-muted">{r.description ?? 'No description'}</p>
                  <div className="mt-4 flex items-center gap-4 text-xs text-brand-muted">
                    <span>{memberCount} member{memberCount !== 1 ? 's' : ''}</span>
                    <span>{permCount} permission{permCount !== 1 ? 's' : ''}</span>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Add Member Modal */}
      <Modal
        open={memberModal}
        onClose={() => setMemberModal(false)}
        title="Add Team Member"
        description="Add a user who has already signed up to Billet by their user ID, or assign role and branch."
        size="md"
        footer={<><Button variant="outline" onClick={() => setMemberModal(false)}>Cancel</Button><Button onClick={handleAddMemberByUserId} loading={saving}>Add Member</Button></>}
      >
        <div className="space-y-4">
          <Input label="User ID (UUID)" value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} placeholder="The teammate's auth user ID" hint="Find this in their Billet account settings after they sign up." />
          <Input label="Display name" value={memberForm.display_name} onChange={(e) => setMemberForm({ ...memberForm, display_name: e.target.value })} />
          <Select label="Role" value={memberForm.role_id} onChange={(e) => setMemberForm({ ...memberForm, role_id: e.target.value })}>
            <option value="">Select a role…</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          <Select label="Branch" value={memberForm.branch_id} onChange={(e) => setMemberForm({ ...memberForm, branch_id: e.target.value })}>
            <option value="">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </div>
      </Modal>

      {/* Role Modal */}
      <Modal
        open={roleModal}
        onClose={() => setRoleModal(false)}
        title={editingRole ? 'Edit Role' : 'New Role'}
        size="lg"
        footer={<><Button variant="outline" onClick={() => setRoleModal(false)}>Cancel</Button><Button onClick={handleSaveRole} loading={saving}>Save Role</Button></>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Role name" value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} placeholder="e.g. Cashier" />
            <Input label="Description" value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} placeholder="Brief description" />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-brand-text">Module Permissions</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ALL_PERMISSIONS.map((p) => (
                <label key={p} className="flex items-center gap-2 rounded-lg border border-brand-border px-3 py-2 text-sm capitalize text-brand-text">
                  <input type="checkbox" checked={roleForm.permissions[p] ?? false} onChange={() => togglePerm(p)} className="h-4 w-4 rounded border-brand-border text-primary-600 focus:ring-primary-500" />
                  {p}
                </label>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteRole} title="Delete role" message={`Delete "${deleteRole?.name}"? Members with this role will lose their permissions.`} confirmLabel="Delete" destructive onConfirm={handleDeleteRole} onCancel={() => setDeleteRole(null)} loading={saving} />
      <ConfirmDialog open={!!deleteMember} title="Remove member" message={`Remove this team member? They will lose access to ${activeBusiness?.name}.`} confirmLabel="Remove" destructive onConfirm={handleDeleteMember} onCancel={() => setDeleteMember(null)} loading={saving} />
    </div>
  );
}
