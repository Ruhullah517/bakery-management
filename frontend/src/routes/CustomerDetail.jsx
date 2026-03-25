import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Receipt from '../components/Receipt';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' };
}

const API = 'http://localhost:3001/api';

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

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState(null);
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    payment_date: new Date().toISOString().slice(0, 10),
    method: 'cash',
    note: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [receiptSale, setReceiptSale] = useState(null);

  async function loadCustomer() {
    if (!id) return;
    try {
      const res = await fetch(`${API}/customers/${id}`, { headers: getAuthHeaders() });
      if (!res.ok) {
        if (res.status === 404) {
          setError('Customer not found');
          return;
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load customer');
      }
      const data = await res.json();
      setCustomer(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadSales() {
    if (!id) return;
    try {
      const res = await fetch(`${API}/sales?customer_id=${id}&outstanding=1`, { headers: getAuthHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load sales');
      }
      const data = await res.json();
      setSales(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadAll() {
    setLoading(true);
    setError(null);
    await Promise.all([loadCustomer(), loadSales()]);
    setLoading(false);
  }

  function sendReminderWhatsApp() {
    if (!customer) return;
    const phone = (customer.phone || '').toString().trim().replace(/\D/g, '');
    if (!phone) {
      setError('No phone number for this customer. Add a phone number to send WhatsApp reminder.');
      return;
    }
    const waNumber = phone.startsWith('0') && phone.length >= 10 ? '92' + phone.slice(1) : phone;
    const totalDue = sales.reduce((sum, s) => sum + (Number(s.balance_due) || 0), 0);
    const saleBlocks = sales.flatMap(s => [
      `• Invoice No: ${s.invoice_number}`,
      `• Date: ${formatDateDDMMYY(s.sale_date)}`,
      `• Baqi Raqam: ${formatMoney(s.balance_due || 0)}`,
      ''
    ]);
    const lines = [
      `Dear ${customer.name},`,
      'Assalam-o-Alaikum,',
      'Yeh sirf ek choti si yaad dehani hai ke neeche di gayi invoice ki raqam abhi baqi hai:',
      '',
      ...saleBlocks,
      `Kul baqi: ${formatMoney(totalDue)}`,
      '',
      'Baraye meherbani jald ada kar dein. Agar payment ho chuki ho to humein zaroor bata dein.',
      'Shukriya.'
    ];
    const text = lines.join('\n');
    const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank');
  }

  useEffect(() => {
    loadAll();
  }, [id]);

  async function openManage(sale) {
    try {
      const res = await fetch(`${API}/sales/${sale.id}`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load sale');
      const full = await res.json();
      setSelectedSale(full);
      setPaymentForm({
        amount: String(Number(full.balance_due || 0).toFixed(2)),
        payment_date: new Date().toISOString().slice(0, 10),
        method: 'cash',
        note: ''
      });
    } catch (err) {
      setError(err.message);
    }
  }

  async function openReceipt(sale) {
    try {
      const res = await fetch(`${API}/sales/${sale.id}`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load receipt');
      setReceiptSale(await res.json());
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddPayment(e) {
    e.preventDefault();
    if (!selectedSale) return;
    const amt = Number(paymentForm.amount);
    if (!amt || amt <= 0) {
      setError('Enter a valid amount.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API}/sales/${selectedSale.id}/payments`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          amount: amt,
          payment_date: paymentForm.payment_date,
          method: paymentForm.method,
          note: paymentForm.note.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to add payment');
      const updatedRes = await fetch(`${API}/sales/${selectedSale.id}`, { headers: getAuthHeaders() });
      const updated = await updatedRes.json();
      setSelectedSale(updated);
      const isFullyPaid = Number(updated.paid_amount) >= Number(updated.total_amount) - 0.001;
      setSales(prev => isFullyPaid
        ? prev.filter(s => s.id !== selectedSale.id)
        : prev.map(s => s.id === selectedSale.id
          ? { ...s, total_amount: updated.total_amount, paid_amount: updated.paid_amount, balance_due: Number(updated.total_amount) - Number(updated.paid_amount) }
          : s));
      if (isFullyPaid) setSelectedSale(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-500">Loading...</p>
      </div>
    );
  }

  if (error && !customer) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">{error}</div>
        <button type="button" onClick={() => navigate('/customers')} className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          Back to Customers
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/customers')}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Back
          </button>
          <h1 className="text-xl font-semibold text-slate-900">Customer profile</h1>
        </div>
      </header>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {error}
          <button type="button" onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {customer && (
        <div className="rounded-lg bg-white shadow-sm p-4">
          <h2 className="text-sm font-medium text-slate-800 mb-3">Customer details</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
            <div>
              <dt className="text-slate-500">Name</dt>
              <dd className="font-medium text-slate-900">{customer.name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Phone</dt>
              <dd className="text-slate-900">{customer.phone || '–'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">CNIC</dt>
              <dd className="text-slate-900">{customer.cnic || '–'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Address</dt>
              <dd className="text-slate-900">{customer.address || '–'}</dd>
            </div>
          </dl>
        </div>
      )}

      <div className="rounded-lg bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-slate-800">Remaining payments (sales with balance due)</h2>
          <div className="flex items-center gap-3">
            {sales.length > 0 && (
              <p className="text-lg font-bold text-amber-700">
                Total remaining: {formatMoney(sales.reduce((sum, s) => sum + (Number(s.balance_due) || 0), 0))}
              </p>
            )}
            {sales.length > 0 && customer?.phone && (
              <button
                type="button"
                onClick={sendReminderWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-md bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700"
              >
                <span>Send remainder</span>
                <span className="text-base" aria-hidden>📱</span>
              </button>
            )}
            {sales.length > 0 && !customer?.phone && (
              <span className="text-xs text-slate-500">Add phone number to send WhatsApp reminder</span>
            )}
          </div>
        </div>
        {sales.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 text-center">No remaining payments. This customer has no sales with balance due.</p>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Invoice</th>
                <th className="py-2 px-3 text-right">Total</th>
                <th className="py-2 px-3 text-right">Paid</th>
                <th className="py-2 px-3 text-right">Balance due</th>
                <th className="py-2 px-3 w-32">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.map(s => (
                <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-2 px-3">{formatDateDDMMYY(s.sale_date)}</td>
                  <td className="py-2 px-3 font-medium">{s.invoice_number}</td>
                  <td className="py-2 px-3 text-right">{formatMoney(s.total_amount)}</td>
                  <td className="py-2 px-3 text-right">{formatMoney(s.paid_amount)}</td>
                  <td className="py-2 px-3 text-right font-medium text-amber-700">{formatMoney(s.balance_due || 0)}</td>
                  <td className="py-2 px-3 flex gap-2">
                    <button type="button" onClick={() => openManage(s)} className="text-blue-600 hover:underline text-xs">Manage</button>
                    <button type="button" onClick={() => openReceipt(s)} className="text-slate-600 hover:underline text-xs">Receipt</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-lg w-full max-h-[90vh] overflow-auto shadow-xl">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <h2 className="font-semibold text-slate-900">Sale {selectedSale.invoice_number}</h2>
              <button type="button" onClick={() => setSelectedSale(null)} className="text-slate-500 hover:text-slate-700 text-xl">&times;</button>
            </div>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>Total:</div>
                <div>{formatMoney(selectedSale.total_amount)}</div>
                <div>Paid:</div>
                <div>{formatMoney(selectedSale.paid_amount)}</div>
                <div>Balance due:</div>
                <div className="font-semibold text-amber-700">{formatMoney(selectedSale.balance_due || 0)}</div>
              </div>
              {(selectedSale.payments || []).length > 0 && (
                <div>
                  <h3 className="text-xs font-medium text-slate-500 uppercase mb-2">Payment history</h3>
                  <table className="min-w-full text-xs">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="py-1 text-left">Date</th>
                        <th className="py-1 text-right">Amount</th>
                        <th className="py-1 text-left">Method</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedSale.payments.map(p => (
                        <tr key={p.id} className="border-b border-slate-100">
                          <td className="py-1">{formatDateDDMMYY(p.payment_date)}</td>
                          <td className="py-1 text-right">{formatMoney(p.amount)}</td>
                          <td className="py-1">{p.method}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {Number(selectedSale.balance_due || 0) > 0.001 && (
                <form onSubmit={handleAddPayment} className="border-t border-slate-200 pt-4 space-y-3">
                  <h3 className="text-sm font-medium text-slate-800">Add payment</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 mb-0.5">Amount *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                        value={paymentForm.amount}
                        onChange={e => setPaymentForm(f => ({ ...f, amount: e.target.value }))}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-0.5">Date</label>
                      <input
                        type="date"
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                        value={paymentForm.payment_date}
                        onChange={e => setPaymentForm(f => ({ ...f, payment_date: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 mb-0.5">Method</label>
                      <select
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                        value={paymentForm.method}
                        onChange={e => setPaymentForm(f => ({ ...f, method: e.target.value }))}
                      >
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="bank_transfer">Bank transfer</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-0.5">Note</label>
                      <input
                        type="text"
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                        value={paymentForm.note}
                        onChange={e => setPaymentForm(f => ({ ...f, note: e.target.value }))}
                        placeholder="Optional"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" disabled={submitting} className="rounded bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-50">
                      {submitting ? 'Saving...' : 'Add payment'}
                    </button>
                    <button type="button" onClick={() => setSelectedSale(null)} className="rounded border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                      Close
                    </button>
                  </div>
                </form>
              )}
              {Number(selectedSale.balance_due || 0) <= 0.001 && (
                <p className="text-sm text-green-600 font-medium">This sale is fully paid.</p>
              )}
            </div>
          </div>
        </div>
      )}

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
