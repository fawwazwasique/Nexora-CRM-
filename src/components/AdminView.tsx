import React, { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';
import { formatDate } from '../lib/format.ts';

export function AdminView() {
  const [admin, setAdmin] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [seeding, setSeeding] = useState(false);

  const load = async () => {
    const [aRes, lRes] = await Promise.all([
      authFetch('/api/admin/overview'),
      authFetch('/api/audit-logs'),
    ]);
    setAdmin(await aRes.json());
    setLogs((await lRes.json()).logs ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const updateSetting = async (patch: Record<string, unknown>) => {
    const res = await authFetch('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setMsg({ text: 'Organization configuration saved.', tone: 'success' });
      setTimeout(() => setMsg(null), 3500);
      await load();
    }
  };

  const handleLoadBigDemo = async () => {
    setSeeding(true);
    setMsg(null);
    try {
      const res = await authFetch('/api/admin/seed-big-data', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ text: data.error || 'Failed to load big demo dataset.', tone: 'error' });
      } else if (data.seeded && data.summary) {
        const s = data.summary;
        setMsg({
          text: `Loaded big demo dataset: +${s.warehousesAdded} warehouses, +${s.suppliersAdded} suppliers, +${s.customersAdded} customers, +${s.skusAdded} SKUs, +${s.inwardLayersPosted} FIFO inward layers, +${s.salesOrdersPosted} sales orders, +${s.purchaseOrdersAdded} POs, and +${s.shipmentsAdded} shipments.`,
          tone: 'success',
        });
      } else {
        setMsg({ text: data.message || 'Big demo dataset is already loaded.', tone: 'success' });
      }
      await load();
    } catch {
      setMsg({ text: 'Network error while loading big demo dataset.', tone: 'error' });
    } finally {
      setSeeding(false);
    }
  };

  if (!admin) return <div className="p-6 text-sm text-slate-500">Loading administration settings...</div>;
  const org = admin.organization;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">Administration &amp; Audit Trail</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configurable multi-industry settings · Role-based permissions · Immutable audit log
        </p>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-md border text-sm ${
            msg.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">Enterprise Demo Dataset</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Expands the database idempotently with 5 warehouses, 15 suppliers, 25 customers, 60 automotive SKUs, multi-layer FIFO stock, transfers, sales orders, POs, shipments, and forecasts.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadBigDemo}
          disabled={seeding}
          className="shrink-0 h-9 px-4 rounded-md bg-nexora-navy text-white text-xs font-medium hover:bg-nexora-navy-hover disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          {seeding ? 'Loading big dataset...' : 'Load Big Demo Data'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">Organization Configuration</h2>
          <div className="space-y-3 text-xs">
            <label className="block">
              <span className="text-slate-600 font-medium">Organization Name</span>
              <input
                type="text"
                defaultValue={org?.name}
                onBlur={(e) => updateSetting({ name: e.target.value })}
                className="mt-1 w-full h-9 px-3 border border-slate-200 rounded-md"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-slate-600 font-medium">Industry Profile</span>
                <select
                  value={org?.industry}
                  onChange={(e) => updateSetting({ industry: e.target.value })}
                  className="mt-1 w-full h-9 px-3 border border-slate-200 rounded-md"
                >
                  <option value="automotive_parts">Automotive Spare Parts</option>
                  <option value="wholesale">Wholesale Distribution</option>
                  <option value="fmcg">FMCG</option>
                  <option value="retail">Retail</option>
                  <option value="manufacturing">Manufacturing</option>
                  <option value="general_trading">General Trading</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 font-medium">Costing Method</span>
                <select
                  value={org?.costingMethod}
                  onChange={(e) => updateSetting({ costingMethod: e.target.value })}
                  className="mt-1 w-full h-9 px-3 border border-slate-200 rounded-md"
                >
                  <option value="FIFO">FIFO (First In, First Out)</option>
                  <option value="WEIGHTED_AVERAGE">Weighted Average (Future)</option>
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 pt-2 text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(org?.allowNegativeStock)}
                onChange={(e) => updateSetting({ allowNegativeStock: e.target.checked })}
              />
              Allow negative available stock (not recommended — overrides oversell lock)
            </label>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
            Role-Based Access Control Matrix
          </div>
          <div className="divide-y divide-slate-100">
            {admin.roles.map((r: any) => (
              <div key={r.id} className="px-5 py-3">
                <div className="text-xs font-semibold text-slate-900">{r.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{r.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Immutable System Audit Log
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Date</th>
              <th className="px-4 py-2.5 text-left font-medium">User</th>
              <th className="px-4 py-2.5 text-left font-medium">Action</th>
              <th className="px-4 py-2.5 text-left font-medium">Entity</th>
              <th className="px-4 py-2.5 text-left font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.slice(0, 40).map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(l.createdAt)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">{l.userEmail}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">{l.action}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{l.entityType} #{l.entityId}</td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-md truncate">{JSON.stringify(l.detailsJson)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
