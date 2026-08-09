import { useState, useMemo } from 'react';
import { Boxes, ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, ArrowLeftRight, AlertTriangle, Package } from 'lucide-react';
import { useBusinessQuery, insertRow, updateRow } from '@/lib/hooks';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { supabase } from '@/lib/supabase';
import { formatNumber, formatMoney, formatDateTime } from '@/lib/format';
import type { InventoryRow, Product, Branch, StockMovement } from '@/lib/types';
import { PageHeader, SearchInput, EmptyState, Spinner, StatCard } from '@/components/ui/index';
import { Card } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

type MoveType = 'in' | 'out' | 'adjustment' | 'transfer';

export function InventoryPage() {
  const { activeBusiness, activeBranch, branches } = useBusiness();
  const { toast } = useToast();
  const { data: inventory, loading, refresh } = useBusinessQuery<InventoryRow>(
    (s, bid, brId) => s.from('inventory').select('*, product:products(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }),
  );
  const { data: allProducts } = useBusinessQuery<Product>((s, bid) => s.from('products').select('*').eq('business_id', bid).order('name', { ascending: true }));
  const { data: movements } = useBusinessQuery<StockMovement & { product?: Product; branch?: Branch; destination_branch?: Branch }>(
    (s, bid, brId) => s.from('stock_movements').select('*, product:products(*), branch:branches(*), destination_branch:branches(*)').eq('business_id', bid).eq('branch_id', brId ?? '').order('created_at', { ascending: false }).limit(50),
  );

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'stock' | 'movements'>('stock');
  const [moveModal, setMoveModal] = useState(false);
  const [moveType, setMoveType] = useState<MoveType>('in');
  const [saving, setSaving] = useState(false);
  const [moveForm, setMoveForm] = useState({ product_id: '', quantity: 0, destination_branch_id: '', note: '' });

  const symbol = activeBusiness?.currency_symbol ?? '$';

  const filtered = useMemo(() => {
    let list = (inventory ?? []).filter((i) => i.product);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((i) => i.product!.name.toLowerCase().includes(q) || (i.product!.sku ?? '').toLowerCase().includes(q));
    }
    return list;
  }, [inventory, search]);

  const lowStockCount = (inventory ?? []).filter((i) => i.quantity <= (i.product?.low_stock_threshold ?? 0)).length;
  const stockValue = (inventory ?? []).reduce((s, i) => s + Number(i.quantity) * Number(i.product?.cost_price ?? 0), 0);
  const totalItems = (inventory ?? []).length;

  const openMove = (type: MoveType, productId?: string) => {
    setMoveType(type);
    setMoveForm({ product_id: productId ?? '', quantity: 0, destination_branch_id: '', note: '' });
    setMoveModal(true);
  };

  const handleMove = async () => {
    if (!moveForm.product_id || !moveForm.quantity || !activeBusiness || !activeBranch) return;
    if (moveType === 'transfer' && !moveForm.destination_branch_id) {
      toast('warning', 'Select a destination branch');
      return;
    }
    if (branches.length < 2 && moveType === 'transfer') {
      toast('warning', 'You need at least 2 branches to transfer stock');
      return;
    }
    setSaving(true);
    try {
      const product = (allProducts ?? []).find((p) => p.id === moveForm.product_id);
      if (!product) throw new Error('Product not found');

      const qty = Math.abs(Number(moveForm.quantity));
      const currentInv = (inventory ?? []).find((i) => i.product_id === moveForm.product_id);
      const currentQty = Number(currentInv?.quantity ?? 0);

      // Calculate new quantity
      let newQty = currentQty;
      if (moveType === 'in') newQty = currentQty + qty;
      else if (moveType === 'out') newQty = Math.max(0, currentQty - qty);
      else if (moveType === 'adjustment') newQty = qty; // set to absolute value
      else if (moveType === 'transfer') newQty = Math.max(0, currentQty - qty);

      // Upsert inventory for source branch
      if (currentInv) {
        await updateRow('inventory', currentInv.id, { quantity: newQty });
      } else {
        await insertRow('inventory', {
          business_id: activeBusiness.id,
          branch_id: activeBranch.id,
          product_id: moveForm.product_id,
          quantity: newQty,
        });
      }

      // For transfer: add to destination
      if (moveType === 'transfer') {
        const destInv = await supabase
          .from('inventory')
          .select('*')
          .eq('branch_id', moveForm.destination_branch_id)
          .eq('product_id', moveForm.product_id)
          .maybeSingle();
        if (destInv.data) {
          await updateRow('inventory', destInv.data.id, { quantity: Number(destInv.data.quantity) + qty });
        } else {
          await insertRow('inventory', {
            business_id: activeBusiness.id,
            branch_id: moveForm.destination_branch_id,
            product_id: moveForm.product_id,
            quantity: qty,
          });
        }
        // Record destination movement
        await insertRow('stock_movements', {
          business_id: activeBusiness.id,
          branch_id: moveForm.destination_branch_id,
          product_id: moveForm.product_id,
          type: 'in',
          quantity: qty,
          reference_type: 'transfer',
          note: moveForm.note || `Transfer from ${activeBranch.name}`,
        });
      }

      // Record movement
      await insertRow('stock_movements', {
        business_id: activeBusiness.id,
        branch_id: activeBranch.id,
        destination_branch_id: moveType === 'transfer' ? moveForm.destination_branch_id : null,
        product_id: moveForm.product_id,
        type: moveType,
        quantity: moveType === 'adjustment' ? newQty - currentQty : qty,
        note: moveForm.note || null,
      });

      toast('success', `Stock ${moveType === 'in' ? 'added' : moveType === 'out' ? 'removed' : moveType === 'adjustment' ? 'adjusted' : 'transferred'} successfully`);
      setMoveModal(false);
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to update stock');
    } finally {
      setSaving(false);
    }
  };

  const stockColumns: Column<InventoryRow>[] = [
    {
      key: 'product',
      header: 'Product',
      sortable: true,
      sortValue: (i) => i.product?.name ?? '',
      render: (i) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><Package className="h-4 w-4" /></div>
          <div>
            <p className="font-semibold text-brand-text">{i.product?.name}</p>
            <p className="text-xs text-brand-muted">{i.product?.sku ?? 'No SKU'} · {i.product?.unit}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'Stock',
      align: 'right',
      sortable: true,
      sortValue: (i) => Number(i.quantity),
      render: (i) => {
        const low = i.quantity <= (i.product?.low_stock_threshold ?? 0);
        return (
          <div className="flex items-center justify-end gap-2">
            <span className={`font-semibold ${low ? 'text-amber-600' : 'text-brand-text'}`}>{formatNumber(i.quantity)}</span>
            {low && <Badge tone="warning"><AlertTriangle className="h-3 w-3" /> Low</Badge>}
          </div>
        );
      },
    },
    { key: 'threshold', header: 'Alert at', align: 'right', render: (i) => formatNumber(i.product?.low_stock_threshold ?? 0) },
    {
      key: 'value',
      header: 'Stock Value',
      align: 'right',
      render: (i) => formatMoney(Number(i.quantity) * Number(i.product?.cost_price ?? 0), symbol),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (i) => (
        <div className="flex items-center justify-end gap-1">
          <button onClick={() => openMove('in', i.product_id)} title="Stock in" className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"><ArrowDownToLine className="h-4 w-4" /></button>
          <button onClick={() => openMove('out', i.product_id)} title="Stock out" className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><ArrowUpFromLine className="h-4 w-4" /></button>
          <button onClick={() => openMove('adjustment', i.product_id)} title="Adjust" className="rounded-lg p-1.5 text-sky-600 hover:bg-sky-50"><SlidersHorizontal className="h-4 w-4" /></button>
          {branches.length > 1 && <button onClick={() => openMove('transfer', i.product_id)} title="Transfer" className="rounded-lg p-1.5 text-violet-600 hover:bg-violet-50"><ArrowLeftRight className="h-4 w-4" /></button>}
        </div>
      ),
    },
  ];

  const moveColumns: Column<StockMovement & { product?: Product; branch?: Branch; destination_branch?: Branch }>[] = [
    { key: 'created_at', header: 'Date', sortable: true, sortValue: (m) => m.created_at, render: (m) => <span className="text-xs text-brand-muted">{formatDateTime(m.created_at)}</span> },
    {
      key: 'type',
      header: 'Type',
      render: (m) => {
        const tones = { in: 'success', out: 'danger', adjustment: 'info', transfer: 'primary' } as const;
        return <Badge tone={tones[m.type]}>{m.type}</Badge>;
      },
    },
    { key: 'product', header: 'Product', render: (m) => <span className="font-medium text-brand-text">{m.product?.name ?? '—'}</span> },
    { key: 'quantity', header: 'Qty', align: 'right', render: (m) => <span className="font-semibold">{m.type === 'in' ? '+' : m.type === 'out' ? '-' : ''}{formatNumber(m.quantity)}</span> },
    { key: 'destination', header: 'To', render: (m) => m.destination_branch?.name ?? '—' },
    { key: 'note', header: 'Note', render: (m) => m.note ?? '—' },
  ];

  const moveTitles: Record<MoveType, string> = { in: 'Stock In', out: 'Stock Out', adjustment: 'Stock Adjustment', transfer: 'Stock Transfer' };
  const moveIcons = { in: ArrowDownToLine, out: ArrowUpFromLine, adjustment: SlidersHorizontal, transfer: ArrowLeftRight };
  const MoveIcon = moveIcons[moveType];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        subtitle={activeBranch ? `Stock levels at ${activeBranch.name}` : 'Stock management'}
        icon={<Boxes className="h-5 w-5" />}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => openMove('in')}><ArrowDownToLine className="h-4 w-4" /> Stock In</Button>
            <Button variant="outline" onClick={() => openMove('transfer')}><ArrowLeftRight className="h-4 w-4" /> Transfer</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Items" value={formatNumber(totalItems)} icon={<Package className="h-5 w-5" />} tone="primary" />
        <StatCard label="Stock Value" value={formatMoney(stockValue, symbol)} icon={<Boxes className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Low Stock" value={formatNumber(lowStockCount)} icon={<AlertTriangle className="h-5 w-5" />} tone="accent" />
        <StatCard label="Branch" value={activeBranch?.name ?? '—'} icon={<Boxes className="h-5 w-5" />} tone="sky" />
      </div>

      <div className="flex gap-1 rounded-xl border border-brand-border bg-white p-1 w-fit">
        {(['stock', 'movements'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors ${tab === t ? 'bg-primary-50 text-primary-700' : 'text-brand-muted hover:bg-slate-50'}`}>{t === 'stock' ? 'Current Stock' : 'Movements'}</button>
        ))}
      </div>

      {tab === 'stock' ? (
        <>
          <Card className="p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search products…" className="max-w-sm" /></Card>
          {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> : filtered.length === 0 ? (
            <EmptyState icon={<Boxes className="h-7 w-7" />} title="No inventory" description="Products will appear here once you add stock. Use 'Stock In' to add quantity." action={<Button onClick={() => openMove('in')}><ArrowDownToLine className="h-4 w-4" /> Add Stock</Button>} />
          ) : (
            <DataTable columns={stockColumns} data={filtered} rowKey={(i) => i.id} pageSize={15} />
          )}
        </>
      ) : (
        <DataTable columns={moveColumns} data={movements ?? []} rowKey={(m) => m.id} pageSize={15} emptyMessage="No stock movements yet" />
      )}

      <Modal
        open={moveModal}
        onClose={() => setMoveModal(false)}
        title={moveTitles[moveType]}
        size="md"
        footer={<><Button variant="outline" onClick={() => setMoveModal(false)}>Cancel</Button><Button onClick={handleMove} loading={saving}><MoveIcon className="h-4 w-4" /> Confirm</Button></>}
      >
        <div className="space-y-4">
          <Select label="Product" value={moveForm.product_id} onChange={(e) => setMoveForm({ ...moveForm, product_id: e.target.value })}>
            <option value="">Select product…</option>
            {(allProducts ?? []).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku ?? 'no SKU'})</option>)}
          </Select>
          <Input
            label={moveType === 'adjustment' ? 'New quantity (absolute)' : 'Quantity'}
            type="number"
            step="0.001"
            value={moveForm.quantity || ''}
            onChange={(e) => setMoveForm({ ...moveForm, quantity: parseFloat(e.target.value) || 0 })}
          />
          {moveType === 'transfer' && (
            <Select label="Destination branch" value={moveForm.destination_branch_id} onChange={(e) => setMoveForm({ ...moveForm, destination_branch_id: e.target.value })}>
              <option value="">Select branch…</option>
              {branches.filter((b) => b.id !== activeBranch?.id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          )}
          <Textarea label="Note (optional)" rows={2} value={moveForm.note} onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })} />
          {moveType === 'out' && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">This will reduce stock at {activeBranch?.name}.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
