import { useState, type ReactNode } from 'react';
import { Store, ChevronDown, Check } from 'lucide-react';
import { useBusiness } from '@/lib/business';
import type { Branch } from '@/lib/types';
import { Sidebar, MobileMenuButton } from './Sidebar';

interface AppShellProps {
  current: string;
  onNavigate: (key: string) => void;
  children: ReactNode;
}

export function AppShell({ current, onNavigate, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { activeBusiness, branches, activeBranch, setActiveBranch } = useBusiness();

  return (
    <div className="min-h-screen bg-brand-bg">
      <Sidebar current={current} onNavigate={onNavigate} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-brand-border bg-white/80 px-4 backdrop-blur-md sm:px-6">
          <MobileMenuButton onClick={() => setMobileOpen(true)} />
          <div className="hidden items-center gap-2 text-sm text-brand-muted sm:flex">
            <span className="font-semibold text-brand-text">{activeBusiness?.name}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {branches.length > 0 && activeBranch && (
              <BranchSelector branches={branches} activeBranch={activeBranch} onSelect={setActiveBranch} />
            )}
          </div>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function BranchSelector({
  branches,
  activeBranch,
  onSelect,
}: {
  branches: Branch[];
  activeBranch: Branch;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg border border-brand-border bg-white px-3 py-1.5 text-xs font-medium text-brand-text transition-colors hover:bg-slate-50"
      >
        <Store className="h-3.5 w-3.5 text-primary-600" />
        <span className="hidden sm:inline">{activeBranch.name}</span>
        <span className="sm:hidden">{activeBranch.code || activeBranch.name[0]}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-brand-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl border border-brand-border bg-white shadow-pop animate-slide-down">
            <p className="px-3 py-2 text-[10px] font-semibold uppercase text-slate-400">Switch branch</p>
            {branches.map((br) => (
              <button
                key={br.id}
                onClick={() => {
                  onSelect(br.id);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50"
              >
                <div className="flex-1">
                  <p className="font-medium text-brand-text">{br.name}</p>
                  {br.is_headquarters && <span className="text-[10px] text-primary-600">Headquarters</span>}
                </div>
                {activeBranch.id === br.id && <Check className="h-3.5 w-3.5 text-primary-600" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
