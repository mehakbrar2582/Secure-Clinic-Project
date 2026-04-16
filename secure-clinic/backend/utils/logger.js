'use strict';
const { createLogger, format, transports } = require('winston');
const path = require('path');

const { combine, timestamp, printf, colorize, errors } = format;

// ── Custom log format ─────────────────────────────────────
const logFormat = printf(({ level, message, timestamp: ts, stack, ...meta }) => {
  let log = `${ts} [${level}]: ${message}`;
  // Append metadata (but never passwords, tokens, or file contents)
  if (Object.keys(meta).length > 0) {
    const safeMeta = sanitizeMeta(meta);
    log += ` | ${JSON.stringify(safeMeta)}`;
  }
  if (stack) log += `\n${stack}`;
  return log;
});

/**
 * Remove sensitive fields from log metadata.
 * OWASP A09 — Never log secrets.
 */
function sanitizeMeta(meta) {
  const SENSITIVE = ['password', 'passwordHash', 'token', 'accessToken',
                     'refreshToken', 'secret', 'authorization', 'cookie'];
  const cleaned = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE.some(s => key.toLowerCase().includes(s))) {
      cleaned[key] = '[REDACTED]';
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

// ── Winston Logger ────────────────────────────────────────
const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    errors({ stack: true }),
    logFormat,
  ),
  transports: [
    // Console transport (development)
    new transports.Console({
      format: combine(
        colorize(),
        timestamp({ format: 'HH:mm:ss' }),
        errors({ stack: true }),
        logFormat,
      ),
      silent: process.env.NODE_ENV === 'test',
    }),
    // File transport — all levels
    new transports.File({
      filename: process.env.LOG_FILE || path.join(__dirname, '../logs/app.log'),
      maxsize:  10 * 1024 * 1024, // 10 MB
      maxFiles: 5,
      tailable: true,
    }),
    // File transport — errors only
    new transports.File({
      filename: path.join(__dirname, '../logs/error.log'),
      level:    'error',
      maxsize:  10 * 1024 * 1024,
      maxFiles: 5,
    }),
  ],
  exitOnError: false,
});

// Add http level (used by Morgan stream)
logger.http = (msg) => logger.log('http', msg);

module.exports = logger;
