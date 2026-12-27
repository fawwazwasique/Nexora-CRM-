import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  FileSpreadsheet,
  Film,
  LayoutDashboard,
  Menu,
  Receipt,
  Settings,
  ShoppingCart,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import {
  authFetch,
  clearActiveDemoRole,
  getActiveDemoRole,
  setActiveDemoRole,
  type DemoRoleId,
} from './lib/firebase.ts';
import { LoginView } from './components/LoginView.tsx';
import { ControlTowerView } from './components/ControlTowerView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { ProcurementView } from './components/ProcurementView.tsx';
import { SalesFinanceView } from './components/SalesFinanceView.tsx';
import { WarehouseLogisticsView } from './components/WarehouseLogisticsView.tsx';
import { DataHubView } from './components/DataHubView.tsx';
import { AiAnalyticsView } from './components/AiAnalyticsView.tsx';
import { AdminView } from './components/AdminView.tsx';
import { BrandVideoView } from './components/BrandVideoView.tsx';

type NavId =
  | 'control_tower'
  | 'inventory'
  | 'procurement'
  | 'sales'
  | 'warehouse'
  | 'finance'
  | 'data_hub'
  | 'ai'
  | 'brand_video'
  | 'admin';

const NAV_ITEMS: Array<{
  id: NavId;
  label: string;
  icon: typeof LayoutDashboard;
  roles: DemoRoleId[];
}> = [
  { id: 'control_tower', label: 'Control Tower', icon: LayoutDashboard, roles: ['admin', 'manager', 'staff'] },
  { id: 'inventory', label: 'Inventory Engine', icon: Boxes, roles: ['admin', 'manager', 'staff'] },
  { id: 'procurement', label: 'Procurement', icon: ShoppingCart, roles: ['admin', 'manager'] },
  { id: 'sales', label: 'CRM & Sales', icon: TrendingUp, roles: ['admin', 'manager', 'staff'] },
  { id: 'warehouse', label: 'Warehouse & Freight', icon: Truck, roles: ['admin', 'manager', 'staff'] },
  { id: 'finance', label: 'Finance & AR', icon: Receipt, roles: ['admin', 'manager'] },
  { id: 'data_hub', label: 'Data Hub', icon: FileSpreadsheet, roles: ['admin', 'manager'] },
  { id: 'ai', label: 'AI & Forecasting', icon: BarChart3, roles: ['admin', 'manager'] },
  { id: 'brand_video', label: 'Brand Video', icon: Film, roles: ['admin', 'manager', 'staff'] },
  { id: 'admin', label: 'Admin & Audit', icon: Settings, roles: ['admin'] },
];

const ROLE_LABELS: Record<DemoRoleId, string> = {
  admin: 'Admin',
  manager: 'Manager',
  staff: 'Staff',
};

