import { useState, useMemo } from 'react';
import { CreditCard, Plus } from 'lucide-react';
import { useBusinessQuery, insertRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { formatMoney, formatDateTime } from '@/lib/format';
import type { Payment, Invoice, Customer } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner, StatCard } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

const METHODS = ['cash', 'card', 'bank', 'credit'] as const;

export function PaymentsPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Payment & { invoice?: Invoice; customer?: Customer }>(
    (s, bid, brId) => s.from('payments').select('*, invoice:invoices(*), customer:customers(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const { data: invoices } = useBusinessQuery<Invoice>((s, bid, brId) => s.from('invoices').select('*').eq('business_id', bid).eq('branch_id', brId ?? '').in('status', ['unpaid', 'partial']).order('created_at', { ascending: false }));
  const { data: customers } = useBusinessQuery<Customer>((s, bid) => s.from('customers').select('*').eq('business_id', bid));

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ invoice_id: '', customer_id: '', amount: 0, method: 'cash' as typeof METHODS[number], reference: '', note: '' });

  const symbol = activeBusiness?.currency_symbol ?? '$';

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((p) => (p.invoice?.invoice_number ?? '').toLowerCase().includes(q) || (p.customer?.name ?? '').toLowerCase().includes(q) || (p.reference ?? '').toLowerCase().includes(q));
    }
    if (methodFilter) list = list.filter((p) => p.method === methodFilter);
    return list;
  }, [data, search, methodFilter]);

  const stats = useMemo(() => {
    const total = (data ?? []).reduce((s, p) => s + Number(p.amount), 0);
    const byMethod: Record<string, number> = {};
    (data ?? []).forEach((p) => { byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount); });
    return { total, byMethod };
  }, [data]);

  const openNew = () => { setForm({ invoice_id: '', customer_id: '', amount: 0, method: 'cash', reference: '', note: '' }); setModalOpen(true); };

  const handleSave = async () => {
    if (!form.amount || !activeBusiness || !activeBranch) return;
    if (!form.invoice_id && !form.customer_id) { toast('warning', 'Select an invoice or customer'); return; }
    setSaving(true);
    try {
      await insertRow('payments', {
        business_id: activeBusiness.id,
        branch_id: activeBranch.id,
        invoice_id: form.invoice_id || null,
        customer_id: form.customer_id || null,
        amount: Number(form.amount),
        method: form.method,
        reference: form.reference || null,
        note: form.note || null,
      });

      // If linked to invoice, update paid amount and status
      if (form.invoice_id) {
        const inv = (invoices ?? []).find((i) => i.id === form.invoice_id);
        if (inv) {
          const newPaid = Number(inv.paid_amount) + Number(form.amount);
          const newStatus: Invoice['status'] = newPaid >= Number(inv.total) ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
          const { updateRow } = await import('@/lib/hooks');
          await updateRow('invoices', inv.id, { paid_amount: newPaid, status: newStatus });
        }
      }

      toast('success', 'Payment recorded');
      setModalOpen(false);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Payment & { invoice?: Invoice; customer?: Customer }>[] = [
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (p) => p.created_at, render: (p) => <span className="text-xs text-brand-muted">{formatDateTime(p.created_at)}</span> },
    { key: 'invoice', header: 'Invoice', render: (p) => p.invoice?.invoice_number ?? '—' },
    { key: 'customer', header: 'Customer', render: (p) => p.customer?.name ?? '—' },
    { key: 'method', header: 'Method', sortable: true, render: (p) => <Badge tone="info" className="capitalize">{p.method}</Badge> },
    { key: 'reference', header: 'Reference', render: (p) => p.reference ?? '—' },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, sortValue: (p) => Number(p.amount), render: (p) => <span className="font-semibold text-emerald-600">{formatMoney(p.amount, symbol)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" subtitle={activeBranch ? `Payments at ${activeBranch.name}` : 'All payments'} icon={<CreditCard className="h-5 w-5" />} actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> Record Payment</Button>} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Collected" value={formatMoney(stats.total, symbol)} icon={<CreditCard className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Cash" value={formatMoney(stats.byMethod.cash ?? 0, symbol)} icon={<CreditCard className="h-5 w-5" />} tone="primary" />
        <StatCard label="Card" value={formatMoney(stats.byMethod.card ?? 0, symbol)} icon={<CreditCard className="h-5 w-5" />} tone="sky" />
        <StatCard label="Bank" value={formatMoney(stats.byMethod.bank ?? 0, symbol)} icon={<CreditCard className="h-5 w-5" />} tone="violet" />
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchInput value={search} onChange={setSearch} placeholder="Search payments…" className="flex-1" />
          <Select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="sm:w-40">
            <option value="">All methods</option>
            {METHODS.map((m) => <option key={m} value={m} className="capitalize">{m}</option>)}
          </Select>
        </div>
      </Card>

      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
        <EmptyState icon={<CreditCard className="h-7 w-7" />} title="No payments yet" description="Payments are recorded automatically from POS sales, or add manual payments here." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Record Payment</Button>} />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(p) => p.id} pageSize={12} />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Payment" size="md" footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSave} loading={saving}>Record</Button></>}>
        <div className="space-y-4">
          <Select label="Invoice (outstanding)" value={form.invoice_id} onChange={(e) => {
            const inv = (invoices ?? []).find((i) => i.id === e.target.value);
            setForm({ ...form, invoice_id: e.target.value, customer_id: inv?.customer_id ?? form.customer_id, amount: inv ? Number(inv.total) - Number(inv.paid_amount) : form.amount });
          }}>
            <option value="">No invoice</option>
            {(invoices ?? []).map((i) => <option key={i.id} value={i.id}>{i.invoice_number} — {formatMoney(Number(i.total) - Number(i.paid_amount), symbol)} due</option>)}
          </Select>
          <Select label="Customer" value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>
            <option value="">No customer</option>
            {(customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Amount" type="number" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
            <Select label="Method" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as typeof METHODS[number] })}>
              {METHODS.map((m) => <option key={m} value={m} className="capitalize">{m}</option>)}
            </Select>
          </div>
          <Input label="Reference" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Transaction ID (optional)" />
          <Input label="Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Optional note" />
        </div>
      </Modal>
    </div>
  );
}
