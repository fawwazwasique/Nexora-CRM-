import React, { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';
import { formatAed, formatDate, formatQty } from '../lib/format.ts';

export function WarehouseLogisticsView() {
  const [whData, setWhData] = useState<any>(null);
  const [shipments, setShipments] = useState<any[]>([]);
  const [selectedShp, setSelectedShp] = useState<number | null>(null);
  const [evtForm, setEvtForm] = useState({ location: '', status: 'IN_TRANSIT', description: '' });
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [wRes, sRes] = await Promise.all([
      authFetch('/api/warehouses/overview'),
      authFetch('/api/logistics/shipments'),
    ]);
    setWhData(await wRes.json());
    setShipments((await sRes.json()).shipments ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const updatePickStatus = async (id: number, status: string) => {
    await authFetch(`/api/warehouses/picking-tasks/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    setMsg(`Picking task updated to ${status}.`);
    setTimeout(() => setMsg(null), 4000);
    await load();
  };

  const addShipmentEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShp) return;
    const res = await authFetch(`/api/logistics/shipments/${selectedShp}/events`, {
      method: 'POST',
      body: JSON.stringify(evtForm),
    });
    if (res.ok) {
      setMsg('Manual shipment milestone logged.');
      setEvtForm({ location: '', status: 'IN_TRANSIT', description: '' });
      setSelectedShp(null);
      await load();
    }
  };

  if (!whData) return <div className="p-6 text-sm text-slate-500">Loading warehouse and logistics data...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">Warehouse &amp; Logistics</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Bins &amp; storage zones · FIFO picking waves · Manual freight milestones (no fabricated live GPS telemetry)
        </p>
      </div>

      {msg && (
        <div className="px-4 py-3 rounded-md bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {msg}
        </div>
      )}

      {/* Warehouses Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {whData.warehouses.map((w: any) => {
          const bins = whData.locations.filter((l: any) => l.warehouseId === w.id);
          return (
            <div key={w.id} className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="font-mono text-xs text-slate-500">{w.code} · {w.city}</div>
              <div className="font-display text-base font-semibold text-slate-900 mt-1">{w.name}</div>
              <div className="text-xs text-slate-500 mt-1">{w.address}</div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>{bins.length} mapped bins</span>
                <span>{w.costingMethod} costing</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Picking Tasks */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Active FIFO Picking Waves
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Pick / Wave</th>
              <th className="px-4 py-2.5 text-left font-medium">Order</th>
              <th className="px-4 py-2.5 text-left font-medium">SKU · Bin</th>
              <th className="px-4 py-2.5 text-right font-medium">Qty</th>
              <th className="px-4 py-2.5 text-left font-medium">Assigned</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Progress</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {whData.pickingTasks.map((t: any) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{t.pickNumber} <span className="text-slate-400">· {t.waveNumber}</span></td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{t.orderNumber}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-800">{t.skuCode} · {t.binCode}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(t.quantity)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{t.assignedTo}</td>
                <td className="px-4 py-2.5 text-xs font-medium text-slate-800">{t.status}</td>
                <td className="px-4 py-2.5 text-right">
                  {t.status !== 'DISPATCHED' && (
                    <select
                      value={t.status}
                      onChange={(e) => updatePickStatus(t.id, e.target.value)}
                      className="h-7 px-2 text-xs border border-slate-200 rounded bg-white"
                    >
                      <option value="PENDING">PENDING</option>
                      <option value="IN_PROGRESS">IN PROGRESS</option>
                      <option value="PACKED">PACKED</option>
                      <option value="DISPATCHED">DISPATCHED</option>
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Shipments */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="font-display text-sm font-semibold text-slate-900">Inbound &amp; Outbound Shipments</div>
          <span className="text-xs text-slate-500">Manual carrier updates active</span>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Shipment #</th>
              <th className="px-4 py-2.5 text-left font-medium">Lane</th>
              <th className="px-4 py-2.5 text-left font-medium">Carrier / Ref</th>
              <th className="px-4 py-2.5 text-left font-medium">ETA</th>
              <th className="px-4 py-2.5 text-left font-medium">Customs</th>
              <th className="px-4 py-2.5 text-right font-medium">Freight</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Update</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shipments.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">{s.shipmentNumber}</td>
                <td className="px-4 py-2.5 text-xs text-slate-700">{s.origin} → {s.destination}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{s.carrier} · {s.referenceDocNumber}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(s.eta)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-700">{s.customsStatus}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(s.freightCost)}</td>
                <td className={`px-4 py-2.5 text-xs font-medium ${s.status === 'DELAYED' ? 'text-red-700' : 'text-slate-800'}`}>{s.status}</td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => setSelectedShp(s.id)} className="text-xs font-medium text-nexora-teal-dark hover:underline cursor-pointer">
                    Log Event
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedShp && (
        <form onSubmit={addShipmentEvent} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 max-w-xl">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">Log Manual Shipment Milestone</h3>
            <button type="button" onClick={() => setSelectedShp(null)} className="text-xs text-slate-500 cursor-pointer">Cancel</button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <input required placeholder="Location (e.g. Jebel Ali Berth 7)" value={evtForm.location} onChange={(e) => setEvtForm({ ...evtForm, location: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded" />
            <select value={evtForm.status} onChange={(e) => setEvtForm({ ...evtForm, status: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
              <option value="IN_TRANSIT">In Transit</option>
              <option value="CUSTOMS">Customs Clearance</option>
              <option value="DELAYED">Delayed</option>
              <option value="DELIVERED">Delivered</option>
            </select>
            <input required placeholder="Description" value={evtForm.description} onChange={(e) => setEvtForm({ ...evtForm, description: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2" />
          </div>
          <button type="submit" className="px-4 py-2 bg-nexora-navy text-white text-xs font-medium rounded-md cursor-pointer">
            Save Milestone
          </button>
        </form>
      )}
    </div>
  );
}
