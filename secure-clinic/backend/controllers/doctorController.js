'use strict';
const { query, sql } = require('../config/db');
const logger = require('../utils/logger');

// ── GET /api/v1/doctors ───────────────────────────────────
// Public: list all active doctors with optional specialty filter
const getDoctors = async (req, res, next) => {
  try {
    const { specialty, q } = req.query;
    let whereClauses = ['u.IsActive = 1'];
    let params = {};

    if (specialty) {
      whereClauses.push('d.Specialty LIKE @specialty');
      params.specialty = { type: sql.NVarChar(100), value: `%${specialty}%` };
    }
    if (q) {
      whereClauses.push('u.FullName LIKE @q');
      params.q = { type: sql.NVarChar(100), value: `%${q}%` };
    }

    const result = await query(
      `SELECT d.DoctorID, u.FullName AS DoctorName, u.Email,
              d.Specialty, d.Bio, d.AvailableDays
       FROM Doctors d
       JOIN Users u ON d.UserID = u.UserID
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY u.FullName ASC`,
      params
    );

    return res.status(200).json({ doctors: result.recordset });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/doctors/:id ───────────────────────────────
// Public: get a single doctor's profile
const getDoctorById = async (req, res, next) => {
  try {
    const doctorID = parseInt(req.params.id, 10);
    if (!Number.isInteger(doctorID) || doctorID < 1) {
      return res.status(400).json({ error: 'Invalid doctor ID.' });
    }

    const result = await query(
      `SELECT d.DoctorID, u.FullName AS DoctorName, u.Email,
              d.Specialty, d.Bio, d.AvailableDays
       FROM Doctors d
       JOIN Users u ON d.UserID = u.UserID
       WHERE d.DoctorID = @id AND u.IsActive = 1`,
      { id: { type: sql.Int, value: doctorID } }
    );

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Doctor not found.' });
    }

    return res.status(200).json({ doctor: result.recordset[0] });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/doctors/:id/slots ─────────────────────────
// Public: get available time slots for a doctor on a given date
const getAvailableSlots = async (req, res, next) => {
  try {
    const doctorID = parseInt(req.params.id, 10);
    const { date } = req.query;

    if (!date) {
      return res.status(400).json({ error: 'Date query parameter is required.' });
    }

    const ALL_SLOTS = [
      '09:00 AM','09:30 AM','10:00 AM','10:30 AM',
      '11:00 AM','11:30 AM','02:00 PM','02:30 PM',
      '03:00 PM','03:30 PM','04:00 PM','04:30 PM',
    ];

    // Get already booked slots for this doctor/date (parameterized)
    const booked = await query(
      `SELECT TimeSlot FROM Appointments
       WHERE DoctorID = @did AND AppointmentDate = @date AND Status != 'cancelled'`,
      {
        did:  { type: sql.Int,  value: doctorID },
        date: { type: sql.Date, value: new Date(date) },
      }
    );

    const bookedSlots = booked.recordset.map(r => r.TimeSlot);
    const availableSlots = ALL_SLOTS.filter(s => !bookedSlots.includes(s));

    return res.status(200).json({ date, doctorID, availableSlots, bookedSlots });
  } catch (err) {
    next(err);
  }
};

module.exports = { getDoctors, getDoctorById, getAvailableSlots };
