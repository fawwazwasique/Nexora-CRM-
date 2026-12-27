import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  Boxes,
  FileSpreadsheet,
  Film,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  ShoppingCart,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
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

const NAV_ITEMS: Array<{ id: NavId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'control_tower', label: 'Control Tower', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory Engine', icon: Boxes },
  { id: 'procurement', label: 'Procurement', icon: ShoppingCart },
  { id: 'sales', label: 'CRM & Sales', icon: TrendingUp },
  { id: 'warehouse', label: 'Warehouse & Freight', icon: Truck },
  { id: 'finance', label: 'Finance & AR', icon: Receipt },
  { id: 'data_hub', label: 'Data Hub', icon: FileSpreadsheet },
  { id: 'ai', label: 'AI & Forecasting', icon: BarChart3 },
  { id: 'brand_video', label: 'Brand Video', icon: Film },
  { id: 'admin', label: 'Admin & Audit', icon: Settings },
];

export default function App() {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<any>(null);
  const [sessionErr, setSessionErr] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavId>('control_tower');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const fetchSession = async () => {
    setSessionErr(null);
    try {
      const res = await authFetch('/api/session');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Unable to load workspace session.');
      }
      setSession(await res.json());
    } catch (e) {
      setSessionErr(e instanceof Error ? e.message : 'Unable to connect to workspace.');
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (u) {
        fetchSession();
      } else {
        setSession(null);
      }
    });
    return () => unsub();
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-4">
        <img
          src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
          alt="NEXORA — Business Intelligence Suite"
          className="h-24 w-auto object-contain"
        />
        <span className="text-sm text-slate-500">Loading workspace...</span>
      </div>
    );
  }

  if (!fbUser) {
    return <LoginView onSignedIn={() => {}} />;
  }

  if (sessionErr && !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-nexora-canvas p-6">
        <div className="max-w-md w-full bg-white border border-nexora-border rounded-lg p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-nexora-navy">Workspace Initialization Error</h2>
          <p className="text-sm text-red-700">{sessionErr}</p>
          <div className="flex gap-2">
            <button onClick={fetchSession} className="px-4 py-2 text-xs font-medium bg-nexora-navy hover:bg-nexora-navy-hover text-white rounded cursor-pointer transition-colors">
              Retry
            </button>
            <button onClick={() => logOut()} className="px-4 py-2 text-xs font-medium bg-white border border-nexora-border rounded cursor-pointer hover:bg-nexora-canvas">
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-4">
        <img
          src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
          alt="NEXORA — Business Intelligence Suite"
          className="h-24 w-auto object-contain"
        />
        <span className="text-sm text-slate-500">Preparing workspace and reconciling inventory ledger...</span>
      </div>
    );
  }

  const activeItem = NAV_ITEMS.find((n) => n.id === activeNav)!;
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

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-nexora-ocean/40 text-white font-medium'
                    : 'text-slate-300/80 hover:text-white hover:bg-nexora-deep'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-nexora-teal' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs">
          <div className="text-white font-medium truncate">{session.user?.fullName}</div>
          <div className="text-slate-400 truncate mt-0.5">{session.organization?.name}</div>
          <button
            type="button"
            onClick={() => logOut()}
            className="mt-3 flex items-center gap-2 text-slate-300/80 hover:text-nexora-teal transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-nexora-navy/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-xs bg-nexora-navy text-slate-300 flex flex-col">
            <div className="h-[68px] px-4 bg-white flex items-center justify-between border-b border-nexora-border">
              <img
                src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
                alt="NEXORA — Business Intelligence Suite"
                className="h-12 w-auto object-contain"
              />
              <button onClick={() => setMobileMenuOpen(false)} className="text-nexora-navy p-1 cursor-pointer" aria-label="Close navigation">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-md cursor-pointer ${
                      active ? 'bg-nexora-ocean/40 text-white font-medium' : 'text-slate-300/80 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-nexora-teal' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-[72px] bg-white border-b border-nexora-border px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-nexora-navy hover:text-nexora-teal-dark cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>{session.organization?.name}</span>
              <span className="mx-2 text-nexora-teal">/</span>
              <span className="font-semibold text-nexora-navy">{activeItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
            <span className="hidden sm:inline">{session.user?.roleName}</span>
            <button
              type="button"
              onClick={() => setActiveNav('inventory')}
              className="px-3.5 py-2 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover transition-colors whitespace-nowrap cursor-pointer"
            >
              Open Ledger
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeNav === 'control_tower' && (
            <ControlTowerView
              warehouses={whList}
              onNavigate={(v) => setActiveNav(v as NavId)}
            />
          )}
          {activeNav === 'inventory' && <InventoryView warehouses={whList} />}
          {activeNav === 'procurement' && <ProcurementView warehouses={whList} />}
          {activeNav === 'sales' && <SalesFinanceView mode="sales" warehouses={whList} />}
          {activeNav === 'finance' && <SalesFinanceView mode="finance" warehouses={whList} />}
          {activeNav === 'warehouse' && <WarehouseLogisticsView />}
          {activeNav === 'data_hub' && <DataHubView />}
          {activeNav === 'ai' && <AiAnalyticsView />}
          {activeNav === 'brand_video' && <BrandVideoView session={session} />}
          {activeNav === 'admin' && <AdminView />}
        </main>
      </div>
    </div>
  );
}
