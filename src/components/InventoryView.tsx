import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadCsv, formatAed, formatDate, formatQty } from '../lib/format.ts';

type InvTab =
  | 'balances'
  | 'products'
  | 'ledger'
  | 'stock_card'
  | 'fifo'
  | 'ageing'
  | 'classification'
  | 'reservations'
  | 'counts'
  | 'actions'
  | 'reconcile'
  | 'tests';

interface InventoryViewProps {
  warehouses: Array<{ id: number; code: string; name: string }>;
}

export function InventoryView({ warehouses }: InventoryViewProps) {
  const [tab, setTab] = useState<InvTab>('balances');
  const [search, setSearch] = useState('');
  const [whFilter, setWhFilter] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [layers, setLayers] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);
  const [counts, setCounts] = useState<any[]>([]);
  const [stockCard, setStockCard] = useState<any[]>([]);
  const [selectedCardSku, setSelectedCardSku] = useState<string>('');
  const [selectedCardWh, setSelectedCardWh] = useState<string>('');
  const [reconcileData, setReconcileData] = useState<{ allReconciled: boolean; records: any[] } | null>(null);
  const [testResults, setTestResults] = useState<any>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Forms
  const [showNewSku, setShowNewSku] = useState(false);
  const [newSku, setNewSku] = useState({
    skuCode: '',
    partNumber: '',
    oemPartNumber: '',
    name: '',
    brand: 'Bosch',
    vehicleMake: 'Toyota',
    vehicleModel: '',
    purchasePrice: 100,
    sellingPrice: 175,
    reorderLevel: 20,
    safetyStock: 10,
    moq: 15,
    leadTimeDays: 14,
  });

  const [inwardForm, setInwardForm] = useState({
    productId: '',
    warehouseId: String(warehouses[0]?.id ?? ''),
    movementType: 'GRN',
    quantity: 10,
    unitPurchaseCost: 100,
    freightCostPerUnit: 0,
    customsCostPerUnit: 0,
    referenceNumber: '',
    notes: '',
  });
  const [outwardForm, setOutwardForm] = useState({
    productId: '',
    warehouseId: String(warehouses[0]?.id ?? ''),
    movementType: 'SALES_DISPATCH',
    quantity: 5,
    referenceNumber: '',
    notes: '',
  });
  const [transferForm, setTransferForm] = useState({
    productId: '',
    sourceWarehouseId: String(warehouses[0]?.id ?? ''),
    destWarehouseId: String(warehouses[1]?.id ?? ''),
    quantity: 5,
    referenceNumber: '',
    notes: '',
  });
  const [reserveForm, setReserveForm] = useState({
    productId: '',
    warehouseId: String(warehouses[0]?.id ?? ''),
    quantity: 5,
    referenceNumber: '',
    notes: '',
  });
  const [countForm, setCountForm] = useState({
    productId: '',
    warehouseId: String(warehouses[0]?.id ?? ''),
    countedQty: 0,
    isBlind: true,
    notes: '',
  });

  const flash = (type: 'ok' | 'err', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 6000);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, bRes, lRes, fRes, rRes, cRes] = await Promise.all([
        authFetch('/api/inventory/products'),
        authFetch('/api/inventory/balances'),
        authFetch('/api/inventory/ledger'),
        authFetch('/api/inventory/fifo-layers'),
        authFetch('/api/inventory/reservations'),
        authFetch('/api/inventory/counts'),
      ]);
      const pJson = await pRes.json();
      setProducts(pJson.products ?? []);
      setCategories(pJson.categories ?? []);
      setBalances((await bRes.json()).balances ?? []);
      setLedger((await lRes.json()).transactions ?? []);
      setLayers((await fRes.json()).layers ?? []);
      setReservations((await rRes.json()).reservations ?? []);
      setCounts((await cRes.json()).counts ?? []);

      const firstId = pJson.products?.[0]?.id ? String(pJson.products[0].id) : '';
      if (!selectedCardSku && firstId) setSelectedCardSku(firstId);
      if (!inwardForm.productId && firstId) setInwardForm((f) => ({ ...f, productId: firstId }));
      if (!outwardForm.productId && firstId) setOutwardForm((f) => ({ ...f, productId: firstId }));
      if (!transferForm.productId && firstId) setTransferForm((f) => ({ ...f, productId: firstId }));
      if (!reserveForm.productId && firstId) setReserveForm((f) => ({ ...f, productId: firstId }));
      if (!countForm.productId && firstId) setCountForm((f) => ({ ...f, productId: firstId }));
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'Failed to load inventory data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'stock_card' && selectedCardSku) {
      const url = `/api/inventory/stock-card/${selectedCardSku}${selectedCardWh ? `?warehouseId=${selectedCardWh}` : ''}`;
      authFetch(url)
        .then((r) => r.json())
        .then((d) => setStockCard(d.stockCard ?? []))
        .catch(() => setStockCard([]));
    }
    if (tab === 'reconcile') {
      authFetch('/api/inventory/reconcile')
        .then((r) => r.json())
        .then(setReconcileData)
        .catch(() => null);
    }
  }, [tab, selectedCardSku, selectedCardWh]);

  const submitNewSku = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/inventory/products', {
      method: 'POST',
      body: JSON.stringify({
        ...newSku,
        purchasePrice: Number(newSku.purchasePrice),
        sellingPrice: Number(newSku.sellingPrice),
        reorderLevel: Number(newSku.reorderLevel),
        safetyStock: Number(newSku.safetyStock),
        moq: Number(newSku.moq),
        leadTimeDays: Number(newSku.leadTimeDays),
      }),
    });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Failed to create SKU.');
    flash('ok', `Created SKU ${body.product.skuCode}.`);
    setShowNewSku(false);
    setNewSku({ ...newSku, skuCode: '', partNumber: '', name: '' });
    await loadAll();
  };

  const handleTx = async (url: string, payload: unknown, okText: string) => {
    const res = await authFetch(url, { method: 'POST', body: JSON.stringify(payload) });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Transaction failed.');
    flash('ok', okText);
    await loadAll();
  };

  const handleReverse = async (txId: number, txNum: string) => {
    const res = await authFetch(`/api/inventory/transactions/${txId}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason: `Reversed from Ledger UI (${txNum})` }),
    });
    const body = await res.json();
    if (!res.ok) return flash('err', body.error || 'Reversal blocked.');
    flash('ok', `Reversed ${txNum} with immutable offsetting transaction ${body.reversal.transactionNumber}.`);
    await loadAll();
  };

  const handleRunTests = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/inventory/run-tests', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Test execution failed.');
      setTestResults(body);
      flash(body.allPassed ? 'ok' : 'err', `Inventory Verification Suite: ${body.passedCount}/${body.totalTests} tests passed.`);
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'Test run failed');
    } finally {
      setLoading(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filterRow = (obj: Record<string, unknown>) => {
    if (whFilter && obj.warehouseCode && obj.warehouseCode !== whFilter) return false;
    if (!q) return true;
    return Object.values(obj).some((v) => String(v ?? '').toLowerCase().includes(q));
  };

  const tabs: Array<{ id: InvTab; label: string }> = [
    { id: 'balances', label: 'Stock by Warehouse' },
    { id: 'products', label: 'Product Master' },
    { id: 'ledger', label: 'Ledger' },
    { id: 'stock_card', label: 'Stock Card' },
    { id: 'fifo', label: 'FIFO Layers' },
    { id: 'ageing', label: 'Stock Ageing' },
    { id: 'classification', label: 'ABC-XYZ & Reorder' },
    { id: 'reservations', label: 'Reservations' },
    { id: 'actions', label: 'Post Movements' },
    { id: 'counts', label: 'Cycle Counts' },
    { id: 'reconcile', label: 'Reconciliation' },
    { id: 'tests', label: 'Verification Suite' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Inventory Management Engine
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Immutable stock ledger · FIFO cost layers · Multi-warehouse locking · Reconciled balances
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadCsv('nexora-stock-balances.csv', balances)}
            className="h-9 px-3 flex items-center gap-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('products');
              setShowNewSku(true);
            }}
            className="h-9 px-3.5 flex items-center gap-1.5 text-xs font-medium bg-nexora-navy text-white rounded-md hover:bg-nexora-navy-hover cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New SKU
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`px-4 py-3 rounded-md border text-sm ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 rounded-t-md border-b-2 transition-colors cursor-pointer ${
              tab === t.id
                ? 'border-nexora-teal text-nexora-teal-dark bg-nexora-teal-soft'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Shared filter bar for table views */}
      {['balances', 'products', 'ledger', 'fifo', 'ageing', 'classification', 'reservations'].includes(tab) && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search SKU, part number, reference..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-nexora-teal/30"
            />
          </div>
          {['balances', 'ledger', 'fifo', 'ageing', 'reservations'].includes(tab) && (
            <select
              value={whFilter}
              onChange={(e) => setWhFilter(e.target.value)}
              className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-md text-slate-700"
            >
              <option value="">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.code}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* TAB: BALANCES */}
      {tab === 'balances' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">SKU / Part</th>
                <th className="px-4 py-2.5 text-left font-medium">WH</th>
                <th className="px-4 py-2.5 text-right font-medium">Opening</th>
                <th className="px-4 py-2.5 text-right font-medium">Inward</th>
                <th className="px-4 py-2.5 text-right font-medium">Outward</th>
                <th className="px-4 py-2.5 text-right font-medium">Reserved</th>
                <th className="px-4 py-2.5 text-right font-medium">Available</th>
                <th className="px-4 py-2.5 text-right font-medium">Closing</th>
                <th className="px-4 py-2.5 text-right font-medium">FIFO Valuation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.filter(filterRow).map((b) => {
                const isLow = Number(b.availableQty) <= Number(b.reorderLevel);
                return (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-xs font-medium text-slate-900">{b.skuCode}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[230px]">{b.productName}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{b.warehouseCode}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">{formatQty(b.openingQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums">{formatQty(b.inwardQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">{formatQty(b.outwardQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-amber-700 tabular-nums">{formatQty(b.reservedQty)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                      {formatQty(b.availableQty)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">{formatQty(b.closingQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">{formatAed(b.totalValuation)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: PRODUCT MASTER */}
      {tab === 'products' && (
        <div className="space-y-4">
          {showNewSku && (
            <form onSubmit={submitNewSku} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">Create Product SKU</h3>
                <button type="button" onClick={() => setShowNewSku(false)} className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <input required placeholder="SKU Code (e.g. BRK-001)" value={newSku.skuCode} onChange={(e) => setNewSku({ ...newSku, skuCode: e.target.value })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input required placeholder="Part Number" value={newSku.partNumber} onChange={(e) => setNewSku({ ...newSku, partNumber: e.target.value })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input placeholder="OEM Part Number" value={newSku.oemPartNumber} onChange={(e) => setNewSku({ ...newSku, oemPartNumber: e.target.value })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input required placeholder="Product Name" value={newSku.name} onChange={(e) => setNewSku({ ...newSku, name: e.target.value })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input required placeholder="Brand" value={newSku.brand} onChange={(e) => setNewSku({ ...newSku, brand: e.target.value })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input placeholder="Vehicle Make" value={newSku.vehicleMake} onChange={(e) => setNewSku({ ...newSku, vehicleMake: e.target.value })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input type="number" step="0.01" placeholder="Purchase Price (AED)" value={newSku.purchasePrice} onChange={(e) => setNewSku({ ...newSku, purchasePrice: Number(e.target.value) })} className="h-9 px-3 border border-slate-200 rounded-md" />
                <input type="number" step="0.01" placeholder="Selling Price (AED)" value={newSku.sellingPrice} onChange={(e) => setNewSku({ ...newSku, sellingPrice: Number(e.target.value) })} className="h-9 px-3 border border-slate-200 rounded-md" />
              </div>
              <button type="submit" className="px-4 py-2 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover cursor-pointer">
                Save SKU to Master
              </button>
            </form>
          )}
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">SKU / OEM</th>
                  <th className="px-4 py-2.5 text-left font-medium">Product &amp; Fitment</th>
                  <th className="px-4 py-2.5 text-left font-medium">Brand / Cat</th>
                  <th className="px-4 py-2.5 text-right font-medium">Purchase</th>
                  <th className="px-4 py-2.5 text-right font-medium">Selling</th>
                  <th className="px-4 py-2.5 text-center font-medium">ABC/XYZ/FSN</th>
                  <th className="px-4 py-2.5 text-right font-medium">ROP / MOQ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.filter(filterRow).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-mono text-xs font-medium text-slate-900">{p.skuCode}</div>
                      <div className="font-mono text-[11px] text-slate-500">{p.oemPartNumber || p.partNumber}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-xs font-medium text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{p.vehicleMake} {p.vehicleModel} {p.modelYear}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{p.brand} · {p.categoryName || 'General'}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(p.purchasePrice)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap">{formatAed(p.sellingPrice)}</td>
                    <td className="px-4 py-2.5 text-center font-mono text-xs text-slate-700">{p.abcClass}-{p.xyzClass}-{p.fsnClass}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">{formatQty(p.reorderLevel)} / {formatQty(p.moq)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: IMMUTABLE LEDGER */}
      {tab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">Date</th>
                <th className="px-3 py-2.5 text-left font-medium">Txn ID</th>
                <th className="px-3 py-2.5 text-left font-medium">Movement</th>
                <th className="px-3 py-2.5 text-left font-medium">SKU · WH</th>
                <th className="px-3 py-2.5 text-left font-medium">Reference</th>
                <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                <th className="px-3 py-2.5 text-right font-medium">Unit Cost</th>
                <th className="px-3 py-2.5 text-right font-medium">Total Value</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledger.filter(filterRow).map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(t.transactionDate)}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-900 whitespace-nowrap">{t.transactionNumber}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">{t.movementType.replace(/_/g, ' ')}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-800 whitespace-nowrap">{t.skuCode} · {t.warehouseCode}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{t.referenceNumber}</td>
                  <td className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums ${t.direction === 'IN' ? 'text-emerald-700' : t.direction === 'OUT' ? 'text-red-700' : 'text-slate-600'}`}>
                    {t.direction === 'IN' ? '+' : t.direction === 'OUT' ? '−' : ''}{formatQty(t.quantity)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(t.unitCost)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">{formatAed(t.totalValuation)}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-600">{t.status}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {t.status === 'POSTED' && !t.isReversal && t.direction !== 'NEUTRAL' && (
                      <button
                        type="button"
                        onClick={() => handleReverse(t.id, t.transactionNumber)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reverse
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: STOCK CARD */}
      {tab === 'stock_card' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={selectedCardSku} onChange={(e) => setSelectedCardSku(e.target.value)} className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-md min-w-[260px]">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>
              ))}
            </select>
            <select value={selectedCardWh} onChange={(e) => setSelectedCardWh(e.target.value)} className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-md">
              <option value="">All Warehouses (Combined)</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
              ))}
            </select>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Date</th>
                  <th className="px-4 py-2.5 text-left font-medium">Reference</th>
                  <th className="px-4 py-2.5 text-left font-medium">WH</th>
                  <th className="px-4 py-2.5 text-left font-medium">Movement</th>
                  <th className="px-4 py-2.5 text-right font-medium">Inward</th>
                  <th className="px-4 py-2.5 text-right font-medium">Outward</th>
                  <th className="px-4 py-2.5 text-right font-medium">Running Balance</th>
                  <th className="px-4 py-2.5 text-right font-medium">Unit Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockCard.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(r.transactionDate)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{r.referenceNumber}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.warehouseCode}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-700">{r.movementType.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums">{r.inward > 0 ? formatQty(r.inward) : '0'}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-red-700 tabular-nums">{r.outward > 0 ? formatQty(r.outward) : '0'}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">{formatQty(r.runningBalance)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">{formatAed(r.unitCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: FIFO COST LAYERS */}
      {tab === 'fifo' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">Receipt Date</th>
                <th className="px-3 py-2.5 text-left font-medium">SKU · WH</th>
                <th className="px-3 py-2.5 text-left font-medium">Source Ref</th>
                <th className="px-3 py-2.5 text-right font-medium">Original</th>
                <th className="px-3 py-2.5 text-right font-medium">Remaining</th>
                <th className="px-3 py-2.5 text-right font-medium">Base Cost</th>
                <th className="px-3 py-2.5 text-right font-medium">Freight+Cust</th>
                <th className="px-3 py-2.5 text-right font-medium">Landed Unit</th>
                <th className="px-3 py-2.5 text-right font-medium">Layer Value</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {layers.filter(filterRow).map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(l.receiptDate)}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">{l.skuCode} · {l.warehouseCode}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{l.referenceNumber}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(l.originalQty)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">{formatQty(l.remainingQty)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">{formatAed(l.unitPurchaseCost)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">{formatAed(Number(l.freightCostPerUnit) + Number(l.customsCostPerUnit))}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap">{formatAed(l.landedUnitCost)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">{formatAed(l.remainingValue)}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-600">{l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: STOCK AGEING */}
      {tab === 'ageing' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">SKU · WH</th>
                <th className="px-4 py-2.5 text-left font-medium">Layer Receipt</th>
                <th className="px-4 py-2.5 text-right font-medium">Age (Days)</th>
                <th className="px-4 py-2.5 text-left font-medium">Age Bucket</th>
                <th className="px-4 py-2.5 text-right font-medium">Remaining Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">Value</th>
                <th className="px-4 py-2.5 text-left font-medium">Recommended Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {layers
                .filter((l) => l.status === 'OPEN' && Number(l.remainingQty) > 0)
                .filter(filterRow)
                .sort((a, b) => b.ageDays - a.ageDays)
                .map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-xs font-medium text-slate-900">{l.skuCode} · {l.warehouseCode}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[200px]">{l.productName}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(l.receiptDate)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${l.ageDays > 365 ? 'text-red-700' : l.ageDays > 180 ? 'text-amber-700' : 'text-slate-900'}`}>
                      {l.ageDays}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">{l.ageBucket}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(l.remainingQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap">{formatAed(l.remainingValue)}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{l.recommendedAction}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: ABC-XYZ-FSN & REORDER PLANNING */}
      {tab === 'classification' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">SKU</th>
                <th className="px-4 py-2.5 text-center font-medium">ABC</th>
                <th className="px-4 py-2.5 text-center font-medium">XYZ (CV)</th>
                <th className="px-4 py-2.5 text-center font-medium">FSN</th>
                <th className="px-4 py-2.5 text-right font-medium">Daily Demand</th>
                <th className="px-4 py-2.5 text-right font-medium">Lead Time</th>
                <th className="px-4 py-2.5 text-right font-medium">Safety Stock</th>
                <th className="px-4 py-2.5 text-right font-medium">Calc. ROP</th>
                <th className="px-4 py-2.5 text-right font-medium">Current Avail.</th>
                <th className="px-4 py-2.5 text-right font-medium">Suggested PO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.filter(filterRow).map((p) => {
                const avail = balances
                  .filter((b) => b.productId === p.id)
                  .reduce((s, b) => s + Number(b.availableQty), 0);
                const rop = Math.round(Number(p.avgDailyDemand) * Number(p.leadTimeDays) + Number(p.safetyStock));
                const shortage = rop - avail;
                const suggested = shortage > 0 ? Math.max(Number(p.moq), Math.ceil(shortage / Number(p.moq || 1)) * Number(p.moq || 1)) : 0;
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-xs font-medium text-slate-900">{p.skuCode}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[200px]">{p.name}</div>
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono text-xs font-semibold text-slate-900">{p.abcClass}</td>
                    <td className="px-4 py-2.5 text-center font-mono text-xs text-slate-700">{p.xyzClass} ({p.demandCv})</td>
                    <td className="px-4 py-2.5 text-center font-mono text-xs text-slate-700">{p.fsnClass}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{p.avgDailyDemand}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{p.leadTimeDays}d</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(p.safetyStock)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-medium tabular-nums">{rop}</td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${avail < rop ? 'text-red-700' : 'text-emerald-700'}`}>
                      {formatQty(avail)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-nexora-teal-dark tabular-nums">
                      {suggested > 0 ? formatQty(suggested) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: RESERVATIONS */}
      {tab === 'reservations' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Reservation</th>
                <th className="px-4 py-2.5 text-left font-medium">SKU · WH</th>
                <th className="px-4 py-2.5 text-left font-medium">Reference</th>
                <th className="px-4 py-2.5 text-right font-medium">Reserved</th>
                <th className="px-4 py-2.5 text-right font-medium">Fulfilled</th>
                <th className="px-4 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reservations.filter(filterRow).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{r.reservationNumber}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{r.skuCode} · {r.warehouseCode}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.referenceNumber}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(r.quantity)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(r.fulfilledQty)}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-700">{r.status}</td>
                  <td className="px-4 py-2.5 text-right">
                    {r.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleTx(`/api/inventory/reservations/${r.id}/release`, {}, `Released reservation ${r.reservationNumber}.`)}
                        className="text-xs font-medium text-nexora-teal-dark hover:underline cursor-pointer"
                      >
                        Release
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: TRANSACTIONAL ACTIONS (INWARD / OUTWARD / TRANSFER / RESERVE) */}
      {tab === 'actions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Inward */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleTx('/api/inventory/inward', {
                ...inwardForm,
                productId: Number(inwardForm.productId),
                warehouseId: Number(inwardForm.warehouseId),
                quantity: Number(inwardForm.quantity),
                unitPurchaseCost: Number(inwardForm.unitPurchaseCost),
                freightCostPerUnit: Number(inwardForm.freightCostPerUnit),
                customsCostPerUnit: Number(inwardForm.customsCostPerUnit),
              }, 'Inward transaction posted and FIFO cost layer created.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900">Post Inward Movement (Creates FIFO Layer)</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select value={inwardForm.productId} onChange={(e) => setInwardForm({ ...inwardForm, productId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2">
                {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
              </select>
              <select value={inwardForm.warehouseId} onChange={(e) => setInwardForm({ ...inwardForm, warehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
              </select>
              <select value={inwardForm.movementType} onChange={(e) => setInwardForm({ ...inwardForm, movementType: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                <option value="GRN">GRN Receipt</option>
                <option value="OPENING_STOCK">Opening Stock</option>
                <option value="CUSTOMER_RETURN">Customer Return</option>
                <option value="ADJUSTMENT_IN">Positive Adjustment</option>
              </select>
              <input type="number" min="0.01" step="any" required placeholder="Quantity" value={inwardForm.quantity} onChange={(e) => setInwardForm({ ...inwardForm, quantity: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input type="number" min="0" step="0.01" required placeholder="Unit Cost (AED)" value={inwardForm.unitPurchaseCost} onChange={(e) => setInwardForm({ ...inwardForm, unitPurchaseCost: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input type="number" min="0" step="0.01" placeholder="Freight/unit" value={inwardForm.freightCostPerUnit} onChange={(e) => setInwardForm({ ...inwardForm, freightCostPerUnit: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input type="number" min="0" step="0.01" placeholder="Customs/unit" value={inwardForm.customsCostPerUnit} onChange={(e) => setInwardForm({ ...inwardForm, customsCostPerUnit: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input required placeholder="Reference # (e.g. GRN-999)" value={inwardForm.referenceNumber} onChange={(e) => setInwardForm({ ...inwardForm, referenceNumber: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2" />
            </div>
            <button type="submit" className="w-full h-9 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover cursor-pointer">
              Post Inward Transaction
            </button>
          </form>

          {/* Outward */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleTx('/api/inventory/outward', {
                ...outwardForm,
                productId: Number(outwardForm.productId),
                warehouseId: Number(outwardForm.warehouseId),
                quantity: Number(outwardForm.quantity),
              }, 'Outward movement posted using FIFO layer consumption.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900">Post Outward Movement (FIFO Consumption)</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select value={outwardForm.productId} onChange={(e) => setOutwardForm({ ...outwardForm, productId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2">
                {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
              </select>
              <select value={outwardForm.warehouseId} onChange={(e) => setOutwardForm({ ...outwardForm, warehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
              </select>
              <select value={outwardForm.movementType} onChange={(e) => setOutwardForm({ ...outwardForm, movementType: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                <option value="SALES_DISPATCH">Sales Dispatch</option>
                <option value="DAMAGE_WRITEOFF">Damage Write-off</option>
                <option value="SUPPLIER_RETURN">Supplier Return</option>
                <option value="ADJUSTMENT_OUT">Negative Adjustment</option>
              </select>
              <input type="number" min="0.01" step="any" required placeholder="Quantity" value={outwardForm.quantity} onChange={(e) => setOutwardForm({ ...outwardForm, quantity: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input required placeholder="Reference # (e.g. SO-999)" value={outwardForm.referenceNumber} onChange={(e) => setOutwardForm({ ...outwardForm, referenceNumber: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded" />
            </div>
            <button type="submit" className="w-full h-9 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover cursor-pointer">
              Post Outward Transaction
            </button>
          </form>

          {/* Linked Transfer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleTx('/api/inventory/transfer', {
                ...transferForm,
                productId: Number(transferForm.productId),
                sourceWarehouseId: Number(transferForm.sourceWarehouseId),
                destWarehouseId: Number(transferForm.destWarehouseId),
                quantity: Number(transferForm.quantity),
              }, 'Atomic linked warehouse transfer completed (zero net stock change).');
            }}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-nexora-teal-dark" />
              Warehouse Transfer (Linked Out + In)
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select value={transferForm.productId} onChange={(e) => setTransferForm({ ...transferForm, productId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2">
                {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
              </select>
              <select value={transferForm.sourceWarehouseId} onChange={(e) => setTransferForm({ ...transferForm, sourceWarehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                {warehouses.map((w) => <option key={w.id} value={w.id}>From: {w.code}</option>)}
              </select>
              <select value={transferForm.destWarehouseId} onChange={(e) => setTransferForm({ ...transferForm, destWarehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                {warehouses.map((w) => <option key={w.id} value={w.id}>To: {w.code}</option>)}
              </select>
              <input type="number" min="0.01" step="any" required placeholder="Quantity" value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input placeholder="Ref # (optional)" value={transferForm.referenceNumber} onChange={(e) => setTransferForm({ ...transferForm, referenceNumber: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded" />
            </div>
            <button type="submit" className="w-full h-9 bg-nexora-teal-dark text-white text-xs font-medium rounded-md hover:bg-nexora-ocean cursor-pointer">
              Execute Atomic Transfer
            </button>
          </form>

          {/* Reserve */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleTx('/api/inventory/reservations', {
                ...reserveForm,
                productId: Number(reserveForm.productId),
                warehouseId: Number(reserveForm.warehouseId),
                quantity: Number(reserveForm.quantity),
              }, 'Stock reserved with FOR UPDATE balance lock.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900">Reserve Available Stock</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select value={reserveForm.productId} onChange={(e) => setReserveForm({ ...reserveForm, productId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2">
                {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
              </select>
              <select value={reserveForm.warehouseId} onChange={(e) => setReserveForm({ ...reserveForm, warehouseId: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded">
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
              </select>
              <input type="number" min="0.01" step="any" required placeholder="Quantity" value={reserveForm.quantity} onChange={(e) => setReserveForm({ ...reserveForm, quantity: Number(e.target.value) })} className="h-9 px-2.5 border border-slate-200 rounded" />
              <input required placeholder="Sales Order / Ref #" value={reserveForm.referenceNumber} onChange={(e) => setReserveForm({ ...reserveForm, referenceNumber: e.target.value })} className="h-9 px-2.5 border border-slate-200 rounded col-span-2" />
            </div>
            <button type="submit" className="w-full h-9 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover cursor-pointer">
              Create Stock Reservation
            </button>
          </form>
        </div>
      )}

      {/* TAB: CYCLE COUNTS */}
      {tab === 'counts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleTx('/api/inventory/counts', {
                ...countForm,
                productId: Number(countForm.productId),
                warehouseId: Number(countForm.warehouseId),
                countedQty: Number(countForm.countedQty),
              }, 'Physical count recorded and submitted for manager approval before adjustment.');
            }}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 h-fit"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900">Record Cycle Count</h3>
            <p className="text-xs text-slate-500">Variances require explicit approval in the Control Tower before posting ledger adjustments.</p>
            <select value={countForm.productId} onChange={(e) => setCountForm({ ...countForm, productId: e.target.value })} className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded">
              {products.map((p) => <option key={p.id} value={p.id}>{p.skuCode} — {p.name}</option>)}
            </select>
            <select value={countForm.warehouseId} onChange={(e) => setCountForm({ ...countForm, warehouseId: e.target.value })} className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded">
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}
            </select>
            <input type="number" min="0" step="any" required placeholder="Physical Counted Qty" value={countForm.countedQty} onChange={(e) => setCountForm({ ...countForm, countedQty: Number(e.target.value) })} className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded" />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={countForm.isBlind} onChange={(e) => setCountForm({ ...countForm, isBlind: e.target.checked })} />
              Blind count mode
            </label>
            <button type="submit" className="w-full h-9 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover cursor-pointer">
              Submit Count for Approval
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Count #</th>
                  <th className="px-4 py-2.5 text-left font-medium">WH</th>
                  <th className="px-4 py-2.5 text-left font-medium">SKU</th>
                  <th className="px-4 py-2.5 text-right font-medium">System</th>
                  <th className="px-4 py-2.5 text-right font-medium">Counted</th>
                  <th className="px-4 py-2.5 text-right font-medium">Variance</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {counts.flatMap((c) =>
                  c.lines.map((l: any) => (
                    <tr key={`${c.id}-${l.id}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{c.countNumber}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{c.warehouseCode}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-800">{l.skuCode}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(l.systemQty)}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(l.countedQty)}</td>
                      <td className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${Number(l.varianceQty) < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                        {Number(l.varianceQty) > 0 ? '+' : ''}{formatQty(l.varianceQty)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">{c.status}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: RECONCILIATION */}
      {tab === 'reconcile' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldCheck className={`w-6 h-6 ${reconcileData?.allReconciled ? 'text-emerald-700' : 'text-red-700'}`} />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {reconcileData?.allReconciled ? '100% Ledger Reconciliation Verified' : 'Reconciliation Variance Detected'}
                </h3>
                <p className="text-xs text-slate-500">Compares cached stock balances against authoritative inventory transactions and open FIFO cost layers.</p>
              </div>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">SKU · WH</th>
                  <th className="px-4 py-2.5 text-right font-medium">Balance Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Ledger Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">FIFO Layer Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Balance Val</th>
                  <th className="px-4 py-2.5 text-right font-medium">Layer Val</th>
                  <th className="px-4 py-2.5 text-left font-medium">Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(reconcileData?.records ?? []).map((r: any) => (
                  <tr key={`${r.skuCode}-${r.warehouseCode}`} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{r.skuCode} · {r.warehouseCode}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(r.balanceQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(r.ledgerQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatQty(r.layerQty)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatAed(r.balanceValuation)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{formatAed(r.layerValuation)}</td>
                    <td className="px-4 py-2.5 text-xs font-medium text-emerald-700">
                      {r.isReconciled ? 'Reconciled' : 'Mismatch'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: 10-SCENARIO VERIFICATION SUITE */}
      {tab === 'tests' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">Mandatory 10-Scenario Inventory Engine Test Suite</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Runs real ACID PostgreSQL transactions (opening stock, multi-layer FIFO receipt, COGS dispatch, transfer, reservation, idempotency, oversell lock) inside a rollback-isolated transaction.
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleRunTests}
              className="px-4 py-2 bg-nexora-teal-dark text-white text-xs font-medium rounded-md hover:bg-nexora-ocean flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? 'Executing Tests...' : 'Run All 10 Tests'}
            </button>
          </div>
          {testResults && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Test</th>
                    <th className="px-4 py-2.5 text-left font-medium">Expected</th>
                    <th className="px-4 py-2.5 text-left font-medium">Actual</th>
                    <th className="px-4 py-2.5 text-left font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {testResults.results.map((r: any) => (
                    <tr key={r.testId}>
                      <td className="px-4 py-3 text-xs font-medium text-slate-900">{r.testId}: {r.name}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{r.expected}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-900">{r.actual}</td>
                      <td className="px-4 py-3 text-xs font-medium">
                        {r.passed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" /> Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <XCircle className="w-4 h-4" /> Fail
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
