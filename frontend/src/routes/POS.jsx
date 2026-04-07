import React, { useEffect, useState, useRef } from 'react';
import Receipt from '../components/Receipt';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    : { 'Content-Type': 'application/json' };
}

export default function POS() {
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [search, setSearch] = useState('');
  const [billDiscount, setBillDiscount] = useState('');
  const [taxAmount, setTaxAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [paidAmountNow, setPaidAmountNow] = useState('');
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({ name: '', phone: '', cnic: '', address: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successSale, setSuccessSale] = useState(null);
  const [receiptSale, setReceiptSale] = useState(null);
  const [barcodeScan, setBarcodeScan] = useState('');
  const searchInputRef = useRef(null);
  const barcodeInputRef = useRef(null);

  const requiresCustomer = paymentMethod === 'credit' || paymentMethod === 'partial';
  const hasSearchText = customerSearch.trim().length > 0;
  const filteredCustomers = hasSearchText
    ? customers.filter(
        c =>
          (c.name && c.name.toLowerCase().includes(customerSearch.toLowerCase().trim())) ||
          (c.phone && c.phone.toString().includes(customerSearch.trim())) ||
          (c.cnic && c.cnic.toString().includes(customerSearch.trim()))
      ).slice(0, 10)
    : [];

  const filteredProducts = search.trim()
    ? products.filter(
        p =>
          (p.name && p.name.toLowerCase().includes(search.toLowerCase())) ||
          (p.barcode && p.barcode.toString().includes(search.trim()))
      )
    : products.slice(0, 50);

  async function loadProducts() {
    try {
      const res = await fetch('http://localhost:3001/api/products', {
        headers: getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();
      setProducts(data);
    } catch {
      // ignore
    }
  }

  async function loadCustomers() {
    try {
      const res = await fetch('http://localhost:3001/api/customers', {
        headers: getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();
      setCustomers(data);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    if (requiresCustomer) loadCustomers();
  }, [requiresCustomer]);

  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  function addToCart(product, qty = 1) {
    const existing = cart.find(c => c.product_id === product.id);
    const stock = Number(product.current_stock) || 0;
    const addQty = Math.min(qty, stock);
    if (addQty <= 0) return;
    if (existing) {
      const newQty = existing.quantity + addQty;
      if (newQty > stock) return;
      setCart(
        cart.map(c =>
          c.product_id === product.id ? { ...c, quantity: newQty } : c
        )
      );
    } else {
      setCart([
        ...cart,
        {
          product_id: product.id,
          name: product.name,
          unit: product.unit,
          quantity: addQty,
          unit_price: Number(product.sale_price) || 0,
          discount: 0
        }
      ]);
    }
    setSearch('');
    if (searchInputRef.current) searchInputRef.current.focus();
  }

  function addToCartByBarcode() {
    const code = String(barcodeScan).trim();
    if (!code) return;
    const product = products.find(
      p => p.barcode && String(p.barcode).trim() === code
    );
    if (!product) {
      setError(`Product not found for barcode: ${code}`);
      setBarcodeScan('');
      setTimeout(() => setError(null), 3000);
      barcodeInputRef.current?.focus();
      return;
    }
    setError(null);
    addToCart(product, 1);
    setBarcodeScan('');
    barcodeInputRef.current?.focus();
  }

  function updateCartItem(index, field, value) {
    const next = cart.slice();
    if (field === 'quantity') {
      const num = Math.max(0, Number(value) || 0);
      const product = products.find(p => p.id === next[index].product_id);
      const maxQty = product ? Number(product.current_stock) || 0 : 0;
      next[index] = { ...next[index], quantity: Math.min(num, maxQty) };
    } else if (field === 'discount') {
      next[index] = { ...next[index], discount: Math.max(0, Number(value) || 0) };
    } else if (field === 'unit_price') {
      next[index] = { ...next[index], unit_price: Math.max(0, Number(value) || 0) };
    }
    setCart(next);
  }

  function removeFromCart(index) {
    setCart(cart.filter((_, i) => i !== index));
  }

  const subtotal = cart.reduce(
    (sum, c) => sum + c.quantity * c.unit_price - (c.discount || 0),
    0
  );
  const discountAmt = Math.max(0, Number(billDiscount) || 0);
  const taxAmt = Math.max(0, Number(taxAmount) || 0);
  const total = Math.max(0, subtotal - discountAmt + taxAmt);

  async function saveNewCustomer() {
    if (!newCustomerForm.name.trim()) {
      setError('Customer name is required.');
      return;
    }
    setError(null);
    try {
      const res = await fetch('http://localhost:3001/api/customers', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: newCustomerForm.name.trim(),
          phone: newCustomerForm.phone.trim() || undefined,
          cnic: newCustomerForm.cnic.trim() || undefined,
          address: newCustomerForm.address.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to add customer');
      setCustomers(prev => [...prev, data]);
      setSelectedCustomer(data);
      setNewCustomerForm({ name: '', phone: '', cnic: '', address: '' });
      setShowNewCustomer(false);
      setCustomerSearch('');
    } catch (err) {
      setError(err.message || 'Failed to add customer');
    }
  }

  async function completeSale(e) {
    e.preventDefault();
    setError(null);
    setSuccessSale(null);
    if (cart.length === 0) {
      setError('Add at least one item to the cart.');
      return;
    }
    if (requiresCustomer && !selectedCustomer) {
      setError('Select or add a customer for credit or partial payment.');
      return;
    }
    if (paymentMethod === 'partial') {
      const paid = Number(paidAmountNow) || 0;
      if (paid <= 0 || paid >= total) {
        setError('For partial payment, enter an amount paid now (between 0 and total).');
        return;
      }
    }
    setLoading(true);
    try {
      const payload = {
        items: cart.map(c => ({
          product_id: c.product_id,
          quantity: c.quantity,
          unit_price: c.unit_price,
          discount: c.discount || 0
        })),
        discount_amount: discountAmt,
        tax_amount: taxAmt,
        payment_method: paymentMethod
      };
      if (requiresCustomer) {
        payload.customer_id = selectedCustomer.id;
        if (paymentMethod === 'partial') {
          payload.paid_amount = Math.min(total, Math.max(0, Number(paidAmountNow) || 0));
        }
      }
      const res = await fetch('http://localhost:3001/api/sales', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to complete sale');
      }
      setSuccessSale(data);
      setCart([]);
      setBillDiscount('');
      setTaxAmount('');
      setPaymentMethod('cash');
      setSelectedCustomer(null);
      setPaidAmountNow('');
      setCustomerSearch('');
      setShowNewCustomer(false);
      await loadProducts();
    } catch (err) {
      setError(err.message || 'Failed to complete sale');
    } finally {
      setLoading(false);
    }
  }

  function formatMoney(n) {
    return Number(n).toFixed(2);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">POS / Billing</h1>
      </header>

      {successSale && (
        <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-sm text-green-800 flex flex-wrap items-center gap-2">
          <span>Sale completed. Invoice: <strong>{successSale.invoice_number}</strong> • Total: {formatMoney(successSale.total_amount)}</span>
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await fetch(`http://localhost:3001/api/sales/${successSale.id}`, { headers: getAuthHeaders() });
                if (res.ok) setReceiptSale(await res.json());
              } catch (e) {
                setError('Could not load receipt');
              }
            }}
            className="rounded bg-blue-600 px-2 py-1 text-white text-xs font-medium hover:bg-blue-700"
          >
            View / Print receipt
          </button>
          <button type="button" onClick={() => setSuccessSale(null)} className="underline">Dismiss</button>
        </div>
      )}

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

      <div className="grid gap-4 lg:grid-cols-[1fr,380px]">
        <section className="rounded-lg bg-white shadow-sm p-4">
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Scan barcode to add to cart
          </label>
          <input
            ref={barcodeInputRef}
            type="text"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-3"
            placeholder="Scan or type barcode, then press Enter"
            value={barcodeScan}
            onChange={e => setBarcodeScan(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addToCartByBarcode();
              }
            }}
          />
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Search product (name or barcode)
          </label>
          <input
            ref={searchInputRef}
            type="text"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Type to search..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && filteredProducts.length === 1) {
                addToCart(filteredProducts[0], 1);
              }
            }}
          />
          <div className="mt-2 max-h-64 overflow-y-auto border border-slate-100 rounded-md">
            {filteredProducts.length === 0 && (
              <p className="p-3 text-xs text-slate-500">
                {search.trim() ? 'No products match.' : 'Type to search products.'}
              </p>
            )}
            {filteredProducts.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => addToCart(p, 1)}
                className="w-full flex items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50 border-b border-slate-50 last:border-0"
              >
                <span className="font-medium text-slate-800">{p.name}</span>
                <span className="text-slate-600">
                  {formatMoney(p.sale_price)} / {p.unit} • Stock: {formatMoney(p.current_stock)}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-lg bg-white shadow-sm p-4 flex flex-col">
          <h2 className="text-sm font-medium text-slate-800 mb-2">Cart</h2>
          <div className="flex-1 overflow-auto min-h-0 border border-slate-100 rounded-md mb-3">
            {cart.length === 0 ? (
              <p className="p-3 text-xs text-slate-500">Cart is empty.</p>
            ) : (
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="py-1.5 px-2 text-left">Product</th>
                    <th className="py-1.5 px-2 text-right w-16">Qty</th>
                    <th className="py-1.5 px-2 text-right w-20">Price</th>
                    <th className="py-1.5 px-2 text-right w-16">Disc</th>
                    <th className="py-1.5 px-2 text-right w-20">Total</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {cart.map((c, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-1 px-2">{c.name}</td>
                      <td className="py-1 px-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="w-14 text-right rounded border border-slate-200 px-1 py-0.5"
                          value={c.quantity}
                          onChange={e => updateCartItem(i, 'quantity', e.target.value)}
                        />
                      </td>
                      <td className="py-1 px-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="w-16 text-right rounded border border-slate-200 px-1 py-0.5"
                          value={c.unit_price}
                          onChange={e => updateCartItem(i, 'unit_price', e.target.value)}
                        />
                      </td>
                      <td className="py-1 px-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="w-12 text-right rounded border border-slate-200 px-1 py-0.5"
                          value={c.discount || ''}
                          onChange={e => updateCartItem(i, 'discount', e.target.value)}
                        />
                      </td>
                      <td className="py-1 px-2 text-right">
                        {formatMoney(c.quantity * c.unit_price - (c.discount || 0))}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => removeFromCart(i)}
                          className="text-red-600 hover:underline text-[10px]"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <form onSubmit={completeSale} className="space-y-2 text-sm border-t border-slate-200 pt-3">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span>{formatMoney(subtotal)}</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-600 w-24">Bill discount</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="flex-1 rounded border border-slate-300 px-2 py-1"
                value={billDiscount}
                onChange={e => setBillDiscount(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-600 w-24">Tax</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="flex-1 rounded border border-slate-300 px-2 py-1"
                value={taxAmount}
                onChange={e => setTaxAmount(e.target.value)}
              />
            </div>
            <div className="flex justify-between font-semibold text-base pt-1">
              <span>Total</span>
              <span>{formatMoney(total)}</span>
            </div>
            <div>
              <label className="block text-slate-600 text-xs mb-1">Payment method</label>
              <select
                className="w-full rounded border border-slate-300 px-2 py-2"
                value={paymentMethod}
                onChange={e => {
                  setPaymentMethod(e.target.value);
                  if (e.target.value !== 'credit' && e.target.value !== 'partial') {
                    setSelectedCustomer(null);
                    setPaidAmountNow('');
                    setShowNewCustomer(false);
                  }
                }}
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="credit">Credit (Udhar)</option>
                <option value="partial">Partial</option>
              </select>
            </div>

            {requiresCustomer && (
              <div className="space-y-2 border border-slate-200 rounded p-2 bg-slate-50">
                <label className="block text-slate-700 text-xs font-medium">Customer *</label>
                {selectedCustomer ? (
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">
                      {selectedCustomer.name}
                      {selectedCustomer.phone ? ` • ${selectedCustomer.phone}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setSelectedCustomer(null); setCustomerSearch(''); }}
                      className="text-red-600 hover:underline text-xs"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <input
                        type="text"
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                        placeholder="Type to search customer (name/phone/CNIC)..."
                        value={customerSearch}
                        onChange={e => setCustomerSearch(e.target.value)}
                      />
                      {hasSearchText && !showNewCustomer && (
                        <div className="absolute left-0 right-0 top-full z-10 mt-0.5 max-h-44 overflow-y-auto rounded border border-slate-200 bg-white shadow-lg">
                          {filteredCustomers.map(c => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => { setSelectedCustomer(c); setCustomerSearch(''); }}
                              className="w-full text-left px-2 py-2 text-sm hover:bg-slate-50 border-b border-slate-50 last:border-0"
                            >
                              {c.name} {c.phone ? ` • ${c.phone}` : ''}
                            </button>
                          ))}
                          {filteredCustomers.length === 0 && (
                            <div className="px-2 py-2 text-xs text-slate-500">No match</div>
                          )}
                          <button
                            type="button"
                            onClick={() => { setShowNewCustomer(true); setCustomerSearch(''); }}
                            className="w-full text-left px-2 py-2 text-sm text-blue-600 hover:bg-blue-50 border-t border-slate-100 font-medium"
                          >
                            + New customer
                          </button>
                        </div>
                      )}
                    </div>
                    {showNewCustomer ? (
                      <div className="mt-2 space-y-2 p-2 bg-white rounded border border-slate-200">
                        <input
                          type="text"
                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                          placeholder="Name *"
                          value={newCustomerForm.name}
                          onChange={e => setNewCustomerForm(f => ({ ...f, name: e.target.value }))}
                        />
                        <input
                          type="text"
                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                          placeholder="Phone"
                          value={newCustomerForm.phone}
                          onChange={e => setNewCustomerForm(f => ({ ...f, phone: e.target.value }))}
                        />
                        <input
                          type="text"
                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                          placeholder="CNIC"
                          value={newCustomerForm.cnic}
                          onChange={e => setNewCustomerForm(f => ({ ...f, cnic: e.target.value }))}
                        />
                        <input
                          type="text"
                          className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                          placeholder="Address (optional)"
                          value={newCustomerForm.address}
                          onChange={e => setNewCustomerForm(f => ({ ...f, address: e.target.value }))}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={saveNewCustomer}
                            className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                          >
                            Save & use
                          </button>
                          <button
                            type="button"
                            onClick={() => { setShowNewCustomer(false); setNewCustomerForm({ name: '', phone: '', cnic: '', address: '' }); setError(null); }}
                            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            )}

            {paymentMethod === 'partial' && selectedCustomer && (
              <div>
                <label className="block text-slate-600 text-xs mb-1">Amount paid now</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="w-full rounded border border-slate-300 px-2 py-2"
                  placeholder="0.00"
                  value={paidAmountNow}
                  onChange={e => setPaidAmountNow(e.target.value)}
                />
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Balance to pay later: {formatMoney(Math.max(0, total - (Number(paidAmountNow) || 0)))}
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || cart.length === 0}
              className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Processing...' : 'Complete Sale'}
            </button>
          </form>
        </section>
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
