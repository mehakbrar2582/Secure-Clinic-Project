'use strict';
const router = require('express').Router();
const { uploadFile, downloadFile, deleteFile, listFiles } = require('../controllers/fileController');
const { verifyToken }         = require('../middleware/authMiddleware');
const { handleUploadErrors }  = require('../middleware/uploadMiddleware');
const { uploadLimiter }       = require('../middleware/rateLimitMiddleware');

// All file routes require authentication
router.use(verifyToken);

// GET  /api/v1/files          — list files (scoped by role)
router.get('/', listFiles);

// POST /api/v1/files/upload   — rate limited + multer validation
router.post('/upload', uploadLimiter, handleUploadErrors, uploadFile);

// GET  /api/v1/files/:id      — download (ownership check inside)
router.get('/:id', downloadFile);

// DELETE /api/v1/files/:id    — delete (ownership check inside)
router.delete('/:id', deleteFile);

module.exports = router;
