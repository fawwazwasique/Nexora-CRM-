import { useState } from 'react';
import { ArrowRight, Briefcase, ShieldCheck, UserCheck } from 'lucide-react';
import { type DemoRoleId } from '../lib/firebase.ts';

interface RoleOption {
  id: DemoRoleId;
  title: string;
  subtitle: string;
  access: string;
  icon: typeof ShieldCheck;
  accent: string;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    id: 'admin',
    title: 'Admin',
    subtitle: 'Executive Control & Full Access',
    access: 'All 10 workspaces, approvals, settings & audit trail',
    icon: ShieldCheck,
    accent: 'from-[#041e2e] to-[#056674]',
  },
  {
    id: 'manager',
    title: 'Manager',
    subtitle: 'Operations & Analytics Oversight',
    access: 'Inventory, procurement, sales, finance, BI & planning',
    icon: Briefcase,
    accent: 'from-[#056674] to-[#008279]',
  },
  {
    id: 'staff',
    title: 'Staff',
    subtitle: 'Daily Execution Workspace',
    access: 'Stock lookup, orders, picking, warehouse & freight',
    icon: UserCheck,
    accent: 'from-[#008279] to-[#00b4a6]',
  },
];

interface LoginViewProps {
  onSelectRole: (role: DemoRoleId) => void;
}

