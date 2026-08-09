import { useState } from 'react';
import { Menu, X, ChevronDown, LogOut, Building2, Store, Check } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useBusiness } from '@/lib/business';
import { NAV_ITEMS, GROUP_LABELS, GROUP_ORDER } from './nav-config';

interface SidebarProps {
  current: string;
  onNavigate: (key: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ current, onNavigate, mobileOpen, onCloseMobile }: SidebarProps) {
  const { hasPermission } = useBusiness();
  const items = NAV_ITEMS.filter((i) => hasPermission(i.permission));

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden" onClick={onCloseMobile} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-brand-border bg-white transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-brand-border px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600 text-white shadow-sm">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-brand-text">Billet</p>
            <p className="text-[10px] font-medium text-brand-muted">Billing & POS</p>
          </div>
          <button onClick={onCloseMobile} className="ml-auto rounded-lg p-1.5 text-brand-muted hover:bg-slate-100 lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {GROUP_ORDER.map((group) => {
            const groupItems = items.filter((i) => i.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div key={group} className="mb-5">
                <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {GROUP_LABELS[group]}
                </p>
                <div className="space-y-0.5">
                  {groupItems.map((item) => {
                    const active = current === item.key;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        onClick={() => {
                          onNavigate(item.key);
                          onCloseMobile();
                        }}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                          active
                            ? 'bg-primary-50 text-primary-700'
                            : 'text-brand-muted hover:bg-slate-50 hover:text-brand-text'
                        }`}
                      >
                        <Icon className={`h-4.5 w-4.5 shrink-0 ${active ? 'text-primary-600' : ''}`} />
                        <span className="truncate">{item.label}</span>
                        {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary-500" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-brand-border p-3">
          <UserMenu />
        </div>
      </aside>
    </>
  );
}

function UserMenu() {
  const { user, signOut } = useAuth();
  const { activeBusiness, businesses, setActiveBusiness, branches, activeBranch, setActiveBranch } = useBusiness();
  const [open, setOpen] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-lg p-2 transition-colors hover:bg-slate-50"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
          {user?.email?.[0]?.toUpperCase() ?? 'U'}
        </div>
        <div className="flex-1 overflow-hidden text-left">
          <p className="truncate text-xs font-semibold text-brand-text">{user?.email}</p>
          <p className="truncate text-[10px] text-brand-muted">{activeBusiness?.name}</p>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-brand-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-xl border border-brand-border bg-white shadow-pop animate-slide-up">
          {businesses.length > 1 && (
            <div className="border-b border-brand-border p-2">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">Businesses</p>
              {businesses.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    setActiveBusiness(b.id);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                >
                  <Building2 className="h-3.5 w-3.5 text-brand-muted" />
                  <span className="flex-1 truncate text-left text-brand-text">{b.name}</span>
                  {activeBusiness?.id === b.id && <Check className="h-3.5 w-3.5 text-primary-600" />}
                </button>
              ))}
            </div>
          )}
          {branches.length > 0 && (
            <div className="border-b border-brand-border p-2">
              <button onClick={() => setBranchOpen((o) => !o)} className="flex w-full items-center gap-2 px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                <Store className="h-3 w-3" /> Branch
              </button>
              {branchOpen && branches.map((br) => (
                <button
                  key={br.id}
                  onClick={() => {
                    setActiveBranch(br.id);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                >
                  <span className="flex-1 truncate text-left text-brand-text">{br.name}</span>
                  {activeBranch?.id === br.id && <Check className="h-3.5 w-3.5 text-primary-600" />}
                </button>
              ))}
            </div>
          )}
          <button
            onClick={() => signOut()}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-lg p-2 text-brand-muted hover:bg-slate-100 lg:hidden">
      <Menu className="h-5 w-5" />
    </button>
  );
}
