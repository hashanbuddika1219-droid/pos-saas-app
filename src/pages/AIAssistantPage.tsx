import { useState, useRef, useEffect } from 'react';
import { Sparkles, Send, TrendingUp, Package, AlertTriangle, DollarSign, BarChart3, User } from 'lucide-react';
import { useBusinessQuery } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { formatMoney, formatNumber, formatDate } from '@/lib/format';
import type { Invoice, Product, InventoryRow, Expense, Payment, Purchase, Customer } from '@/lib/types';
import { PageHeader, Spinner } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

const SUGGESTED = [
  { icon: DollarSign, text: "What were today's sales?" },
  { icon: TrendingUp, text: "How much profit did I make this month?" },
  { icon: Package, text: "What are my best-selling products?" },
  { icon: AlertTriangle, text: "Which products are low in stock?" },
];

export function AIAssistantPage() {
  const { activeBusiness, activeBranch } = useBusiness();
  const symbol = activeBusiness?.currency_symbol ?? '$';

  const { data: invoices } = useBusinessQuery<Invoice & { customer?: { name: string } }>(
    (s, bid, brId) => s.from('invoices').select('*, customer:customers(name), invoice_items(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }).limit(500),
  );
  const { data: products } = useBusinessQuery<Product>((s, bid) => s.from('products').select('*').eq('business_id', bid));
  const { data: inventory } = useBusinessQuery<InventoryRow & { product?: Product }>(
    (s, bid, brId) => s.from('inventory').select('*, product:products(*)').eq('business_id', bid).eq('branch_id', brId ?? ''),
  );
  const { data: expenses } = useBusinessQuery<Expense>((s, bid, brId) => s.from('expenses').select('*').eq('business_id', bid).eq('branch_id', brId ?? ''));
  const { data: payments } = useBusinessQuery<Payment>((s, bid, brId) => s.from('payments').select('*').eq('business_id', bid).eq('branch_id', brId ?? ''));
  const { data: purchases } = useBusinessQuery<Purchase>((s, bid, brId) => s.from('purchases').select('*').eq('business_id', bid).eq('branch_id', brId ?? ''));
  const { data: customers } = useBusinessQuery<Customer>((s, bid) => s.from('customers').select('*').eq('business_id', bid));

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  const ask = (question: string) => {
    if (!question.trim() || thinking) return;
    setInput('');
    const userMsg: ChatMessage = { role: 'user', content: question, timestamp: Date.now() };
    setMessages((m) => [...m, userMsg]);
    setThinking(true);

    // Compute answer from real data
    setTimeout(() => {
      const answer = analyzeData(question, {
        invoices: invoices ?? [],
        products: products ?? [],
        inventory: inventory ?? [],
        expenses: expenses ?? [],
        payments: payments ?? [],
        purchases: purchases ?? [],
        customers: customers ?? [],
        symbol,
        branchName: activeBranch?.name ?? 'this branch',
      });
      const aiMsg: ChatMessage = { role: 'assistant', content: answer, timestamp: Date.now() };
      setMessages((m) => [...m, aiMsg]);
      setThinking(false);
    }, 400);
  };

  return (
    <div className="flex h-[calc(100vh-140px)] flex-col space-y-4">
      <PageHeader title="AI Business Assistant" subtitle="Ask questions about your business data" icon={<Sparkles className="h-5 w-5" />} />

      <Card className="flex flex-1 flex-col overflow-hidden">
        {/* Messages */}
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 text-white shadow-lg">
                <Sparkles className="h-8 w-8" />
              </div>
              <h3 className="text-base font-semibold text-brand-text">Your AI Business Assistant</h3>
              <p className="mt-1 max-w-md text-sm text-brand-muted">Ask me anything about your sales, inventory, profit, expenses, or customers. I'll analyze your real business data to answer.</p>
              <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SUGGESTED.map((s) => (
                  <button key={s.text} onClick={() => ask(s.text)} className="flex items-center gap-2.5 rounded-xl border border-brand-border bg-white px-4 py-3 text-left text-sm text-brand-text transition-all hover:border-primary-300 hover:shadow-card-hover">
                    <s.icon className="h-4 w-4 text-primary-600" />
                    {s.text}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${msg.role === 'user' ? 'bg-slate-200 text-slate-600' : 'bg-gradient-to-br from-primary-500 to-primary-700 text-white'}`}>
                {msg.role === 'user' ? <User className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
              </div>
              <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${msg.role === 'user' ? 'bg-primary-600 text-white' : 'bg-slate-50 text-brand-text'}`}>
                <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
              </div>
            </div>
          ))}

          {thinking && (
            <div className="flex gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-primary-700 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-1.5 rounded-2xl bg-slate-50 px-4 py-3">
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary-400" style={{ animationDelay: '0ms' }} />
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary-400" style={{ animationDelay: '150ms' }} />
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary-400" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-brand-border p-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && ask(input)}
              placeholder="Ask about your business…"
              className="h-11 flex-1 rounded-lg border border-brand-border bg-white px-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/15"
            />
            <Button onClick={() => ask(input)} disabled={!input.trim() || thinking} size="lg">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

// --- Data analysis engine ---
interface AnalysisContext {
  invoices: (Invoice & { customer?: { name: string }; invoice_items?: any[] })[];
  products: Product[];
  inventory: (InventoryRow & { product?: Product })[];
  expenses: Expense[];
  payments: Payment[];
  purchases: Purchase[];
  customers: Customer[];
  symbol: string;
  branchName: string;
}

function analyzeData(question: string, ctx: AnalysisContext): string {
  const q = question.toLowerCase();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();

  const validInvoices = ctx.invoices.filter((i) => i.status !== 'void');
  const m = (v: number | string) => formatMoney(v, ctx.symbol);
  const n = formatNumber;

  // Today's sales
  if (q.includes('today') && (q.includes('sale') || q.includes('revenue'))) {
    const todayInv = validInvoices.filter((i) => new Date(i.created_at).getTime() >= todayStart);
    const total = todayInv.reduce((s, i) => s + Number(i.total), 0);
    return `Today's sales at ${ctx.branchName}: ${m(total)} across ${todayInv.length} invoice${todayInv.length !== 1 ? 's' : ''}.${todayInv.length === 0 ? ' No sales recorded yet today.' : ''}`;
  }

  // This month sales
  if ((q.includes('month') || q.includes('this month')) && (q.includes('sale') || q.includes('revenue'))) {
    const monthInv = validInvoices.filter((i) => new Date(i.created_at).getTime() >= monthStart);
    const total = monthInv.reduce((s, i) => s + Number(i.total), 0);
    return `Sales this month: ${m(total)} from ${monthInv.length} invoices. Average sale value: ${m(monthInv.length > 0 ? total / monthInv.length : 0)}.`;
  }

  // Profit this month
  if (q.includes('profit') && (q.includes('month') || q.includes('this month'))) {
    const monthInv = validInvoices.filter((i) => new Date(i.created_at).getTime() >= monthStart);
    const revenue = monthInv.reduce((s, i) => s + Number(i.subtotal), 0);
    const cogs = monthInv.reduce((s, i) => {
      return s + (i.invoice_items ?? []).reduce((p, it) => {
        const prod = ctx.products.find((pr) => pr.id === it.product_id);
        return p + Number(prod?.cost_price ?? 0) * Number(it.quantity);
      }, 0);
    }, 0);
    const monthExpenses = ctx.expenses.filter((e) => new Date(e.expense_date).getTime() >= monthStart).reduce((s, e) => s + Number(e.amount), 0);
    const gross = revenue - cogs;
    const net = gross - monthExpenses;
    return `Profit this month:\n• Revenue: ${m(revenue)}\n• Cost of goods: ${m(cogs)}\n• Gross profit: ${m(gross)}\n• Expenses: ${m(monthExpenses)}\n• Net profit: ${m(net)}\n\nMargin: ${revenue > 0 ? ((net / revenue) * 100).toFixed(1) : 0}%`;
  }

  // Best-selling products
  if (q.includes('best') || q.includes('top') && q.includes('product') || q.includes('selling')) {
    const counts: Record<string, { name: string; qty: number; revenue: number }> = {};
    validInvoices.forEach((i) => {
      (i.invoice_items ?? []).forEach((it) => {
        const key = it.product_id ?? it.name;
        if (!counts[key]) counts[key] = { name: it.name, qty: 0, revenue: 0 };
        counts[key].qty += Number(it.quantity);
        counts[key].revenue += Number(it.line_total);
      });
    });
    const top = Object.values(counts).sort((a, b) => b.qty - a.qty).slice(0, 5);
    if (top.length === 0) return 'No sales data available yet to determine best-selling products.';
    const lines = top.map((t, i) => `${i + 1}. ${t.name} — ${n(t.qty)} units, ${m(t.revenue)}`);
    return `Your top 5 best-selling products:\n\n${lines.join('\n')}`;
  }

  // Low stock
  if (q.includes('low') && q.includes('stock') || q.includes('restock') || q.includes('running out')) {
    const low = ctx.inventory.filter((inv) => inv.quantity <= (inv.product?.low_stock_threshold ?? 0));
    if (low.length === 0) return 'All products are well stocked. No low-stock alerts at the moment.';
    const lines = low.map((inv) => `• ${inv.product?.name ?? 'Unknown'} — ${n(inv.quantity)} ${inv.product?.unit ?? 'pcs'} left (alert at ${inv.product?.low_stock_threshold ?? 0})`);
    return `${low.length} product${low.length !== 1 ? 's' : ''} need restocking:\n\n${lines.join('\n')}`;
  }

  // Inventory value
  if (q.includes('inventory') && (q.includes('value') || q.includes('worth'))) {
    const value = ctx.inventory.reduce((s, i) => s + Number(i.quantity) * Number(i.product?.cost_price ?? 0), 0);
    const items = ctx.inventory.length;
    return `Current inventory at ${ctx.branchName}: ${items} items worth ${m(value)} at cost.`;
  }

  // Outstanding / unpaid
  if (q.includes('outstanding') || q.includes('unpaid') || q.includes('owed') || q.includes('credit')) {
    const totalDue = validInvoices.reduce((s, i) => s + Number(i.total) - Number(i.paid_amount), 0);
    const unpaidInv = validInvoices.filter((i) => Number(i.paid_amount) < Number(i.total));
    return `Outstanding receivables: ${m(totalDue)} across ${unpaidInv.length} unpaid/partial invoice${unpaidInv.length !== 1 ? 's' : ''}.`;
  }

  // Expenses
  if (q.includes('expense') && (q.includes('month') || q.includes('this month'))) {
    const monthExp = ctx.expenses.filter((e) => new Date(e.expense_date).getTime() >= monthStart);
    const total = monthExp.reduce((s, e) => s + Number(e.amount), 0);
    const byCat: Record<string, number> = {};
    monthExp.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount); });
    const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `Expenses this month: ${m(total)} across ${monthExp.length} records.\n\nTop categories:\n${topCat.map(([c, v]) => `• ${c}: ${m(v)}`).join('\n')}`;
  }

  // Total expenses
  if (q.includes('expense') || q.includes('spending')) {
    const total = ctx.expenses.reduce((s, e) => s + Number(e.amount), 0);
    return `Total expenses recorded: ${m(total)} across ${ctx.expenses.length} records at ${ctx.branchName}.`;
  }

  // Number of customers
  if (q.includes('how many') && q.includes('customer')) {
    return `You have ${ctx.customers.length} customers in your directory.`;
  }

  // Number of products
  if (q.includes('how many') && q.includes('product')) {
    return `You have ${ctx.products.length} products in your catalog.`;
  }

  // Total sales (all time)
  if (q.includes('total') && (q.includes('sale') || q.includes('revenue'))) {
    const total = validInvoices.reduce((s, i) => s + Number(i.total), 0);
    return `Total all-time sales: ${m(total)} from ${validInvoices.length} invoices at ${ctx.branchName}.`;
  }

  // Yearly sales
  if (q.includes('year') && (q.includes('sale') || q.includes('revenue'))) {
    const yearInv = validInvoices.filter((i) => new Date(i.created_at).getTime() >= yearStart);
    const total = yearInv.reduce((s, i) => s + Number(i.total), 0);
    return `Sales this year: ${m(total)} from ${yearInv.length} invoices.`;
  }

  // Payments
  if (q.includes('payment') || q.includes('collected')) {
    const total = ctx.payments.reduce((s, p) => s + Number(p.amount), 0);
    const byMethod: Record<string, number> = {};
    ctx.payments.forEach((p) => { byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount); });
    return `Total payments collected: ${m(total)}.\n\nBy method:\n${Object.entries(byMethod).map(([m, v]) => `• ${m}: ${formatMoney(v, ctx.symbol)}`).join('\n')}`;
  }

  // Purchases
  if (q.includes('purchase') || q.includes('supplier')) {
    const total = ctx.purchases.reduce((s, p) => s + Number(p.total), 0);
    return `Total purchases: ${m(total)} from ${ctx.purchases.length} orders at ${ctx.branchName}.`;
  }

  // Summary / overview
  if (q.includes('summary') || q.includes('overview') || q.includes('report') || q.includes('how is business') || q.includes('how am i doing')) {
    const totalSales = validInvoices.reduce((s, i) => s + Number(i.total), 0);
    const monthInv = validInvoices.filter((i) => new Date(i.created_at).getTime() >= monthStart);
    const monthSales = monthInv.reduce((s, i) => s + Number(i.total), 0);
    const monthExp = ctx.expenses.filter((e) => new Date(e.expense_date).getTime() >= monthStart).reduce((s, e) => s + Number(e.amount), 0);
    const lowStock = ctx.inventory.filter((inv) => inv.quantity <= (inv.product?.low_stock_threshold ?? 0)).length;
    return `Business Summary for ${ctx.branchName}:\n\n• Total sales (all time): ${m(totalSales)}\n• Sales this month: ${m(monthSales)}\n• Expenses this month: ${m(monthExp)}\n• Products: ${ctx.products.length}\n• Customers: ${ctx.customers.length}\n• Low-stock alerts: ${lowStock}`;
  }

  // Greetings
  if (q.includes('hello') || q.includes('hi ') || q === 'hi' || q.includes('hey')) {
    return `Hello! I'm your AI business assistant. I can answer questions about your sales, inventory, profit, expenses, customers, and more. Try asking:\n\n• "What were today's sales?"\n• "Which products are low in stock?"\n• "How much profit did I make this month?"`;
  }

  // Default
  return `I can help you analyze your business data. Try asking about:\n\n• Sales (today, this month, this year)\n• Profit and expenses\n• Best-selling products\n• Low-stock alerts\n• Outstanding payments\n• Inventory value\n• Customer or product counts\n\nYour question was: "${question}"`;
}
