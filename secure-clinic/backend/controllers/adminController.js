'use strict';
const bcrypt = require('bcrypt');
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

// ── GET /api/v1/admin/users ───────────────────────────────
// Paginated list of all users
const listUsers = async (req, res, next) => {
  try {
    const page  = parseInt(req.query.page,  10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const offset = (page - 1) * limit;
    const search = req.query.q || '';

    const countResult = await query(
      `SELECT COUNT(*) AS total FROM Users WHERE FullName LIKE @q OR Email LIKE @q`,
      { q: { type: sql.NVarChar(150), value: `%${search}%` } }
    );
    const total = countResult.recordset[0].total;

    const result = await query(
      `SELECT UserID, FullName, Email, Role, IsActive, CreatedAt, LastLoginAt
       FROM Users
       WHERE FullName LIKE @q OR Email LIKE @q
       ORDER BY CreatedAt DESC
       OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
      {
        q:      { type: sql.NVarChar(150), value: `%${search}%` },
        offset: { type: sql.Int,           value: offset },
        limit:  { type: sql.Int,           value: limit },
      }
    );

    return res.status(200).json({
      users: result.recordset,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/v1/admin/users/:id/status ───────────────────
// Activate or deactivate a user account
const toggleUserStatus = async (req, res, next) => {
  try {
    const targetUserID = parseInt(req.params.id, 10);
    const { isActive } = req.body;

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive must be a boolean.' });
    }

    // Prevent admin from deactivating themselves
    if (targetUserID === req.user.userID) {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    const existing = await query(
      'SELECT UserID, FullName, Role FROM Users WHERE UserID = @id',
      { id: { type: sql.Int, value: targetUserID } }
    );
    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    await query(
      'UPDATE Users SET IsActive = @active WHERE UserID = @id',
      {
        active: { type: sql.Bit, value: isActive ? 1 : 0 },
        id:     { type: sql.Int, value: targetUserID },
      }
    );

    const action = isActive ? 'ADMIN_USER_ACTIVATE' : 'ADMIN_USER_DEACTIVATE';
    await auditLog(req.user.userID, action, 'User', targetUserID, req);
    logger.info(`Admin ${action}`, { adminID: req.user.userID, targetUserID });

    return res.status(200).json({
      message: `User account ${isActive ? 'activated' : 'deactivated'} successfully.`,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/v1/admin/users ──────────────────────────────
// Create a doctor or admin user (only admin can do this)
const createUser = async (req, res, next) => {
  try {
    const { fullName, email, password, role, specialty, bio, availableDays } = req.body;

    if (!['doctor', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Admin can only create doctor or admin accounts.' });
    }

    const existing = await query(
      'SELECT UserID FROM Users WHERE Email = @email',
      { email: { type: sql.NVarChar(150), value: email } }
    );
    if (existing.recordset.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const result = await query(
      `INSERT INTO Users (FullName, Email, PasswordHash, Role)
       OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.Role
       VALUES (@name, @email, @hash, @role)`,
      {
        name:  { type: sql.NVarChar(100), value: fullName },
        email: { type: sql.NVarChar(150), value: email },
        hash:  { type: sql.NVarChar(255), value: passwordHash },
        role:  { type: sql.NVarChar(20),  value: role },
      }
    );

    const newUser = result.recordset[0];

    // If creating a doctor, also create Doctors record
    if (role === 'doctor' && specialty) {
      await query(
        `INSERT INTO Doctors (UserID, Specialty, Bio, AvailableDays)
         VALUES (@uid, @spec, @bio, @days)`,
        {
          uid:  { type: sql.Int,          value: newUser.UserID },
          spec: { type: sql.NVarChar(100),value: specialty },
          bio:  { type: sql.NVarChar(500),value: bio || null },
          days: { type: sql.NVarChar(100),value: availableDays || null },
        }
      );
    }

    await auditLog(req.user.userID, 'ADMIN_USER_CREATE', 'User', newUser.UserID, req);
    logger.info('Admin created user', { newUserID: newUser.UserID, role });

    return res.status(201).json({ message: 'User created.', user: newUser });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/admin/appointments ───────────────────────
// All appointments with optional filters and pagination
const listAllAppointments = async (req, res, next) => {
  try {
    const { status, date, doctorID, page: pageQ, limit: limitQ } = req.query;
    const page   = parseInt(pageQ,  10) || 1;
    const limit  = parseInt(limitQ, 10) || 20;
    const offset = (page - 1) * limit;

    let whereClauses = [];
    let params = { offset: { type: sql.Int, value: offset }, limit: { type: sql.Int, value: limit } };

    if (status)   { whereClauses.push('a.Status = @status');               params.status   = { type: sql.NVarChar(20), value: status }; }
    if (date)     { whereClauses.push('a.AppointmentDate = @date');        params.date     = { type: sql.Date,        value: new Date(date) }; }
    if (doctorID) { whereClauses.push('a.DoctorID = @did');                params.did      = { type: sql.Int,         value: parseInt(doctorID, 10) }; }

    const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const result = await query(
      `SELECT a.AppointmentID, a.AppointmentDate, a.TimeSlot, a.Status, a.Notes, a.CreatedAt,
              p.FullName AS PatientName, p.Email AS PatientEmail,
              u.FullName AS DoctorName, d.Specialty
       FROM Appointments a
       JOIN Users p ON a.PatientID = p.UserID
       JOIN Doctors d ON a.DoctorID = d.DoctorID
       JOIN Users u ON d.UserID = u.UserID
       ${where}
       ORDER BY a.AppointmentDate DESC
       OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
      params
    );

    return res.status(200).json({ appointments: result.recordset });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/v1/admin/appointments/:id/status ─────────────
const updateApptStatus = async (req, res, next) => {
  try {
    const apptID = parseInt(req.params.id, 10);
    const { status } = req.body;

    const VALID = ['pending','confirmed','cancelled','completed'];
    if (!VALID.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${VALID.join(', ')}.` });
    }

    const existing = await query(
      'SELECT AppointmentID FROM Appointments WHERE AppointmentID = @id',
      { id: { type: sql.Int, value: apptID } }
    );
    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Appointment not found.' });
    }

    await query(
      'UPDATE Appointments SET Status = @status WHERE AppointmentID = @id',
      {
        status: { type: sql.NVarChar(20), value: status },
        id:     { type: sql.Int,          value: apptID },
      }
    );

    await auditLog(req.user.userID, `ADMIN_APPT_${status.toUpperCase()}`, 'Appointment', apptID, req);

    return res.status(200).json({ message: `Appointment status set to "${status}".` });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/admin/logs ────────────────────────────────
// Paginated audit log viewer
const getAuditLogs = async (req, res, next) => {
  try {
    const page   = parseInt(req.query.page,  10) || 1;
    const limit  = parseInt(req.query.limit, 10) || 50;
    const offset = (page - 1) * limit;

    const countResult = await query(
      'SELECT COUNT(*) AS total FROM AuditLogs',
      {}
    );
    const total = countResult.recordset[0].total;

    const result = await query(
      `SELECT l.LogID, l.Action, l.TargetType, l.TargetID,
              l.IPAddress, l.UserAgent, l.Timestamp,
              u.FullName AS UserName, u.Email AS UserEmail, u.Role AS UserRole
       FROM AuditLogs l
       LEFT JOIN Users u ON l.UserID = u.UserID
       ORDER BY l.Timestamp DESC
       OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
      {
        offset: { type: sql.Int, value: offset },
        limit:  { type: sql.Int, value: limit },
      }
    );

    return res.status(200).json({
      logs: result.recordset,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/admin/stats ───────────────────────────────
// Dashboard stat cards
const getStats = async (req, res, next) => {
  try {
    const [users, todayAppts, pending] = await Promise.all([
      query('SELECT COUNT(*) AS count FROM Users WHERE IsActive = 1', {}),
      query(
        "SELECT COUNT(*) AS count FROM Appointments WHERE AppointmentDate = CAST(GETDATE() AS DATE)",
        {}
      ),
      query(
        "SELECT COUNT(*) AS count FROM Appointments WHERE Status = 'pending'",
        {}
      ),
    ]);

    return res.status(200).json({
      activeUsers:        users.recordset[0].count,
      appointmentsToday:  todayAppts.recordset[0].count,
      pendingApprovals:   pending.recordset[0].count,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listUsers,
  toggleUserStatus,
  createUser,
  listAllAppointments,
  updateApptStatus,
  getAuditLogs,
  getStats,
};
