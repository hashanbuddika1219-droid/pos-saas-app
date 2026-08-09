import { useState } from 'react';
import { Settings as SettingsIcon, User, Bell, Palette, Shield, LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useBusiness } from '@/lib/business';
import { useToast } from '@/components/ui/Toast';
import { PageHeader } from '@/components/ui/index';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

export function SettingsPage() {
  const { user, signOut } = useAuth();
  const { activeBusiness } = useBusiness();
  const { toast } = useToast();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut();
    toast('info', 'You have been signed out');
    setSigningOut(false);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings" subtitle="Account and application preferences" icon={<SettingsIcon className="h-5 w-5" />} />

      <Card>
        <CardHeader title="Account" subtitle="Your user account" />
        <CardBody>
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-50 text-lg font-bold text-primary-700">
              {(user?.email ?? 'U')[0].toUpperCase()}
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-brand-text">{user?.email}</p>
              <p className="text-xs text-brand-muted">User ID: {user?.id?.slice(0, 8)}…</p>
            </div>
            <Badge tone="primary">Owner</Badge>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Business" subtitle="Current business context" />
        <CardBody>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-brand-text">{activeBusiness?.name}</p>
              <p className="text-xs text-brand-muted">{activeBusiness?.currency} · {activeBusiness?.country}</p>
            </div>
            <Button variant="outline" onClick={() => window.location.reload()}>Switch business</Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Preferences" subtitle="Application settings" />
        <CardBody>
          <div className="space-y-4">
            <SettingRow icon={<Bell className="h-4 w-4" />} title="Notifications" description="Low-stock and sales alerts" >
              <Badge tone="success">Enabled</Badge>
            </SettingRow>
            <SettingRow icon={<Palette className="h-4 w-4" />} title="Theme" description="Light mode (dark mode coming soon)">
              <Badge tone="info">Light</Badge>
            </SettingRow>
            <SettingRow icon={<Shield className="h-4 w-4" />} title="Data isolation" description="Row-level security active">
              <Badge tone="success">Secured</Badge>
            </SettingRow>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 py-3 text-sm font-semibold text-red-600 transition-colors hover:bg-red-100"
          >
            <LogOut className="h-4 w-4" /> {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </CardBody>
      </Card>
    </div>
  );
}

function SettingRow({ icon, title, description, children }: { icon: React.ReactNode; title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-brand-border p-3">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-brand-muted">{icon}</div>
        <div>
          <p className="text-sm font-medium text-brand-text">{title}</p>
          <p className="text-xs text-brand-muted">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}
