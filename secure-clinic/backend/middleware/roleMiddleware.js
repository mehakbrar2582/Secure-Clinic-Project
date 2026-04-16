'use strict';
const logger = require('../utils/logger');

/**
 * OWASP A01 — Broken Access Control:
 * Role-Based Access Control (RBAC) middleware.
 * Returns 403 if req.user.role is not in the allowed list.
 *
 * Usage:
 *   router.get('/admin/users', verifyToken, requireRole('admin'), ...)
 *   router.put('/appointments/:id/status', verifyToken, requireRole('doctor','admin'), ...)
 *
 * @param {...string} roles - Allowed role names
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (!roles.includes(req.user.role)) {
      logger.warn('Unauthorized role access attempt', {
        userID:       req.user.userID,
        userRole:     req.user.role,
        requiredRoles: roles,
        path:         req.path,
        method:       req.method,
        ip:           req.ip,
      });
      return res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
    }

    next();
  };
};

module.exports = { requireRole };
