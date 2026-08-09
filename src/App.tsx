import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { BusinessProvider, useBusiness } from '@/lib/business';
import { ToastProvider } from '@/components/ui/Toast';
import { AppShell } from '@/components/AppShell';
import { AuthPage, FullScreenLoader } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { BusinessProfilePage } from '@/pages/BusinessProfilePage';
import { BranchesPage } from '@/pages/BranchesPage';
import { TeamRolesPage } from '@/pages/TeamRolesPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { SuppliersPage } from '@/pages/SuppliersPage';
import { PurchasesPage } from '@/pages/PurchasesPage';
import { POSPage } from '@/pages/POSPage';
import { InvoicesPage } from '@/pages/InvoicesPage';
import { PaymentsPage } from '@/pages/PaymentsPage';
import { ExpensesPage } from '@/pages/ExpensesPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { AIAssistantPage } from '@/pages/AIAssistantPage';

function AppContent() {
  const { user, loading } = useAuth();
  const { activeBusiness, loading: bizLoading } = useBusiness();
  const [route, setRoute] = useState<string>(() => localStorage.getItem('billet.route') || 'dashboard');

  useEffect(() => {
    localStorage.setItem('billet.route', route);
  }, [route]);

  if (loading) return <FullScreenLoader />;
  if (!user) return <AuthPage />;
  if (bizLoading) return <FullScreenLoader />;
  if (!activeBusiness) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-bg p-6">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary-600">
            <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5" /></svg>
          </div>
          <h2 className="text-xl font-bold text-brand-text">Welcome to Billet</h2>
          <p className="mt-2 text-sm text-brand-muted">You don't have a business account yet. Sign out and create a new account with a business name to get started.</p>
          <button
            onClick={() => { localStorage.removeItem('billet.route'); window.location.reload(); }}
            className="mt-6 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
          >
            Go back
          </button>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    switch (route) {
      case 'dashboard': return <DashboardPage onNavigate={setRoute} />;
      case 'business': return <BusinessProfilePage />;
      case 'branches': return <BranchesPage />;
      case 'team': return <TeamRolesPage />;
      case 'products': return <ProductsPage />;
      case 'categories': return <CategoriesPage />;
      case 'inventory': return <InventoryPage />;
      case 'customers': return <CustomersPage />;
      case 'suppliers': return <SuppliersPage />;
      case 'purchases': return <PurchasesPage />;
      case 'pos': return <POSPage />;
      case 'invoices': return <InvoicesPage />;
      case 'returns': return <InvoicesPage />;
      case 'payments': return <PaymentsPage />;
      case 'expenses': return <ExpensesPage />;
      case 'reports': return <ReportsPage />;
      case 'settings': return <SettingsPage />;
      case 'assistant': return <AIAssistantPage />;
      default: return <DashboardPage onNavigate={setRoute} />;
    }
  };

  return (
    <AppShell current={route} onNavigate={setRoute}>
      {renderPage()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BusinessProvider>
          <AppContent />
        </BusinessProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
