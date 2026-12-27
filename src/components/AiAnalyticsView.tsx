import React, { useEffect, useState } from 'react';
import { Check, Send, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatQty } from '../lib/format.ts';

export function AiAnalyticsView() {
  const [data, setData] = useState<any>(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const res = await authFetch('/api/ai/overview');
    setData(await res.json());
  };

  useEffect(() => {
    load();
  }, []);

  const decideRec = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    await authFetch(`/api/ai/recommendations/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await load();
  };

  const askAdvisor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    setError(null);
    setAnswer(null);
    try {
      const res = await authFetch('/api/ai/ask', {
        method: 'POST',
        body: JSON.stringify({ question }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Advisor request failed.');
      setAnswer(body.answer);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to query analytics advisor.');
    } finally {
      setAsking(false);
    }
  };

  if (!data) return <div className="p-6 text-sm text-slate-500">Loading forecasts and intelligence...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">AI &amp; Demand Forecasting</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Explainable statistical forecasts with confidence intervals · Actionable recommendations · Live Executive Advisor
        </p>
      </div>

      {/* Gemini Executive Advisor */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">Executive Operations Advisor</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Queries live stock balances, open purchase orders, and receivables directly from PostgreSQL.
          </p>
        </div>
        <form onSubmit={askAdvisor} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Which SKUs face immediate stockout risk and what capital is tied up in slow movers?"
            className="flex-1 h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-nexora-teal/30"
          />
          <button
            type="submit"
            disabled={asking}
            className="h-10 px-4 bg-nexora-navy text-white text-xs font-medium rounded-md hover:bg-nexora-navy-hover flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {asking ? 'Analyzing...' : 'Ask Advisor'}
          </button>
        </form>
        {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-700">{error}</div>}
        {answer && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
            {answer}
          </div>
        )}
      </div>

      {/* Explainable AI Recommendations */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        <div className="px-5 py-3.5 font-display text-sm font-semibold text-slate-900">
          Explainable Supply Chain Recommendations
        </div>
        {data.recommendations.map((r: any) => (
          <div key={r.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl space-y-1">
              <div className="text-xs font-mono text-slate-500">
                {r.category.replace('_', ' ')} · Severity: {r.severity} · Status: {r.status}
              </div>
              <div className="text-sm font-semibold text-slate-900">{r.title}</div>
              <p className="text-xs text-slate-600 leading-relaxed">{r.rationale}</p>
              <p className="text-xs font-medium text-nexora-teal-dark">Recommended action: {r.recommendedAction}</p>
            </div>
            {r.status === 'PENDING' && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => decideRec(r.id, 'APPROVED')}
                  className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800 flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" /> Approve
                </button>
                <button
                  onClick={() => decideRec(r.id, 'REJECTED')}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Reject
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Forecasts Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold text-slate-900">
          SKU-Level Demand Forecasts
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Period</th>
              <th className="px-4 py-2.5 text-left font-medium">SKU</th>
              <th className="px-4 py-2.5 text-right font-medium">Predicted</th>
              <th className="px-4 py-2.5 text-right font-medium">95% Band</th>
              <th className="px-4 py-2.5 text-right font-medium">Actual</th>
              <th className="px-4 py-2.5 text-right font-medium">MAPE</th>
              <th className="px-4 py-2.5 text-left font-medium">Model</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.forecasts.map((f: any) => (
              <tr key={f.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono text-xs text-slate-900">{f.forecastPeriod}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{f.skuCode}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">{formatQty(f.predictedQty)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">{formatQty(f.lowerBound)} – {formatQty(f.upperBound)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{f.actualQty ? formatQty(f.actualQty) : '—'}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{f.mapePct ? `${f.mapePct}%` : '—'}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{f.modelName} ({f.modelVersion})</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
