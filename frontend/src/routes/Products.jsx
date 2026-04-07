import React, { useEffect, useState, useRef } from 'react';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    : { 'Content-Type': 'application/json' };
}

export default function Products() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const barcodeInputRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    category_id: '',
    barcode: '',
    purchase_price: '',
    sale_price: '',
    unit: 'piece',
    tax_applicable: false,
    min_stock: '',
    current_stock: ''
  });

  async function loadCategories() {
    try {
      const res = await fetch('http://localhost:3001/api/categories', {
        headers: getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();
      setCategories(data.filter(c => c.is_active));
    } catch {
      // ignore for now
    }
  }

  async function loadProducts(currentSearch) {
    setLoading(true);
    setError(null);
    try {
      const params = currentSearch
        ? `?search=${encodeURIComponent(currentSearch)}`
        : '';
      const res = await fetch(
        `http://localhost:3001/api/products${params}`,
        {
          headers: getAuthHeaders()
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to load products');
      }
      const data = await res.json();
      setProducts(data);
    } catch (err) {
      setError(err.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCategories();
    loadProducts('');
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        ...form,
        category_id: form.category_id ? Number(form.category_id) : null
      };

      const url = editingId
        ? `http://localhost:3001/api/products/${editingId}`
        : 'http://localhost:3001/api/products';

      const method = editingId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          body.message ||
            (editingId
              ? 'Failed to update product'
              : 'Failed to create product')
        );
      }
      setEditingId(null);
      setForm({
        name: '',
        category_id: '',
        barcode: '',
        purchase_price: '',
        sale_price: '',
        unit: 'piece',
        tax_applicable: false,
        min_stock: '',
        current_stock: ''
      });
      await loadProducts(search);
    } catch (err) {
      setError(
        err.message ||
          (editingId
            ? 'Failed to update product'
            : 'Failed to create product')
      );
    }
  }

  async function toggleActive(product) {
    setError(null);
    try {
      const res = await fetch(
        `http://localhost:3001/api/products/${product.id}`,
        {
          method: 'PUT',
          headers: getAuthHeaders(),
          body: JSON.stringify({ is_active: !product.is_active })
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to update product');
      }
      await loadProducts(search);
    } catch (err) {
      setError(err.message || 'Failed to update product');
    }
  }

  async function handleDelete(product) {
    setDeleteTarget(product);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setError(null);
    try {
      const res = await fetch(
        `http://localhost:3001/api/products/${deleteTarget.id}`,
        {
          method: 'DELETE',
          headers: getAuthHeaders()
        }
      );
      if (!res.ok && res.status !== 204) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to delete product');
      }
      // Optimistically remove from current list so it disappears immediately
      setProducts(prev =>
        prev.filter(p => p.id !== deleteTarget.id)
      );
      setDeleteTarget(null);
    } catch (err) {
      setError(err.message || 'Failed to delete product');
    }
  }

  function cancelDelete() {
    setDeleteTarget(null);
  }

  function startEdit(product) {
    setEditingId(product.id);
    setForm({
      name: product.name || '',
      category_id: product.category_id ? String(product.category_id) : '',
      barcode: product.barcode || '',
      purchase_price:
        product.purchase_price !== undefined
          ? String(product.purchase_price)
          : '',
      sale_price:
        product.sale_price !== undefined
          ? String(product.sale_price)
          : '',
      unit: product.unit || 'piece',
      tax_applicable: !!product.tax_applicable,
      min_stock:
        product.min_stock !== undefined
          ? String(product.min_stock)
          : '',
      current_stock:
        product.current_stock !== undefined
          ? String(product.current_stock)
          : ''
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm({
      name: '',
      category_id: '',
      barcode: '',
      purchase_price: '',
      sale_price: '',
      unit: 'piece',
      tax_applicable: false,
      min_stock: '',
      current_stock: ''
    });
  }

  function handleSearch(e) {
    const value = e.target.value;
    setSearch(value);
    loadProducts(value);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">
          Products
        </h1>
      </header>
      <div className="grid gap-4 lg:grid-cols-[2.5fr,1.5fr]">
        <section className="rounded-lg bg-white shadow-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium text-slate-800">
              Product List
            </h2>
            <input
              className="rounded-md border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Search by name or barcode..."
              value={search}
              onChange={handleSearch}
            />
          </div>
          {loading && <p className="text-sm text-slate-500">Loading...</p>}
          {error && (
            <p className="text-sm text-red-600 mb-2">{error}</p>
          )}
          {!loading && (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">Name</th>
                    <th className="py-1 pr-2">Category</th>
                    <th className="py-1 pr-2">Barcode</th>
                    <th className="py-1 pr-2">Purchase</th>
                    <th className="py-1 pr-2">Sale</th>
                    <th className="py-1 pr-2">Stock</th>
                    <th className="py-1 pr-2">Unit</th>
                    <th className="py-1 pr-2">Status</th>
                    <th className="py-1 pr-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr
                      key={p.id}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="py-1 pr-2">{p.name}</td>
                      <td className="py-1 pr-2">
                        {p.category_name || '-'}
                      </td>
                      <td className="py-1 pr-2">{p.barcode || '-'}</td>
                      <td className="py-1 pr-2">
                        {p.purchase_price?.toFixed
                          ? p.purchase_price.toFixed(2)
                          : p.purchase_price}
                      </td>
                      <td className="py-1 pr-2">
                        {p.sale_price?.toFixed
                          ? p.sale_price.toFixed(2)
                          : p.sale_price}
                      </td>
                      <td className="py-1 pr-2">
                        {p.current_stock ?? 0}
                      </td>
                      <td className="py-1 pr-2">{p.unit}</td>
                      <td className="py-1 pr-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] ${
                            p.is_active
                              ? 'bg-green-100 text-green-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {p.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-1 pr-2">
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          className="mr-1 rounded-md bg-blue-600 px-2 py-1 text-[10px] text-white hover:bg-blue-700"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleActive(p)}
                          className="mr-1 rounded-md bg-slate-700 px-2 py-1 text-[10px] text-white hover:bg-slate-800"
                        >
                          {p.is_active ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p)}
                          className="rounded-md bg-red-600 px-2 py-1 text-[10px] text-white hover:bg-red-700"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="space-y-4">
          <div className="rounded-lg bg-white shadow-sm p-4">
            <h2 className="text-sm font-medium text-slate-800 mb-2">
              {editingId ? 'Edit Product' : 'Add Product'}
            </h2>
            <form
              onSubmit={handleSave}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Name
                </label>
                <input
                  className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={form.name}
                  onChange={e =>
                    setForm({ ...form, name: e.target.value })
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Category
                  </label>
                  <select
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={form.category_id}
                    onChange={e =>
                      setForm({
                        ...form,
                        category_id: e.target.value
                      })
                    }
                  >
                    <option value="">(None)</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Barcode (scan or type)
                    </label>
                    <button
                      type="button"
                      onClick={() => barcodeInputRef.current?.focus()}
                      className="text-[10px] font-medium text-blue-600 hover:underline"
                    >
                      Scan barcode
                    </button>
                  </div>
                  <input
                    ref={barcodeInputRef}
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Focus here and scan, or type"
                    value={form.barcode}
                    onChange={e =>
                      setForm({ ...form, barcode: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Purchase Price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={form.purchase_price}
                    onChange={e =>
                      setForm({
                        ...form,
                        purchase_price: e.target.value
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Sale Price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={form.sale_price}
                    onChange={e =>
                      setForm({
                        ...form,
                        sale_price: e.target.value
                      })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Unit
                  </label>
                  <select
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={form.unit}
                    onChange={e =>
                      setForm({ ...form, unit: e.target.value })
                    }
                  >
                    <option value="piece">Piece</option>
                    <option value="kg">Kg</option>
                    <option value="pack">Pack</option>
                    <option value="liter">Liter</option>
                    <option value="foot">Foot</option>
                    <option value="meter">Meter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    {editingId ? 'Current stock' : 'Initial stock'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={form.current_stock}
                    onChange={e =>
                      setForm({
                        ...form,
                        current_stock: e.target.value
                      })
                    }
                    placeholder={editingId ? 'e.g. after physical count' : ''}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Min stock (alert when at or below)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={form.min_stock}
                  onChange={e =>
                    setForm({
                      ...form,
                      min_stock: e.target.value
                    })
                  }
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="tax_applicable"
                  type="checkbox"
                  className="h-3 w-3 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={form.tax_applicable}
                  onChange={e =>
                    setForm({
                      ...form,
                      tax_applicable: e.target.checked
                    })
                  }
                />
                <label
                  htmlFor="tax_applicable"
                  className="text-[11px] text-slate-700"
                >
                  Tax applicable
                </label>
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                {editingId ? 'Save Changes' : 'Add Product'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="mt-2 w-full rounded-md border border-slate-300 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
              )}
            </form>
          </div>
          <div className="rounded-lg bg-white shadow-sm p-3 text-xs text-slate-500">
            <div className="font-medium text-slate-700 mb-1">
              Notes
            </div>
            <p>
              Products can be enabled/disabled instead of deleting them
              so that sales history and stock remain accurate.
            </p>
          </div>
        </section>
      </div>
      {deleteTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-lg bg-white p-4 shadow-lg">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Delete product
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              Are you sure you want to delete{' '}
              <span className="font-semibold">
                {deleteTarget.name}
              </span>
              ? This will disable it and it will no longer appear in
              lists, but existing sales/stock history will remain.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelDelete}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

