import React, { useEffect, useState } from 'react';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    : { 'Content-Type': 'application/json' };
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

export default function Purchases() {
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const today = new Date().toISOString().slice(0, 10);

  const [supplierId, setSupplierId] = useState('');
  const [newSupplierForm, setNewSupplierForm] = useState({
    name: '',
    phone: '',
    address: ''
  });
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [items, setItems] = useState([
    { product_id: '', quantity: '', unit_cost: '', sale_price: '' }
  ]);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [recentlyAddedPurchases, setRecentlyAddedPurchases] = useState([]);
  const [detailItems, setDetailItems] = useState([]);
  const [detailPurchase, setDetailPurchase] = useState(null);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnNote, setReturnNote] = useState('');
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  async function loadProducts() {
    try {
      const res = await fetch('http://localhost:3001/api/products', {
        headers: getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();
      setProducts(data);
    } catch {
      // ignore for now
    }
  }

  async function loadSuppliers() {
    try {
      const res = await fetch('http://localhost:3001/api/suppliers', {
        headers: getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();
      setSuppliers(data);
    } catch {
      // ignore
    }
  }

  async function loadPurchases() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('http://localhost:3001/api/purchases', {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to load purchases');
      }
      const data = await res.json();
      setPurchases(data);
    } catch (err) {
      setError(err.message || 'Failed to load purchases');
    } finally {
      setLoading(false);
    }
  }

  async function openDetails(purchase) {
    setError(null);
    try {
      const res = await fetch(
        `http://localhost:3001/api/purchases/${purchase.id}/items`,
        {
          headers: getAuthHeaders()
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to load purchase items');
      }
      const data = await res.json();
      setDetailPurchase(purchase);
      setDetailItems(data);
      const init = {};
      (data || []).forEach(it => {
        init[it.id] = '';
      });
      setReturnQuantities(init);
      setReturnNote('');
      setReturnSubmitting(false);
    } catch (err) {
      setError(err.message || 'Failed to load purchase items');
    }
  }

  function closeDetails() {
    setDetailPurchase(null);
    setDetailItems([]);
    setReturnQuantities({});
    setReturnNote('');
    setReturnSubmitting(false);
  }

  const estimatedSupplierReturn = detailItems.reduce((sum, it) => {
    const qty = Number(returnQuantities[it.id] || 0) || 0;
    return sum + qty * (Number(it.unit_cost) || 0);
  }, 0);

  async function processSupplierReturn() {
    if (!detailPurchase || returnSubmitting) return;
    const payloadItems = (detailItems || [])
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
      const res = await fetch(`${'http://localhost:3001/api'}/purchases/${detailPurchase.id}/returns`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          items: payloadItems,
          note: returnNote.trim() || undefined
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to process supplier return');

      closeDetails();
      await loadPurchases();
    } catch (err) {
      setError(err.message);
    } finally {
      setReturnSubmitting(false);
    }
  }

  const purchaseTotal = items.reduce(
    (sum, it) =>
      sum + (Number(it.quantity) || 0) * (Number(it.unit_cost) || 0),
    0
  );
  const paidAmount = Number(paymentAmount) || 0;
  const overpayment = paidAmount > purchaseTotal;

  useEffect(() => {
    loadProducts();
    loadSuppliers();
  }, []);

  useEffect(() => {
    if (paymentMethod === 'cash') {
      setPaymentAmount(purchaseTotal > 0 ? String(purchaseTotal) : '');
    }
    if (paymentMethod === 'credit') {
      setPaymentAmount('0');
    }
  }, [paymentMethod, purchaseTotal]);

  function handleItemChange(index, field, value) {
    const next = items.slice();
    next[index] = { ...next[index], [field]: value };
    if (field === 'product_id' && value) {
      const product = products.find(p => p.id === Number(value));
      if (product) {
        next[index].unit_cost = product.purchase_price ?? '';
        next[index].sale_price = product.sale_price ?? '';
      }
    }
    setItems(next);
  }

  function addRow() {
    setItems([...items, { product_id: '', quantity: '', unit_cost: '', sale_price: '' }]);
  }

  function removeRow(index) {
    if (items.length === 1) return;
    setItems(items.filter((_, i) => i !== index));
  }

  async function saveNewSupplier() {
    if (!newSupplierForm.name.trim()) {
      setError('Supplier name is required.');
      return;
    }
    setError(null);
    try {
      const res = await fetch('http://localhost:3001/api/suppliers', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: newSupplierForm.name.trim(),
          phone: newSupplierForm.phone.trim() || undefined,
          address: newSupplierForm.address.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to add supplier');
      setSuppliers(prev => [...prev, data]);
      setSupplierId(String(data.id));
      setSupplierName('');
      setNewSupplierForm({ name: '', phone: '', address: '' });
    } catch (err) {
      setError(err.message || 'Failed to add supplier');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (overpayment) {
      setError('Payment amount cannot exceed the total amount.');
      return;
    }

    const payloadItems = items
      .filter(
        it =>
          it.product_id &&
          Number(it.quantity) > 0 &&
          Number(it.unit_cost) >= 0
      )
      .map(it => ({
        product_id: Number(it.product_id),
        quantity: Number(it.quantity),
        unit_cost: Number(it.unit_cost),
        sale_price: Number(it.sale_price) || 0
      }));

    const amount = Number(paymentAmount) || 0;
    const payloadPayments =
      paymentMethod && (amount > 0 || paymentMethod === 'credit')
        ? [{ method: paymentMethod, amount: paymentMethod === 'credit' ? 0 : amount }]
        : [];

    if (!purchaseDate || payloadItems.length === 0) {
      setError('Purchase date and at least one valid item are required.');
      return;
    }

    if (!supplierId || supplierId === 'new') {
      setError('Please select a supplier.');
      return;
    }

    const payload = {
      purchase_date: purchaseDate,
      items: payloadItems,
      payments: payloadPayments,
      supplier_id: Number(supplierId)
    };

    try {
      const res = await fetch('http://localhost:3001/api/purchases', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to save purchase');
      }
      const result = await res.json();
      const displayName = suppliers.find(s => s.id === payload.supplier_id)?.name;
      setRecentlyAddedPurchases(prev => [
        ...prev,
        {
          id: result.id,
          purchase_date: result.purchase_date,
          supplier_display_name: displayName || result.supplier_name || '–',
          total_amount: result.total_amount,
          paid_amount: result.paid_amount,
          due_amount: (Number(result.total_amount) || 0) - (Number(result.paid_amount) || 0),
          payment_status: result.payment_status,
          created_by_name: '–'
        }
      ]);
      setSupplierId('');
      setPurchaseDate(today);
      setItems([{ product_id: '', quantity: '', unit_cost: '', sale_price: '' }]);
      setPaymentMethod('cash');
      setPaymentAmount('');
    } catch (err) {
      setError(err.message || 'Failed to save purchase');
    }
  }

  function formatAmount(val) {
    if (val === null || val === undefined) return '';
    if (typeof val === 'number' && val.toFixed) return val.toFixed(2);
    const num = Number(val);
    return Number.isNaN(num) ? '' : num.toFixed(2);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">
          Purchases / Stock In
        </h1>
      </header>
      <div className="grid gap-4 lg:grid-cols-[2fr,1.5fr]">
        <section className="rounded-lg bg-white shadow-sm p-4">
          <h2 className="text-sm font-medium text-slate-800 mb-2">
            Recent Purchases
          </h2>
          <p className="text-[11px] text-slate-500 mb-2">Purchases you added this session (cleared on refresh).</p>
          {error && (
            <p className="text-sm text-red-600 mb-2">{error}</p>
          )}
          {recentlyAddedPurchases.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No purchases added yet. Save a purchase to see it here.</p>
          ) : (
            <table className="min-w-full text-xs">
              <thead className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-1 pr-2">Date</th>
                  <th className="py-1 pr-2">Supplier</th>
                  <th className="py-1 pr-2">Total</th>
                  <th className="py-1 pr-2">Paid</th>
                  <th className="py-1 pr-2">Due</th>
                  <th className="py-1 pr-2">Status</th>
                  <th className="py-1 pr-2">By</th>
                  <th className="py-1 pr-2">Items</th>
                </tr>
              </thead>
              <tbody>
                {recentlyAddedPurchases.map(p => (
                  <tr
                    key={p.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-1 pr-2">{formatDateDDMMYY(p.purchase_date)}</td>
                    <td className="py-1 pr-2">
                      {p.supplier_display_name || p.supplier_name || '–'}
                    </td>
                    <td className="py-1 pr-2">
                      {formatAmount(p.total_amount)}
                    </td>
                    <td className="py-1 pr-2">
                      {formatAmount(p.paid_amount)}
                    </td>
                    <td className="py-1 pr-2">
                      {formatAmount(p.due_amount)}
                    </td>
                    <td className="py-1 pr-2">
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
                    </td>
                    <td className="py-1 pr-2">
                      {p.created_by_name || '-'}
                    </td>
                    <td className="py-1 pr-2">
                      <button
                        type="button"
                        onClick={() => openDetails(p)}
                        className="rounded-md border border-slate-300 px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="rounded-lg bg-white shadow-sm p-4">
          <h2 className="text-sm font-medium text-slate-800 mb-2">
            New Purchase
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Date
                </label>
                <input
                  type="date"
                  className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={purchaseDate}
                  onChange={e => setPurchaseDate(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Supplier (required)
                </label>
                <select
                  className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={supplierId}
                  onChange={e => setSupplierId(e.target.value)}
                >
                  <option value="">— Select —</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                  <option value="new">+ New supplier</option>
                </select>
                {supplierId === 'new' && (
                  <div className="mt-2 space-y-2 p-2 bg-slate-50 rounded border border-slate-200">
                    <input
                      type="text"
                      className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Supplier name *"
                      value={newSupplierForm.name}
                      onChange={e =>
                        setNewSupplierForm(f => ({ ...f, name: e.target.value }))
                      }
                    />
                    <input
                      type="text"
                      className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Phone"
                      value={newSupplierForm.phone}
                      onChange={e =>
                        setNewSupplierForm(f => ({ ...f, phone: e.target.value }))
                      }
                    />
                    <input
                      type="text"
                      className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Address (optional)"
                      value={newSupplierForm.address}
                      onChange={e =>
                        setNewSupplierForm(f => ({ ...f, address: e.target.value }))
                      }
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={saveNewSupplier}
                        className="rounded-md bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                      >
                        Save & use
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSupplierId('');
                          setNewSupplierForm({ name: '', phone: '', address: '' });
                          setError(null);
                        }}
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-600">
                  Items
                </span>
                <button
                  type="button"
                  onClick={addRow}
                  className="rounded-md border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  + Add Row
                </button>
              </div>
              <div className="space-y-2">
                {items.map((it, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-[2fr,1fr,1fr,1fr,auto] gap-2 items-end"
                  >
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Product
                      </label>
                      <select
                        className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        value={it.product_id}
                        onChange={e =>
                          handleItemChange(
                            index,
                            'product_id',
                            e.target.value
                          )
                        }
                      >
                        <option value="">Select product</option>
                        {products.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Quantity
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        value={it.quantity}
                        onChange={e =>
                          handleItemChange(
                            index,
                            'quantity',
                            e.target.value
                          )
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Unit Cost
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        value={it.unit_cost}
                        onChange={e =>
                          handleItemChange(
                            index,
                            'unit_cost',
                            e.target.value
                          )
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Sale Price
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        value={it.sale_price}
                        onChange={e =>
                          handleItemChange(
                            index,
                            'sale_price',
                            e.target.value
                          )
                        }
                      />
                    </div>
                    <div className="pb-1">
                      <button
                        type="button"
                        onClick={() => removeRow(index)}
                        className="mt-5 rounded-md border border-red-300 px-2 py-1 text-[10px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        disabled={items.length === 1}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 py-2">
                <p className="text-2xl font-semibold text-slate-900">
                  Total to pay: {formatAmount(purchaseTotal)}
                </p>
              </div>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-600">
                Payment
              </span>
              <div className="grid grid-cols-[1.2fr,1.2fr] gap-2 items-end mt-1">
                <div>
                  <label className="block text-[10px] font-medium text-slate-600">
                    Method
                  </label>
                  <select
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={paymentMethod}
                    onChange={e => {
                      const method = e.target.value;
                      setPaymentMethod(method);
                      if (method === 'cash') setPaymentAmount(purchaseTotal > 0 ? String(purchaseTotal) : '');
                      if (method === 'credit') setPaymentAmount('0');
                    }}
                  >
                    <option value="cash">Cash (full payment)</option>
                    <option value="card">Card</option>
                    <option value="cheque">Cheque</option>
                    <option value="partial">Partial</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-slate-600">
                    Amount
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={paymentAmount}
                    onChange={e => setPaymentAmount(e.target.value)}
                    disabled={paymentMethod === 'credit'}
                    placeholder={paymentMethod === 'credit' ? '0' : '0.00'}
                  />
                </div>
              </div>
              {overpayment && (
                <p className="mt-1 text-xs font-medium text-red-600">
                  Payment amount cannot exceed the total amount.
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={overpayment}
              className="w-full rounded-md bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save Purchase
            </button>
          </form>
        </section>
      </div>
      {detailPurchase && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-lg bg-white p-4 shadow-lg">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Purchase details
            </h3>
            <p className="text-xs text-slate-600 mb-3">
              Date: {formatDateDDMMYY(detailPurchase.purchase_date)} • Supplier:{' '}
              {detailPurchase.supplier_name || '-'} • Total:{' '}
              {formatAmount(detailPurchase.total_amount)}
            </p>
            <table className="min-w-full text-xs mb-3">
              <thead className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-1 pr-2">Product</th>
                  <th className="py-1 pr-2 text-right">Qty</th>
                  <th className="py-1 pr-2 text-right">Unit Cost</th>
                  <th className="py-1 pr-2 text-right">Sale Price</th>
                  <th className="py-1 pr-2 text-right">Line Total</th>
                  <th className="py-1 pr-2 text-right">Return Qty</th>
                </tr>
              </thead>
              <tbody>
                {detailItems.map(it => (
                  <tr
                    key={it.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-1 pr-2">{it.product_name}</td>
                    <td className="py-1 pr-2 text-right">
                      {formatAmount(it.quantity)}
                    </td>
                    <td className="py-1 pr-2 text-right">
                      {formatAmount(it.unit_cost)}
                    </td>
                    <td className="py-1 pr-2 text-right">
                      {it.sale_price != null ? formatAmount(it.sale_price) : '-'}
                    </td>
                    <td className="py-1 pr-2 text-right">
                      {formatAmount(it.line_total)}
                    </td>
                    <td className="py-1 pr-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={Number(it.quantity) || 0}
                        className="w-24 text-right rounded border border-slate-300 px-2 py-1 text-xs"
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
            <div className="flex items-center justify-between border-t border-slate-200 pt-3">
              <div className="text-xs font-medium text-slate-700">
                Estimated return correction
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {formatAmount(estimatedSupplierReturn)}
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Note (optional)
              </label>
              <input
                type="text"
                className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                value={returnNote}
                onChange={e => setReturnNote(e.target.value)}
                placeholder="Reason for supplier return"
              />
            </div>
            <div className="flex justify-end gap-2 pt-4 pb-1">
              <button
                type="button"
                onClick={processSupplierReturn}
                disabled={returnSubmitting}
                className="rounded-md bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {returnSubmitting ? 'Processing...' : 'Process return'}
              </button>
              <button
                type="button"
                onClick={closeDetails}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

