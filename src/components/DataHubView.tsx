import React, { useEffect, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { Download, Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadCsv, formatDate } from '../lib/format.ts';

export function DataHubView() {
  const [imports, setImports] = useState<any[]>([]);
  const [fileName, setFileName] = useState('');
  const [validationResult, setValidationResult] = useState<any>(null);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadHistory = async () => {
    const res = await authFetch('/api/data-hub/imports');
    setImports((await res.json()).imports ?? []);
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const validateRows = async (rows: Array<Record<string, unknown>>, name: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await authFetch('/api/data-hub/validate-opening-stock', {
        method: 'POST',
        body: JSON.stringify({ fileName: name, rows }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Validation failed.');
      setValidationResult(body);
      setFileName(name);
      await loadHistory();
    } catch (e) {
      setMsg({ type: 'err', text: e instanceof Error ? e.message : 'Upload failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.csv')) {
      Papa.parse<Record<string, unknown>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (res) => validateRows(res.data, file.name),
      });
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const wb = XLSX.read(ev.target?.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
        validateRows(rows, file.name);
      };
      reader.readAsArrayBuffer(file);
    }
  };

  const runSampleValidationTest = () => {
    // Demonstrates mandatory Test 10: duplicate SKU, missing warehouse, invalid quantity
    const sample = [
      { skuCode: 'BRK-ROT-LC200', warehouseCode: 'WH-DXB', quantity: 10, unitCost: 220, referenceNumber: 'IMP-TEST-01' },
      { skuCode: 'BRK-ROT-LC200', warehouseCode: 'WH-DXB', quantity: 5, unitCost: 220, referenceNumber: 'IMP-DUP-02' },
      { skuCode: 'UNKNOWN-SKU-999', warehouseCode: 'WH-DXB', quantity: 12, unitCost: 50, referenceNumber: 'IMP-BAD-03' },
      { skuCode: 'FLT-OIL-TOY01', warehouseCode: 'WH-MISSING', quantity: -4, unitCost: 15, referenceNumber: 'IMP-BAD-04' },
    ];
    validateRows(sample, 'validation-test-sample.csv');
  };

  const commitValid = async () => {
    if (!validationResult?.validRows?.length) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/data-hub/commit-opening-stock', {
        method: 'POST',
        body: JSON.stringify({
          importId: validationResult.importRecord.id,
          validRows: validationResult.validRows,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Commit failed.');
      setMsg({ type: 'ok', text: `Posted ${body.postedRows} validated opening stock rows as immutable ledger transactions & FIFO cost layers.` });
      setValidationResult(null);
      await loadHistory();
    } catch (e) {
      setMsg({ type: 'err', text: e instanceof Error ? e.message : 'Commit failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">Data Hub &amp; Spreadsheet Imports</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Upload CSV or Excel opening stock files · Validates SKUs, warehouses, duplicates &amp; quantities before posting FIFO ledger layers
        </p>
      </div>

      {msg && (
        <div className={`px-4 py-3 rounded-md border text-sm ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {msg.text}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">Import Opening Stock (CSV / XLSX)</h2>
          <p className="text-xs text-slate-500 mt-1">
            Expected columns: <span className="font-mono">skuCode, warehouseCode, quantity, unitCost, referenceNumber</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() =>
              downloadCsv('nexora-opening-stock-template.csv', [
                { skuCode: 'BRK-ROT-LC200', warehouseCode: 'WH-DXB', quantity: 25, unitCost: 225, referenceNumber: 'OPN-BATCH-01' },
              ])
            }
            className="h-9 px-3 flex items-center gap-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Template CSV
          </button>
          <button
            type="button"
            onClick={runSampleValidationTest}
            disabled={busy}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Test Error Detection
          </button>
          <label className="h-9 px-4 flex items-center gap-2 text-xs font-medium bg-nexora-navy text-white rounded-md hover:bg-nexora-navy-hover cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Upload File
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} className="sr-only" />
          </label>
        </div>
      </div>

      {validationResult && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Validation Summary: {fileName}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {validationResult.validRows.length} valid rows · {validationResult.errors.length} validation errors flagged
              </p>
            </div>
            <div className="flex items-center gap-2">
              {validationResult.errors.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadCsv('nexora-import-errors.csv', validationResult.errors)}
                  className="h-8 px-3 text-xs font-medium bg-white border border-red-200 text-red-700 rounded cursor-pointer"
                >
                  Download Error Report
                </button>
              )}
              {validationResult.validRows.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={commitValid}
                  className="h-8 px-3.5 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  Post {validationResult.validRows.length} Valid Rows to Ledger
                </button>
              )}
            </div>
          </div>

          {validationResult.errors.length > 0 && (
            <div className="border border-red-200 bg-red-50/50 rounded-md p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800">
                <AlertTriangle className="w-3.5 h-3.5" />
                Blocked Invalid Rows
              </div>
              {validationResult.errors.map((err: any, i: number) => (
                <div key={i} className="text-xs text-red-700 font-mono">
                  Row {err.row} [{err.field}]: {err.message}
                </div>
              ))}
            </div>
          )}

          {validationResult.validRows.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              Valid rows ready for posting as OPENING_STOCK ledger entries + FIFO cost layers.
            </div>
          )}
        </div>
      )}

      {/* Import History */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          Import Audit History
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Import #</th>
              <th className="px-4 py-2.5 text-left font-medium">File</th>
              <th className="px-4 py-2.5 text-right font-medium">Total</th>
              <th className="px-4 py-2.5 text-right font-medium">Valid</th>
              <th className="px-4 py-2.5 text-right font-medium">Errors</th>
              <th className="px-4 py-2.5 text-right font-medium">Posted</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th>
              <th className="px-4 py-2.5 text-left font-medium">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {imports.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-xs text-slate-500">
                  No import batches recorded yet.
                </td>
              </tr>
            ) : (
              imports.map((imp) => (
                <tr key={imp.id}>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{imp.importNumber}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-700">{imp.fileName}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{imp.totalRows}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums">{imp.validRows}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-red-700 tabular-nums">{imp.errorRows}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">{imp.postedRows}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-700">{imp.status}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{formatDate(imp.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
