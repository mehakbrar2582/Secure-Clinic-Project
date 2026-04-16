'use strict';
const { query, sql } = require('../config/db');
const logger = require('../utils/logger');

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

// ── POST /api/v1/appointments ─────────────────────────────
// Patients only: book a new appointment
const createAppointment = async (req, res, next) => {
  try {
    const { doctorID, appointmentDate, timeSlot, notes } = req.body;
    const patientID = req.user.userID;

    // Verify doctor exists
    const docCheck = await query(
      'SELECT DoctorID FROM Doctors WHERE DoctorID = @did',
      { did: { type: sql.Int, value: doctorID } }
    );
    if (docCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'Doctor not found.' });
    }

    // Check for conflicting appointment (same doctor, date, slot)
    const conflict = await query(
      `SELECT AppointmentID FROM Appointments
       WHERE DoctorID = @did AND AppointmentDate = @date
         AND TimeSlot = @slot AND Status != 'cancelled'`,
      {
        did:  { type: sql.Int,         value: doctorID },
        date: { type: sql.Date,        value: new Date(appointmentDate) },
        slot: { type: sql.NVarChar(20),value: timeSlot },
      }
    );
    if (conflict.recordset.length > 0) {
      return res.status(409).json({ error: 'This time slot is already booked. Please choose another.' });
    }

    const result = await query(
      `INSERT INTO Appointments (PatientID, DoctorID, AppointmentDate, TimeSlot, Status, Notes)
       OUTPUT INSERTED.AppointmentID, INSERTED.PatientID, INSERTED.DoctorID,
              INSERTED.AppointmentDate, INSERTED.TimeSlot, INSERTED.Status, INSERTED.CreatedAt
       VALUES (@pid, @did, @date, @slot, 'pending', @notes)`,
      {
        pid:   { type: sql.Int,          value: patientID },
        did:   { type: sql.Int,          value: doctorID },
        date:  { type: sql.Date,         value: new Date(appointmentDate) },
        slot:  { type: sql.NVarChar(20), value: timeSlot },
        notes: { type: sql.NVarChar(500),value: notes || null },
      }
    );

    const appt = result.recordset[0];
    await auditLog(patientID, 'APPOINTMENT_CREATE', 'Appointment', appt.AppointmentID, req);
    logger.info('Appointment created', { appointmentID: appt.AppointmentID, patientID });

    return res.status(201).json({ message: 'Appointment booked successfully.', appointment: appt });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/appointments ──────────────────────────────
