'use strict';
const router = require('express').Router();
const { getDoctors, getDoctorById, getAvailableSlots } = require('../controllers/doctorController');
const { validateSearch } = require('../middleware/validationMiddleware');

// Doctor routes are public (no auth required for browsing)
router.get('/',           validateSearch, getDoctors);
router.get('/:id',        getDoctorById);
router.get('/:id/slots',  getAvailableSlots);

module.exports = router;