export function LoginView({ onSelectRole }: LoginViewProps) {
  const [selected, setSelected] = useState<DemoRoleId | null>(null);
  const [exiting, setExiting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleChoose = (role: DemoRoleId) => {
    if (selected) return;
    setSelected(role);
    setTimeout(() => {
      setExiting(true);
    }, 280);
    setTimeout(() => {
      onSelectRole(role);
    }, 640);
  };

  return (
    <div
      className={`min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white overflow-hidden ${
        exiting ? 'nexora-exit-screen' : ''
      }`}
    >
      {/* Left animated brand intro panel */}
      <div className="relative flex flex-col justify-between lg:col-span-6 xl:col-span-7 bg-nexora-navy overflow-hidden p-8 sm:p-12 lg:p-14 min-h-[340px] lg:min-h-screen">
        {!imgFailed && (
          <img
            src="/src/assets/images/nexora_warehouse_hero_1798117982188.jpg"
            alt="NEXORA high-bay distribution warehouse"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105"
          />
        )}

        {/* Deep brand gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#021622]/95 via-[#042336]/88 to-[#056674]/70" />

        {/* Subtle animated ambient teal orbs */}
        <div className="pointer-events-none absolute -top-24 right-8 w-80 h-80 rounded-full bg-[#00b4a6]/20 blur-3xl nexora-drift-a" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 w-96 h-96 rounded-full bg-[#056674]/30 blur-3xl nexora-drift-b" />

        {/* Crisp subtle geometric grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #2ee6d6 1px, transparent 1px), linear-gradient(to bottom, #2ee6d6 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />

        {/* Top logo reveal */}
        <div className="relative z-10 nexora-logo-enter">
          <div className="inline-flex bg-white rounded-xl px-5 py-3 shadow-lg shadow-black/20 border border-white/60">
            <img
              src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
              alt="NEXORA — Business Intelligence Suite"
              className="h-14 sm:h-16 w-auto object-contain"
            />
          </div>
        </div>

        {/* Center/bottom editorial intro */}
        <div className="relative z-10 max-w-xl mt-10 lg:mt-0 space-y-5">
          <div className="nexora-fade-up nexora-stagger-1 font-mono text-[11px] sm:text-xs font-semibold tracking-[0.18em] uppercase text-[#5eead4]">
            One Platform · One Database · One Source of Truth
          </div>
          <h1 className="nexora-fade-up nexora-stagger-2 font-display text-3xl sm:text-4xl xl:text-5xl font-semibold text-white leading-[1.12] text-balance">
            Welcome to NEXORA Operations
          </h1>
          <p className="nexora-fade-up nexora-stagger-3 text-slate-200/90 text-sm sm:text-base leading-relaxed">
            Run inventory, procurement, sales fulfillment, warehouse logistics, finance, and AI intelligence for{' '}
            <span className="text-white font-medium">XYZ Automotive Parts LLC</span> from a single unified workspace.
          </p>

          <div className="nexora-fade-up nexora-stagger-4 pt-2 grid grid-cols-3 gap-4 border-t border-white/15">
            <div>
              <div className="font-mono text-lg sm:text-xl font-semibold text-[#5eead4]">5 Hubs</div>
              <div className="text-[11px] text-slate-300/80">Multi-Warehouse</div>
            </div>
            <div>
              <div className="font-mono text-lg sm:text-xl font-semibold text-[#5eead4]">FIFO</div>
              <div className="text-[11px] text-slate-300/80">Immutable Ledger</div>
            </div>
            <div>
              <div className="font-mono text-lg sm:text-xl font-semibold text-[#5eead4]">Live BI</div>
              <div className="text-[11px] text-slate-300/80">Real-Time Insights</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right clean role selector panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 sm:px-12 lg:px-14 py-10 sm:py-14 bg-white relative">
        <div className="w-full max-w-md mx-auto">
          <div className="nexora-fade-up mb-8">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-nexora-teal-dark mb-2">
              Quick Workspace Access
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-nexora-navy">
              Who is entering today?
            </h2>
            <p className="text-sm text-slate-500 mt-2 leading-relaxed">
              Select your role below to jump straight into NEXORA with the right workspace layout and tools.
            </p>
          </div>

          <div className="space-y-3.5">
            {ROLE_OPTIONS.map((role, idx) => {
              const Icon = role.icon;
              const isSelected = selected === role.id;
              const isDimmed = selected !== null && !isSelected;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => handleChoose(role.id)}
                  disabled={selected !== null}
                  className={`nexora-role-card nexora-fade-up w-full text-left p-5 rounded-xl border flex items-center gap-4 cursor-pointer group ${
                    idx === 0
                      ? 'nexora-stagger-1'
                      : idx === 1
                        ? 'nexora-stagger-2'
                        : 'nexora-stagger-3'
                  } ${
                    isSelected
                      ? 'bg-nexora-teal-soft border-nexora-teal ring-2 ring-nexora-teal/30 scale-[1.01]'
                      : isDimmed
                        ? 'bg-slate-50 border-slate-200 opacity-45'
                        : 'bg-nexora-canvas/55 border-nexora-border hover:bg-white hover:border-nexora-teal/70'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-xl bg-gradient-to-br ${role.accent} text-white flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-semibold text-nexora-navy">
                        {role.title}
                      </span>
                      <span className="text-[11px] font-medium text-nexora-teal-dark truncate">
                        · {role.subtitle}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-snug">{role.access}</p>
                  </div>

                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ${
                      isSelected
                        ? 'bg-nexora-teal text-nexora-navy translate-x-0.5'
                        : 'bg-white border border-nexora-border text-nexora-navy group-hover:bg-nexora-navy group-hover:text-white group-hover:border-nexora-navy group-hover:translate-x-1'
                    }`}
                  >
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="mt-6 space-y-2 nexora-fade-up">
              <div className="flex items-center justify-between text-xs text-nexora-navy font-medium">
                <span>
                  Entering NEXORA as <span className="capitalize text-nexora-teal-dark">{selected}</span>...
                </span>
              </div>
              <div className="h-1 w-full bg-nexora-border rounded-full nexora-sweep-bar" />
            </div>
          )}

          <div className="mt-10 pt-5 border-t border-nexora-border flex items-center justify-between text-[11px] text-slate-400">
            <span>You can switch roles anytime inside the app.</span>
            <span className="font-mono text-slate-500">Fawwaz Creations</span>
          </div>
        </div>
      </div>
    </div>
  );
}
