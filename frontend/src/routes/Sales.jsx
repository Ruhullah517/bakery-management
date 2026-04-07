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
  const [returnSale, setReturnSale] = useState(null);
  const [saleReturnQuantities, setSaleReturnQuantities] = useState({});
  const [saleReturnNote, setSaleReturnNote] = useState('');
  const [saleReturnSubmitting, setSaleReturnSubmitting] = useState(false);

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

  async function openReturn(sale) {
    try {
      setError(null);
      const res = await fetch(`${API}/sales/${sale.id}`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load sale for return');
      const fullSale = await res.json();
      setReturnSale(fullSale);
      const init = {};
      (fullSale.items || []).forEach(it => {
        init[it.id] = '';
      });
      setSaleReturnQuantities(init);
      setSaleReturnNote('');
    } catch (err) {
      setError(err.message);
    }
  }

  function closeReturn() {
    setReturnSale(null);
    setSaleReturnQuantities({});
    setSaleReturnNote('');
    setSaleReturnSubmitting(false);
  }

  const estimatedSaleRefund = (() => {
    if (!returnSale) return 0;
    const items = returnSale.items || [];
    const originalSubtotal = items.reduce((sum, it) => sum + (Number(it.line_total) || 0), 0);
    const removedSubtotal = items.reduce((sum, it) => {
      const qty = Number(saleReturnQuantities[it.id] || 0) || 0;
      const originalQty = Number(it.quantity) || 0;
      if (qty <= 0 || originalQty <= 0) return sum;
      const lineTotal = Number(it.line_total) || 0;
      return sum + lineTotal * (qty / originalQty);
    }, 0);
    const ratioRemoved = originalSubtotal > 0 ? removedSubtotal / originalSubtotal : 0;
    const newSubtotal = Math.max(0, originalSubtotal - removedSubtotal);
    const origDiscountAmount = Number(returnSale.discount_amount) || 0;
    const origTaxAmount = Number(returnSale.tax_amount) || 0;
    const newDiscountAmount = Math.max(0, origDiscountAmount - origDiscountAmount * ratioRemoved);
    const newTaxAmount = Math.max(0, origTaxAmount - origTaxAmount * ratioRemoved);
    const newTotal = Math.max(0, newSubtotal - newDiscountAmount + newTaxAmount);
    return Math.max(0, (Number(returnSale.total_amount) || 0) - newTotal);
  })();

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
              {sales.map(s => {
                // A fully returned sale is corrected to totals=0 and paid=0.
                // We mark it visually and hide the "Return" button to avoid re-returning.
                const isReturned = Number(s.total_amount) <= 0.0001 && Number(s.paid_amount) <= 0.0001;
                return (
                  <tr
                    key={s.id}
                    className={`border-b border-slate-100 ${isReturned ? 'bg-slate-50 text-slate-400' : 'hover:bg-slate-50'}`}
                  >
                    <td className="py-2 px-3">{formatDateDDMMYY(s.sale_date)}</td>
                    <td className="py-2 px-3 font-medium">{s.invoice_number}</td>
                    <td className="py-2 px-3">{s.customer_name || '–'}</td>
                    <td className="py-2 px-3 text-right">
                      {isReturned ? <span className="font-medium">Returned</span> : formatMoney(s.total_amount)}
                    </td>
                    <td className="py-2 px-3 text-right">{isReturned ? '—' : formatMoney(s.paid_amount)}</td>
                    <td className="py-2 px-3 text-right">{isReturned ? '—' : formatMoney(s.balance_due || 0)}</td>
                    <td className="py-2 px-3 capitalize">{s.payment_method}</td>
                    <td className="py-2 px-3">
                      <div className="flex gap-2 items-center">
                        <button
                          type="button"
                          onClick={() => openReceipt(s)}
                          className="text-blue-600 hover:underline text-xs"
                        >
                          Receipt
                        </button>
                        {!isReturned && (
                          <button
                            type="button"
                            onClick={() => openReturn(s)}
                            className="text-red-600 hover:underline text-xs"
                          >
                            Return
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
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

      {returnSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[92vh] overflow-auto shadow-xl">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <h2 className="font-semibold text-slate-900">
                Return from {returnSale.invoice_number}
              </h2>
              <button
                type="button"
                onClick={closeReturn}
                className="text-slate-500 hover:text-slate-700 text-xl"
              >
                &times;
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="text-sm text-slate-600 flex flex-wrap gap-3">
                <span><span className="font-medium text-slate-800">Payment method:</span> {returnSale.payment_method}</span>
                <span><span className="font-medium text-slate-800">Sold total:</span> {formatMoney(returnSale.total_amount)}</span>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-right">Sold Qty</th>
                      <th className="py-2 px-3 text-right">Unit Price</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                      <th className="py-2 px-3 text-right">Return Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(returnSale.items || []).map(it => (
                      <tr key={it.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 px-3">{it.product_name}</td>
                        <td className="py-2 px-3 text-right">{formatMoney(it.quantity)}</td>
                        <td className="py-2 px-3 text-right">{formatMoney(it.unit_price)}</td>
                        <td className="py-2 px-3 text-right">{formatMoney(it.line_total)}</td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={Number(it.quantity) || 0}
                            className="w-28 text-right rounded border border-slate-300 px-2 py-1 text-xs"
                            value={saleReturnQuantities[it.id] ?? ''}
                            onChange={e => {
                              const v = e.target.value;
                              setSaleReturnQuantities(prev => ({ ...prev, [it.id]: v }));
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t pt-3">
                <div className="text-sm text-slate-700">
                  Estimated refund / correction
                </div>
                <div className="text-base font-semibold text-slate-900">
                  {formatMoney(estimatedSaleRefund)}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  value={saleReturnNote}
                  onChange={e => setSaleReturnNote(e.target.value)}
                  placeholder="Reason for return"
                />
              </div>

              <div className="flex justify-end gap-2 pb-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (saleReturnSubmitting) return;
                    if (!returnSale) return;

                    const payloadItems = (returnSale.items || [])
                      .map(it => {
                        const qty = Number(saleReturnQuantities[it.id] || 0) || 0;
                        if (qty <= 0) return null;
                        return { sale_item_id: it.id, quantity: qty };
                      })
                      .filter(Boolean);

                    if (payloadItems.length === 0) {
                      setError('Enter at least one return quantity.');
                      return;
                    }

                    setSaleReturnSubmitting(true);
                    setError(null);
                    try {
                      const res = await fetch(`${API}/sales/${returnSale.id}/returns`, {
                        method: 'POST',
                        headers: getAuthHeaders(),
                        body: JSON.stringify({
                          items: payloadItems,
                          note: saleReturnNote.trim() || undefined
                        })
                      });

                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) throw new Error(data.message || 'Failed to process return');

                      closeReturn();
                      setReceiptSale(null);
                      await loadSales();
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setSaleReturnSubmitting(false);
                    }
                  }}
                  disabled={saleReturnSubmitting}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {saleReturnSubmitting ? 'Processing...' : 'Process return'}
                </button>
                <button
                  type="button"
                  onClick={closeReturn}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
