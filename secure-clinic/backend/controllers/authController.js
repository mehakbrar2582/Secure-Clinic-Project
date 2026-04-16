'use strict';
const bcrypt = require('bcrypt');
const jwt    = require('jsonwebtoken');
const { query, sql } = require('../config/db');
const logger = require('../utils/logger');

const BCRYPT_ROUNDS = 12;

// ── Audit Log Helper ──────────────────────────────────────
async function auditLog(userID, action, targetType, targetID, req) {
  try {
    await query(
      `INSERT INTO AuditLogs (UserID, Action, TargetType, TargetID, IPAddress, UserAgent)
       VALUES (@uid, @action, @ttype, @tid, @ip, @ua)`,
      {
        uid:    { type: sql.Int,          value: userID || null },
        action: { type: sql.NVarChar(100),value: action },
        ttype:  { type: sql.NVarChar(50), value: targetType || null },
        tid:    { type: sql.Int,          value: targetID || null },
        ip:     { type: sql.NVarChar(50), value: req.ip || null },
        ua:     { type: sql.NVarChar(300),value: req.headers['user-agent']?.substring(0, 300) || null },
      }
    );
  } catch (err) {
    logger.error('Failed to write audit log', { message: err.message });
  }
}

// ── POST /api/v1/auth/register ────────────────────────────
const register = async (req, res, next) => {
  try {
    const { fullName, email, password } = req.body;

    // Check for duplicate email
    const existing = await query(
      'SELECT UserID FROM Users WHERE Email = @email',
      { email: { type: sql.NVarChar(150), value: email } }
    );
    if (existing.recordset.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Hash password — bcrypt cost factor 12
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // Only patients can self-register; doctors/admins created by admin
    const result = await query(
      `INSERT INTO Users (FullName, Email, PasswordHash, Role)
       OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.Role
       VALUES (@name, @email, @hash, 'patient')`,
      {
        name:  { type: sql.NVarChar(100), value: fullName },
        email: { type: sql.NVarChar(150), value: email },
        hash:  { type: sql.NVarChar(255), value: passwordHash },
      }
    );

    const newUser = result.recordset[0];
    await auditLog(newUser.UserID, 'USER_REGISTER', 'User', newUser.UserID, req);

    logger.info('New user registered', { userID: newUser.UserID, email: newUser.Email });

    return res.status(201).json({
      message: 'Account created successfully.',
      user: {
        userID:   newUser.UserID,
        fullName: newUser.FullName,
        email:    newUser.Email,
        role:     newUser.Role,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/v1/auth/login ───────────────────────────────
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Find user
    const result = await query(
      `SELECT UserID, FullName, Email, PasswordHash, Role, IsActive
       FROM Users WHERE Email = @email`,
      { email: { type: sql.NVarChar(150), value: email } }
    );

    // Generic error — don't reveal whether email exists (user enumeration)
    const INVALID_MSG = 'Invalid email or password.';
    if (result.recordset.length === 0) {
      await auditLog(null, 'LOGIN_FAILED_NO_USER', 'Auth', null, req);
      return res.status(401).json({ error: INVALID_MSG });
    }

    const user = result.recordset[0];

    if (!user.IsActive) {
      await auditLog(user.UserID, 'LOGIN_FAILED_INACTIVE', 'Auth', user.UserID, req);
      return res.status(403).json({ error: 'Your account has been deactivated. Contact admin.' });
    }

    // Constant-time password comparison (bcrypt)
    const match = await bcrypt.compare(password, user.PasswordHash);
    if (!match) {
      await auditLog(user.UserID, 'LOGIN_FAILED_BAD_PASSWORD', 'Auth', user.UserID, req);
      return res.status(401).json({ error: INVALID_MSG });
    }

    // Issue JWT access token (short-lived)
    const payload = {
      userID:   user.UserID,
      email:    user.Email,
      role:     user.Role,
      fullName: user.FullName,
    };
    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '15m',
      issuer:    'secureclinic',
      audience:  'secureclinic-app',
    });

    // Issue refresh token (longer-lived)
    const refreshToken = jwt.sign(
      { userID: user.UserID },
      process.env.REFRESH_TOKEN_SECRET,
      { expiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d' }
    );

    // Update last login timestamp
    await query(
      'UPDATE Users SET LastLoginAt = GETDATE() WHERE UserID = @uid',
      { uid: { type: sql.Int, value: user.UserID } }
    );

    await auditLog(user.UserID, 'LOGIN_SUCCESS', 'User', user.UserID, req);
    logger.info('User logged in', { userID: user.UserID, role: user.Role });

    return res.status(200).json({
      message: 'Login successful.',
      accessToken,
      refreshToken,
      user: {
        userID:   user.UserID,
        fullName: user.FullName,
        email:    user.Email,
        role:     user.Role,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/v1/auth/logout ──────────────────────────────
// In a stateless JWT setup, logout is acknowledged client-side (token cleared).
// Server logs the event for audit purposes.
const logout = async (req, res, next) => {
  try {
    const userID = req.user?.userID || null;
    await auditLog(userID, 'LOGOUT', 'User', userID, req);
    logger.info('User logged out', { userID });
    return res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/auth/me ───────────────────────────────────
const getMe = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT UserID, FullName, Email, Role, IsActive, CreatedAt, LastLoginAt
       FROM Users WHERE UserID = @uid`,
      { uid: { type: sql.Int, value: req.user.userID } }
    );
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.status(200).json({ user: result.recordset[0] });
  } catch (err) {
    next(err);
  }
};

module.exports = { register, login, logout, getMe };
