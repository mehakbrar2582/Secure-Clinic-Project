'use strict';
const rateLimit = require('express-rate-limit');
const logger    = require('../utils/logger');

// ── Shared skip function (bypass in test env) ─────────────
const skipInTest = () => process.env.NODE_ENV === 'test';

// ── Shared rate limit response handler ───────────────────
const rateLimitHandler = (req, res, next, options) => {
  logger.warn('Rate limit exceeded', {
    ip:   req.ip,
    path: req.path,
    limit: options.max,
  });
  res.status(429).json({
    error: options.message || 'Too many requests. Please try again later.',
    retryAfter: Math.ceil(options.windowMs / 1000 / 60) + ' minutes',
  });
};

// ── Login Rate Limiter ────────────────────────────────────
// OWASP A07 — Authentication Failures:
// Prevents brute-force attacks. 5 attempts per IP per 15 minutes.
const loginLimiter = rateLimit({
  windowMs:        15 * 60 * 1000,  // 15 minutes
  max:             5,
  standardHeaders: true,
  legacyHeaders:   false,
  skip:            skipInTest,
  handler:         (req, res, next, options) =>
    rateLimitHandler(req, res, next, {
      ...options,
      message: 'Too many login attempts. Please wait 15 minutes before trying again.',
    }),
});

// ── Upload Rate Limiter ───────────────────────────────────
// OWASP D (Denial of Service): 10 uploads per hour per IP.
const uploadLimiter = rateLimit({
  windowMs:        60 * 60 * 1000,  // 1 hour
  max:             10,
  standardHeaders: true,
  legacyHeaders:   false,
  skip:            skipInTest,
  handler:         (req, res, next, options) =>
    rateLimitHandler(req, res, next, {
      ...options,
      message: 'Upload limit reached. You can upload up to 10 files per hour.',
    }),
});

// ── General API Rate Limiter ──────────────────────────────
// 100 requests per IP per 15 minutes for all API endpoints.
const apiLimiter = rateLimit({
  windowMs:        15 * 60 * 1000,
  max:             100,
  standardHeaders: true,
  legacyHeaders:   false,
  skip:            skipInTest,
  handler:         (req, res, next, options) =>
    rateLimitHandler(req, res, next, {
      ...options,
      message: 'Too many requests from this IP. Please slow down.',
    }),
});

module.exports = { loginLimiter, uploadLimiter, apiLimiter };
