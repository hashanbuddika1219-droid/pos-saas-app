import { useMemo, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { useBusinessQuery } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { formatMoney, formatNumber, formatDate } from '@/lib/format';
import type { Invoice, Purchase, Expense, Payment, Product, InventoryRow, Customer, Supplier } from '@/lib/types';
import { PageHeader, StatCard, Spinner } from '@/components/ui/index';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { LineChart, BarChart, DonutChart } from '@/components/ui/Charts';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';

type TabKey = 'sales' | 'purchases' | 'pl' | 'expenses' | 'inventory' | 'customers' | 'suppliers' | 'payments';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'sales', label: 'Sales' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'pl', label: 'Profit & Loss' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'customers', label: 'Customers' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'payments', label: 'Payments' },
];

export function ReportsPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const symbol = activeBusiness?.currency_symbol ?? '$';
  const [tab, setTab] = useState<TabKey>('sales');

  const { data: invoices } = useBusinessQuery<Invoice & { customer?: { name: string } }>(
    (s, bid, brId) => s.from('invoices').select('*, customer:customers(name)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const { data: purchases } = useBusinessQuery<Purchase & { supplier?: { name: string } }>(
    (s, bid, brId) => s.from('purchases').select('*, supplier:suppliers(name)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const { data: expenses } = useBusinessQuery<Expense>((s, bid, brId) => s.from('expenses').select('*').eq('business_id', bid).eq('branch_id', brId ?? '').order('expense_date', { ascending: false }));
  const { data: payments } = useBusinessQuery<Payment & { customer?: { name: string } }>(
    (s, bid, brId) => s.from('payments').select('*, customer:customers(name)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const { data: products } = useBusinessQuery<Product>((s, bid) => s.from('products').select('*').eq('business_id', bid));
  const { data: inventory } = useBusinessQuery<InventoryRow & { product?: Product }>(
    (s, bid, brId) => s.from('inventory').select('*, product:products(*)').eq('business_id', bid).eq('branch_id', brId ?? ''),
  );
  const { data: customers } = useBusinessQuery<Customer>((s, bid) => s.from('customers').select('*').eq('business_id', bid));
  const { data: suppliers } = useBusinessQuery<Supplier>((s, bid) => s.from('suppliers').select('*').eq('business_id', bid));

  const loading = !invoices && !purchases;

  // Sales chart data — last 30 days
  const salesChart = useMemo(() => {
    const days: { label: string; value: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const end = start + 86400000;
      const total = (invoices ?? []).filter((inv) => inv.status !== 'void' && new Date(inv.created_at).getTime() >= start && new Date(inv.created_at).getTime() < end).reduce((s, inv) => s + Number(inv.total), 0);
      days.push({ label: d.toLocaleDateString('en-US', { day: 'numeric' }), value: total });
    }
    return days;
  }, [invoices]);

  const salesStats = useMemo(() => {
    const valid = (invoices ?? []).filter((i) => i.status !== 'void');
    const total = valid.reduce((s, i) => s + Number(i.total), 0);
    const paid = valid.reduce((s, i) => s + Number(i.paid_amount), 0);
    const outstanding = total - paid;
    const count = valid.length;
    const avg = count > 0 ? total / count : 0;
    return { total, paid, outstanding, count, avg };
  }, [invoices]);

  const plData = useMemo(() => {
    const valid = (invoices ?? []).filter((i) => i.status !== 'void');
    const revenue = valid.reduce((s, i) => s + Number(i.subtotal), 0);
    const cogs = valid.reduce((s, i) => {
      const items = i.invoice_items ?? [];
      return s + items.reduce((p, it) => {
        const prod = (products ?? []).find((pr) => pr.id === it.product_id);
        return p + Number(prod?.cost_price ?? 0) * Number(it.quantity);
      }, 0);
    }, 0);
    const grossProfit = revenue - cogs;
    const totalExpenses = (expenses ?? []).reduce((s, e) => s + Number(e.amount), 0);
    const netProfit = grossProfit - totalExpenses;
    const totalPurchases = (purchases ?? []).reduce((s, p) => s + Number(p.total), 0);
    return { revenue, cogs, grossProfit, totalExpenses, netProfit, totalPurchases };
  }, [invoices, products, expenses, purchases]);

  const expenseByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    (expenses ?? []).forEach((e) => { map[e.category] = (map[e.category] || 0) + Number(e.amount); });
    const colors: Record<string, string> = { Rent: '#0d7c66', Utilities: '#0ea5e9', Salaries: '#6366f1', Marketing: '#f59e0b', Other: '#94a3b8' };
    return Object.entries(map).map(([label, value]) => ({ label: label.slice(0, 10), value, color: colors[label] ?? '#94a3b8' }));
  }, [expenses]);

  const paymentByMethod = useMemo(() => {
    const map: Record<string, number> = {};
    (payments ?? []).forEach((p) => { map[p.method] = (map[p.method] || 0) + Number(p.amount); });
    const colors: Record<string, string> = { cash: '#0d7c66', card: '#0ea5e9', bank: '#6366f1', credit: '#f59e0b' };
    return Object.entries(map).map(([label, value]) => ({ label: label.charAt(0).toUpperCase() + label.slice(1), value, color: colors[label] ?? '#94a3b8' }));
  }, [payments]);

  // Table columns per tab
  const salesColumns: Column<Invoice & { customer?: { name: string } }>[] = [
    { key: 'invoice_number', header: 'Invoice', sortable: true, render: (i) => <span className="font-semibold">{i.invoice_number}</span> },
    { key: 'customer', header: 'Customer', render: (i) => i.customer?.name ?? 'Walk-in' },
    { key: 'status', header: 'Status', render: (i) => <Badge tone={i.status === 'paid' ? 'success' : i.status === 'partial' ? 'warning' : 'danger'}>{i.status}</Badge> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, sortValue: (i) => Number(i.total), render: (i) => formatMoney(i.total, symbol) },
    { key: 'paid_amount', header: 'Paid', align: 'right', render: (i) => formatMoney(i.paid_amount, symbol) },
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (i) => i.created_at, render: (i) => <span className="text-xs text-brand-muted">{formatDate(i.created_at)}</span> },
  ];

  const purchaseColumns: Column<Purchase & { supplier?: { name: string } }>[] = [
    { key: 'purchase_number', header: 'PO', sortable: true, render: (p) => <span className="font-semibold">{p.purchase_number}</span> },
    { key: 'supplier', header: 'Supplier', render: (p) => p.supplier?.name ?? '—' },
    { key: 'status', header: 'Status', render: (p) => <Badge tone={p.status === 'paid' ? 'success' : p.status === 'received' ? 'info' : 'neutral'}>{p.status}</Badge> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, sortValue: (p) => Number(p.total), render: (p) => formatMoney(p.total, symbol) },
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (p) => p.created_at, render: (p) => <span className="text-xs text-brand-muted">{formatDate(p.created_at)}</span> },
  ];

  const customerColumns: Column<Customer>[] = [
    { key: 'name', header: 'Customer', sortable: true, render: (c) => <span className="font-medium">{c.name}</span> },
    { key: 'phone', header: 'Phone', render: (c) => c.phone ?? '—' },
    { key: 'city', header: 'City', render: (c) => c.city ?? '—' },
    { key: 'credit_balance', header: 'Credit', align: 'right', sortable: true, sortValue: (c) => Number(c.credit_balance), render: (c) => {
      const bal = Number(c.credit_balance);
      return bal > 0 ? <Badge tone="warning">{formatMoney(bal, symbol)}</Badge> : <span className="text-brand-muted">—</span>;
    } },
  ];

  const supplierColumns: Column<Supplier>[] = [
    { key: 'name', header: 'Supplier', sortable: true, render: (s) => <span className="font-medium">{s.name}</span> },
    { key: 'contact_person', header: 'Contact', render: (s) => s.contact_person ?? '—' },
    { key: 'phone', header: 'Phone', render: (s) => s.phone ?? '—' },
    { key: 'city', header: 'City', render: (s) => s.city ?? '—' },
  ];

  const inventoryColumns: Column<InventoryRow & { product?: Product }>[] = [
    { key: 'product', header: 'Product', sortable: true, sortValue: (i) => i.product?.name ?? '', render: (i) => <span className="font-medium">{i.product?.name ?? '—'}</span> },
    { key: 'sku', header: 'SKU', render: (i) => i.product?.sku ?? '—' },
    { key: 'quantity', header: 'Stock', align: 'right', sortable: true, sortValue: (i) => Number(i.quantity), render: (i) => {
      const low = i.quantity <= (i.product?.low_stock_threshold ?? 0);
      return <span className={low ? 'font-semibold text-amber-600' : 'font-semibold'}>{formatNumber(i.quantity)}</span>;
    } },
    { key: 'value', header: 'Value', align: 'right', render: (i) => formatMoney(Number(i.quantity) * Number(i.product?.cost_price ?? 0), symbol) },
    { key: 'cost', header: 'Cost', align: 'right', render: (i) => formatMoney(i.product?.cost_price ?? 0, symbol) },
    { key: 'price', header: 'Price', align: 'right', render: (i) => formatMoney(i.product?.selling_price ?? 0, symbol) },
  ];

  const paymentColumns: Column<Payment & { customer?: { name: string } }>[] = [
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (p) => p.created_at, render: (p) => <span className="text-xs text-brand-muted">{formatDate(p.created_at)}</span> },
    { key: 'customer', header: 'Customer', render: (p) => p.customer?.name ?? '—' },
    { key: 'method', header: 'Method', render: (p) => <Badge tone="info" className="capitalize">{p.method}</Badge> },
    { key: 'reference', header: 'Reference', render: (p) => p.reference ?? '—' },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, sortValue: (p) => Number(p.amount), render: (p) => <span className="font-semibold text-emerald-600">{formatMoney(p.amount, symbol)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle={activeBranch ? `Analytics for ${activeBranch.name}` : 'Business analytics'} icon={<BarChart3 className="h-5 w-5" />} />

      <div className="flex flex-wrap gap-1 rounded-xl border border-brand-border bg-white p-1">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${tab === t.key ? 'bg-primary-50 text-primary-700' : 'text-brand-muted hover:bg-slate-50'}`}>{t.label}</button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>
      ) : (
        <>
          {tab === 'sales' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Total Sales" value={formatMoney(salesStats.total, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="primary" />
                <StatCard label="Collected" value={formatMoney(salesStats.paid, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="emerald" />
                <StatCard label="Outstanding" value={formatMoney(salesStats.outstanding, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="accent" />
                <StatCard label="Avg. Sale" value={formatMoney(salesStats.avg, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="sky" />
              </div>
              <Card>
                <CardHeader title="Sales — Last 30 Days" subtitle="Daily revenue trend" />
                <CardBody><LineChart data={salesChart} height={260} formatValue={(v) => formatMoney(v, symbol)} /></CardBody>
              </Card>
              <Card>
                <CardHeader title="Sales Transactions" subtitle={`${(invoices ?? []).length} invoices`} />
                <DataTable columns={salesColumns} data={(invoices ?? []).filter((i) => i.status !== 'void')} rowKey={(i) => i.id} pageSize={15} />
              </Card>
            </div>
          )}

          {tab === 'purchases' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Total Purchases" value={formatMoney(plData.totalPurchases, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="primary" />
                <StatCard label="Orders" value={formatNumber((purchases ?? []).length)} icon={<BarChart3 className="h-5 w-5" />} tone="sky" />
                <StatCard label="Avg. Order" value={formatMoney((purchases ?? []).length > 0 ? plData.totalPurchases / (purchases ?? []).length : 0, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="emerald" />
              </div>
              <Card>
                <CardHeader title="Purchase Orders" subtitle={`${(purchases ?? []).length} orders`} />
                <DataTable columns={purchaseColumns} data={purchases ?? []} rowKey={(p) => p.id} pageSize={15} />
              </Card>
            </div>
          )}

          {tab === 'pl' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Revenue" value={formatMoney(plData.revenue, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="primary" />
                <StatCard label="COGS" value={formatMoney(plData.cogs, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="rose" />
                <StatCard label="Gross Profit" value={formatMoney(plData.grossProfit, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="emerald" />
                <StatCard label="Net Profit" value={formatMoney(plData.netProfit, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone={plData.netProfit >= 0 ? 'emerald' : 'rose'} />
              </div>
              <Card>
                <CardHeader title="Profit & Loss Statement" subtitle="Summary" />
                <CardBody>
                  <div className="space-y-3 text-sm">
                    <PLRow label="Revenue (Subtotal of sales)" value={formatMoney(plData.revenue, symbol)} />
                    <PLRow label="Cost of Goods Sold (COGS)" value={`(${formatMoney(plData.cogs, symbol)})`} muted />
                    <div className="border-t border-brand-border pt-3" />
                    <PLRow label="Gross Profit" value={formatMoney(plData.grossProfit, symbol)} bold />
                    <PLRow label="Operating Expenses" value={`(${formatMoney(plData.totalExpenses, symbol)})`} muted />
                    <div className="border-t border-brand-border pt-3" />
                    <PLRow label="Net Profit" value={formatMoney(plData.netProfit, symbol)} bold large />
                  </div>
                </CardBody>
              </Card>
            </div>
          )}

          {tab === 'expenses' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <StatCard label="Total Expenses" value={formatMoney(plData.totalExpenses, symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="accent" />
                <StatCard label="Records" value={formatNumber((expenses ?? []).length)} icon={<BarChart3 className="h-5 w-5" />} tone="primary" />
              </div>
              {expenseByCategory.length > 0 && (
                <Card>
                  <CardHeader title="Expenses by Category" subtitle="Breakdown" />
                  <CardBody><DonutChart data={expenseByCategory} formatValue={(v) => formatMoney(v, symbol)} /></CardBody>
                </Card>
              )}
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Stock Value" value={formatMoney((inventory ?? []).reduce((s, i) => s + Number(i.quantity) * Number(i.product?.cost_price ?? 0), 0), symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="primary" />
                <StatCard label="Total Items" value={formatNumber((inventory ?? []).length)} icon={<BarChart3 className="h-5 w-5" />} tone="sky" />
                <StatCard label="Low Stock" value={formatNumber((inventory ?? []).filter((i) => i.quantity <= (i.product?.low_stock_threshold ?? 0)).length)} icon={<BarChart3 className="h-5 w-5" />} tone="accent" />
              </div>
              <Card>
                <CardHeader title="Inventory Valuation" subtitle="Current stock levels and values" />
                <DataTable columns={inventoryColumns} data={inventory ?? []} rowKey={(i) => i.id} pageSize={15} />
              </Card>
            </div>
          )}

          {tab === 'customers' && (
            <Card>
              <CardHeader title="Customer Directory" subtitle={`${(customers ?? []).length} customers`} />
              <DataTable columns={customerColumns} data={customers ?? []} rowKey={(c) => c.id} pageSize={15} />
            </Card>
          )}

          {tab === 'suppliers' && (
            <Card>
              <CardHeader title="Supplier Directory" subtitle={`${(suppliers ?? []).length} suppliers`} />
              <DataTable columns={supplierColumns} data={suppliers ?? []} rowKey={(s) => s.id} pageSize={15} />
            </Card>
          )}

          {tab === 'payments' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Total Payments" value={formatMoney((payments ?? []).reduce((s, p) => s + Number(p.amount), 0), symbol)} icon={<BarChart3 className="h-5 w-5" />} tone="emerald" />
                <StatCard label="Transactions" value={formatNumber((payments ?? []).length)} icon={<BarChart3 className="h-5 w-5" />} tone="primary" />
                <StatCard label="Methods" value={formatNumber(new Set((payments ?? []).map((p) => p.method)).size)} icon={<BarChart3 className="h-5 w-5" />} tone="sky" />
              </div>
              {paymentByMethod.length > 0 && (
                <Card>
                  <CardHeader title="Payments by Method" subtitle="Breakdown" />
                  <CardBody><DonutChart data={paymentByMethod} formatValue={(v) => formatMoney(v, symbol)} /></CardBody>
                </Card>
              )}
              <Card>
                <CardHeader title="Payment Transactions" subtitle={`${(payments ?? []).length} records`} />
                <DataTable columns={paymentColumns} data={payments ?? []} rowKey={(p) => p.id} pageSize={15} />
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PLRow({ label, value, bold, large, muted }: { label: string; value: string; bold?: boolean; large?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className={`${muted ? 'text-brand-muted' : 'text-brand-text'} ${bold ? 'font-semibold' : ''} ${large ? 'text-base' : ''}`}>{label}</span>
      <span className={`${bold ? 'font-bold' : 'font-medium'} ${large ? 'text-lg' : ''} ${value.startsWith('(') ? 'text-red-500' : 'text-brand-text'}`}>{value}</span>
    </div>
  );
}
