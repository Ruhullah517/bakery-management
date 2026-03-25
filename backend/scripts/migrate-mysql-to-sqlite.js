/**
 * One-time migration: copy all data from MySQL to SQLite (bakery.db).
 * Run from backend folder: node scripts/migrate-mysql-to-sqlite.js
 *
 * Prerequisites:
 * - .env has MySQL credentials (MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE)
 * - MySQL is running and has the existing bakery data
 * - SQLite db will be created/used at backend/data/bakery.db (or DATABASE_PATH)
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mysql = require('mysql2/promise');
const sqlite3 = require('sqlite3').verbose();

const MYSQL_CONFIG = {
  host: process.env.MYSQL_HOST || 'localhost',
  port: parseInt(process.env.MYSQL_PORT || '3306', 10),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'bakery'
};

const DATA_DIR = path.join(__dirname, '..', 'data');
const SQLITE_PATH = process.env.DATABASE_PATH || path.join(DATA_DIR, 'bakery.db');

// Order: respect foreign keys (parents before children)
const TABLE_ORDER = [
  'users',
  'categories',
  'suppliers',
  'products',
  'customers',
  'purchases',
  'purchase_items',
  'stock_movements',
  'purchase_payments',
  'sales',
  'sale_items',
  'sale_payments'
];

function toSqliteValue(val) {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    const s = val.toISOString();
    if (s.endsWith('T00:00:00.000Z')) return s.slice(0, 10);
    return s.replace('T', ' ').slice(0, 19);
  }
  if (Buffer.isBuffer(val)) return val.toString('utf8');
  return val;
}

function runSqlite(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function runSqliteGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

async function main() {
  if (!process.env.MYSQL_HOST && !process.env.MYSQL_USER) {
    console.error('Missing MySQL config. Add to .env: MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE');
    process.exit(1);
  }

  console.log('Connecting to MySQL...');
  let mysqlConn;
  try {
    mysqlConn = await mysql.createConnection(MYSQL_CONFIG);
  } catch (e) {
    console.error('MySQL connection failed:', e.message);
    process.exit(1);
  }

  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  console.log('Opening SQLite at', SQLITE_PATH);
  const sqlite = new sqlite3.Database(SQLITE_PATH);

  // Ensure schema exists (reuse app migrations)
  const { runMigrations } = require('../src/db');
  await runMigrations();

  // Disable foreign keys so we can clear tables in any order
  await runSqlite(sqlite, 'PRAGMA foreign_keys = OFF');

  // Clear existing SQLite data (reverse table order)
  for (let i = TABLE_ORDER.length - 1; i >= 0; i--) {
    const table = TABLE_ORDER[i];
    try {
      await runSqlite(sqlite, `DELETE FROM ${table}`);
      console.log('  Cleared SQLite:', table);
    } catch (e) {
      // Table might not exist yet
    }
  }

  // Reset autoincrement-like behavior for SQLite (optional, we insert with explicit ids)
  for (const table of TABLE_ORDER) {
    try {
      await runSqlite(sqlite, `DELETE FROM sqlite_sequence WHERE name = ?`, [table]);
    } catch (_) {}
  }

  for (const table of TABLE_ORDER) {
    let rows;
    try {
      const [r] = await mysqlConn.execute(`SELECT * FROM \`${table}\``);
      rows = r || [];
    } catch (e) {
      console.log('  Skip (missing or error):', table, e.message);
      continue;
    }

    if (rows.length === 0) {
      console.log('  Migrated', table, ': 0 rows');
      continue;
    }

    // Use only columns that exist in SQLite (in case MySQL has extra columns)
    const sqliteCols = await new Promise((resolve, reject) => {
      sqlite.all(`PRAGMA table_info(${table})`, (err, info) => {
        if (err) reject(err);
        else resolve((info || []).map((c) => c.name));
      });
    });
    const mysqlCols = Object.keys(rows[0]).filter((c) => c !== undefined);
    const columns = mysqlCols.filter((c) => sqliteCols.includes(c));
    if (columns.length === 0) {
      console.log('  Skip (no matching columns):', table);
      continue;
    }

    const placeholders = columns.map(() => '?').join(', ');
    const colList = columns.map((c) => `"${c}"`).join(', ');
    const sql = `INSERT OR REPLACE INTO ${table} (${colList}) VALUES (${placeholders})`;

    for (const row of rows) {
      const params = columns.map((col) => toSqliteValue(row[col]));
      await runSqlite(sqlite, sql, params);
    }
    console.log('  Migrated', table, ':', rows.length, 'rows');
  }

  await runSqlite(sqlite, 'PRAGMA foreign_keys = ON');

  sqlite.close();
  await mysqlConn.end();
  console.log('Done. Data is now in', SQLITE_PATH);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
