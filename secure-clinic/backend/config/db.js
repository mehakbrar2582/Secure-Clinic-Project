'use strict';
require('dotenv').config();
const sql    = require('mssql');
const logger = require('../utils/logger');

// ── Connection Pool Configuration ─────────────────────────
// Uses SQL Server Authentication (username + password)
const usePort     = !!process.env.DB_PORT;
const dbConfig = {
  server:   process.env.DB_SERVER   || 'localhost',
  database: process.env.DB_DATABASE || 'SecureClinicDB',
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  // Use explicit port OR instance name (mutually exclusive in tedious)
  ...(usePort
    ? { port: parseInt(process.env.DB_PORT, 10) }
    : {}),
  options: {
    encrypt:                true,
    trustServerCertificate: true,
    enableArithAbort:       true,
    // Only set instanceName if NOT using a fixed port
    ...(!usePort ? { instanceName: process.env.DB_INSTANCE || 'SQLEXPRESS' } : {}),
  },
  pool: {
    max:             10,
    min:             0,
    idleTimeoutMillis: 30000,
  },
};

// Singleton connection pool
let pool = null;

/**
 * Returns (and lazily creates) the shared MSSQL connection pool.
 * @returns {Promise<sql.ConnectionPool>}
 */
async function getPool() {
  if (!pool) {
    pool = await sql.connect(dbConfig);
    pool.on('error', (err) => {
      logger.error('SQL pool error', { message: err.message });
      pool = null; // reset so next call reconnects
    });
    logger.info('SQL Server connection pool established');
  }
  return pool;
}

/**
 * Execute a parameterized query — NEVER use string interpolation.
 *
 * OWASP A03 — Injection: All queries go through this helper which
 * binds every value as a typed SQL parameter, preventing injection.
 *
 * @param {string} sqlText       - SQL string with @param placeholders
 * @param {Object} [params={}]   - { paramName: { type, value } }
 * @returns {Promise<sql.IResult>}
 *
 * Usage:
 *   const result = await query(
 *     'SELECT * FROM Users WHERE Email = @email',
 *     { email: { type: sql.NVarChar(150), value: 'user@example.com' } }
 *   );
 */
async function query(sqlText, params = {}) {
  const p = await getPool();
  const request = p.request();

  // Bind every parameter — no raw string interpolation ever
  for (const [name, { type, value }] of Object.entries(params)) {
    request.input(name, type, value);
  }

  try {
    return await request.query(sqlText);
  } catch (err) {
    logger.error('Database query error', {
      message: err.message,
      // Do NOT log the full SQL text (may contain sensitive column names)
    });
    throw err;
  }
}

module.exports = { query, sql, getPool };
