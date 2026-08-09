import { useMemo } from 'react';
import { DollarSign, ShoppingBag, TrendingUp, AlertTriangle, FileText, Users, ArrowUpRight, Package } from 'lucide-react';
import { useBusinessQuery } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { formatMoney, formatNumber, formatDateTime, relativeTime } from '@/lib/format';
import type { Invoice, Product, InventoryRow, Customer, Expense } from '@/lib/types';
import { StatCard, PageHeader, Spinner } from '@/components/ui/index';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { LineChart, DonutChart, BarChart } from '@/components/ui/Charts';
import { Badge } from '@/components/ui/Badge';

export function DashboardPage({ onNavigate }: { onNavigate: (key: string) => void }) {
  const { activeBusiness, activeBranch } = useBusiness();
  const symbol = activeBusiness?.currency_symbol ?? '$';

  const { data: invoices, loading: invLoading } = useBusinessQuery<Invoice>(
    (s, bid) => s.from('invoices').select('*, customer:customers(*)').eq('business_id', bid).order('created_at', { ascending: false }).limit(200),
  );
  const { data: products } = useBusinessQuery<Product>((s, bid) => s.from('products').select('*').eq('business_id', bid));
  const { data: inventory } = useBusinessQuery<InventoryRow>(
    (s, bid, brId) =>
      s.from('inventory').select('*, product:products(*)').eq('business_id', bid).eq('branch_id', brId ?? ''),
    [],
  );
  const { data: expenses } = useBusinessQuery<Expense>((s, bid) => s.from('expenses').select('*').eq('business_id', bid));
  const { data: customers } = useBusinessQuery<Customer>((s, bid) => s.from('customers').select('*').eq('business_id', bid));

  const stats = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const valid = (invoices ?? []).filter((i) => i.status !== 'void');
    const todaySales = valid.filter((i) => new Date(i.created_at).getTime() >= todayStart).reduce((s, i) => s + Number(i.total), 0);
    const monthSales = valid.filter((i) => new Date(i.created_at).getTime() >= monthStart).reduce((s, i) => s + Number(i.total), 0);
    const monthProfit = valid
      .filter((i) => new Date(i.created_at).getTime() >= monthStart)
      .reduce((s, i) => {
        const items = i.invoice_items ?? [];
        const profit = items.reduce((p, it) => p + (Number(it.unit_price) - 0) * Number(it.quantity), 0);
        return s + profit;
      }, 0);
    const monthExpenses = (expenses ?? [])
      .filter((e) => new Date(e.expense_date).getTime() >= monthStart)
      .reduce((s, e) => s + Number(e.amount), 0);
    const invoiceCount = valid.length;
    return { todaySales, monthSales, monthProfit, monthExpenses, invoiceCount };
  }, [invoices, expenses]);

  const salesChart = useMemo(() => {
    const days: { label: string; value: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const end = start + 86400000;
      const total = (invoices ?? [])
        .filter((inv) => inv.status !== 'void' && new Date(inv.created_at).getTime() >= start && new Date(inv.created_at).getTime() < end)
        .reduce((s, inv) => s + Number(inv.total), 0);
      days.push({ label: d.toLocaleDateString('en-US', { weekday: 'short' }), value: total });
    }
    return days;
  }, [invoices]);

  const paymentBreakdown = useMemo(() => {
    const methods: Record<string, number> = {};
    (invoices ?? []).filter((i) => i.status !== 'void').forEach((i) => {
      const m = i.payment_method || 'cash';
      methods[m] = (methods[m] || 0) + Number(i.total);
    });
    const colors: Record<string, string> = { cash: '#0d7c66', card: '#0ea5e9', bank: '#6366f1', credit: '#f59e0b' };
    return Object.entries(methods).map(([label, value]) => ({ label: label.charAt(0).toUpperCase() + label.slice(1), value, color: colors[label] ?? '#94a3b8' }));
  }, [invoices]);

  const lowStock = useMemo(() => {
    return (inventory ?? [])
      .filter((inv) => inv.quantity <= (inv.product?.low_stock_threshold ?? 0))
      .slice(0, 6);
  }, [inventory]);

  const recentInvoices = (invoices ?? []).slice(0, 6);

  const topProducts = useMemo(() => {
    const counts: Record<string, { name: string; qty: number; total: number }> = {};
    (invoices ?? []).filter((i) => i.status !== 'void').forEach((i) => {
      (i.invoice_items ?? []).forEach((it) => {
        const key = it.product_id ?? it.name;
        if (!counts[key]) counts[key] = { name: it.name, qty: 0, total: 0 };
        counts[key].qty += Number(it.quantity);
        counts[key].total += Number(it.line_total);
      });
    });
    return Object.values(counts).sort((a, b) => b.qty - a.qty).slice(0, 5);
  }, [invoices]);

  if (invLoading && !invoices) {
    return (
      <div>
        <PageHeader title="Dashboard" subtitle={activeBranch ? `${activeBranch.name} branch` : 'Overview'} />
        <div className="mt-8 flex items-center justify-center py-20">
          <Spinner className="h-8 w-8" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle={activeBranch ? `Overview for ${activeBranch.name}` : 'Business overview'}
        icon={<TrendingUp className="h-5 w-5" />}
      />

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Today's Sales" value={formatMoney(stats.todaySales, symbol)} icon={<DollarSign className="h-5 w-5" />} tone="primary" />
        <StatCard label="This Month" value={formatMoney(stats.monthSales, symbol)} icon={<ShoppingBag className="h-5 w-5" />} tone="sky" />
        <StatCard label="Monthly Profit" value={formatMoney(stats.monthProfit, symbol)} icon={<TrendingUp className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Monthly Expenses" value={formatMoney(stats.monthExpenses, symbol)} icon={<AlertTriangle className="h-5 w-5" />} tone="accent" />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Sales — Last 7 Days" subtitle="Daily revenue trend" />
          <CardBody>
            <LineChart data={salesChart} height={240} formatValue={(v) => formatMoney(v, symbol)} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Payment Methods" subtitle="Revenue by method" />
          <CardBody>
            {paymentBreakdown.length > 0 ? (
              <DonutChart data={paymentBreakdown} formatValue={(v) => formatMoney(v, symbol)} />
            ) : (
              <p className="py-12 text-center text-sm text-brand-muted">No payment data yet</p>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Secondary row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Recent invoices */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent Invoices"
            subtitle="Latest sales transactions"
            action={
              <button onClick={() => onNavigate('invoices')} className="flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700">
                View all <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          <div className="divide-y divide-brand-border/60">
            {recentInvoices.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-brand-muted">No invoices yet. Create your first sale from the POS.</p>
            ) : (
              recentInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/60">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-brand-text">{inv.invoice_number}</p>
                      <p className="text-xs text-brand-muted">{inv.customer?.name ?? 'Walk-in customer'} · {relativeTime(inv.created_at)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-brand-text">{formatMoney(inv.total, symbol)}</p>
                    <Badge tone={inv.status === 'paid' ? 'success' : inv.status === 'partial' ? 'warning' : 'danger'}>{inv.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Low stock */}
        <Card>
          <CardHeader
            title="Low Stock Alerts"
            subtitle="Items needing restock"
            action={
              <button onClick={() => onNavigate('inventory')} className="flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700">
                Manage <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          <div className="divide-y divide-brand-border/60">
            {lowStock.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-brand-muted">All stock levels are healthy.</p>
            ) : (
              lowStock.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      <Package className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-brand-text">{inv.product?.name}</p>
                      <p className="text-xs text-brand-muted">{inv.product?.sku ?? 'No SKU'}</p>
                    </div>
                  </div>
                  <Badge tone="warning">{formatNumber(inv.quantity)} {inv.product?.unit}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Top Selling Products" subtitle="By quantity sold" />
          <CardBody>
            {topProducts.length > 0 ? (
              <BarChart data={topProducts.map((p) => ({ label: p.name.slice(0, 12), value: p.qty }))} height={200} color="#0d7c66" formatValue={(v) => `${formatNumber(v)} units`} />
            ) : (
              <p className="py-12 text-center text-sm text-brand-muted">No sales data yet.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Quick Stats" subtitle="Business snapshot" />
          <CardBody>
            <div className="grid grid-cols-2 gap-4">
              <MiniStat icon={<FileText className="h-4 w-4" />} label="Total Invoices" value={formatNumber(stats.invoiceCount)} />
              <MiniStat icon={<Users className="h-4 w-4" />} label="Customers" value={formatNumber((customers ?? []).length)} />
              <MiniStat icon={<Package className="h-4 w-4" />} label="Products" value={formatNumber((products ?? []).length)} />
              <MiniStat icon={<AlertTriangle className="h-4 w-4" />} label="Low Stock Items" value={formatNumber(lowStock.length)} />
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function MiniStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-brand-border bg-slate-50/50 p-4">
      <div className="flex items-center gap-2 text-brand-muted">{icon}<span className="text-xs font-medium">{label}</span></div>
      <p className="mt-2 text-xl font-bold text-brand-text">{value}</p>
    </div>
  );
}