export default function App() {
  const [role, setRole] = useState<DemoRoleId | null>(() => getActiveDemoRole());
  const [session, setSession] = useState<any>(null);
  const [sessionErr, setSessionErr] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavId>('control_tower');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNavItems = role ? NAV_ITEMS.filter((item) => item.roles.includes(role)) : NAV_ITEMS;

  const fetchSession = async (targetRole: DemoRoleId, attempt = 0): Promise<void> => {
    if (attempt === 0) {
      setSessionErr(null);
      setSession(null);
    }
    try {
      setActiveDemoRole(targetRole);
      const res = await authFetch('/api/session');
      if (!res.ok) {
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          return fetchSession(targetRole, attempt + 1);
        }
        const text = await res.text().catch(() => '');
        let message = '';
        try {
          const parsed = JSON.parse(text);
          message = parsed?.error || '';
        } catch {
          message = '';
        }
        if (res.status === 404) {
          throw new Error(
            'Backend API (/api/session) returned 404 on this URL. Please re-publish the app so the full-stack Node server is running (not just static files).',
          );
        }
        throw new Error(message || `Unable to load workspace session (HTTP ${res.status}).`);
      }
      setSession(await res.json());
    } catch (e) {
      if (
        attempt < 2 &&
        !(e instanceof Error && (e.message.includes('HTTP 401') || e.message.includes('returned 404')))
      ) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        return fetchSession(targetRole, attempt + 1);
      }
      setSessionErr(e instanceof Error ? e.message : 'Unable to connect to workspace.');
    }
  };

  useEffect(() => {
    if (role) {
      fetchSession(role);
    }
  }, [role]);

  const handleSelectRole = (nextRole: DemoRoleId) => {
    setActiveDemoRole(nextRole);
    const allowed = NAV_ITEMS.filter((i) => i.roles.includes(nextRole));
    if (!allowed.some((i) => i.id === activeNav)) {
      setActiveNav('control_tower');
    }
    setRole(nextRole);
  };

  const handleSwitchRole = () => {
    clearActiveDemoRole();
    setSession(null);
    setSessionErr(null);
    setMobileMenuOpen(false);
    setRole(null);
  };

  const navigateTo = (id: NavId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!role) {
    return <LoginView onSelectRole={handleSelectRole} />;
  }

  if (sessionErr && !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-nexora-canvas p-6">
        <div className="max-w-md w-full bg-white border border-nexora-border rounded-xl p-6 space-y-4 nexora-panel-in">
          <h2 className="font-display text-lg font-semibold text-nexora-navy">
            Workspace Initialization Error
          </h2>
          <p className="text-sm text-red-700">{sessionErr}</p>
          <div className="flex gap-2">
            <button
              onClick={() => fetchSession(role)}
              className="nexora-press px-4 py-2 text-xs font-medium bg-nexora-navy hover:bg-nexora-navy-hover text-white rounded cursor-pointer"
            >
              Retry
            </button>
            <button
              onClick={handleSwitchRole}
              className="nexora-press px-4 py-2 text-xs font-medium bg-white border border-nexora-border rounded cursor-pointer hover:bg-nexora-canvas"
            >
              Change Role
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-5 nexora-fade-up">
        <img
          src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
          alt="NEXORA — Business Intelligence Suite"
          className="h-24 w-auto object-contain nexora-logo-enter"
        />
        <div className="w-48 h-1 bg-nexora-border rounded-full nexora-sweep-bar" />
        <span className="text-xs font-medium text-slate-500">
          Loading {ROLE_LABELS[role]} workspace...
        </span>
      </div>
    );
  }

  const activeItem =
    visibleNavItems.find((n) => n.id === activeNav) ?? visibleNavItems[0];
  const whList = session.warehouses ?? [];

  return (
    <div className="min-h-screen flex bg-nexora-canvas text-nexora-navy">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-nexora-navy text-slate-300 border-r border-nexora-navy">
        <div className="h-[72px] px-4 bg-white flex items-center justify-center border-b border-nexora-border shrink-0">
          <img
            src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
            alt="NEXORA — Business Intelligence Suite"
            className="h-14 w-auto max-w-full object-contain"
          />
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeItem.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`nexora-press relative w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-md whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-nexora-ocean/45 text-white font-medium'
                    : 'text-slate-300/80 hover:text-white hover:bg-nexora-deep hover:translate-x-0.5'
                }`}
              >
                {active && (
                  <span className="nexora-indicator-in absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-nexora-teal" />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    active ? 'text-nexora-teal scale-105' : ''
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs space-y-2.5">
          <div>
            <div className="text-white font-medium truncate">{ROLE_LABELS[role]} Mode</div>
            <div className="text-slate-400 truncate mt-0.5">{session.organization?.name}</div>
          </div>
          <button
            type="button"
            onClick={handleSwitchRole}
            className="nexora-press w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-white/10 hover:bg-nexora-teal hover:text-nexora-navy text-slate-200 font-medium cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Switch Role
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-nexora-navy/60 nexora-backdrop-in"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-xs bg-nexora-navy text-slate-300 flex flex-col nexora-drawer-in">
            <div className="h-[68px] px-4 bg-white flex items-center justify-between border-b border-nexora-border">
              <img
                src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
                alt="NEXORA — Business Intelligence Suite"
                className="h-12 w-auto object-contain"
              />
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="nexora-press text-nexora-navy p-1 cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeItem.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`nexora-press relative w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-md cursor-pointer ${
                      active
                        ? 'bg-nexora-ocean/45 text-white font-medium'
                        : 'text-slate-300/80 hover:text-white hover:bg-nexora-deep'
                    }`}
                  >
                    {active && (
                      <span className="nexora-indicator-in absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-nexora-teal" />
                    )}
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-nexora-teal' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleSwitchRole}
                className="nexora-press w-full flex items-center justify-center gap-2 px-3 py-2 text-xs rounded-md bg-white/10 hover:bg-nexora-teal hover:text-nexora-navy text-slate-200 font-medium cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Switch Role ({ROLE_LABELS[role]})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-[72px] bg-white/95 backdrop-blur border-b border-nexora-border px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="nexora-press lg:hidden p-1.5 text-nexora-navy hover:text-nexora-teal-dark cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div key={activeItem.id} className="nexora-fade-right text-sm text-slate-500 truncate">
              <span>{session.organization?.name}</span>
              <span className="mx-2 text-nexora-teal">/</span>
              <span className="font-semibold text-nexora-navy">{activeItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
            <button
              type="button"
              onClick={handleSwitchRole}
              className="nexora-press hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 border border-nexora-border rounded-md hover:border-nexora-teal hover:text-nexora-navy cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3 text-nexora-teal-dark" />
              <span>{ROLE_LABELS[role]}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('inventory')}
              className="nexora-press px-3.5 py-2 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover whitespace-nowrap cursor-pointer"
            >
              Open Ledger
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          <div key={activeItem.id} className="nexora-panel-in">
            {activeItem.id === 'control_tower' && (
              <ControlTowerView
                warehouses={whList}
                onNavigate={(v) => navigateTo(v as NavId)}
              />
            )}
            {activeItem.id === 'inventory' && <InventoryView warehouses={whList} />}
            {activeItem.id === 'procurement' && <ProcurementView warehouses={whList} />}
            {activeItem.id === 'sales' && <SalesFinanceView mode="sales" warehouses={whList} />}
            {activeItem.id === 'finance' && <SalesFinanceView mode="finance" warehouses={whList} />}
            {activeItem.id === 'warehouse' && <WarehouseLogisticsView />}
            {activeItem.id === 'data_hub' && <DataHubView />}
            {activeItem.id === 'ai' && <AiAnalyticsView />}
            {activeItem.id === 'brand_video' && <BrandVideoView session={session} />}
            {activeItem.id === 'admin' && <AdminView />}
          </div>
        </main>
      </div>
    </div>
  );
}
