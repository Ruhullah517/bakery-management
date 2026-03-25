import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' };
}

const API = 'http://localhost:3001/api';

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [showAddForm, setShowAddForm] = useState(false);

  async function loadSuppliers() {
    setLoading(true);
    setError(null);
    try {
      const url = search.trim()
        ? `${API}/suppliers?search=${encodeURIComponent(search.trim())}`
        : `${API}/suppliers`;
      const res = await fetch(url, { headers: getAuthHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to load suppliers');
      }
      const data = await res.json();
      setSuppliers(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSuppliers();
  }, [search]);

  function openAdd() {
    setForm({ name: '', phone: '', address: '' });
    setShowAddForm(true);
    setEditingId(null);
  }

  function openEdit(s) {
    setForm({
      name: s.name || '',
      phone: s.phone || '',
      address: s.address || ''
    });
    setEditingId(s.id);
    setShowAddForm(false);
  }

  function cancelEdit() {
    setEditingId(null);
    setForm({ name: '', phone: '', address: '' });
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setError(null);
    try {
      const res = await fetch(`${API}/suppliers`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim() || undefined,
          address: form.address.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to add supplier');
      setShowAddForm(false);
      setForm({ name: '', phone: '', address: '' });
      await loadSuppliers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!editingId || !form.name.trim()) return;
    setError(null);
    try {
      const res = await fetch(`${API}/suppliers/${editingId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim() || undefined,
          address: form.address.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to update supplier');
      cancelEdit();
      await loadSuppliers();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">Suppliers</h1>
        <button
          type="button"
          onClick={openAdd}
          className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Add Supplier
        </button>
      </header>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {error}
          <button type="button" onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      <div className="rounded-lg bg-white shadow-sm p-4">
        <div className="mb-4">
          <input
            type="text"
            className="w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Search by name or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {showAddForm && (
          <form onSubmit={handleAdd} className="mb-4 p-4 bg-slate-50 rounded-lg space-y-3">
            <h3 className="text-sm font-medium text-slate-800">New supplier</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
                <input
                  type="text"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                  value={form.address}
                  onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700">Save</button>
              <button type="button" onClick={() => { setShowAddForm(false); setForm({ name: '', phone: '', address: '' }); }} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">Cancel</button>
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
                <th className="py-2 pr-4">Address</th>
                <th className="py-2 w-24">Actions</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map(s => (
                <tr key={s.id} className="border-b border-slate-100 last:border-0">
                  {editingId === s.id ? (
                    <td colSpan={4} className="py-2">
                      <form onSubmit={handleUpdate} className="flex flex-wrap items-end gap-2">
                        <input type="text" className="w-40 rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
                        <input type="text" className="w-32 rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Phone" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
                        <input type="text" className="w-48 rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Address" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
                        <button type="submit" className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700">Save</button>
                        <button type="button" onClick={cancelEdit} className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">Cancel</button>
                      </form>
                    </td>
                  ) : (
                    <>
                      <td className="py-2 pr-4">
                        <Link to={`/suppliers/${s.id}`} className="font-medium text-blue-600 hover:underline">{s.name}</Link>
                      </td>
                      <td className="py-2 pr-4 text-slate-600">{s.phone || '–'}</td>
                      <td className="py-2 pr-4 text-slate-600">{s.address || '–'}</td>
                      <td className="py-2">
                        <button type="button" onClick={() => openEdit(s)} className="text-blue-600 hover:underline text-xs">Edit</button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && suppliers.length === 0 && (
          <p className="py-6 text-sm text-slate-500 text-center">No suppliers found.</p>
        )}
      </div>
    </div>
  );
}
