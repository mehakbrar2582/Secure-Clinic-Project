'use strict';
const multer = require('multer');
const path   = require('path');
const { v4: uuidv4 } = require('uuid');
const fs     = require('fs');
const logger = require('../utils/logger');

// Ensure uploads directory exists
const uploadDir = process.env.UPLOAD_PATH || path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// ── MIME whitelist ────────────────────────────────────────
// OWASP A08 — Software & Data Integrity:
// Only accept explicit MIME types — reject everything else.
const ALLOWED_MIME_TYPES = (process.env.ALLOWED_MIME_TYPES ||
  'image/jpeg,image/png,application/pdf').split(',');

const ALLOWED_EXTENSIONS = {
  'image/jpeg':      '.jpg',
  'image/png':       '.png',
  'application/pdf': '.pdf',
};

// ── Multer Storage ────────────────────────────────────────
// Files are renamed to UUID + safe extension — original filename
// is never used on disk (prevents path traversal and extension spoofing).
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename:    (req, file, cb) => {
    const ext      = ALLOWED_EXTENSIONS[file.mimetype] || '.bin';
    const safeName = `${uuidv4()}${ext}`;
    cb(null, safeName);
  },
});

// ── MIME type filter (server-side, not just extension) ────
const fileFilter = (req, file, cb) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    logger.warn('Rejected file upload — disallowed MIME type', {
      mimetype:     file.mimetype,
      originalName: file.originalname,
      userID:       req.user?.userID,
      ip:           req.ip,
    });
    cb(Object.assign(new Error(
      `File type "${file.mimetype}" is not allowed. Only JPEG, PNG, and PDF files are accepted.`
    ), { statusCode: 400 }), false);
  }
};

// ── Max file size ─────────────────────────────────────────
const MAX_SIZE_MB = parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 5;

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_SIZE_MB * 1024 * 1024,
    files:    1, // one file per request
  },
});

// ── Multer error handler wrapper ──────────────────────────
// Converts multer-specific errors to consistent API error format
const handleUploadErrors = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: `File too large. Maximum size is ${MAX_SIZE_MB} MB.`,
        });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }

    // Custom fileFilter error
    return res.status(err.statusCode || 400).json({ error: err.message });
  });
};

module.exports = { handleUploadErrors, upload };
