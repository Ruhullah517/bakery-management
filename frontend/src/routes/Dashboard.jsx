import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

function getAuthHeaders() {
  const token = localStorage.getItem('auth_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const API = 'http://localhost:3001/api';

function formatMoney(n) {
  return Number(n).toFixed(2);
}

const quickLinks = [
  { to: '/pos', label: 'POS / New Sale', desc: 'Start billing', accent: 'bg-emerald-500' },
  { to: '/sales', label: 'Sales', desc: 'View sales history', accent: 'bg-blue-500' },
  { to: '/products', label: 'Products', desc: 'Manage stock', accent: 'bg-violet-500' },
  { to: '/purchases', label: 'Purchases', desc: 'Stock in', accent: 'bg-amber-500' },
  { to: '/customers', label: 'Customers', desc: 'Balances & payments', accent: 'bg-rose-500' },
  { to: '/suppliers', label: 'Suppliers', desc: 'Supplier ledger', accent: 'bg-teal-500' }
];

export default function Dashboard() {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`${API}/dashboard`, { headers: getAuthHeaders() });
        if (!res.ok) throw new Error('Failed to load dashboard');
        const json = await res.json();
        setData(json);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center">
        <div className="animate-pulse flex flex-col items-center gap-3">
          <div className="h-8 w-48 bg-slate-200 rounded" />
          <div className="h-4 w-32 bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <header className="border-b border-slate-200 pb-3">
          <h1 className="text-xl font-semibold text-slate-900">Dashboard</h1>
        </header>
        <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">
          {error}
        </div>
      </div>
    );
  }

  const {
    today_sales = 0,
    today_sales_count = 0,
    monthly_sales = 0,
    monthly_sales_count = 0,
    monthly_cash_received = 0,
    pending_balance = 0,
    supplier_due = 0,
    low_stock_products = [],
    low_stock_count = 0,
    near_min_stock_products = [],
    near_min_stock_count = 0,
    product_count = 0
  } = data || {};

  const hasStockAlerts = low_stock_count > 0 || near_min_stock_count > 0;

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {greeting}{user?.username ? `, ${user.username}` : ''}
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">Here’s what’s happening in your store today.</p>
        </div>
        {user && (
          <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2">
            <span className="text-sm font-medium text-slate-700">{user.username}</span>
            <span className="inline-flex items-center rounded-full bg-slate-600 px-2 py-0.5 text-[10px] font-medium uppercase text-white">
              {user.role}
            </span>
          </div>
        )}
      </header>

      {hasStockAlerts && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-red-700 font-semibold">Stock alert</span>
            {low_stock_count > 0 && (
              <span className="rounded-full bg-red-200 px-2 py-0.5 text-xs font-medium text-red-900">
                {low_stock_count} at or below min
              </span>
            )}
            {near_min_stock_count > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                {near_min_stock_count} getting low
              </span>
            )}
          </div>
          <Link
            to="/products"
            className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
          >
            View products →
          </Link>
        </div>
      )}

      <section>
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">Overview</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 p-4 text-white shadow-lg shadow-emerald-500/20">
            <p className="text-emerald-100 text-xs font-medium uppercase tracking-wide">Today’s sales</p>
            <p className="mt-1 text-2xl font-bold">{formatMoney(today_sales)}</p>
            <p className="mt-0.5 text-emerald-100 text-xs">{today_sales_count} transaction{today_sales_count !== 1 ? 's' : ''}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 p-4 text-white shadow-lg shadow-blue-500/20">
            <p className="text-blue-100 text-xs font-medium uppercase tracking-wide">This month</p>
            <p className="mt-1 text-2xl font-bold">{formatMoney(monthly_sales)}</p>
            <p className="mt-0.5 text-blue-100 text-xs">{monthly_sales_count} sale{monthly_sales_count !== 1 ? 's' : ''}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-teal-500 to-teal-600 p-4 text-white shadow-lg shadow-teal-500/20">
            <p className="text-teal-100 text-xs font-medium uppercase tracking-wide">Cash in hand (this month)</p>
            <p className="mt-1 text-2xl font-bold">{formatMoney(monthly_cash_received)}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 p-4 text-white shadow-lg shadow-amber-500/20">
            <p className="text-amber-100 text-xs font-medium uppercase tracking-wide">Customer balance due</p>
            <p className="mt-1 text-2xl font-bold">{formatMoney(pending_balance)}</p>
            {Number(pending_balance) > 0 && (
              <Link to="/customers" className="mt-2 inline-block text-xs font-medium text-amber-100 hover:text-white underline">
                View →
              </Link>
            )}
          </div>
          <div className="rounded-xl bg-gradient-to-br from-rose-500 to-rose-600 p-4 text-white shadow-lg shadow-rose-500/20">
            <p className="text-rose-100 text-xs font-medium uppercase tracking-wide">Supplier dues</p>
            <p className="mt-1 text-2xl font-bold">{formatMoney(supplier_due)}</p>
            {Number(supplier_due) > 0 && (
              <Link to="/suppliers" className="mt-2 inline-block text-xs font-medium text-rose-100 hover:text-white underline">
                View →
              </Link>
            )}
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">Quick actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map(({ to, label, desc, accent }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-4 rounded-xl bg-white border border-slate-200 p-4 shadow-sm hover:shadow-md hover:border-slate-300 transition-all duration-200 group"
            >
              <div className={`flex-shrink-0 w-10 h-10 rounded-lg ${accent} flex items-center justify-center text-white font-bold text-sm group-hover:scale-105 transition-transform`}>
                {label.charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">{label}</p>
                <p className="text-xs text-slate-500">{desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {(low_stock_count > 0 || near_min_stock_count > 0 || product_count > 0) && (
        <section>
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">Stock alerts</h2>
          <div className="space-y-4">
            {low_stock_count > 0 && (
              <div className="rounded-xl bg-white border-2 border-red-400 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-red-100 border-b border-red-200 flex items-center justify-between">
                  <span className="font-semibold text-red-900">Critical — at or below minimum ({low_stock_count} product{low_stock_count !== 1 ? 's' : ''})</span>
                  <Link to="/products" className="text-sm font-medium text-red-800 hover:text-red-900 underline">
                    Manage →
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-3 px-4 font-medium">Product</th>
                        <th className="py-3 px-4 text-right font-medium">Current</th>
                        <th className="py-3 px-4 text-right font-medium">Min</th>
                        <th className="py-3 px-4 font-medium">Unit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {low_stock_products.map(p => (
                        <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-red-50/50">
                          <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                          <td className="py-2.5 px-4 text-right text-red-700 font-semibold">{formatMoney(p.current_stock)}</td>
                          <td className="py-2.5 px-4 text-right text-slate-600">{formatMoney(p.min_stock)}</td>
                          <td className="py-2.5 px-4 text-slate-600">{p.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {near_min_stock_count > 0 && (
              <div className="rounded-xl bg-white border border-amber-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-amber-50 border-b border-amber-100 flex items-center justify-between">
                  <span className="font-medium text-amber-800">Getting low — within 5 units of minimum ({near_min_stock_count} product{near_min_stock_count !== 1 ? 's' : ''})</span>
                  <Link to="/products" className="text-sm font-medium text-amber-700 hover:text-amber-900 underline">
                    Manage →
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-3 px-4 font-medium">Product</th>
                        <th className="py-3 px-4 text-right font-medium">Current</th>
                        <th className="py-3 px-4 text-right font-medium">Min</th>
                        <th className="py-3 px-4 font-medium">Unit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {near_min_stock_products.map(p => (
                        <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                          <td className="py-2.5 px-4 text-right text-amber-600">{formatMoney(p.current_stock)}</td>
                          <td className="py-2.5 px-4 text-right text-slate-600">{formatMoney(p.min_stock)}</td>
                          <td className="py-2.5 px-4 text-slate-600">{p.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {low_stock_count === 0 && near_min_stock_count === 0 && (
              <div className="rounded-xl bg-white border border-slate-200 shadow-sm px-4 py-6 text-center">
                <p className="text-slate-600 font-medium">All products are above minimum stock.</p>
                <p className="text-slate-500 text-sm mt-0.5">{product_count} active product{product_count !== 1 ? 's' : ''}</p>
                <Link to="/products" className="mt-2 inline-block text-sm font-medium text-blue-600 hover:underline">
                  View products →
                </Link>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
