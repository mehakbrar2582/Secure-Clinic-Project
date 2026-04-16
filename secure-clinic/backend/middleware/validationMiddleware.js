'use strict';
const { body, query, validationResult } = require('express-validator');

/**
 * Helper: Run validation and return 422 with errors if any.
 * OWASP A03 — Injection: All input sanitized before reaching controllers.
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      error:  'Validation failed',
      fields: errors.array().map(e => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

// ── Register ──────────────────────────────────────────────
const validateRegister = [
  body('fullName')
    .trim()
    .notEmpty().withMessage('Full name is required')
    .isLength({ max: 100 }).withMessage('Full name must be 100 characters or fewer')
    .escape(),

  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format')
    .normalizeEmail()
    .isLength({ max: 150 }).withMessage('Email must be 150 characters or fewer'),

  body('password')
    .notEmpty().withMessage('Password is required')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number')
    .matches(/[!@#$%^&*()_+\-=[\]{}|;':",.<>?/\\`~]/)
    .withMessage('Password must contain at least one special character'),

  validate,
];

// ── Login ─────────────────────────────────────────────────
const validateLogin = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format')
    .normalizeEmail(),

  body('password')
    .notEmpty().withMessage('Password is required'),

  validate,
];

// ── Appointment ───────────────────────────────────────────
const validateAppointment = [
  body('doctorID')
    .notEmpty().withMessage('Doctor ID is required')
    .isInt({ min: 1 }).withMessage('Doctor ID must be a positive integer')
    .toInt(),

  body('appointmentDate')
    .notEmpty().withMessage('Appointment date is required')
    .isISO8601().withMessage('Date must be in ISO format (YYYY-MM-DD)')
    .custom((value) => {
      const date = new Date(value);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (date < today) throw new Error('Appointment date must be in the future');
      return true;
    }),

  body('timeSlot')
    .notEmpty().withMessage('Time slot is required')
    .matches(/^([0-1]?\d|2[0-3]):[0-5]\d\s?(AM|PM)$/i)
    .withMessage('Time slot must match format HH:MM AM/PM'),

  body('notes')
    .optional()
    .trim()
    .isLength({ max: 500 }).withMessage('Notes must be 500 characters or fewer')
    .escape(),

  validate,
];

// ── Search ────────────────────────────────────────────────
const validateSearch = [
  query('q')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Search query must be 100 characters or fewer')
    .escape(),

  query('specialty')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Specialty filter must be 100 characters or fewer')
    .escape(),

  query('date')
    .optional()
    .isISO8601().withMessage('Date must be in ISO format (YYYY-MM-DD)'),

  query('page')
    .optional()
    .isInt({ min: 1 }).withMessage('Page must be a positive integer')
    .toInt(),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100')
    .toInt(),

  validate,
];

// ── Status Update ─────────────────────────────────────────
const validateStatusUpdate = [
  body('status')
    .notEmpty().withMessage('Status is required')
    .isIn(['pending', 'confirmed', 'cancelled', 'completed'])
    .withMessage('Status must be one of: pending, confirmed, cancelled, completed'),

  validate,
];

module.exports = {
  validateRegister,
  validateLogin,
  validateAppointment,
  validateSearch,
  validateStatusUpdate,
};
