'use strict';
const jwt    = require('jsonwebtoken');
const logger = require('../utils/logger');

/**
 * OWASP A07 — Authentication & Session Failures:
 * Verifies JWT from Authorization header. Rejects expired, malformed,
 * or missing tokens with 401. Attaches decoded user to req.user.
 */
const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    logger.warn('Auth attempt with missing or malformed Authorization header', {
      ip:   req.ip,
      path: req.path,
    });
    return res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Attach user context to request
    req.user = {
      userID:   decoded.userID,
      email:    decoded.email,
      role:     decoded.role,
      fullName: decoded.fullName,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      logger.warn('Expired JWT used', { ip: req.ip, path: req.path });
      return res.status(401).json({ error: 'Token has expired. Please log in again.' });
    }
    if (err.name === 'JsonWebTokenError') {
      logger.warn('Invalid JWT signature', { ip: req.ip, path: req.path });
      return res.status(401).json({ error: 'Invalid token.' });
    }
    logger.error('JWT verification error', { message: err.message });
    return res.status(401).json({ error: 'Authentication failed.' });
  }
};

module.exports = { verifyToken };
