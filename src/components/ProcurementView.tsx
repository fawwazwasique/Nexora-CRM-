import React, { useEffect, useState } from 'react';
import { PackageCheck, Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatAed, formatDate, formatQty } from '../lib/format.ts';

interface ProcurementViewProps {
  warehouses: Array<{ id: number; code: string; name: string }>;
}

export function ProcurementView({ warehouses }: ProcurementViewProps) {
  const [data, setData] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [showNewPo, setShowNewPo] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [poForm, setPoForm] = useState({
    supplierId: '',
    warehouseId: String(warehouses[0]?.id ?? ''),
    productId: '',
    quantity: 20,
    unitCost: 200,
    freightEstimate: 500,
    notes: '',
  });

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  const load = async () => {
    const [pr, pRes] = await Promise.all([
      authFetch('/api/procurement/overview'),
      authFetch('/api/inventory/products'),
    ]);
    const prData = await pr.json();
    const pData = await pRes.json();
    setData(prData);
    setProducts(pData.products ?? []);
    if (!poForm.supplierId && prData.suppliers?.[0]) setPoForm((f) => ({ ...f, supplierId: String(prData.suppliers[0].id) }));
    if (!poForm.productId && pData.products?.[0]) setPoForm((f) => ({ ...f, productId: String(pData.products[0].id) }));
  };

  useEffect(() => {
    load();
  }, []);

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/procurement/purchase-orders', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: Number(poForm.supplierId),
        warehouseId: Number(poForm.warehouseId),
        productId: Number(poForm.productId),
        quantity: Number(poForm.quantity),
        unitCost: Number(poForm.unitCost),
        freightEstimate: Number(poForm.freightEstimate),
        notes: poForm.notes,
      }),
    });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Failed to create PO.');
    flash('ok', `Created Purchase Order ${body.purchaseOrder.poNumber}.`);
    setShowNewPo(false);
    await load();
  };

  const receivePo = async (poId: number, poNum: string) => {
    const res = await authFetch(`/api/procurement/purchase-orders/${poId}/receive`, {
      method: 'POST',
      body: JSON.stringify({ freightPerUnit: 8, customsPerUnit: 5 }),
    });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Failed to receive PO.');
    flash('ok', `Received ${poNum} via ${body.grn.grnNumber} and created FIFO landed cost layers.`);
    await load();
  };

  if (!data) return <div className="p-6 text-sm text-slate-500">Loading procurement workspace...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">Procurement &amp; Suppliers</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Requisitions · RFQ quote comparison · Purchase orders · GRN landed costs · 3-way invoice matching
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewPo((v) => !v)}
          className="h-9 px-3.5 flex items-center gap-1.5 text-xs font-medium bg-nexora-navy text-white rounded-md hover:bg-nexora-navy-hover cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Purchase Order
        </button>
      </div>

      {msg && (
        <div className={`px-4 py-3 rounded-md border text-sm ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {msg.text}
        </div>
      )}

      {showNewPo && (
        <form onSubmit={createPo} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">Create Purchase Order</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
              {data.suppliers.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={poForm.warehouseId} onChange={(e) => setPoForm({ ...poForm, warehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}
            </select>
            <select value={poForm.productId} onChange={(e) => setPoForm({ ...poForm, productId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
              {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
            </select>
            <input type="number" min="1" required placeholder="Quantity" value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
            <input type="number" min="0.01" step="0.01" required placeholder="Unit Cost (AED)" value={poForm.unitCost} onChange={(e) => setPoForm({ ...poForm, unitCost: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
            <input type="number" min="0" step="0.01" placeholder="Est. Freight (AED)" value={poForm.freightEstimate} onChange={(e) => setPoForm({ ...poForm, freightEstimate: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
          </div>
          <button type="submit" className="px-4 py-2 bg-nexora-navy text-white text-xs font-medium rounded-md cursor-pointer">
            Issue Purchase Order
          </button>
        </form>
      )}

      {/* Purchase Orders */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Purchase Orders &amp; Goods Receipt
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">PO #</th>
              <th className="px-4 py-2.5 text-left font-medium">Supplier</th>
              <th className="px-4 py-2.5 text-left font-medium">WH</th>
              <th className="px-4 py-2.5 text-left font-medium">Expected</th>
              <th className="px-4 py-2.5 text-right font-medium">Total Value</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.purchaseOrders.map((po: any) => (
              <tr key={po.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">{po.poNumber}</td>
                <td className="px-4 py-2.5 text-xs text-slate-700">{po.supplierName}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{po.warehouseCode}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(po.expectedDate)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(po.totalAmount)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-700">{po.status.replace(/_/g, ' ')}</td>
                <td className="px-4 py-2.5 text-right">
                  {po.lines?.length > 0 && po.status !== 'RECEIVED' && (
                    <button
                      type="button"
                      onClick={() => receivePo(po.id, po.poNumber)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-nexora-teal-dark hover:underline cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Receive GRN
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* RFQ Comparison & 3-Way Match */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
            RFQ Supplier Quotation Comparison
          </div>
          {data.rfqs.map((r: any) => (
            <div key={r.id} className="p-4 space-y-2">
              <div className="text-xs font-mono text-slate-600">
                {r.rfqNumber} · {r.skuCode} · Qty {formatQty(r.quantity)}
              </div>
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-1.5 text-left font-medium">Supplier</th>
                    <th className="py-1.5 text-right font-medium">Unit Price</th>
                    <th className="py-1.5 text-right font-medium">Lead Time</th>
                    <th className="py-1.5 text-right font-medium">Award</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.quotes.map((q: any) => (
                    <tr key={q.id}>
                      <td className="py-2 text-slate-800">{q.supplierName}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{formatAed(q.quotedUnitPrice)}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{q.leadTimeDays}d</td>
                      <td className={`py-2 text-right font-medium ${q.isSelected ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {q.isSelected ? 'Preferred' : 'Alternative'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
            Three-Way Invoice Matching (PO vs GRN vs Invoice)
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Invoice / PO</th>
                <th className="px-4 py-2.5 text-right font-medium">GRN Amt</th>
                <th className="px-4 py-2.5 text-right font-medium">Invoice Amt</th>
                <th className="px-4 py-2.5 text-right font-medium">Variance</th>
                <th className="px-4 py-2.5 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.supplierInvoices.map((inv: any) => (
                <tr key={inv.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-mono text-xs text-slate-900">{inv.invoiceNumber}</div>
                    <div className="font-mono text-[11px] text-slate-500">{inv.poNumber}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatAed(inv.grnAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatAed(inv.invoiceAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums">{formatAed(inv.varianceAmount)}</td>
                  <td className="px-4 py-2.5 text-xs font-medium text-amber-700">{inv.matchStatus.replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Supplier Scorecards */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Supplier Master &amp; Performance Scorecards
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Code / Supplier</th>
              <th className="px-4 py-2.5 text-left font-medium">Country</th>
              <th className="px-4 py-2.5 text-right font-medium">Lead Time</th>
              <th className="px-4 py-2.5 text-right font-medium">Terms</th>
              <th className="px-4 py-2.5 text-right font-medium">On-Time Delivery</th>
              <th className="px-4 py-2.5 text-right font-medium">Quality Pass</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.suppliers.map((s: any) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5">
                  <div className="text-xs font-medium text-slate-900">{s.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">{s.code}</div>
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{s.country}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{s.leadTimeDays}d</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">Net {s.paymentTermsDays}</td>
                <td className={`px-4 py-2.5 text-right font-mono text-xs font-medium tabular-nums ${Number(s.onTimeDeliveryPct) < 88 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {s.onTimeDeliveryPct}%
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums">{s.qualityPct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