// RBAC: patients see own; doctors see theirs; admins see all
const getAppointments = async (req, res, next) => {
  try {
    const { role, userID } = req.user;
    const { status, date } = req.query;

    let whereClauses = [];
    let params = {};

    if (role === 'patient') {
      whereClauses.push('a.PatientID = @uid');
      params.uid = { type: sql.Int, value: userID };
    } else if (role === 'doctor') {
      whereClauses.push('d.UserID = @uid');
      params.uid = { type: sql.Int, value: userID };
    }
    // admin — no user filter

    if (status) {
      whereClauses.push('a.Status = @status');
      params.status = { type: sql.NVarChar(20), value: status };
    }
    if (date) {
      whereClauses.push('a.AppointmentDate = @date');
      params.date = { type: sql.Date, value: new Date(date) };
    }

    const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const result = await query(
      `SELECT a.AppointmentID, a.AppointmentDate, a.TimeSlot, a.Status, a.Notes, a.CreatedAt,
              p.FullName AS PatientName, p.Email AS PatientEmail,
              u.FullName AS DoctorName, d.Specialty, d.DoctorID
       FROM Appointments a
       JOIN Users p ON a.PatientID = p.UserID
       JOIN Doctors d ON a.DoctorID = d.DoctorID
       JOIN Users u ON d.UserID = u.UserID
       ${where}
       ORDER BY a.AppointmentDate DESC, a.TimeSlot ASC`,
      params
    );

    return res.status(200).json({ appointments: result.recordset });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/v1/appointments/:id/status ──────────────────
// Doctors and admins only
const updateAppointmentStatus = async (req, res, next) => {
  try {
    const apptID = parseInt(req.params.id, 10);
    const { status } = req.body;
    const { userID, role } = req.user;

    // Verify appointment exists
    const existing = await query(
      `SELECT a.AppointmentID, a.DoctorID, d.UserID AS DoctorUserID
       FROM Appointments a JOIN Doctors d ON a.DoctorID = d.DoctorID
       WHERE a.AppointmentID = @id`,
      { id: { type: sql.Int, value: apptID } }
    );
    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Appointment not found.' });
    }

    const appt = existing.recordset[0];

    // Doctors can only update their own patients' appointments
    if (role === 'doctor' && appt.DoctorUserID !== userID) {
      return res.status(403).json({ error: 'You can only update appointments assigned to you.' });
    }

    await query(
      'UPDATE Appointments SET Status = @status WHERE AppointmentID = @id',
      {
        status: { type: sql.NVarChar(20), value: status },
        id:     { type: sql.Int,          value: apptID },
      }
    );

    await auditLog(userID, `APPOINTMENT_STATUS_${status.toUpperCase()}`, 'Appointment', apptID, req);
    logger.info('Appointment status updated', { apptID, status, by: userID });

    return res.status(200).json({ message: `Appointment status updated to "${status}".` });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/v1/appointments/:id ──────────────────────
// Patient can cancel own; admin can cancel any
const cancelAppointment = async (req, res, next) => {
  try {
    const apptID = parseInt(req.params.id, 10);
    const { userID, role } = req.user;

    const existing = await query(
      'SELECT AppointmentID, PatientID, Status FROM Appointments WHERE AppointmentID = @id',
      { id: { type: sql.Int, value: apptID } }
    );
    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Appointment not found.' });
    }

    const appt = existing.recordset[0];

    // OWASP A01 — Patients may only cancel their own appointments
    if (role === 'patient' && appt.PatientID !== userID) {
      return res.status(403).json({ error: 'You can only cancel your own appointments.' });
    }
    if (appt.Status === 'cancelled') {
      return res.status(400).json({ error: 'Appointment is already cancelled.' });
    }
    if (appt.Status === 'completed') {
      return res.status(400).json({ error: 'Cannot cancel a completed appointment.' });
    }

    await query(
      "UPDATE Appointments SET Status = 'cancelled' WHERE AppointmentID = @id",
      { id: { type: sql.Int, value: apptID } }
    );

    await auditLog(userID, 'APPOINTMENT_CANCEL', 'Appointment', apptID, req);
    logger.info('Appointment cancelled', { apptID, by: userID });

    return res.status(200).json({ message: 'Appointment cancelled successfully.' });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/appointments/search ──────────────────────
// Parameterized search by doctor name, specialty, or date
const searchAppointments = async (req, res, next) => {
  try {
    const { q, specialty, date } = req.query;

    let whereClauses = [];
    let params = {};

    // OWASP A03 — All search params are bound, never interpolated
    if (q) {
      whereClauses.push('(u.FullName LIKE @q OR p.FullName LIKE @q)');
      params.q = { type: sql.NVarChar(100), value: `%${q}%` };
    }
    if (specialty) {
      whereClauses.push('d.Specialty LIKE @specialty');
      params.specialty = { type: sql.NVarChar(100), value: `%${specialty}%` };
    }
    if (date) {
      whereClauses.push('a.AppointmentDate = @date');
      params.date = { type: sql.Date, value: new Date(date) };
    }

    const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const result = await query(
      `SELECT a.AppointmentID, a.AppointmentDate, a.TimeSlot, a.Status,
              p.FullName AS PatientName,
              u.FullName AS DoctorName, d.Specialty
       FROM Appointments a
       JOIN Users p ON a.PatientID = p.UserID
       JOIN Doctors d ON a.DoctorID = d.DoctorID
       JOIN Users u ON d.UserID = u.UserID
       ${where}
       ORDER BY a.AppointmentDate DESC`,
      params
    );

    return res.status(200).json({ results: result.recordset, count: result.recordset.length });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
  cancelAppointment,
  searchAppointments,
};
