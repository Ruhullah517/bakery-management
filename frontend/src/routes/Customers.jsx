import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    : { 'Content-Type': 'application/json' };
}

const API = 'http://localhost:3001/api';

export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [outstandingOnly, setOutstandingOnly] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', cnic: '', address: '' });
  const [showAddForm, setShowAddForm] = useState(false);

  async function loadCustomers() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (outstandingOnly) params.set('outstanding', '1');
      const url = `${API}/customers${params.toString() ? `?${params}` : ''}`;
      const res = await fetch(url, { headers: getAuthHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load customers');
      }
      const data = await res.json();
      setCustomers(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, [search, outstandingOnly]);

  function openAdd() {
    setForm({ name: '', phone: '', cnic: '', address: '' });
    setShowAddForm(true);
    setEditingId(null);
  }

  function openEdit(c) {
    setForm({
      name: c.name || '',
      phone: c.phone || '',
      cnic: c.cnic || '',
      address: c.address || ''
    });
    setEditingId(c.id);
    setShowAddForm(false);
  }

  function cancelEdit() {
    setEditingId(null);
    setForm({ name: '', phone: '', cnic: '', address: '' });
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setError(null);
    try {
      const res = await fetch(`${API}/customers`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim() || undefined,
          cnic: form.cnic.trim() || undefined,
          address: form.address.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to add customer');
      setShowAddForm(false);
      setForm({ name: '', phone: '', cnic: '', address: '' });
      await loadCustomers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!editingId || !form.name.trim()) return;
    setError(null);
    try {
      const res = await fetch(`${API}/customers/${editingId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim() || undefined,
          cnic: form.cnic.trim() || undefined,
          address: form.address.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to update customer');
      cancelEdit();
      await loadCustomers();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">Customers</h1>
        <button
          type="button"
          onClick={openAdd}
          className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Add Customer
        </button>
      </header>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {error}
          <button type="button" onClick={() => setError(null)} className="ml-2 underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="rounded-lg bg-white shadow-sm p-4">
        <div className="flex flex-wrap gap-4 mb-4 items-center">
          <input
            type="text"
            className="flex-1 min-w-[200px] rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Search by name or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={outstandingOnly}
              onChange={e => setOutstandingOnly(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            With remaining payments only
          </label>
        </div>

        {showAddForm && (
          <form onSubmit={handleAdd} className="mb-4 p-4 bg-slate-50 rounded-lg space-y-3">
            <h3 className="text-sm font-medium text-slate-800">New customer</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Name *</label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                  value={form.phone}
                  onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">CNIC</label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                  value={form.cnic}
                  onChange={e => setForm(f => ({ ...f, cnic: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Address (optional)</label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                  value={form.address}
                  onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => { setShowAddForm(false); setForm({ name: '', phone: '', address: '' }); }}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {loading && <p className="text-sm text-slate-500">Loading...</p>}
        {!loading && (
          <table className="min-w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Phone</th>
                <th className="py-2 pr-4">CNIC</th>
                <th className="py-2 pr-4">Address</th>
                <th className="py-2 w-24">Actions</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(c => (
                <tr key={c.id} className="border-b border-slate-100 last:border-0">
                  {editingId === c.id ? (
                    <>
                      <td colSpan={5} className="py-2">
                        <form onSubmit={handleUpdate} className="flex flex-wrap items-end gap-2">
                          <input
                            type="text"
                            className="w-36 rounded border border-slate-300 px-2 py-1 text-sm"
                            placeholder="Name"
                            value={form.name}
                            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                            required
                          />
                          <input
                            type="text"
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                            placeholder="Phone"
                            value={form.phone}
                            onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                          />
                          <input
                            type="text"
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                            placeholder="CNIC"
                            value={form.cnic}
                            onChange={e => setForm(f => ({ ...f, cnic: e.target.value }))}
                          />
                          <input
                            type="text"
                            className="w-40 rounded border border-slate-300 px-2 py-1 text-sm"
                            placeholder="Address (optional)"
                            value={form.address}
                            onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                          />
                          <button
                            type="submit"
                            className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={cancelEdit}
                            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </form>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-2 pr-4">
                        <Link to={`/customers/${c.id}`} className="font-medium text-blue-600 hover:underline">{c.name}</Link>
                      </td>
                      <td className="py-2 pr-4 text-slate-600">{c.phone || '–'}</td>
                      <td className="py-2 pr-4 text-slate-600">{c.cnic || '–'}</td>
                      <td className="py-2 pr-4 text-slate-600">{c.address || '–'}</td>
                      <td className="py-2">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="text-blue-600 hover:underline text-xs"
                        >
                          Edit
                        </button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && customers.length === 0 && (
          <p className="py-6 text-sm text-slate-500 text-center">No customers found.</p>
        )}
      </div>
    </div>
  );
}
