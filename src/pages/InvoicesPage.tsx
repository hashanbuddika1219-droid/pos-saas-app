import { useState, useMemo } from 'react';
import { FileText, Eye, Printer, FileDown, RotateCcw } from 'lucide-react';
import { useBusinessQuery, updateRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { supabase } from '@/lib/supabase';
import { formatMoney, formatDateTime } from '@/lib/format';
import type { Invoice, InvoiceItem, Customer, Payment } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner, StatCard } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Input';
import { Badge, StatusBadge } from '@/components/ui/Badge';

export function InvoicesPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const { toast } = useToast();
  const { data, loading, refresh } = useBusinessQuery<Invoice & { customer?: Customer; invoice_items?: InvoiceItem[]; payments?: Payment[] }>(
    (s, bid, brId) => s.from('invoices').select('*, customer:customers(*), invoice_items(*), payments(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [viewItem, setViewItem] = useState<(Invoice & { customer?: Customer; invoice_items?: InvoiceItem[]; payments?: Payment[] }) | null>(null);
  const [returnModal, setReturnModal] = useState<(Invoice & { customer?: Customer; invoice_items?: InvoiceItem[] }) | null>(null);
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [processing, setProcessing] = useState(false);

  const symbol = activeBusiness?.currency_symbol ?? '$';
  const taxLabel = activeBusiness?.tax_label ?? 'Tax';

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((i) => i.invoice_number.toLowerCase().includes(q) || (i.customer?.name ?? '').toLowerCase().includes(q));
    }
    if (statusFilter) list = list.filter((i) => i.status === statusFilter);
    return list;
  }, [data, search, statusFilter]);

  const stats = useMemo(() => {
    const valid = (data ?? []).filter((i) => i.status !== 'void');
    const totalSales = valid.reduce((s, i) => s + Number(i.total), 0);
    const paid = valid.reduce((s, i) => s + Number(i.paid_amount), 0);
    const outstanding = totalSales - paid;
    const count = valid.length;
    return { totalSales, paid, outstanding, count };
  }, [data]);

  const openReturn = (inv: Invoice & { customer?: Customer; invoice_items?: InvoiceItem[] }) => {
    setReturnItems({});
    setReturnReason('');
    setReturnModal(inv);
  };

  const handleProcessReturn = async () => {
    if (!returnModal || !activeBusiness || !activeBranch) return;
    const items = (returnModal.invoice_items ?? []).filter((it) => returnItems[it.id] > 0);
    if (items.length === 0) { toast('warning', 'Select items to return'); return; }
    setProcessing(true);
    try {
      const total = items.reduce((s, it) => s + (Number(it.unit_price) * returnItems[it.id] - Number(it.discount) * returnItems[it.id] / Number(it.quantity)), 0);
      const returnNumber = `RET-${Date.now().toString().slice(-6)}`;

      await supabase.from('returns').insert({
        business_id: activeBusiness.id,
        branch_id: activeBranch.id,
        invoice_id: returnModal.id,
        return_number: returnNumber,
        total,
        reason: returnReason,
        items: items.map((it) => ({ ...it, quantity: returnItems[it.id] })),
      });

      // Restore inventory
      for (const it of items) {
        const { data: inv } = await supabase.from('inventory').select('*').eq('branch_id', activeBranch.id).eq('product_id', it.product_id).maybeSingle();
        if (inv) {
          await supabase.from('inventory').update({ quantity: Number(inv.quantity) + returnItems[it.id] }).eq('id', inv.id);
        }
        await supabase.from('stock_movements').insert({
          business_id: activeBusiness.id,
          branch_id: activeBranch.id,
          product_id: it.product_id ?? '',
          type: 'in',
          quantity: returnItems[it.id],
          reference_type: 'return',
          note: `Return for ${returnModal.invoice_number}`,
        });
      }

      // Update invoice paid_amount and status
      const newPaid = Math.max(0, Number(returnModal.paid_amount) - total);
      const newStatus: Invoice['status'] = newPaid <= 0 ? 'unpaid' : newPaid < Number(returnModal.total) ? 'partial' : 'paid';
      await updateRow('invoices', returnModal.id, { paid_amount: newPaid, status: newStatus });

      toast('success', `Return ${returnNumber} processed`);
      setReturnModal(null);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to process return');
    } finally {
      setProcessing(false);
    }
  };

  const handleVoid = async (inv: Invoice) => {
    setProcessing(true);
    try {
      await updateRow('invoices', inv.id, { status: 'void' });
      toast('success', 'Invoice voided');
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to void');
    } finally {
      setProcessing(false);
    }
  };

  const columns: Column<Invoice & { customer?: Customer; invoice_items?: InvoiceItem[] }>[] = [
    { key: 'invoice_number', header: 'Invoice', sortable: true, sortValue: (i) => i.invoice_number, render: (i) => <span className="font-semibold text-brand-text">{i.invoice_number}</span> },
    { key: 'customer', header: 'Customer', render: (i) => i.customer?.name ?? 'Walk-in' },
    { key: 'status', header: 'Status', render: (i) => <StatusBadge status={i.status} /> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, sortValue: (i) => Number(i.total), render: (i) => <span className="font-semibold">{formatMoney(i.total, symbol)}</span> },
    { key: 'paid_amount', header: 'Paid', align: 'right', render: (i) => <span className={Number(i.paid_amount) >= Number(i.total) ? 'text-emerald-600' : 'text-amber-600'}>{formatMoney(i.paid_amount, symbol)}</span> },
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (i) => i.created_at, render: (i) => <span className="text-xs text-brand-muted">{formatDateTime(i.created_at)}</span> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (i) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => setViewItem(i)} className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-100" title="View"><Eye className="h-4 w-4" /></button>
          {i.status !== 'void' && <button onClick={() => openReturn(i)} className="rounded-lg p-1.5 text-brand-muted hover:bg-amber-50 hover:text-amber-600" title="Process return"><RotateCcw className="h-4 w-4" /></button>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Invoices" subtitle={activeBranch ? `Sales invoices at ${activeBranch.name}` : 'All sales invoices'} icon={<FileText className="h-5 w-5" />} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Sales" value={formatMoney(stats.totalSales, symbol)} icon={<FileText className="h-5 w-5" />} tone="primary" />
        <StatCard label="Collected" value={formatMoney(stats.paid, symbol)} icon={<FileText className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Outstanding" value={formatMoney(stats.outstanding, symbol)} icon={<FileText className="h-5 w-5" />} tone="accent" />
        <StatCard label="Total Invoices" value={String(stats.count)} icon={<FileText className="h-5 w-5" />} tone="sky" />
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchInput value={search} onChange={setSearch} placeholder="Search invoices…" className="flex-1" />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-40">
            <option value="">All statuses</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="unpaid">Unpaid</option>
            <option value="void">Void</option>
          </Select>
        </div>
      </Card>

      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
        <EmptyState icon={<FileText className="h-7 w-7" />} title="No invoices yet" description="Create sales from the POS to generate invoices." />
      ) : (
        <DataTable columns={columns} data={filtered} rowKey={(i) => i.id} pageSize={12} />
      )}

      {/* View Invoice */}
      <Modal open={!!viewItem} onClose={() => setViewItem(null)} title={viewItem?.invoice_number} size="md">
        {viewItem && (
          <div className="print-area space-y-4">
            <div className="flex justify-between border-b border-brand-border pb-3">
              <div>
                <p className="text-sm font-bold text-brand-text">{activeBusiness?.name}</p>
                <p className="text-xs text-brand-muted">{activeBranch?.name}</p>
                <p className="text-xs text-brand-muted">{activeBusiness?.address}{activeBusiness?.city ? `, ${activeBusiness.city}` : ''}</p>
              </div>
              <div className="text-right">
                <StatusBadge status={viewItem.status} />
                <p className="mt-1 text-xs text-brand-muted">{formatDateTime(viewItem.created_at)}</p>
              </div>
            </div>
            <div>
              <p className="text-xs text-brand-muted">Customer</p>
              <p className="text-sm font-medium">{viewItem.customer?.name ?? 'Walk-in'}</p>
            </div>
            <div className="rounded-lg border border-brand-border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50"><tr><th className="px-3 py-2 text-left text-xs font-semibold text-brand-muted">Item</th><th className="px-3 py-2 text-right text-xs">Qty</th><th className="px-3 py-2 text-right text-xs">Price</th><th className="px-3 py-2 text-right text-xs">Total</th></tr></thead>
                <tbody>
                  {(viewItem.invoice_items ?? []).map((it) => (
                    <tr key={it.id} className="border-t border-brand-border/60">
                      <td className="px-3 py-2">{it.name}</td>
                      <td className="px-3 py-2 text-right">{it.quantity}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(it.unit_price, symbol)}</td>
                      <td className="px-3 py-2 text-right font-medium">{formatMoney(it.line_total, symbol)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-brand-muted">Subtotal</span><span>{formatMoney(viewItem.subtotal, symbol)}</span></div>
              {Number(viewItem.discount) > 0 && <div className="flex justify-between text-emerald-600"><span>Discount</span><span>-{formatMoney(viewItem.discount, symbol)}</span></div>}
              <div className="flex justify-between"><span className="text-brand-muted">{taxLabel}</span><span>{formatMoney(viewItem.tax, symbol)}</span></div>
              <div className="flex justify-between border-t border-brand-border pt-1 font-bold"><span>Total</span><span>{formatMoney(viewItem.total, symbol)}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Paid</span><span>{formatMoney(viewItem.paid_amount, symbol)}</span></div>
              {Number(viewItem.total) - Number(viewItem.paid_amount) > 0 && <div className="flex justify-between text-amber-600"><span>Balance Due</span><span>{formatMoney(Number(viewItem.total) - Number(viewItem.paid_amount), symbol)}</span></div>}
            </div>
            <div className="flex items-center gap-2 text-xs text-brand-muted">
              <Badge tone="info" className="capitalize">{viewItem.payment_method ?? '—'}</Badge>
            </div>
            {viewItem.status !== 'void' && (
              <button onClick={() => handleVoid(viewItem)} className="text-xs text-red-600 hover:text-red-700 no-print">Void this invoice</button>
            )}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2 no-print">
          <Button variant="outline" onClick={() => window.print()}><FileDown className="h-4 w-4" /> PDF</Button>
          <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
          <Button onClick={() => setViewItem(null)}>Close</Button>
        </div>
      </Modal>

      {/* Return Modal */}
      <Modal
        open={!!returnModal}
        onClose={() => setReturnModal(null)}
        title="Process Return / Refund"
        description={returnModal?.invoice_number}
        size="md"
        footer={<><Button variant="outline" onClick={() => setReturnModal(null)}>Cancel</Button><Button onClick={handleProcessReturn} loading={processing}><RotateCcw className="h-4 w-4" /> Process Return</Button></>}
      >
        {returnModal && (
          <div className="space-y-3">
            <div className="rounded-lg border border-brand-border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50"><tr><th className="px-3 py-2 text-left text-xs font-semibold text-brand-muted">Item</th><th className="px-3 py-2 text-right text-xs">Sold</th><th className="px-3 py-2 text-right text-xs">Return Qty</th></tr></thead>
                <tbody>
                  {(returnModal.invoice_items ?? []).map((it) => (
                    <tr key={it.id} className="border-t border-brand-border/60">
                      <td className="px-3 py-2">{it.name}</td>
                      <td className="px-3 py-2 text-right">{it.quantity}</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          max={Number(it.quantity)}
                          value={returnItems[it.id] ?? ''}
                          onChange={(e) => {
                            const v = Math.min(Number(it.quantity), Math.max(0, parseFloat(e.target.value) || 0));
                            setReturnItems({ ...returnItems, [it.id]: v });
                          }}
                          className="h-8 w-20 rounded border border-brand-border px-2 text-xs text-right"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <textarea
              placeholder="Reason for return (optional)"
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-brand-border px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/15"
            />
            <p className="text-xs text-brand-muted">Returned items will be added back to inventory. The invoice's paid amount will be adjusted.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
