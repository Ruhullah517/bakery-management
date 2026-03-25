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

export default function Categories() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function loadCategories() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('http://localhost:3001/api/categories', {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to load categories');
      }
      const data = await res.json();
      setCategories(data);
    } catch (err) {
      setError(err.message || 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCategories();
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      const payload = { name: name.trim() };

      const url = editingId
        ? `http://localhost:3001/api/categories/${editingId}`
        : 'http://localhost:3001/api/categories';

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
              ? 'Failed to update category'
              : 'Failed to create category')
        );
      }
      setEditingId(null);
      setName('');
      await loadCategories();
    } catch (err) {
      setError(
        err.message ||
          (editingId
            ? 'Failed to update category'
            : 'Failed to create category')
      );
    }
  }

  async function toggleActive(cat) {
    setError(null);
    try {
      const res = await fetch(
        `http://localhost:3001/api/categories/${cat.id}`,
        {
          method: 'PUT',
          headers: getAuthHeaders(),
          body: JSON.stringify({ is_active: !cat.is_active })
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to update category');
      }
      await loadCategories();
    } catch (err) {
      setError(err.message || 'Failed to update category');
    }
  }

  function startEdit(cat) {
    setEditingId(cat.id);
    setName(cat.name);
  }

  function cancelEdit() {
    setEditingId(null);
    setName('');
  }

  function askDelete(cat) {
    setDeleteTarget(cat);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setError(null);
    try {
      const res = await fetch(
        `http://localhost:3001/api/categories/${deleteTarget.id}`,
        {
          method: 'DELETE',
          headers: getAuthHeaders()
        }
      );
      if (!res.ok && res.status !== 204) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to delete category');
      }
      setDeleteTarget(null);
      await loadCategories();
    } catch (err) {
      setError(err.message || 'Failed to delete category');
    }
  }

  function cancelDelete() {
    setDeleteTarget(null);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">
          Categories
        </h1>
      </header>
      <div className="grid gap-4 md:grid-cols-[2fr,1fr]">
        <section className="rounded-lg bg-white shadow-sm p-4">
          <h2 className="text-sm font-medium text-slate-800 mb-2">
            Category List
          </h2>
          {loading && <p className="text-sm text-slate-500">Loading...</p>}
          {error && (
            <p className="text-sm text-red-600 mb-2">{error}</p>
          )}
          {!loading && (
            <table className="min-w-full text-xs">
              <thead className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-1 pr-2">ID</th>
                  <th className="py-1 pr-2">Name</th>
                  <th className="py-1 pr-2">Status</th>
                  <th className="py-1 pr-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map(c => (
                  <tr
                    key={c.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-1 pr-2">{c.id}</td>
                    <td className="py-1 pr-2">{c.name}</td>
                    <td className="py-1 pr-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] ${
                          c.is_active
                            ? 'bg-green-100 text-green-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {c.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-1 pr-2">
                      <button
                        type="button"
                        onClick={() => startEdit(c)}
                        className="mr-1 rounded-md bg-blue-600 px-2 py-1 text-[10px] text-white hover:bg-blue-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(c)}
                        className="mr-1 rounded-md bg-slate-700 px-2 py-1 text-[10px] text-white hover:bg-slate-800"
                      >
                        {c.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => askDelete(c)}
                        className="rounded-md bg-red-600 px-2 py-1 text-[10px] text-white hover:bg-red-700"
                      >
                        Delete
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
            {editingId ? 'Edit Category' : 'Add Category'}
          </h2>
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Name
              </label>
              <input
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              {editingId ? 'Save Changes' : 'Add Category'}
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
        </section>
      </div>
      {deleteTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-lg bg-white p-4 shadow-lg">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Delete category
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              Are you sure you want to delete{' '}
              <span className="font-semibold">
                {deleteTarget.name}
              </span>
              ? You cannot delete a category that is still used by
              products.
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

