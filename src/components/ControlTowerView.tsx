import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, X, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatAed, formatDate, formatQty } from '../lib/format.ts';

interface DashboardData {
  kpis: {
    totalInventoryValue: number;
    totalPhysicalUnits: number;
    totalAvailableUnits: number;
    totalReservedUnits: number;
    deadStockValue: number;
    lowStockCount: number;
    totalRevenue: number;
    totalCogs: number;
    avgOrderValue: number;
    grossMarginPct: number;
    gmroi: number;
    openPoCount: number;
    overduePoCount: number;
    totalPoValue: number;
    inTransitShipments: number;
    delayedShipments: number;
    totalReceivables: number;
    overdueReceivables: number;
  };
  ageingBuckets: Array<{ bucket: string; value: number }>;
  warehouseValuation: Array<{ warehouse: string; valuation: number; units: number }>;
  lowStockItems: Array<{
    productId: number;
    skuCode: string;
    productName: string;
    warehouseCode: string;
    availableQty: number;
    reorderLevel: number;
    daysOfCover: number;
  }>;
  pendingApprovals: Array<{
    id: number;
    referenceNumber: string;
    title: string;
    description: string;
    amountValue: string;
    requestType: string;
  }>;
  recentTransactions: Array<{
    id: number;
    transactionNumber: string;
    transactionDate: string;
    movementType: string;
    direction: string;
    quantity: string;
    totalValuation: string;
    referenceNumber: string;
    status: string;
    skuCode: string;
    warehouseCode: string;
  }>;
}

interface ControlTowerProps {
  warehouses: Array<{ id: number; code: string; name: string }>;
  onNavigate: (view: string) => void;
}

