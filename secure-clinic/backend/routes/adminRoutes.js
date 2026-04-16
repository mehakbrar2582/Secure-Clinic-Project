'use strict';
const router = require('express').Router();
const {
  listUsers,
  toggleUserStatus,
  createUser,
  listAllAppointments,
  updateApptStatus,
  getAuditLogs,
  getStats,
} = require('../controllers/adminController');
const { verifyToken }  = require('../middleware/authMiddleware');
const { requireRole }  = require('../middleware/roleMiddleware');
const { validateSearch, validateStatusUpdate } = require('../middleware/validationMiddleware');

// ALL admin routes require authentication AND admin role
router.use(verifyToken);
router.use(requireRole('admin'));

// Stats
router.get('/stats', getStats);

// Users
router.get('/users',                validateSearch,      listUsers);
router.post('/users',                                    createUser);
router.put('/users/:id/status',                          toggleUserStatus);

// Appointments
router.get('/appointments',          validateSearch,      listAllAppointments);
router.put('/appointments/:id/status', validateStatusUpdate, updateApptStatus);

// Audit Logs
router.get('/logs', getAuditLogs);

module.exports = router;
