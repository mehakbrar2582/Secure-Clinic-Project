'use strict';
const router = require('express').Router();
const {
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
  cancelAppointment,
  searchAppointments,
} = require('../controllers/appointmentController');
const { verifyToken }              = require('../middleware/authMiddleware');
const { requireRole }              = require('../middleware/roleMiddleware');
const { validateAppointment,
        validateSearch,
        validateStatusUpdate }     = require('../middleware/validationMiddleware');

// All appointment routes require authentication
router.use(verifyToken);

// GET  /api/v1/appointments/search  — must come before /:id routes
router.get('/search', validateSearch, searchAppointments);

// POST /api/v1/appointments  — patients only
router.post('/', requireRole('patient'), validateAppointment, createAppointment);

// GET  /api/v1/appointments  — RBAC handled inside controller
router.get('/', getAppointments);

// PUT  /api/v1/appointments/:id/status  — doctors and admins
router.put('/:id/status', requireRole('doctor','admin'), validateStatusUpdate, updateAppointmentStatus);

// DELETE /api/v1/appointments/:id  — patient (own) or admin
router.delete('/:id', requireRole('patient','admin'), cancelAppointment);

module.exports = router;