export function ControlTowerView({ warehouses, onNavigate }: ControlTowerProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedWh, setSelectedWh] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyApproval, setBusyApproval] = useState<number | null>(null);

  const load = async (whId = selectedWh) => {
    setLoading(true);
    setError(null);
    try {
      const url = whId ? `/api/dashboard?warehouseId=${encodeURIComponent(whId)}` : '/api/dashboard';
      const res = await authFetch(url);
      if (!res.ok) throw new Error('Failed to load executive metrics.');
      setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [selectedWh]);

  const handleApproval = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    setBusyApproval(id);
    try {
      const res = await authFetch(`/api/approvals/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: `Reviewed from Executive Control Tower` }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to record decision.');
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approval error');
    } finally {
      setBusyApproval(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-slate-200 rounded-lg" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-slate-200 rounded-lg" />
          <div className="h-72 bg-slate-200 rounded-lg" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
        <span>{error}</span>
        <button onClick={() => load()} className="px-3 py-1.5 bg-white border border-red-200 rounded text-xs font-medium cursor-pointer">
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;
  const k = data.kpis;

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Executive Control Tower
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time operational metrics calculated from validated PostgreSQL transactions · Demo dataset included
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedWh}
            onChange={(e) => setSelectedWh(e.target.value)}
            className="h-9 px-3 text-sm bg-white border border-nexora-border rounded-md text-nexora-navy focus:outline-none focus:ring-2 focus:ring-nexora-teal/30"
          >
            <option value="">All Warehouses</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => load()}
            className="h-9 px-3.5 flex items-center gap-2 text-sm font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Inventory Valuation (FIFO)</div>
          <div className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatAed(k.totalInventoryValue)}
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatQty(k.totalAvailableUnits)} avail · {formatQty(k.totalReservedUnits)} reserved
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Sales Order Value</div>
          <div className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatAed(k.totalRevenue)}
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            Gross margin {k.grossMarginPct.toFixed(1)}% · GMROI {k.gmroi.toFixed(2)}x
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Open Purchase Orders</div>
          <div className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {k.openPoCount} Open
          </div>
          <div className={`mt-2 text-xs tabular-nums ${k.overduePoCount > 0 ? 'text-amber-700 font-medium' : 'text-slate-500'}`}>
            {k.overduePoCount} overdue · {formatAed(k.totalPoValue)} total
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Receivables Exposure</div>
          <div className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatAed(k.totalReceivables)}
          </div>
          <div className={`mt-2 text-xs tabular-nums ${k.overdueReceivables > 0 ? 'text-red-700 font-medium' : 'text-slate-500'}`}>
            {formatAed(k.overdueReceivables)} overdue AR
          </div>
        </div>
      </div>

      {/* Secondary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <button onClick={() => onNavigate('inventory')} className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer">
          <div className="text-xs text-slate-500">Dead Stock (&gt;365 days)</div>
          <div className="mt-1 font-mono text-sm font-semibold text-red-700 tabular-nums">{formatAed(k.deadStockValue)}</div>
        </button>
        <button onClick={() => onNavigate('inventory')} className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer">
          <div className="text-xs text-slate-500">Reorder Alerts</div>
          <div className="mt-1 font-mono text-sm font-semibold text-amber-700 tabular-nums">{k.lowStockCount} SKUs below ROP</div>
        </button>
        <button onClick={() => onNavigate('warehouse')} className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer">
          <div className="text-xs text-slate-500">Inbound &amp; Freight</div>
          <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">{k.inTransitShipments} in transit · {k.delayedShipments} delayed</div>
        </button>
        <button onClick={() => onNavigate('sales')} className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer">
          <div className="text-xs text-slate-500">Average Order Value</div>
          <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">{formatAed(k.avgOrderValue)}</div>
        </button>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">Stock Ageing by FIFO Receipt Date</h2>
              <p className="text-xs text-slate-500">AED valuation across open cost layers</p>
            </div>
            <button onClick={() => onNavigate('inventory')} className="text-xs font-medium text-nexora-teal-dark hover:text-nexora-ocean hover:underline cursor-pointer">
              Open Ageing Report
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.ageingBuckets} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#d7e5e8" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#d7e5e8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: unknown) => [formatAed(Number(val)), 'Valuation']} contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #d7e5e8' }} />
                <Bar dataKey="value" fill="#056674" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">Inventory Valuation by Warehouse</h2>
              <p className="text-xs text-slate-500">Reconciled FIFO cost layer balances</p>
            </div>
            <button onClick={() => onNavigate('warehouse')} className="text-xs font-medium text-nexora-teal-dark hover:text-nexora-ocean hover:underline cursor-pointer">
              View Warehouses
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.warehouseValuation} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#d7e5e8" vertical={false} />
                <XAxis dataKey="warehouse" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#d7e5e8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: unknown) => [formatAed(Number(val)), 'Valuation']} contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #d7e5e8' }} />
                <Bar dataKey="valuation" fill="#00b4a6" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Approvals & Reorder Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">Pending Approvals</h2>
            <span className="text-xs text-slate-500 tabular-nums">{data.pendingApprovals.length} awaiting review</span>
          </div>
          <div className="divide-y divide-slate-100">
            {data.pendingApprovals.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">All approvals are up to date.</div>
            ) : (
              data.pendingApprovals.map((a) => (
                <div key={a.id} className="p-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 font-mono">
                      {a.referenceNumber} · {a.requestType.replace('_', ' ')}
                    </div>
                    <div className="text-sm font-medium text-slate-900 mt-0.5">{a.title}</div>
                    <div className="text-xs text-slate-600 mt-1">{a.description}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyApproval === a.id}
                      onClick={() => handleApproval(a.id, 'APPROVED')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyApproval === a.id}
                      onClick={() => handleApproval(a.id, 'REJECTED')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">Reorder Point Alerts</h2>
            <button onClick={() => onNavigate('procurement')} className="text-xs font-medium text-nexora-teal-dark hover:text-nexora-ocean hover:underline cursor-pointer">
              Create PO
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">SKU</th>
                  <th className="px-4 py-2.5 text-left font-medium">Warehouse</th>
                  <th className="px-4 py-2.5 text-right font-medium">Available</th>
                  <th className="px-4 py-2.5 text-right font-medium">ROP</th>
                  <th className="px-4 py-2.5 text-right font-medium">Cover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.lowStockItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500 text-xs">
                      No SKUs currently below reorder level.
                    </td>
                  </tr>
                ) : (
                  data.lowStockItems.map((item) => (
                    <tr key={`${item.skuCode}-${item.warehouseCode}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs font-medium text-slate-900">{item.skuCode}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[180px]">{item.productName}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{item.warehouseCode}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-red-700 tabular-nums">
                        {formatQty(item.availableQty)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatQty(item.reorderLevel)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-amber-700 tabular-nums">
                        {item.daysOfCover}d
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Immutable Ledger Activity */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">Recent Inventory Ledger Entries</h2>
          <button onClick={() => onNavigate('inventory')} className="text-xs font-medium text-nexora-teal-dark hover:text-nexora-ocean hover:underline cursor-pointer">
            View Full Ledger
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Date</th>
                <th className="px-4 py-2.5 text-left font-medium">Transaction</th>
                <th className="px-4 py-2.5 text-left font-medium">Reference</th>
                <th className="px-4 py-2.5 text-left font-medium">SKU</th>
                <th className="px-4 py-2.5 text-left font-medium">Movement</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">Valuation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentTransactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(t.transactionDate)}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">{t.transactionNumber}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{t.referenceNumber}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">
                    {t.skuCode} <span className="text-slate-400">· {t.warehouseCode}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">{t.movementType.replace(/_/g, ' ')}</td>
                  <td className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums ${t.direction === 'IN' ? 'text-emerald-700' : t.direction === 'OUT' ? 'text-red-700' : 'text-slate-600'}`}>
                    {t.direction === 'IN' ? '+' : t.direction === 'OUT' ? '−' : ''}{formatQty(t.quantity)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                    {formatAed(t.totalValuation)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
