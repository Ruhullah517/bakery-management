import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' };
}

const API = 'http://localhost:3001/api';

function formatAmount(val) {
  if (val === null || val === undefined) return '0.00';
  const num = Number(val);
  return Number.isNaN(num) ? '0.00' : num.toFixed(2);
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

export default function SupplierDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [supplier, setSupplier] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [payments, setPayments] = useState([]);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    payment_date: new Date().toISOString().slice(0, 10),
    method: 'cash',
    note: ''
  });
  const [submitting, setSubmitting] = useState(false);

  // Supplier return modal state
  const [returnPurchase, setReturnPurchase] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnNote, setReturnNote] = useState('');
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  async function loadSupplier() {
    if (!id) return;
    try {
      const res = await fetch(`${API}/suppliers/${id}`, { headers: getAuthHeaders() });
      if (!res.ok) {
        if (res.status === 404) {
          setError('Supplier not found');
          return;
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load supplier');
      }
      const data = await res.json();
      setSupplier(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadPurchases() {
    if (!id) return;
    try {
      const res = await fetch(`${API}/suppliers/${id}/purchases`, { headers: getAuthHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load purchases');
      }
      const data = await res.json();
      setPurchases(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadAll() {
    setLoading(true);
    setError(null);
    await Promise.all([loadSupplier(), loadPurchases()]);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, [id]);

  async function openManage(purchase) {
    setSelectedPurchase(purchase);
    setPaymentForm({
      amount: '',
      payment_date: new Date().toISOString().slice(0, 10),
      method: 'cash',
      note: ''
    });
    try {
      const res = await fetch(`${API}/purchases/${purchase.id}/payments`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load payments');
      const data = await res.json();
      setPayments(data);
    } catch (err) {
      setError(err.message);
      setPayments([]);
    }
  }

  async function openReturn(purchase) {
    setError(null);
    setReturnSubmitting(false);
    setReturnPurchase(purchase);
    setReturnNote('');
    try {
      const res = await fetch(`${API}/purchases/${purchase.id}/items`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Failed to load purchase items');
      const data = await res.json();
      setReturnItems(data || []);
      const init = {};
      (data || []).forEach(it => {
        init[it.id] = '';
      });
      setReturnQuantities(init);
    } catch (err) {
      setError(err.message);
      setReturnItems([]);
      setReturnQuantities({});
    }
  }

  function closeReturn() {
    setReturnPurchase(null);
    setReturnItems([]);
    setReturnQuantities({});
    setReturnNote('');
    setReturnSubmitting(false);
  }

  async function handleAddPayment(e) {
    e.preventDefault();
    if (!selectedPurchase) return;
    const amt = Number(paymentForm.amount);
    if (!amt || amt <= 0) {
      setError('Enter a valid amount.');
      return;
    }
    const due = Number(selectedPurchase.due_amount) || 0;
    if (amt > due + 0.001) {
      setError('Amount cannot exceed balance due.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API}/purchases/${selectedPurchase.id}/payments`, {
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
      const updated = data.purchase;
      const newPayments = data.payments || [];
      setSelectedPurchase(prev => prev ? { ...prev, paid_amount: updated.paid_amount, due_amount: Number(updated.total_amount) - Number(updated.paid_amount), payment_status: updated.payment_status } : null);
      setPayments(newPayments);
      setPaymentForm(f => ({ ...f, amount: '' }));
      setPurchases(prev => prev.map(p => p.id === selectedPurchase.id
        ? { ...p, paid_amount: updated.paid_amount, due_amount: Number(updated.total_amount) - Number(updated.paid_amount), payment_status: updated.payment_status }
        : p));
      if (Number(updated.paid_amount) >= Number(updated.total_amount) - 0.001) {
        setSelectedPurchase(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const estimatedSupplierReturn = returnItems.reduce(
    (sum, it) => sum + (Number(returnQuantities[it.id] || 0) || 0) * (Number(it.unit_cost) || 0),
    0
  );

  async function processSupplierReturn() {
    if (!returnPurchase || returnSubmitting) return;
    const payloadItems = (returnItems || [])
      .map(it => {
        const qty = Number(returnQuantities[it.id] || 0) || 0;
        if (qty <= 0) return null;
        return { purchase_item_id: it.id, quantity: qty };
      })
      .filter(Boolean);

    if (payloadItems.length === 0) {
      setError('Enter at least one return quantity.');
      return;
    }

    setReturnSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API}/purchases/${returnPurchase.id}/returns`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          items: payloadItems,
          note: returnNote.trim() || undefined
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to process supplier return');

      closeReturn();
      setSelectedPurchase(null);
      setPayments([]);
      await loadPurchases();
    } catch (err) {
      setError(err.message);
    } finally {
      setReturnSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-500">Loading...</p>
      </div>
    );
  }

  if (error && !supplier) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">{error}</div>
        <button type="button" onClick={() => navigate('/suppliers')} className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          Back to Suppliers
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
            onClick={() => navigate('/suppliers')}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Back
          </button>
          <h1 className="text-xl font-semibold text-slate-900">Supplier profile</h1>
        </div>
      </header>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {error}
          <button type="button" onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {supplier && (
        <div className="rounded-lg bg-white shadow-sm p-4">
          <h2 className="text-sm font-medium text-slate-800 mb-3">Supplier details</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
            <div>
              <dt className="text-slate-500">Name</dt>
              <dd className="font-medium text-slate-900">{supplier.name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Phone</dt>
              <dd className="text-slate-900">{supplier.phone || '–'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Address</dt>
              <dd className="text-slate-900">{supplier.address || '–'}</dd>
            </div>
          </dl>
        </div>
      )}

      {purchases.length > 0 && (
        <div className="rounded-lg bg-white shadow-sm p-4">
          <p className="text-slate-500 text-sm">Total amount due to this supplier</p>
          <p className="text-3xl font-bold text-amber-700 mt-1">
            {formatAmount(purchases.reduce((sum, p) => sum + (Number(p.due_amount) || 0), 0))}
          </p>
        </div>
      )}

      <div className="rounded-lg bg-white shadow-sm overflow-hidden">
        <h2 className="text-sm font-medium text-slate-800 p-4 border-b border-slate-200">Purchases with this supplier</h2>
        {purchases.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 text-center">No purchases yet.</p>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3 text-right">Total</th>
                <th className="py-2 px-3 text-right">Paid</th>
                <th className="py-2 px-3 text-right">Due</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 w-24">Actions</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map(p => (
                (() => {
                  const isReturned =
                    Number(p.total_amount) <= 0.0001 && Number(p.paid_amount) <= 0.0001;
                  return (
                    <tr
                      key={p.id}
                      className={`border-b border-slate-100 ${isReturned ? 'bg-slate-50 text-slate-400' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2 px-3">{formatDateDDMMYY(p.purchase_date)}</td>
                      <td className="py-2 px-3 text-right">
                        {isReturned ? <span className="font-medium">Returned</span> : formatAmount(p.total_amount)}
                      </td>
                      <td className="py-2 px-3 text-right">{isReturned ? '—' : formatAmount(p.paid_amount)}</td>
                      <td className="py-2 px-3 text-right font-medium text-amber-700">{isReturned ? '—' : formatAmount(p.due_amount)}</td>
                      <td className="py-2 px-3">
                        {isReturned ? (
                          <span className="inline-flex rounded-full px-2 py-0.5 text-[10px] bg-slate-200 text-slate-600">returned</span>
                        ) : (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] ${
                              p.payment_status === 'paid'
                                ? 'bg-green-100 text-green-700'
                                : p.payment_status === 'partial'
                                ? 'bg-yellow-100 text-yellow-700'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {p.payment_status}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex gap-2 items-center">
                          <button
                            type="button"
                            onClick={() => openManage(p)}
                            className={`text-blue-600 hover:underline text-xs ${isReturned ? 'opacity-50 cursor-not-allowed' : ''}`}
                            disabled={isReturned}
                          >
                            Manage
                          </button>
                          {!isReturned && (
                            <button
                              type="button"
                              onClick={() => openReturn(p)}
                              className="text-red-600 hover:underline text-xs"
                            >
                              Return
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })()
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-lg w-full max-h-[90vh] overflow-auto shadow-xl">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <h2 className="font-semibold text-slate-900">Purchase {formatDateDDMMYY(selectedPurchase.purchase_date)}</h2>
              <button type="button" onClick={() => setSelectedPurchase(null)} className="text-slate-500 hover:text-slate-700 text-xl">&times;</button>
            </div>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>Total:</div>
                <div>{formatAmount(selectedPurchase.total_amount)}</div>
                <div>Paid:</div>
                <div>{formatAmount(selectedPurchase.paid_amount)}</div>
                <div>Balance due:</div>
                <div className="font-semibold text-amber-700">{formatAmount(selectedPurchase.due_amount)}</div>
              </div>
              {payments.length > 0 && (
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
                      {payments.map(p => (
                        <tr key={p.id} className="border-b border-slate-100">
                          <td className="py-1">{formatDateDDMMYY(p.payment_date)}</td>
                          <td className="py-1 text-right">{formatAmount(p.amount)}</td>
                          <td className="py-1">{p.method}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {Number(selectedPurchase.due_amount || 0) > 0.001 && (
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
                        <option value="cheque">Cheque</option>
                        <option value="partial">Partial</option>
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
                    <button type="button" onClick={() => setSelectedPurchase(null)} className="rounded border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                      Close
                    </button>
                  </div>
                </form>
              )}
              {Number(selectedPurchase.due_amount || 0) <= 0.001 && (
                <p className="text-sm text-green-600 font-medium">This purchase is fully paid.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {returnPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[92vh] overflow-auto shadow-xl">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <h2 className="font-semibold text-slate-900">
                Supplier return (Purchase {formatDateDDMMYY(returnPurchase.purchase_date)})
              </h2>
              <button type="button" onClick={closeReturn} className="text-slate-500 hover:text-slate-700 text-xl">&times;</button>
            </div>

            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between border-t pt-2">
                <div className="text-sm text-slate-600">
                  Estimated refund / correction
                </div>
                <div className="text-base font-semibold text-slate-900">
                  {formatAmount(estimatedSupplierReturn)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-right">Purchased Qty</th>
                      <th className="py-2 px-3 text-right">Unit Cost</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                      <th className="py-2 px-3 text-right">Return Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(returnItems || []).map(it => (
                      <tr key={it.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 px-3">{it.product_name}</td>
                        <td className="py-2 px-3 text-right">{formatAmount(it.quantity)}</td>
                        <td className="py-2 px-3 text-right">{formatAmount(it.unit_cost)}</td>
                        <td className="py-2 px-3 text-right">{formatAmount(it.line_total)}</td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={Number(it.quantity) || 0}
                            className="w-28 text-right rounded border border-slate-300 px-2 py-1 text-xs"
                            value={returnQuantities[it.id] ?? ''}
                            onChange={e => {
                              const v = e.target.value;
                              setReturnQuantities(prev => ({ ...prev, [it.id]: v }));
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Note (optional)</label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  value={returnNote}
                  onChange={e => setReturnNote(e.target.value)}
                  placeholder="Reason for supplier return"
                />
              </div>

              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pb-2">
                <button
                  type="button"
                  onClick={processSupplierReturn}
                  disabled={returnSubmitting}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {returnSubmitting ? 'Processing...' : 'Process return'}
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
