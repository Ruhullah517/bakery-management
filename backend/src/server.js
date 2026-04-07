const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cron = require('node-cron');
const {
  runMigrations,
  get,
  all,
  run,
  runInTransaction,
  isDuplicateError
} = require('./db');
const { runBackup } = require('./backup');

const PORT = 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret';

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid token' });
  }
}

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' });
  }
  next();
}

async function ensureDefaultAdmin() {
  const row = await get(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'admin'"
  );
  const count = row ? Number(row.count) : 0;
  if (count === 0) {
    const passwordHash = bcrypt.hashSync('admin123', 10);
    await run(
      'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
      ['admin', passwordHash, 'admin']
    );
    console.log(
      'Created default admin user -> username: admin, password: admin123'
    );
  }
}

async function createApp() {
  await runMigrations();
  await ensureDefaultAdmin();

  const app = express();
  app.use(cors());
  app.use(bodyParser.json());

  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password required' });
    }

    const user = await get(
      'SELECT id, username, password_hash, role, is_active FROM users WHERE username = ?',
      [username]
    );

    if (!user || !user.is_active) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // User management (admin only)

  app.get('/api/users', authMiddleware, adminOnly, async (_req, res) => {
    const rows = await all(
      'SELECT id, username, role, is_active, created_at, updated_at FROM users ORDER BY id'
    );
    res.json(rows);
  });

  app.post('/api/users', authMiddleware, adminOnly, async (req, res) => {
    try {
      const { username, password, role } = req.body || {};
      if (!username || !password || !role) {
        return res
          .status(400)
          .json({ message: 'Username, password and role are required' });
      }
      if (!['admin', 'cashier'].includes(role)) {
        return res.status(400).json({ message: 'Invalid role' });
      }

      const existing = await get('SELECT id FROM users WHERE username = ?', [
        username
      ]);
      if (existing) {
        return res.status(409).json({ message: 'Username already exists' });
      }

      const passwordHash = bcrypt.hashSync(password, 10);
      const info = await run(
        'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
        [username, passwordHash, role]
      );

      const user = await get(
        'SELECT id, username, role, is_active, created_at, updated_at FROM users WHERE id = ?',
        [info.insertId]
      );

      res.status(201).json(user);
    } catch (err) {
      console.error('Error creating user', err);
      if (isDuplicateError(err)) {
        return res.status(409).json({ message: 'Username already exists' });
      }
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.put('/api/users/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { username, role, is_active, password } = req.body || {};

      const user = await get('SELECT * FROM users WHERE id = ?', [id]);
      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      const updates = {
        username: username !== undefined ? username : user.username,
        role: role !== undefined ? role : user.role,
        is_active:
          is_active !== undefined ? (is_active ? 1 : 0) : user.is_active
      };

      if (!['admin', 'cashier'].includes(updates.role)) {
        return res.status(400).json({ message: 'Invalid role' });
      }

      if (updates.username !== user.username) {
        const exists = await get(
          'SELECT id FROM users WHERE username = ? AND id != ?',
          [updates.username, id]
        );
        if (exists) {
          return res.status(409).json({ message: 'Username already exists' });
        }
      }

      let passwordHash = user.password_hash;
      if (password) {
        passwordHash = bcrypt.hashSync(password, 10);
      }

      await run(
        `UPDATE users
         SET username = ?, role = ?, is_active = ?, password_hash = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [updates.username, updates.role, updates.is_active, passwordHash, id]
      );

      const updated = await get(
        'SELECT id, username, role, is_active, created_at, updated_at FROM users WHERE id = ?',
        [id]
      );

      res.json(updated);
    } catch (err) {
      console.error('Error updating user', err);
      if (isDuplicateError(err)) {
        return res.status(409).json({ message: 'Username already exists' });
      }
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // Category management

  app.get('/api/categories', authMiddleware, async (_req, res) => {
    const rows = await all(
      'SELECT id, name, is_active, created_at, updated_at FROM categories ORDER BY name'
    );
    res.json(rows);
  });

  app.post('/api/categories', authMiddleware, adminOnly, async (req, res) => {
    const { name } = req.body || {};
    if (!name) {
      return res.status(400).json({ message: 'Name is required' });
    }

    try {
      const info = await run('INSERT INTO categories (name) VALUES (?)', [
        name.trim()
      ]);

      const category = await get(
        'SELECT id, name, is_active, created_at, updated_at FROM categories WHERE id = ?',
        [info.insertId]
      );

      res.status(201).json(category);
    } catch (err) {
      if (isDuplicateError(err)) {
        return res.status(409).json({ message: 'Category name already exists' });
      }
      console.error('Error creating category', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.put('/api/categories/:id', authMiddleware, adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    const { name, is_active } = req.body || {};

    const cat = await get('SELECT * FROM categories WHERE id = ?', [id]);
    if (!cat) {
      return res.status(404).json({ message: 'Category not found' });
    }

    const updates = {
      name: name !== undefined ? name.trim() : cat.name,
      is_active:
        is_active !== undefined ? (is_active ? 1 : 0) : cat.is_active
    };

    try {
      if (updates.name !== cat.name) {
        const exists = await get(
          'SELECT id FROM categories WHERE name = ? AND id != ?',
          [updates.name, id]
        );
        if (exists) {
          return res
            .status(409)
            .json({ message: 'Category name already exists' });
        }
      }

      await run(
        `UPDATE categories
         SET name = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [updates.name, updates.is_active, id]
      );

      const updated = await get(
        'SELECT id, name, is_active, created_at, updated_at FROM categories WHERE id = ?',
        [id]
      );

      res.json(updated);
    } catch (err) {
      console.error('Error updating category', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.delete(
    '/api/categories/:id',
    authMiddleware,
    adminOnly,
    async (req, res) => {
      const id = Number(req.params.id);

      const cat = await get('SELECT * FROM categories WHERE id = ?', [id]);
      if (!cat) {
        return res.status(404).json({ message: 'Category not found' });
      }

      try {
        const inUse = await get(
          'SELECT COUNT(*) AS count FROM products WHERE category_id = ?',
          [id]
        );
        const count = inUse ? Number(inUse.count) : 0;
        if (count > 0) {
          return res.status(409).json({
            message:
              'Cannot delete category while products are assigned to it. Remove or reassign those products first.'
          });
        }

        await run('DELETE FROM categories WHERE id = ?', [id]);
        res.status(204).end();
      } catch (err) {
        console.error('Error deleting category', err);
        res.status(500).json({ message: 'Internal server error' });
      }
    }
  );

  // Product management

  app.get('/api/products', authMiddleware, async (req, res) => {
    const search = (req.query.search || '').toString().trim();

    let sql = `
      SELECT p.id, p.name, p.barcode, p.purchase_price, p.sale_price,
             p.unit, p.tax_applicable, p.min_stock, p.current_stock, p.is_active,
             p.category_id,
             c.name AS category_name
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
    `;

    const whereClauses = ['p.is_active = 1'];
    const params = [];

    if (search) {
      whereClauses.push('(p.name LIKE ? OR p.barcode LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    if (whereClauses.length) {
      sql += ' WHERE ' + whereClauses.join(' AND ');
    }

    sql += ' ORDER BY p.name';

    const rows = await all(sql, params);
    res.json(rows);
  });

  app.post('/api/products', authMiddleware, adminOnly, async (req, res) => {
    const {
      name,
      category_id,
      barcode,
      purchase_price,
      sale_price,
      unit,
      tax_applicable,
      min_stock,
      current_stock
    } = req.body || {};

    if (!name || !unit) {
      return res
        .status(400)
        .json({ message: 'Name and unit are required' });
    }

    try {
      const minStockVal = Number(min_stock) ?? 0;
      const initialStock = Number(current_stock) ?? 0;

      const info = await run(
        `INSERT INTO products
         (name, category_id, barcode, purchase_price, sale_price, unit, tax_applicable, min_stock, current_stock)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          name.trim(),
          category_id || null,
          barcode || null,
          Number(purchase_price) || 0,
          Number(sale_price) || 0,
          unit,
          tax_applicable ? 1 : 0,
          minStockVal,
          initialStock
        ]
      );

      const product = await get(
        `SELECT p.*, c.name AS category_name
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         WHERE p.id = ?`,
        [info.insertId]
      );

      res.status(201).json(product);
    } catch (err) {
      if (isDuplicateError(err)) {
        return res
          .status(409)
          .json({ message: 'Barcode already exists for another product' });
      }
      console.error('Error creating product', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.put('/api/products/:id', authMiddleware, adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    const {
      name,
      category_id,
      barcode,
      purchase_price,
      sale_price,
      unit,
      tax_applicable,
      min_stock,
      current_stock,
      is_active
    } = req.body || {};

    const prod = await get('SELECT * FROM products WHERE id = ?', [id]);
    if (!prod) {
      return res.status(404).json({ message: 'Product not found' });
    }

    const updates = {
      name: name !== undefined ? name.trim() : prod.name,
      category_id:
        category_id !== undefined ? (category_id || null) : prod.category_id,
      barcode: barcode !== undefined ? barcode || null : prod.barcode,
      purchase_price:
        purchase_price !== undefined
          ? Number(purchase_price) || 0
          : prod.purchase_price,
      sale_price:
        sale_price !== undefined
          ? Number(sale_price) || 0
          : prod.sale_price,
      unit: unit !== undefined ? unit : prod.unit,
      tax_applicable:
        tax_applicable !== undefined
          ? tax_applicable
            ? 1
            : 0
          : prod.tax_applicable,
      min_stock:
        min_stock !== undefined ? Number(min_stock) || 0 : prod.min_stock,
      current_stock:
        current_stock !== undefined ? Number(current_stock) || 0 : prod.current_stock,
      is_active:
        is_active !== undefined ? (is_active ? 1 : 0) : prod.is_active
    };

    try {
      if (updates.barcode && updates.barcode !== prod.barcode) {
        const exists = await get(
          'SELECT id FROM products WHERE barcode = ? AND id != ?',
          [updates.barcode, id]
        );
        if (exists) {
          return res
            .status(409)
            .json({ message: 'Barcode already exists for another product' });
        }
      }

      await run(
        `UPDATE products
         SET name = ?, category_id = ?, barcode = ?, purchase_price = ?,
             sale_price = ?, unit = ?, tax_applicable = ?, min_stock = ?,
             current_stock = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          updates.name,
          updates.category_id,
          updates.barcode,
          updates.purchase_price,
          updates.sale_price,
          updates.unit,
          updates.tax_applicable,
          updates.min_stock,
          updates.current_stock,
          updates.is_active,
          id
        ]
      );

      const updated = await get(
        `SELECT p.*, c.name AS category_name
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         WHERE p.id = ?`,
        [id]
      );

      res.json(updated);
    } catch (err) {
      console.error('Error updating product', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.delete(
    '/api/products/:id',
    authMiddleware,
    adminOnly,
    async (req, res) => {
      const id = Number(req.params.id);

      const prod = await get('SELECT * FROM products WHERE id = ?', [id]);
      if (!prod) {
        return res.status(404).json({ message: 'Product not found' });
      }

      try {
        await run('DELETE FROM products WHERE id = ?', [id]);
        res.status(204).end();
      } catch (err) {
        console.error('Error deleting product', err);
        res.status(500).json({ message: 'Internal server error' });
      }
    }
  );

  // Customers

  app.get('/api/customers', authMiddleware, async (req, res) => {
    const search = (req.query.search || '').toString().trim();
    const outstandingOnly = req.query.outstanding === '1' || req.query.outstanding === 'true';
    let sql = `SELECT c.id, c.name, c.phone, c.cnic, c.address, c.created_at, c.updated_at FROM customers c`;
    const params = [];
    const conditions = [];
    if (search) {
      conditions.push('(c.name LIKE ? OR c.phone LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (outstandingOnly) {
      conditions.push('EXISTS (SELECT 1 FROM sales s WHERE s.customer_id = c.id AND s.paid_amount < s.total_amount)');
    }
    if (conditions.length) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY c.name`;
    const rows = await all(sql, params);
    res.json(rows);
  });

  app.get('/api/customers/:id', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const customer = await get(
      'SELECT id, name, phone, cnic, address, created_at, updated_at FROM customers WHERE id = ?',
      [id]
    );
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    res.json(customer);
  });

  app.post('/api/customers', authMiddleware, async (req, res) => {
    const { name, phone, cnic, address } = req.body || {};
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Customer name is required' });
    }
    try {
      const info = await run(
        'INSERT INTO customers (name, phone, cnic, address) VALUES (?, ?, ?, ?)',
        [
          name.trim(),
          (phone && phone.toString().trim()) || null,
          (cnic && cnic.toString().trim()) || null,
          (address && address.toString().trim()) || null
        ]
      );
      const customer = await get(
        'SELECT id, name, phone, cnic, address, created_at, updated_at FROM customers WHERE id = ?',
        [info.insertId]
      );
      res.status(201).json(customer);
    } catch (err) {
      console.error('Error creating customer', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.put('/api/customers/:id', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const { name, phone, cnic, address } = req.body || {};
    const customer = await get('SELECT * FROM customers WHERE id = ?', [id]);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    const updates = {
      name: name !== undefined ? (name && name.trim()) || customer.name : customer.name,
      phone: phone !== undefined ? (phone && phone.toString().trim()) || null : customer.phone,
      cnic: cnic !== undefined ? (cnic && cnic.toString().trim()) || null : (customer.cnic ?? null),
      address: address !== undefined ? (address && address.toString().trim()) || null : customer.address
    };
    try {
      await run(
        'UPDATE customers SET name = ?, phone = ?, cnic = ?, address = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [updates.name, updates.phone, updates.cnic, updates.address, id]
      );
      const updated = await get(
        'SELECT id, name, phone, cnic, address, created_at, updated_at FROM customers WHERE id = ?',
        [id]
      );
      res.json(updated);
    } catch (err) {
      console.error('Error updating customer', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // Suppliers

  app.get('/api/suppliers', authMiddleware, async (req, res) => {
    const search = (req.query.search || '').toString().trim();
    let sql = `SELECT id, name, phone, address, created_at, updated_at FROM suppliers`;
    const params = [];
    if (search) {
      sql += ` WHERE name LIKE ? OR phone LIKE ?`;
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ` ORDER BY name`;
    const rows = await all(sql, params);
    res.json(rows);
  });

  app.get('/api/suppliers/:id', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const supplier = await get(
      'SELECT id, name, phone, address, created_at, updated_at FROM suppliers WHERE id = ?',
      [id]
    );
    if (!supplier) {
      return res.status(404).json({ message: 'Supplier not found' });
    }
    res.json(supplier);
  });

  app.get('/api/suppliers/:id/purchases', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const supplier = await get('SELECT id FROM suppliers WHERE id = ?', [id]);
    if (!supplier) {
      return res.status(404).json({ message: 'Supplier not found' });
    }
    const rows = await all(
      `SELECT p.id,
              p.supplier_id,
              p.supplier_name,
              COALESCE(s.name, p.supplier_name) AS supplier_display_name,
              p.total_amount,
              p.paid_amount,
              (p.total_amount - p.paid_amount) AS due_amount,
              p.payment_status,
              p.purchase_date,
              p.created_at,
              u.username AS created_by_name
       FROM purchases p
       LEFT JOIN users u ON p.created_by = u.id
       LEFT JOIN suppliers s ON p.supplier_id = s.id
       WHERE p.supplier_id = ?
       ORDER BY p.purchase_date DESC, p.id DESC`,
      [id]
    );
    res.json(rows);
  });

  app.get('/api/purchases/:id/payments', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const purchase = await get('SELECT id FROM purchases WHERE id = ?', [id]);
    if (!purchase) {
      return res.status(404).json({ message: 'Purchase not found' });
    }
    const rows = await all(
      `SELECT id, purchase_id, payment_date, method, amount, note, created_at
       FROM purchase_payments
       WHERE purchase_id = ?
       ORDER BY payment_date DESC, id DESC`,
      [id]
    );
    res.json(rows);
  });

  app.post('/api/purchases/:id/payments', authMiddleware, adminOnly, async (req, res) => {
    const purchaseId = Number(req.params.id);
    const { amount, payment_date, method, note } = req.body || {};
    const amt = Number(amount) || 0;
    if (amt <= 0) {
      return res.status(400).json({ message: 'Amount must be greater than 0' });
    }
    const purchase = await get(
      'SELECT id, total_amount, paid_amount FROM purchases WHERE id = ?',
      [purchaseId]
    );
    if (!purchase) {
      return res.status(404).json({ message: 'Purchase not found' });
    }
    const due = Math.max(0, Number(purchase.total_amount) - Number(purchase.paid_amount));
    if (amt > due + 0.001) {
      return res.status(400).json({ message: 'Payment amount cannot exceed balance due' });
    }
    const payDate = payment_date || new Date().toISOString().slice(0, 10);
    try {
      await runInTransaction(async tx => {
        await tx.run(
          `INSERT INTO purchase_payments (purchase_id, payment_date, method, amount, note)
           VALUES (?, ?, ?, ?, ?)`,
          [purchaseId, payDate, (method && method.toString().trim()) || 'cash', amt, note && note.toString().trim() || null]
        );
        const newPaid = Number(purchase.paid_amount) + amt;
        const total = Number(purchase.total_amount);
        let status = 'unpaid';
        if (newPaid <= 0) status = 'unpaid';
        else if (Math.abs(newPaid - total) < 0.0001) status = 'paid';
        else status = 'partial';
        await tx.run(
          'UPDATE purchases SET paid_amount = ?, payment_status = ? WHERE id = ?',
          [newPaid, status, purchaseId]
        );
      });
      const payments = await all(
        'SELECT id, purchase_id, payment_date, method, amount, note, created_at FROM purchase_payments WHERE purchase_id = ? ORDER BY id DESC',
        [purchaseId]
      );
      const updated = await get(
        'SELECT id, total_amount, paid_amount, payment_status FROM purchases WHERE id = ?',
        [purchaseId]
      );
      res.status(201).json({ purchase: updated, payments });
    } catch (err) {
      console.error('Error adding purchase payment', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.post('/api/suppliers', authMiddleware, adminOnly, async (req, res) => {
    const { name, phone, address } = req.body || {};
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Supplier name is required' });
    }
    try {
      const info = await run(
        'INSERT INTO suppliers (name, phone, address) VALUES (?, ?, ?)',
        [
          name.trim(),
          (phone && phone.toString().trim()) || null,
          (address && address.toString().trim()) || null
        ]
      );
      const supplier = await get(
        'SELECT id, name, phone, address, created_at, updated_at FROM suppliers WHERE id = ?',
        [info.insertId]
      );
      res.status(201).json(supplier);
    } catch (err) {
      console.error('Error creating supplier', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.put('/api/suppliers/:id', authMiddleware, adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    const { name, phone, address } = req.body || {};
    const supplier = await get('SELECT * FROM suppliers WHERE id = ?', [id]);
    if (!supplier) {
      return res.status(404).json({ message: 'Supplier not found' });
    }
    const updates = {
      name: name !== undefined ? (name && name.trim()) || supplier.name : supplier.name,
      phone: phone !== undefined ? (phone && phone.toString().trim()) || null : supplier.phone,
      address: address !== undefined ? (address && address.toString().trim()) || null : supplier.address
    };
    try {
      await run(
        'UPDATE suppliers SET name = ?, phone = ?, address = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [updates.name, updates.phone, updates.address, id]
      );
      const updated = await get(
        'SELECT id, name, phone, address, created_at, updated_at FROM suppliers WHERE id = ?',
        [id]
      );
      res.json(updated);
    } catch (err) {
      console.error('Error updating supplier', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // Dashboard

  app.get('/api/dashboard', authMiddleware, async (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const y = new Date().getFullYear();
    const m = new Date().getMonth() + 1;

    const todayRow = await get(
      "SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS cnt FROM sales WHERE date(sale_date) = date(?)",
      [today]
    );
    const monthRow = await get(
      "SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS cnt FROM sales WHERE strftime('%Y', sale_date) = ? AND cast(strftime('%m', sale_date) as integer) = ?",
      [String(y), m]
    );
    const monthlyCashRow = await get(
      "SELECT COALESCE(SUM(paid_amount), 0) AS total FROM sales WHERE strftime('%Y', sale_date) = ? AND cast(strftime('%m', sale_date) as integer) = ?",
      [String(y), m]
    );
    const pendingRow = await get(
      'SELECT COALESCE(SUM(total_amount - paid_amount), 0) AS total FROM sales WHERE paid_amount < total_amount'
    );
    const supplierDueRow = await get(
      `SELECT COALESCE(SUM(
         MAX(0, ROUND(p.total_amount - (SELECT COALESCE(SUM(pp.amount), 0) FROM purchase_payments pp WHERE pp.purchase_id = p.id), 2))
       ), 0) AS total
       FROM purchases p`
    );
    const lowStock = await all(
      `SELECT id, name, current_stock, min_stock, unit FROM products
       WHERE is_active = 1 AND (current_stock <= min_stock OR current_stock <= 0)
       ORDER BY current_stock ASC
       LIMIT 20`
    );
    const nearMinStock = await all(
      `SELECT id, name, current_stock, min_stock, unit FROM products
       WHERE is_active = 1
         AND min_stock > 0
         AND current_stock > min_stock
         AND current_stock <= min_stock + 5
       ORDER BY current_stock ASC
       LIMIT 20`
    );
    const lowStockCount = lowStock.length;
    const nearMinStockCount = nearMinStock.length;
    const [productCountRow] = await all('SELECT COUNT(*) AS cnt FROM products WHERE is_active = 1');
    const productCount = Number(productCountRow?.cnt || 0);

    res.json({
      today_sales: Number(todayRow?.total || 0),
      today_sales_count: Number(todayRow?.cnt || 0),
      monthly_sales: Number(monthRow?.total || 0),
      monthly_sales_count: Number(monthRow?.cnt || 0),
      monthly_cash_received: Number(monthlyCashRow?.total || 0),
      pending_balance: Number(pendingRow?.total || 0),
      supplier_due: Number(supplierDueRow?.total || 0),
      low_stock_products: lowStock,
      low_stock_count: lowStockCount,
      near_min_stock_products: nearMinStock,
      near_min_stock_count: nearMinStockCount,
      product_count: productCount
    });
  });

  // Reports (summary)
  // Profit approximation:
  // - total investment = sum of purchases.total_amount
  // - total sales = sum of sales.total_amount
  // - profit = sales - investment
  // Note: This is a simple gross margin approximation using totals, not per-item historical COGS.
  app.get('/api/reports/summary', authMiddleware, async (req, res) => {
    const monthRaw = req.query.month;
    const yearRaw = req.query.year;

    const month = monthRaw != null && monthRaw !== '' ? parseInt(monthRaw, 10) : null;
    const year = yearRaw != null && yearRaw !== '' ? parseInt(yearRaw, 10) : null;

    let salesSql = `SELECT COALESCE(SUM(total_amount), 0) AS total_sales FROM sales WHERE 1=1`;
    let purchasesSql = `SELECT COALESCE(SUM(total_amount), 0) AS total_investment FROM purchases WHERE 1=1`;
    const paramsSales = [];
    const paramsPurchases = [];

    if (month != null && month >= 1 && month <= 12) {
      salesSql += ` AND cast(strftime('%m', sale_date) as integer) = ?`;
      purchasesSql += ` AND cast(strftime('%m', purchase_date) as integer) = ?`;
      paramsSales.push(month);
      paramsPurchases.push(month);
    }

    if (year != null && !Number.isNaN(year)) {
      salesSql += ` AND strftime('%Y', sale_date) = ?`;
      purchasesSql += ` AND strftime('%Y', purchase_date) = ?`;
      paramsSales.push(String(year));
      paramsPurchases.push(String(year));
    }

    try {
      const [salesRow, purchasesRow] = await Promise.all([
        get(salesSql, paramsSales),
        get(purchasesSql, paramsPurchases)
      ]);

      const totalSales = Number(salesRow?.total_sales || 0);
      const totalInvestment = Number(purchasesRow?.total_investment || 0);
      const profit = totalSales - totalInvestment;
      const profitMarginPercent =
        totalSales > 0 ? (profit / totalSales) * 100 : null;

      res.json({
        month: month != null ? month : null,
        year: year != null ? year : null,
        total_investment: totalInvestment,
        total_sales: totalSales,
        profit,
        profit_margin_percent: profitMarginPercent
      });
    } catch (err) {
      console.error('Error building report summary', err);
      res.status(500).json({ message: 'Failed to build report summary' });
    }
  });

  // Sales (POS)

  app.get('/api/sales', authMiddleware, async (req, res) => {
    const month = req.query.month != null ? parseInt(req.query.month, 10) : null;
    const year = req.query.year != null ? parseInt(req.query.year, 10) : null;
    const outstanding = req.query.outstanding === '1' || req.query.outstanding === 'true';
    const customerSearch = (req.query.customer_search || req.query.search || '').toString().trim();
    const customerId = req.query.customer_id != null ? parseInt(req.query.customer_id, 10) : null;

    let sql = `SELECT s.id, s.invoice_number, s.sale_date, s.subtotal, s.discount_amount,
              s.tax_amount, s.total_amount, s.paid_amount, s.payment_method, s.customer_id, s.created_at,
              (s.total_amount - s.paid_amount) AS balance_due,
              u.username AS created_by_name,
              c.name AS customer_name,
              c.phone AS customer_phone,
              c.cnic AS customer_cnic
       FROM sales s
       LEFT JOIN users u ON s.created_by = u.id
       LEFT JOIN customers c ON s.customer_id = c.id
       WHERE 1=1`;
    const params = [];

    if (month >= 1 && month <= 12) {
      sql += " AND cast(strftime('%m', s.sale_date) as integer) = ?";
      params.push(month);
    }
    if (year) {
      sql += " AND strftime('%Y', s.sale_date) = ?";
      params.push(year);
    }
    if (outstanding) {
      sql += ' AND s.paid_amount < s.total_amount';
    }
    if (customerId) {
      sql += ' AND s.customer_id = ?';
      params.push(customerId);
    }
    if (customerSearch) {
      sql += ' AND (c.name LIKE ? OR c.phone LIKE ? OR c.cnic LIKE ?)';
      const term = `%${customerSearch}%`;
      params.push(term, term, term);
    }

    sql += ' ORDER BY s.created_at DESC LIMIT 500';
    const rows = await all(sql, params);
    res.json(rows);
  });

  app.get('/api/sales/:id', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);
    const sale = await get(
      `SELECT s.*, u.username AS created_by_name, c.name AS customer_name, c.phone AS customer_phone
       FROM sales s
       LEFT JOIN users u ON s.created_by = u.id
       LEFT JOIN customers c ON s.customer_id = c.id
       WHERE s.id = ?`,
      [id]
    );
    if (!sale) {
      return res.status(404).json({ message: 'Sale not found' });
    }
    const items = await all(
      `SELECT si.id, si.product_id, p.name AS product_name, si.quantity,
              si.unit_price, si.discount, si.line_total
       FROM sale_items si
       JOIN products p ON si.product_id = p.id
       WHERE si.sale_id = ?
       ORDER BY si.id`,
      [id]
    );
    const payments = await all(
      `SELECT id, amount, payment_date, method, note, created_at
       FROM sale_payments WHERE sale_id = ? ORDER BY payment_date, id`,
      [id]
    );
    const balanceDue = Number(sale.total_amount) - Number(sale.paid_amount);
    res.json({ ...sale, items, payments, balance_due: balanceDue });
  });

  app.post('/api/sales/:id/payments', authMiddleware, async (req, res) => {
    const saleId = Number(req.params.id);
    const { amount, payment_date, method, note } = req.body || {};
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      return res.status(400).json({ message: 'Amount must be greater than 0' });
    }
    const sale = await get('SELECT id, total_amount, paid_amount FROM sales WHERE id = ?', [saleId]);
    if (!sale) {
      return res.status(404).json({ message: 'Sale not found' });
    }
    const paid = Number(sale.paid_amount);
    const total = Number(sale.total_amount);
    const balanceDue = total - paid;
    if (amt > balanceDue) {
      return res.status(400).json({ message: `Amount cannot exceed balance due (${balanceDue.toFixed(2)})` });
    }
    const payDate = payment_date || new Date().toISOString().slice(0, 10);
    const payMethod = (method && method.toString().trim()) || 'cash';
    try {
      await run(
        'INSERT INTO sale_payments (sale_id, amount, payment_date, method, note) VALUES (?, ?, ?, ?, ?)',
        [saleId, amt, payDate, payMethod, (note && note.toString().trim()) || null]
      );
      await run(
        'UPDATE sales SET paid_amount = paid_amount + ? WHERE id = ?',
        [amt, saleId]
      );
      const updated = await get(
        'SELECT id, total_amount, paid_amount FROM sales WHERE id = ?',
        [saleId]
      );
      res.status(201).json({
        paid_amount: Number(updated.paid_amount),
        balance_due: Number(updated.total_amount) - Number(updated.paid_amount)
      });
    } catch (err) {
      console.error('Error adding sale payment', err);
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  app.post('/api/sales', authMiddleware, async (req, res) => {
    const { items, discount_amount, tax_amount, payment_method, customer_id, paid_amount } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required' });
    }
    if (!['cash', 'card', 'credit', 'partial'].includes(payment_method)) {
      return res.status(400).json({
        message: 'Payment method must be cash, card, credit, or partial'
      });
    }

    const requiresCustomer = payment_method === 'credit' || payment_method === 'partial';
    if (requiresCustomer) {
      const cid = customer_id != null ? Number(customer_id) : null;
      if (!cid) {
        return res.status(400).json({
          message: 'Customer is required for credit or partial payment. Select or add a customer.'
        });
      }
      const customer = await get('SELECT id FROM customers WHERE id = ?', [cid]);
      if (!customer) {
        return res.status(400).json({ message: 'Customer not found' });
      }
    }

    const discountAmt = Number(discount_amount) || 0;
    const taxAmt = Number(tax_amount) || 0;

    try {
      const result = await runInTransaction(async tx => {
        let subtotal = 0;
        const validItems = [];
        for (const item of items) {
          const productId = Number(item.product_id);
          const qty = Number(item.quantity) || 0;
          const unitPrice = Number(item.unit_price) || 0;
          const itemDiscount = Number(item.discount) || 0;
          if (!productId || qty <= 0) continue;
          const lineTotal = Math.max(0, qty * unitPrice - itemDiscount);
          subtotal += lineTotal;
          validItems.push({
            product_id: productId,
            quantity: qty,
            unit_price: unitPrice,
            discount: itemDiscount,
            line_total: lineTotal
          });
        }
        if (validItems.length === 0) {
          throw new Error('No valid items in cart');
        }

        const totalAmount = Math.max(
          0,
          subtotal - discountAmt + taxAmt
        );
        let paidAmt = 0;
        const cid = requiresCustomer ? Number(customer_id) : null;
        if (payment_method === 'cash' || payment_method === 'card') {
          paidAmt = totalAmount;
        } else if (payment_method === 'credit') {
          paidAmt = 0;
        } else {
          paidAmt = Math.min(totalAmount, Math.max(0, Number(paid_amount) || 0));
        }

        const saleDate = new Date().toISOString().slice(0, 10);

        const insertSale = await tx.run(
          `INSERT INTO sales (invoice_number, sale_date, subtotal, discount_amount, tax_amount, total_amount, paid_amount, payment_method, customer_id, created_by)
           VALUES ('PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            saleDate,
            subtotal,
            discountAmt,
            taxAmt,
            totalAmount,
            paidAmt,
            payment_method,
            cid,
            req.user.id
          ]
        );
        const saleId = insertSale.insertId;
        const invoiceNumber = `INV-${String(saleId).padStart(8, '0')}`;
        await tx.run(
          'UPDATE sales SET invoice_number = ? WHERE id = ?',
          [invoiceNumber, saleId]
        );

        for (const it of validItems) {
          await tx.run(
            `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, discount, line_total)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [saleId, it.product_id, it.quantity, it.unit_price, it.discount, it.line_total]
          );
          const prod = await tx.get('SELECT current_stock FROM products WHERE id = ?', [
            it.product_id
          ]);
          if (prod && Number(prod.current_stock) >= it.quantity) {
            await tx.run(
              'UPDATE products SET current_stock = current_stock - ? WHERE id = ?',
              [it.quantity, it.product_id]
            );
            await tx.run(
              `INSERT INTO stock_movements (product_id, type, quantity, unit_cost, ref_type, ref_id)
               VALUES (?, 'sale', ?, ?, 'sale', ?)`,
              [it.product_id, -it.quantity, it.unit_price, saleId]
            );
          } else {
            throw new Error(
              `Insufficient stock for product id ${it.product_id} (available: ${prod?.current_stock ?? 0})`
            );
          }
        }

        if (paidAmt > 0) {
          await tx.run(
            `INSERT INTO sale_payments (sale_id, amount, payment_date, method, note) VALUES (?, ?, ?, ?, NULL)`,
            [saleId, paidAmt, saleDate, payment_method]
          );
        }

        return {
          id: saleId,
          invoice_number: invoiceNumber,
          sale_date: saleDate,
          total_amount: totalAmount,
          paid_amount: paidAmt,
          payment_method: payment_method,
          customer_id: cid
        };
      });

      res.status(201).json(result);
    } catch (err) {
      console.error('Error creating sale', err);
      res.status(400).json({ message: err.message || 'Failed to create sale' });
    }
  });

  // Sales returns (customer returns)
  // Corrects the original sale totals + stock by reducing sale_items quantities and updating sales totals.
  app.post('/api/sales/:id/returns', authMiddleware, adminOnly, async (req, res) => {
    const saleId = Number(req.params.id);
    const { items, note } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Return items are required' });
    }

    const sale = await get(
      'SELECT id, invoice_number, total_amount, paid_amount, payment_method, discount_amount, tax_amount FROM sales WHERE id = ?',
      [saleId]
    );
    if (!sale) return res.status(404).json({ message: 'Sale not found' });

    const saleItems = await all(
      `SELECT si.id,
              si.product_id,
              si.quantity,
              si.unit_price,
              si.discount,
              si.line_total
       FROM sale_items si
       WHERE si.sale_id = ?
       ORDER BY si.id`,
      [saleId]
    );

    if (!saleItems.length) {
      return res.status(400).json({ message: 'Sale has no items' });
    }

    const saleItemMap = new Map(saleItems.map(si => [Number(si.id), si]));
    const originalSubtotal = saleItems.reduce((sum, si) => sum + (Number(si.line_total) || 0), 0);

    let removedSubtotal = 0;
    const computed = [];

    for (const it of items) {
      const saleItemId = Number(it.sale_item_id);
      const returnQty = Number(it.quantity);

      if (!saleItemId || !Number.isFinite(returnQty) || returnQty <= 0) {
        return res.status(400).json({ message: 'Each return item must include sale_item_id and a valid quantity' });
      }

      const saleItem = saleItemMap.get(saleItemId);
      if (!saleItem) return res.status(400).json({ message: `Sale item not found: ${saleItemId}` });

      const maxQty = Number(saleItem.quantity) || 0;
      if (returnQty > maxQty) {
        return res.status(400).json({ message: `Return quantity exceeds sold quantity for item ${saleItemId}` });
      }

      const remainingQty = maxQty - returnQty;
      const unitPrice = Number(saleItem.unit_price) || 0;
      const originalDiscount = Number(saleItem.discount) || 0;
      const remainingDiscount = maxQty > 0 ? originalDiscount * (remainingQty / maxQty) : 0;
      const remainingLineTotal = Math.max(0, remainingQty * unitPrice - remainingDiscount);
      const removedLineTotal = (Number(saleItem.line_total) || 0) - remainingLineTotal;

      removedSubtotal += removedLineTotal;

      computed.push({
        sale_item_id: saleItemId,
        product_id: Number(saleItem.product_id),
        returnQty,
        remainingQty,
        remainingDiscount,
        remainingLineTotal,
        unitPrice
      });
    }

    const ratioRemoved = originalSubtotal > 0 ? removedSubtotal / originalSubtotal : 0;
    const newSubtotal = Math.max(0, originalSubtotal - removedSubtotal);

    const origDiscountAmount = Number(sale.discount_amount) || 0;
    const origTaxAmount = Number(sale.tax_amount) || 0;
    const newDiscountAmount = Math.max(0, origDiscountAmount - origDiscountAmount * ratioRemoved);
    const newTaxAmount = Math.max(0, origTaxAmount - origTaxAmount * ratioRemoved);
    const newTotalAmount = Math.max(0, newSubtotal - newDiscountAmount + newTaxAmount);
    const refundTotal = Math.max(0, (Number(sale.total_amount) || 0) - newTotalAmount);

    const paymentMethod = (sale.payment_method || '').toString().trim();
    let newPaidAmount = Number(sale.paid_amount) || 0;
    if (paymentMethod === 'cash' || paymentMethod === 'card') {
      newPaidAmount = Math.max(0, newPaidAmount - refundTotal);
    }
    if (newPaidAmount > newTotalAmount) newPaidAmount = newTotalAmount;

    const payDate = new Date().toISOString().slice(0, 10);
    const adminNote = (note && String(note).trim()) || `Return from sale ${saleId}`;

    try {
      const updated = await runInTransaction(async tx => {
        // Update items + stock
        for (const c of computed) {
          if (c.remainingQty <= 0.0000001) {
            await tx.run('DELETE FROM sale_items WHERE id = ?', [c.sale_item_id]);
          } else {
            await tx.run(
              'UPDATE sale_items SET quantity = ?, discount = ?, line_total = ? WHERE id = ?',
              [c.remainingQty, c.remainingDiscount, c.remainingLineTotal, c.sale_item_id]
            );
          }

          await tx.run(
            'UPDATE products SET current_stock = current_stock + ? WHERE id = ?',
            [c.returnQty, c.product_id]
          );
          await tx.run(
            `INSERT INTO stock_movements
             (product_id, type, quantity, unit_cost, ref_type, ref_id)
             VALUES (?, 'sale_return', ?, ?, 'sale_return', ?)`,
            [c.product_id, c.returnQty, c.unitPrice, saleId]
          );
        }

        await tx.run(
          'UPDATE sales SET subtotal = ?, discount_amount = ?, tax_amount = ?, total_amount = ?, paid_amount = ? WHERE id = ?',
          [newSubtotal, newDiscountAmount, newTaxAmount, newTotalAmount, newPaidAmount, saleId]
        );

        if ((paymentMethod === 'cash' || paymentMethod === 'card') && refundTotal > 0) {
          await tx.run(
            'INSERT INTO sale_payments (sale_id, amount, payment_date, method, note) VALUES (?, ?, ?, ?, ?)',
            [saleId, -refundTotal, payDate, paymentMethod, adminNote]
          );
        }

        return {
          id: saleId,
          total_amount: newTotalAmount,
          paid_amount: newPaidAmount,
          balance_due: Math.max(0, newTotalAmount - newPaidAmount)
        };
      });

      res.json({ ...updated, refund_total: refundTotal });
    } catch (err) {
      console.error('Error processing sale return', err);
      res.status(400).json({ message: err.message || 'Failed to process return' });
    }
  });

  // Purchases (stock in)

  app.get('/api/purchases', authMiddleware, async (_req, res) => {
    const rows = await all(
      `SELECT p.id,
              p.supplier_id,
              p.supplier_name,
              COALESCE(s.name, p.supplier_name) AS supplier_display_name,
              p.total_amount,
              p.paid_amount,
              (p.total_amount - p.paid_amount) AS due_amount,
              p.payment_status,
              p.purchase_date,
              p.created_at,
              u.username AS created_by_name
       FROM purchases p
       LEFT JOIN users u ON p.created_by = u.id
       LEFT JOIN suppliers s ON p.supplier_id = s.id
       ORDER BY p.purchase_date DESC, p.id DESC
       LIMIT 100`
    );
    res.json(rows);
  });

  app.get('/api/purchases/:id/items', authMiddleware, async (req, res) => {
    const id = Number(req.params.id);

    const purchase = await get('SELECT id FROM purchases WHERE id = ?', [id]);
    if (!purchase) {
      return res.status(404).json({ message: 'Purchase not found' });
    }

    const items = await all(
      `SELECT pi.id,
              pi.product_id,
              p.name AS product_name,
              pi.quantity,
              pi.unit_cost,
              pi.sale_price,
              pi.line_total
       FROM purchase_items pi
       JOIN products p ON pi.product_id = p.id
       WHERE pi.purchase_id = ?
       ORDER BY pi.id`,
      [id]
    );

    res.json(items);
  });

  app.post('/api/purchases', authMiddleware, adminOnly, async (req, res) => {
    const { supplier_id, supplier_name, purchase_date, items, payments } = req.body || {};

    if (!purchase_date || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: 'Purchase date and at least one item are required'
      });
    }
    const hasSupplierId = supplier_id != null && supplier_id !== '' && Number(supplier_id) > 0;
    const hasSupplierName = supplier_name && String(supplier_name).trim().length > 0;
    if (!hasSupplierId && !hasSupplierName) {
      return res.status(400).json({
        message: 'Supplier is required. Select a supplier or enter name under "Other".'
      });
    }

    try {
      const result = await runInTransaction(async tx => {
        let total = 0;
        for (const item of items) {
          const qty = Number(item.quantity) || 0;
          const cost = Number(item.unit_cost) || 0;
          if (!item.product_id || qty <= 0 || cost < 0) {
            throw new Error('Invalid purchase item');
          }
          total += qty * cost;
        }
        const validItems = items.map(item => ({
          ...item,
          sale_price: Number(item.sale_price) || 0
        }));

        const paymentRows = Array.isArray(payments)
          ? payments
              .map(p => ({
                method: p.method,
                amount: Number(p.amount) || 0,
                payment_date: p.payment_date || purchase_date,
                note: p.note || null
              }))
              .filter(p => p.method && p.amount > 0)
          : [];

        const paidAmount = paymentRows.reduce((sum, p) => sum + p.amount, 0);

        let status = 'unpaid';
        if (paidAmount <= 0) status = 'unpaid';
        else if (Math.abs(paidAmount - total) < 0.0001) status = 'paid';
        else status = 'partial';

        const sid = supplier_id != null ? Number(supplier_id) : null;
        const info = await tx.run(
          `INSERT INTO purchases (supplier_id, supplier_name, total_amount, purchase_date, created_by, paid_amount, payment_status)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            sid,
            supplier_name || null,
            total,
            purchase_date,
            req.user.id,
            paidAmount,
            status
          ]
        );

        const purchaseId = info.insertId;

        for (const item of validItems) {
          const qty = Number(item.quantity) || 0;
          const cost = Number(item.unit_cost) || 0;
          const salePrice = Number(item.sale_price) || 0;
          const lineTotal = qty * cost;

          await tx.run(
            `INSERT INTO purchase_items
             (purchase_id, product_id, quantity, unit_cost, sale_price, line_total)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [purchaseId, item.product_id, qty, cost, salePrice, lineTotal]
          );

          await tx.run(
            `INSERT INTO stock_movements
             (product_id, type, quantity, unit_cost, ref_type, ref_id)
             VALUES (?, 'purchase', ?, ?, 'purchase', ?)`,
            [item.product_id, qty, cost, purchaseId]
          );

          await tx.run(
            'UPDATE products SET current_stock = current_stock + ? WHERE id = ?',
            [qty, item.product_id]
          );

          await tx.run(
            'UPDATE products SET purchase_price = ?, sale_price = ? WHERE id = ?',
            [cost, salePrice, item.product_id]
          );
        }

        for (const pay of paymentRows) {
          await tx.run(
            `INSERT INTO purchase_payments
             (purchase_id, payment_date, method, amount, note)
             VALUES (?, ?, ?, ?, ?)`,
            [purchaseId, pay.payment_date, pay.method, pay.amount, pay.note]
          );
        }

        return {
          id: purchaseId,
          supplier_id: sid,
          supplier_name: supplier_name || null,
          total_amount: total,
          paid_amount: paidAmount,
          payment_status: status,
          purchase_date
        };
      });

      res.status(201).json(result);
    } catch (err) {
      console.error('Error creating purchase', err);
      res.status(400).json({ message: err.message || 'Invalid purchase' });
    }
  });

  // Purchases returns (supplier returns)
  // Corrects the original purchase totals + stock by reducing purchase_items quantities and updating purchases totals.
  app.post('/api/purchases/:id/returns', authMiddleware, adminOnly, async (req, res) => {
    const purchaseId = Number(req.params.id);
    const { items, note } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Return items are required' });
    }

    const purchase = await get(
      'SELECT id, total_amount, paid_amount, payment_status FROM purchases WHERE id = ?',
      [purchaseId]
    );
    if (!purchase) return res.status(404).json({ message: 'Purchase not found' });

    const purchaseItems = await all(
      `SELECT pi.id,
              pi.product_id,
              pi.quantity,
              pi.unit_cost,
              pi.line_total
       FROM purchase_items pi
       WHERE pi.purchase_id = ?
       ORDER BY pi.id`,
      [purchaseId]
    );

    if (!purchaseItems.length) {
      return res.status(400).json({ message: 'Purchase has no items' });
    }

    const purchaseItemMap = new Map(purchaseItems.map(pi => [Number(pi.id), pi]));
    const originalTotal = purchaseItems.reduce((sum, pi) => sum + (Number(pi.line_total) || 0), 0);

    let removedTotal = 0;
    const computed = [];

    for (const it of items) {
      const purchaseItemId = Number(it.purchase_item_id);
      const returnQty = Number(it.quantity);

      if (!purchaseItemId || !Number.isFinite(returnQty) || returnQty <= 0) {
        return res.status(400).json({ message: 'Each return item must include purchase_item_id and a valid quantity' });
      }

      const purchaseItem = purchaseItemMap.get(purchaseItemId);
      if (!purchaseItem) return res.status(400).json({ message: `Purchase item not found: ${purchaseItemId}` });

      const maxQty = Number(purchaseItem.quantity) || 0;
      if (returnQty > maxQty) {
        return res.status(400).json({ message: `Return quantity exceeds purchased quantity for item ${purchaseItemId}` });
      }

      const remainingQty = maxQty - returnQty;
      const unitCost = Number(purchaseItem.unit_cost) || 0;
      const remainingLineTotal = remainingQty * unitCost;
      const removedLineTotal = (Number(purchaseItem.line_total) || 0) - remainingLineTotal;

      removedTotal += removedLineTotal;

      computed.push({
        purchase_item_id: purchaseItemId,
        product_id: Number(purchaseItem.product_id),
        returnQty,
        remainingQty,
        unitCost,
        remainingLineTotal
      });
    }

    const newTotalAmount = Math.max(0, (Number(purchase.total_amount) || 0) - removedTotal);
    const shouldCashRefund =
      String(purchase.payment_status || '') === 'paid' ||
      Math.abs((Number(purchase.paid_amount) || 0) - (Number(purchase.total_amount) || 0)) < 0.001;

    let newPaidAmount = Number(purchase.paid_amount) || 0;
    if (shouldCashRefund) {
      newPaidAmount = Math.max(0, newPaidAmount - removedTotal);
    }
    if (newPaidAmount > newTotalAmount) newPaidAmount = newTotalAmount;

    let newPaymentStatus = 'unpaid';
    if (newPaidAmount <= 0.0001) newPaymentStatus = 'unpaid';
    else if (Math.abs(newPaidAmount - newTotalAmount) < 0.0001) newPaymentStatus = 'paid';
    else newPaymentStatus = 'partial';

    const payDate = new Date().toISOString().slice(0, 10);
    const adminNote = (note && String(note).trim()) || `Return from purchase ${purchaseId}`;

    try {
      const updated = await runInTransaction(async tx => {
        for (const c of computed) {
          if (c.remainingQty <= 0.0000001) {
            await tx.run('DELETE FROM purchase_items WHERE id = ?', [c.purchase_item_id]);
          } else {
            await tx.run(
              'UPDATE purchase_items SET quantity = ?, line_total = ? WHERE id = ?',
              [c.remainingQty, c.remainingLineTotal, c.purchase_item_id]
            );
          }

          await tx.run(
            'UPDATE products SET current_stock = current_stock - ? WHERE id = ?',
            [c.returnQty, c.product_id]
          );
          await tx.run(
            `INSERT INTO stock_movements
             (product_id, type, quantity, unit_cost, ref_type, ref_id)
             VALUES (?, 'purchase_return', ?, ?, 'purchase_return', ?)`,
            [c.product_id, -c.returnQty, c.unitCost, purchaseId]
          );
        }

        await tx.run(
          'UPDATE purchases SET total_amount = ?, paid_amount = ?, payment_status = ? WHERE id = ?',
          [newTotalAmount, newPaidAmount, newPaymentStatus, purchaseId]
        );

        if (shouldCashRefund && removedTotal > 0) {
          await tx.run(
            'INSERT INTO purchase_payments (purchase_id, payment_date, method, amount, note) VALUES (?, ?, ?, ?, ?)',
            [purchaseId, payDate, 'cash_refund', -removedTotal, adminNote]
          );
        }

        return {
          id: purchaseId,
          total_amount: newTotalAmount,
          paid_amount: newPaidAmount,
          due_amount: Math.max(0, newTotalAmount - newPaidAmount),
          payment_status: newPaymentStatus
        };
      });

      res.json({ ...updated, refund_total: removedTotal });
    } catch (err) {
      console.error('Error processing purchase return', err);
      res.status(400).json({ message: err.message || 'Failed to process return' });
    }
  });

  return app;
}

async function startServer() {
  const app = await createApp();
  return new Promise(resolve => {
    app.listen(PORT, () => {
      console.log(`Backend API listening on http://localhost:${PORT}`);
      runBackup().catch((err) => console.error('Initial backup error:', err.message));
      cron.schedule('0 */12 * * *', () => runBackup());
      resolve();
    });
  });
}

if (require.main === module) {
  startServer().catch(err => {
    if (err.code === 'ER_ACCESS_DENIED_ERROR') {
      console.error('');
      console.error('MySQL access denied. Set your MySQL credentials in backend/.env');
      console.error('Example: copy backend/.env.example to backend/.env and set:');
      console.error('  MYSQL_USER=root');
      console.error('  MYSQL_PASSWORD=your_mysql_password');
      console.error('  MYSQL_DATABASE=grocery_retail');
      console.error('');
    }
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
}

module.exports = {
  startServer
};
