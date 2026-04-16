'use strict';
require('dotenv').config();

const express      = require('express');
const helmet       = require('helmet');
const cors         = require('cors');
const morgan       = require('morgan');
const path         = require('path');

const logger             = require('./utils/logger');
const { apiLimiter }     = require('./middleware/rateLimitMiddleware');

// ── Routes ────────────────────────────────────────────────
const authRoutes        = require('./routes/authRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const doctorRoutes      = require('./routes/doctorRoutes');
const fileRoutes        = require('./routes/fileRoutes');
const adminRoutes       = require('./routes/adminRoutes');

const app = express();

// ── Security Headers (Helmet) ─────────────────────────────
app.use(helmet());
app.use(helmet.contentSecurityPolicy({
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc:  ["'self'"],
    styleSrc:   ["'self'", "'unsafe-inline'"],
    imgSrc:     ["'self'", 'data:'],
    connectSrc: ["'self'"],
    fontSrc:    ["'self'"],
    objectSrc:  ["'none'"],
    frameSrc:   ["'none'"],
  },
}));

// ── CORS — whitelist only ─────────────────────────────────
const allowedOrigins = (process.env.ALLOWED_ORIGIN || 'http://localhost:3000').split(',');
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (server-to-server, CURL) only in dev
    if (!origin && process.env.NODE_ENV !== 'production') return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    logger.warn(`CORS blocked origin: ${origin}`);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ── HTTP Request Logging (Morgan → Winston) ───────────────
app.use(morgan('combined', {
  stream: { write: (msg) => logger.http(msg.trim()) },
}));

// ── Body Parsers ──────────────────────────────────────────
app.use(express.json({ limit: '10kb' }));          // prevent oversized JSON payloads
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// ── Global Rate Limiting ──────────────────────────────────
app.use('/api/', apiLimiter);

// ── API Routes ────────────────────────────────────────────
app.use('/api/v1/auth',         authRoutes);
app.use('/api/v1/appointments', appointmentRoutes);
app.use('/api/v1/doctors',      doctorRoutes);
app.use('/api/v1/files',        fileRoutes);
app.use('/api/v1/admin',        adminRoutes);

// ── Health Check ──────────────────────────────────────────
app.get('/api/v1/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ── 404 Handler ───────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Resource not found' });
});

// ── Global Error Handler ──────────────────────────────────
// OWASP A05: Never expose stack traces or internal details in production
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;

  // Log full error internally
  logger.error('Unhandled error', {
    message:    err.message,
    stack:      err.stack,
    path:       req.path,
    method:     req.method,
    ip:         req.ip,
  });

  // Respond — never expose stack trace in production
  const response = { error: err.message || 'Internal server error' };
  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
});

// ── Start Server ──────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  logger.info(`SecureClinic server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
});

module.exports = app;
