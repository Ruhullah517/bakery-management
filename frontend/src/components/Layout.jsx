import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

export default function Layout({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');

  function handleLogout() {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user');
    navigate('/login', { replace: true });
  }

  const isAdmin = user && user.role === 'admin';

  const linkBase =
    'block rounded-md px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

  return (
    <div className="min-h-screen bg-slate-100">
      <aside className="fixed left-0 top-0 z-10 w-60 h-screen overflow-hidden bg-slate-900 text-slate-100 flex flex-col p-4">
        <div className="mb-6">
          <div className="font-bold text-lg">Grocery Store</div>
          {user && (
            <div className="mt-1 text-xs flex flex-col gap-0.5">
              <span>{user.username}</span>
              <span className="inline-flex items-center rounded-full bg-slate-700 px-2 py-0.5 text-[10px] uppercase">
                {user.role}
              </span>
            </div>
          )}
        </div>
        <nav className="flex-1 space-y-1 text-sm">
          <Link
            to="/"
            className={
              location.pathname === '/'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Dashboard
          </Link>
          <Link
            to="/pos"
            className={
              location.pathname === '/pos'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            POS (Billing)
          </Link>
          <Link
            to="/products"
            className={
              location.pathname === '/products'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Products
          </Link>
          <Link
            to="/purchases"
            className={
              location.pathname === '/purchases'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Purchases / Stock In
          </Link>
          <Link
            to="/suppliers"
            className={
              location.pathname === '/suppliers' || location.pathname.startsWith('/suppliers/')
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Suppliers
          </Link>
          <Link
            to="/categories"
            className={
              location.pathname === '/categories'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Categories
          </Link>
          <Link
            to="/customers"
            className={
              location.pathname === '/customers' || location.pathname.startsWith('/customers/')
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Customers
          </Link>
          <Link
            to="/sales"
            className={
              location.pathname === '/sales'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Sales
          </Link>
          <Link
            to="/reports"
            className={
              location.pathname === '/reports'
                ? `${linkBase} bg-blue-600`
                : linkBase
            }
          >
            Reports
          </Link>
          {isAdmin && (
            <Link
              to="/users"
              className={
                location.pathname === '/users'
                  ? `${linkBase} bg-blue-600`
                  : linkBase
              }
            >
              Users
            </Link>
          )}
        </nav>
        <button
          onClick={handleLogout}
          className="mt-4 rounded-md bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700"
        >
          Logout
        </button>
      </aside>
      <main className="ml-60 p-6 min-h-screen">{children}</main>
    </div>
  );
}

