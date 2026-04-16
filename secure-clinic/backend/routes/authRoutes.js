'use strict';
const router = require('express').Router();
const { register, login, logout, getMe } = require('../controllers/authController');
const { validateRegister, validateLogin }  = require('../middleware/validationMiddleware');
const { verifyToken }                      = require('../middleware/authMiddleware');
const { loginLimiter }                     = require('../middleware/rateLimitMiddleware');

// POST /api/v1/auth/register
router.post('/register', validateRegister, register);

// POST /api/v1/auth/login  — rate limited
router.post('/login', loginLimiter, validateLogin, login);

// POST /api/v1/auth/logout  — requires valid token
router.post('/logout', verifyToken, logout);

// GET /api/v1/auth/me  — current user profile
router.get('/me', verifyToken, getMe);

module.exports = router;
