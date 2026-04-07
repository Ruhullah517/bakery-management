import React, { useEffect, useMemo, useState } from 'react';

const API = 'http://localhost:3001/api';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    : { 'Content-Type': 'application/json' };
}

function formatMoney(n) {
  return Number(n).toFixed(2);
}

function formatPercent(n) {
  if (n == null || Number.isNaN(Number(n))) return '—';
  return `${Number(n).toFixed(2)}%`;
}

const MONTHS = [
  { value: '', label: 'All months' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

export default function Reports() {
  const now = useMemo(() => new Date(), []);
  const defaultYear = String(now.getFullYear());
  const defaultMonth = String(now.getMonth() + 1);

  const [month, setMonth] = useState(defaultMonth);
  const [year, setYear] = useState(defaultYear);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState(null);

  const years = useMemo(() => {
    const ys = [];
    const currentYear = now.getFullYear();
    ys.push({ value: '', label: 'All years' });
    for (let y = currentYear; y >= currentYear - 10; y--) {
      ys.push({ value: String(y), label: String(y) });
    }
    return ys;
  }, [now]);

  async function loadSummary() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (month) params.set('month', month);
      if (year) params.set('year', year);
      const res = await fetch(`${API}/reports/summary?${params.toString()}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to load report summary');
      }
      const data = await res.json();
      setSummary(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, year]);

  const profit = Number(summary?.profit || 0);
  const profitClass = profit >= 0 ? 'text-green-700' : 'text-red-700';
  const headerLabel = (() => {
    const monthLabel = MONTHS.find(m => m.value === month)?.label || 'All months';
    const yearLabel = year ? year : 'All years';
    return `${monthLabel} • ${yearLabel}`;
  })();

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">Reports</h1>
      </header>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {error}
          <button
            type="button"
            onClick={() => setError(null)}
            className="ml-2 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Month</label>
          <select
            className="rounded border border-slate-300 px-3 py-2 text-sm"
            value={month}
            onChange={e => setMonth(e.target.value)}
          >
            {MONTHS.map(m => (
              <option key={m.value || 'all'} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Year</label>
          <select
            className="rounded border border-slate-300 px-3 py-2 text-sm"
            value={year}
            onChange={e => setYear(e.target.value)}
          >
            {years.map(y => (
              <option key={y.value || 'all'} value={y.value}>
                {y.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-lg bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="text-sm font-medium text-slate-700">Summary</div>
          <div className="text-xs text-slate-500">{headerLabel}</div>
        </div>

        {loading && <div className="p-4 text-sm text-slate-500">Loading...</div>}

        {!loading && summary && (
          <div className="p-4 grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Total investment</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {formatMoney(summary.total_investment)}
              </div>
              <div className="text-xs text-slate-500 mt-1">From purchases total</div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Total sales</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {formatMoney(summary.total_sales)}
              </div>
              <div className="text-xs text-slate-500 mt-1">From sales total</div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs font-medium text-slate-500">Profit</div>
              <div className={`mt-1 text-2xl font-bold ${profitClass}`}>
                {formatMoney(summary.profit)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Margin: {formatPercent(summary.profit_margin_percent)}
              </div>
            </div>
          </div>
        )}

        {!loading && summary && (
          <div className="px-4 pb-4 text-xs text-slate-500">
            Profit is calculated as <span className="font-medium">Sales - Investment</span> using totals
            (not per-item historical cost). If you want true gross profit, we can enhance COGS tracking.
          </div>
        )}
      </div>
    </div>
  );
}

