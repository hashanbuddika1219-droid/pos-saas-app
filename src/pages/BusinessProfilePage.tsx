import { useEffect, useState } from 'react';
import { Building2, Save, MapPin } from 'lucide-react';
import { useBusiness } from '@/lib/business';
import { updateRow } from '@/lib/hooks';
import { useToast } from '@/components/ui/Toast';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input, Textarea, Select } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/index';
import type { Business } from '@/lib/types';

export function BusinessProfilePage() {
  const { activeBusiness, refresh } = useBusiness();
  const { toast } = useToast();
  const [form, setForm] = useState<Business | null>(activeBusiness);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(activeBusiness);
  }, [activeBusiness]);

  if (!form) return <p className="text-brand-muted">No business selected.</p>;

  const set = (field: keyof Business, value: string | number) => setForm({ ...form, [field]: value } as Business);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateRow('businesses', form.id, {
        name: form.name,
        legal_name: form.legal_name,
        tax_id: form.tax_id,
        email: form.email,
        phone: form.phone,
        address: form.address,
        city: form.city,
        state: form.state,
        postal_code: form.postal_code,
        country: form.country,
        currency: form.currency,
        currency_symbol: form.currency_symbol,
        tax_label: form.tax_label,
        default_tax_rate: form.default_tax_rate,
        invoice_prefix: form.invoice_prefix,
      });
      toast('success', 'Business profile updated');
      refresh();
    } catch (err: unknown) {
      toast('error', err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Business Profile" subtitle="Company information and billing settings" icon={<Building2 className="h-5 w-5" />} />

      <Card>
        <CardHeader title="Company Details" subtitle="This information appears on your invoices" />
        <CardBody>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Business name" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} />
            <Input label="Legal name" value={form.legal_name ?? ''} onChange={(e) => set('legal_name', e.target.value)} />
            <Input label="Tax ID / VAT" value={form.tax_id ?? ''} onChange={(e) => set('tax_id', e.target.value)} />
            <Input label="Email" type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            <Input label="Phone" value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
            <Input label="Country" value={form.country ?? ''} onChange={(e) => set('country', e.target.value)} />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Address" subtitle="Where your business is located" />
        <CardBody>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Textarea label="Street address" rows={2} value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} />
            </div>
            <Input label="City" value={form.city ?? ''} onChange={(e) => set('city', e.target.value)} />
            <Input label="State / Province" value={form.state ?? ''} onChange={(e) => set('state', e.target.value)} />
            <Input label="Postal code" value={form.postal_code ?? ''} onChange={(e) => set('postal_code', e.target.value)} />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Billing & Invoice Settings" subtitle="Currency, tax, and invoice numbering" />
        <CardBody>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Select label="Currency" value={form.currency ?? 'USD'} onChange={(e) => {
              const symbols: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', AED: 'د.إ', SAR: 'ر.س', CAD: 'C$', AUD: 'A$' };
              set('currency', e.target.value);
              set('currency_symbol', symbols[e.target.value] ?? '$');
            }}>
              {['USD', 'EUR', 'GBP', 'INR', 'AED', 'SAR', 'CAD', 'AUD'].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Input label="Currency symbol" value={form.currency_symbol ?? '$'} onChange={(e) => set('currency_symbol', e.target.value)} />
            <Input label="Tax label" value={form.tax_label ?? 'Tax'} onChange={(e) => set('tax_label', e.target.value)} />
            <Input label="Default tax rate (%)" type="number" step="0.01" value={form.default_tax_rate ?? 0} onChange={(e) => set('default_tax_rate', parseFloat(e.target.value) || 0)} />
            <Input label="Invoice prefix" value={form.invoice_prefix ?? 'INV-'} onChange={(e) => set('invoice_prefix', e.target.value)} />
            <Input label="Next invoice number" type="number" value={form.invoice_counter ?? 1} onChange={(e) => set('invoice_counter', parseInt(e.target.value) || 1)} disabled />
          </div>
        </CardBody>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} loading={saving} size="lg">
          <Save className="h-4 w-4" /> Save changes
        </Button>
      </div>
    </div>
  );
}
