import {
  LayoutDashboard,
  Building2,
  Store,
  Users,
  Package,
  Tags,
  Boxes,
  UserRound,
  Truck,
  ShoppingCart,
  ScanLine,
  FileText,
  CreditCard,
  Wallet,
  BarChart3,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  permission: string;
  group: 'main' | 'catalog' | 'sales' | 'inventory' | 'finance' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard', group: 'main' },
  { key: 'business', label: 'Business Profile', icon: Building2, permission: 'business', group: 'system' },
  { key: 'branches', label: 'Branches', icon: Store, permission: 'branches', group: 'system' },
  { key: 'team', label: 'Team & Roles', icon: Users, permission: 'team', group: 'system' },
  { key: 'pos', label: 'POS / New Bill', icon: ScanLine, permission: 'pos', group: 'sales' },
  { key: 'invoices', label: 'Invoices', icon: FileText, permission: 'invoices', group: 'sales' },
  { key: 'payments', label: 'Payments', icon: CreditCard, permission: 'payments', group: 'finance' },
  { key: 'returns', label: 'Returns', icon: ShoppingCart, permission: 'invoices', group: 'sales' },
  { key: 'products', label: 'Products', icon: Package, permission: 'products', group: 'catalog' },
  { key: 'categories', label: 'Categories', icon: Tags, permission: 'categories', group: 'catalog' },
  { key: 'inventory', label: 'Inventory', icon: Boxes, permission: 'inventory', group: 'inventory' },
  { key: 'purchases', label: 'Purchases', icon: ShoppingCart, permission: 'purchases', group: 'inventory' },
  { key: 'customers', label: 'Customers', icon: UserRound, permission: 'customers', group: 'sales' },
  { key: 'suppliers', label: 'Suppliers', icon: Truck, permission: 'suppliers', group: 'inventory' },
  { key: 'expenses', label: 'Expenses', icon: Wallet, permission: 'expenses', group: 'finance' },
  { key: 'reports', label: 'Reports', icon: BarChart3, permission: 'reports', group: 'finance' },
  { key: 'assistant', label: 'AI Assistant', icon: Sparkles, permission: 'assistant', group: 'system' },
  { key: 'settings', label: 'Settings', icon: Settings, permission: 'settings', group: 'system' },
];

export const GROUP_LABELS: Record<string, string> = {
  main: 'Overview',
  sales: 'Sales',
  catalog: 'Catalog',
  inventory: 'Inventory',
  finance: 'Finance',
  system: 'System',
};

export const GROUP_ORDER: string[] = ['main', 'sales', 'catalog', 'inventory', 'finance', 'system'];
