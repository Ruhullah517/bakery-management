import React, { useEffect, useState } from 'react';
import Receipt from '../components/Receipt';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
}

const API = 'http://localhost:3001/api';

const MONTHS = [
  { value: '', label: 'All months' },
  { value: '1', label: 'January' }, { value: '2', label: 'February' }, { value: '3', label: 'March' },
  { value: '4', label: 'April' }, { value: '5', label: 'May' }, { value: '6', label: 'June' },
  { value: '7', label: 'July' }, { value: '8', label: 'August' }, { value: '9', label: 'September' },
  { value: '10', label: 'October' }, { value: '11', label: 'November' }, { value: '12', label: 'December' }
];

function formatMoney(n) {
  return Number(n).toFixed(2);
}

function formatDateDDMMYY(dateVal) {
  if (dateVal == null) return '';
  const d = typeof dateVal === 'string' ? new Date(dateVal) : dateVal;
  if (Number.isNaN(d.getTime())) return String(dateVal);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}/${month}/${year}`;
}

export default function Sales() {
  const [sales, setSales] = useState([]);
  const [month, setMonth] = useState('');
  const [year, setYear] = useState(''); // '' = All years (shows all sales, including migrated data)
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [receiptSale, setReceiptSale] = useState(null);

  async function loadSales() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (year !== '' && year != null) params.set('year', year);
      if (month) params.set('month', month);
      const res = await fetch(`${API}/sales?${params}`, { headers: getAuthHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load sales');
      }
      const data = await res.json();
      setSales(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSales();
  }, [month, year]);

  async function openReceipt(sale) {
    try {
      const res = await fetch(`${API}/sales/${sale.id}`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load receipt');
      const fullSale = await res.json();
      setReceiptSale(fullSale);
    } catch (err) {
      setError(err.message);
    }
  }

  const years = [{ value: '', label: 'All years' }];
  const currentYear = new Date().getFullYear();
  for (let y = currentYear; y >= currentYear - 10; y--) years.push({ value: y, label: String(y) });

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">Sales</h1>
      </header>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {error}
          <button type="button" onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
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
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Year</label>
          <select
            className="rounded border border-slate-300 px-3 py-2 text-sm"
            value={year}
            onChange={e => setYear(e.target.value === '' ? '' : Number(e.target.value))}
          >
            {years.map(y => (
              <option key={y.value === '' ? 'all' : y.value} value={y.value}>{y.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-lg bg-white shadow-sm overflow-hidden">
        {loading && <p className="p-4 text-sm text-slate-500">Loading...</p>}
        {!loading && (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Invoice</th>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-3 text-right">Total</th>
                <th className="py-2 px-3 text-right">Paid</th>
                <th className="py-2 px-3 text-right">Balance</th>
                <th className="py-2 px-3">Payment</th>
                <th className="py-2 px-3 w-24">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.map(s => (
                <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-2 px-3">{formatDateDDMMYY(s.sale_date)}</td>
                  <td className="py-2 px-3 font-medium">{s.invoice_number}</td>
                  <td className="py-2 px-3">{s.customer_name || '–'}</td>
                  <td className="py-2 px-3 text-right">{formatMoney(s.total_amount)}</td>
                  <td className="py-2 px-3 text-right">{formatMoney(s.paid_amount)}</td>
                  <td className="py-2 px-3 text-right">{formatMoney(s.balance_due || 0)}</td>
                  <td className="py-2 px-3 capitalize">{s.payment_method}</td>
                  <td className="py-2 px-3">
                    <button
                      type="button"
                      onClick={() => openReceipt(s)}
                      className="text-blue-600 hover:underline text-xs"
                    >
                      Receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && sales.length === 0 && (
          <p className="p-6 text-sm text-slate-500 text-center">No sales found.</p>
        )}
      </div>

      {receiptSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-sm w-full max-h-[90vh] overflow-auto">
            <Receipt sale={receiptSale} onClose={() => setReceiptSale(null)} />
          </div>
        </div>
      )}
    </div>
  );
}
