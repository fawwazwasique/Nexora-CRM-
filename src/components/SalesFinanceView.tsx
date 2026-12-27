import React, { useEffect, useState } from 'react';
import { Plus, Send } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatAed, formatDate } from '../lib/format.ts';

interface SalesFinanceViewProps {
  mode: 'sales' | 'finance';
  warehouses: Array<{ id: number; code: string; name: string }>;
}

export function SalesFinanceView({ mode, warehouses }: SalesFinanceViewProps) {
  const [data, setData] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [showNewSo, setShowNewSo] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [soForm, setSoForm] = useState({
    customerId: '',
    warehouseId: String(warehouses[0]?.id ?? ''),
    productId: '',
    quantity: 5,
    unitPrice: 345,
    reserveImmediately: true,
  });

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  const load = async () => {
    const [sRes, pRes] = await Promise.all([
      authFetch('/api/sales/overview'),
      authFetch('/api/inventory/products'),
    ]);
    const sJson = await sRes.json();
    const pJson = await pRes.json();
    setData(sJson);
    setProducts(pJson.products ?? []);
    if (!soForm.customerId && sJson.customers?.[0]) setSoForm((f) => ({ ...f, customerId: String(sJson.customers[0].id) }));
    if (!soForm.productId && pJson.products?.[0]) setSoForm((f) => ({ ...f, productId: String(pJson.products[0].id) }));
  };

  useEffect(() => {
    load();
  }, []);

  const createSo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/sales/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: Number(soForm.customerId),
        warehouseId: Number(soForm.warehouseId),
        productId: Number(soForm.productId),
        quantity: Number(soForm.quantity),
        unitPrice: Number(soForm.unitPrice),
        reserveImmediately: soForm.reserveImmediately,
      }),
    });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Unable to create sales order.');
    flash('ok', `Created ${body.salesOrder.orderNumber} with locked stock reservation.`);
    setShowNewSo(false);
    await load();
  };

  const dispatchSo = async (id: number, orderNum: string) => {
    const res = await authFetch(`/api/sales/orders/${id}/dispatch`, { method: 'POST' });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Dispatch failed.');
    flash('ok', `Dispatched ${orderNum}. FIFO COGS: ${formatAed(body.totalCogs)}. Invoice generated.`);
    await load();
  };

  const recordPayment = async (id: number, amount: number, invNum: string) => {
    const res = await authFetch(`/api/sales/invoices/${id}/payment`, {
      method: 'POST',
      body: JSON.stringify({ amount, method: 'BANK_TRANSFER' }),
    });
    if (!res.ok) return flash('err', 'Failed to record payment.');
    flash('ok', `Recorded full settlement (${formatAed(amount)}) on ${invNum}.`);
    await load();
  };

  if (!data) return <div className="p-6 text-sm text-slate-500">Loading workspace...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            {mode === 'sales' ? 'CRM & Sales Lifecycle' : 'Finance & Receivables'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {mode === 'sales'
              ? 'Leads · Quotations · Sales orders · Stock reservation · FIFO dispatch & COGS'
              : 'Customer invoices · Overdue exposure · Collections & settlements'}
          </p>
        </div>
        {mode === 'sales' && (
          <button
            type="button"
            onClick={() => setShowNewSo((v) => !v)}
            className="h-9 px-3.5 flex items-center gap-1.5 text-xs font-medium bg-nexora-navy text-white rounded-md hover:bg-nexora-navy-hover cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Sales Order
          </button>
        )}
      </div>

      {msg && (
        <div className={`px-4 py-3 rounded-md border text-sm ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {msg.text}
        </div>
      )}

      {mode === 'sales' && (
        <>
          {showNewSo && (
            <form onSubmit={createSo} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">Create Sales Order (Checks &amp; Reserves Real Available Stock)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <select value={soForm.customerId} onChange={(e) => setSoForm({ ...soForm, customerId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                  {data.customers.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select value={soForm.warehouseId} onChange={(e) => setSoForm({ ...soForm, warehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
                </select>
                <select
                  value={soForm.productId}
                  onChange={(e) => {
                    const p = products.find((x) => String(x.id) === e.target.value);
                    setSoForm({ ...soForm, productId: e.target.value, unitPrice: p ? Number(p.sellingPrice) : 100 });
                  }}
                  className="h-9 px-2.5 border border-slate-200 rounded"
                >
                  {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
                </select>
                <input type="number" min="1" required placeholder="Quantity" value={soForm.quantity} onChange={(e) => setSoForm({ ...soForm, quantity: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
                <input type="number" min="0.01" step="0.01" required placeholder="Unit Price (AED)" value={soForm.unitPrice} onChange={(e) => setSoForm({ ...soForm, unitPrice: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
                <label className="flex items-center gap-2 px-2 text-slate-700">
                  <input type="checkbox" checked={soForm.reserveImmediately} onChange={(e) => setSoForm({ ...soForm, reserveImmediately: e.target.checked })} />
                  Reserve stock atomically
                </label>
              </div>
              <button type="submit" className="px-4 py-2 bg-nexora-navy text-white text-xs font-medium rounded-md cursor-pointer">
                Confirm Sales Order
              </button>
            </form>
          )}

          {/* Sales Orders */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
              Sales Orders &amp; FIFO Fulfillment
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Order #</th>
                  <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                  <th className="px-4 py-2.5 text-left font-medium">WH</th>
                  <th className="px-4 py-2.5 text-right font-medium">Order Value</th>
                  <th className="px-4 py-2.5 text-right font-medium">FIFO COGS</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.salesOrders.map((o: any) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">{o.orderNumber}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-700">{o.customerName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{o.warehouseCode}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(o.totalAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">{formatAed(o.totalCogs)}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-700">{o.status}</td>
                    <td className="px-4 py-2.5 text-right">
                      {!['DISPATCHED', 'DELIVERED', 'CANCELLED'].includes(o.status) && (
                        <button
                          type="button"
                          onClick={() => dispatchSo(o.id, o.orderNumber)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-nexora-teal-dark hover:underline cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Dispatch FIFO
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
                CRM Pipeline Leads
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Company</th>
                    <th className="px-4 py-2.5 text-left font-medium">Stage</th>
                    <th className="px-4 py-2.5 text-right font-medium">Expected Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.leads.map((l: any) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5">
                        <div className="text-xs font-medium text-slate-900">{l.companyName}</div>
                        <div className="text-[11px] text-slate-500">{l.contactName} · {l.source}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">{l.stage}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatAed(l.expectedValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
                Customer Master &amp; Credit Limits
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                    <th className="px-4 py-2.5 text-left font-medium">Segment</th>
                    <th className="px-4 py-2.5 text-right font-medium">Credit Limit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.customers.map((c: any) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5">
                        <div className="text-xs font-medium text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.city} · Net {c.paymentTermsDays}d</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{c.segment}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatAed(c.creditLimit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {mode === 'finance' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
            Accounts Receivable Ledger
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Invoice #</th>
                <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                <th className="px-4 py-2.5 text-left font-medium">Due Date</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                <th className="px-4 py-2.5 text-right font-medium">Balance Due</th>
                <th className="px-4 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.invoices.map((inv: any) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">{inv.invoiceNumber}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-700">{inv.customerName}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(inv.dueDate)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(inv.totalAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums whitespace-nowrap">{formatAed(inv.paidAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">{formatAed(inv.balanceDue)}</td>
                  <td className={`px-4 py-2.5 text-xs font-medium ${inv.status === 'OVERDUE' ? 'text-red-700' : inv.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {inv.status}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {Number(inv.balanceDue) > 0 && (
                      <button
                        type="button"
                        onClick={() => recordPayment(inv.id, Number(inv.balanceDue), inv.invoiceNumber)}
                        className="text-xs font-medium text-nexora-teal-dark hover:underline cursor-pointer"
                      >
                        Settle Full
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
