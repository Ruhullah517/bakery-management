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

export default function Users() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [form, setForm] = useState({
    username: '',
    password: '',
    role: 'cashier'
  });

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('http://localhost:3001/api/users', {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to load users');
      }
      const data = await res.json();
      setUsers(data);
    } catch (err) {
      setError(err.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('http://localhost:3001/api/users', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(form)
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to create user');
      }
      setForm({ username: '', password: '', role: 'cashier' });
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to create user');
    }
  }

  async function toggleActive(user) {
    setError(null);
    try {
      const res = await fetch(
        `http://localhost:3001/api/users/${user.id}`,
        {
          method: 'PUT',
          headers: getAuthHeaders(),
          body: JSON.stringify({ is_active: !user.is_active })
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'Failed to update user');
      }
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to update user');
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h1 className="text-xl font-semibold text-slate-900">
          User Management
        </h1>
      </header>
      <div className="grid gap-4 md:grid-cols-[2fr,1fr]">
        <section className="rounded-lg bg-white shadow-sm p-4">
          <h2 className="text-sm font-medium text-slate-800 mb-2">Users</h2>
          {loading && <p className="text-sm text-slate-500">Loading...</p>}
          {error && (
            <p className="text-sm text-red-600 mb-2">{error}</p>
          )}
          {!loading && (
            <table className="min-w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-1 pr-3">ID</th>
                  <th className="py-1 pr-3">Username</th>
                  <th className="py-1 pr-3">Role</th>
                  <th className="py-1 pr-3">Status</th>
                  <th className="py-1 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr
                    key={u.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-1 pr-3">{u.id}</td>
                    <td className="py-1 pr-3">{u.username}</td>
                    <td className="py-1 pr-3">{u.role}</td>
                    <td className="py-1 pr-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${
                          u.is_active
                            ? 'bg-green-100 text-green-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-1 pr-3">
                      <button
                        type="button"
                        onClick={() => toggleActive(u)}
                        className="rounded-md bg-slate-700 px-2 py-1 text-xs text-white hover:bg-slate-800"
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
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
            Create New User
          </h2>
          <form onSubmit={handleCreate} className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Username
              </label>
              <input
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.username}
                onChange={e =>
                  setForm({ ...form, username: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Password
              </label>
              <input
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                type="password"
                value={form.password}
                onChange={e =>
                  setForm({ ...form, password: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Role
              </label>
              <select
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.role}
                onChange={e =>
                  setForm({ ...form, role: e.target.value })
                }
              >
                <option value="admin">Admin</option>
                <option value="cashier">Cashier</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Create User
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

