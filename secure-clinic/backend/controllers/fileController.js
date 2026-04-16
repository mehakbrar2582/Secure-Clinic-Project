'use strict';
const path = require('path');
const fs   = require('fs');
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

// ── POST /api/v1/files/upload ─────────────────────────────
// Authenticated users — file already validated by uploadMiddleware (MIME + size)
const uploadFile = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const { userID } = req.user;
    const appointmentID = req.body.appointmentID ? parseInt(req.body.appointmentID, 10) : null;

    // Validate appointmentID ownership if provided
    if (appointmentID) {
      const apptCheck = await query(
        `SELECT AppointmentID FROM Appointments
         WHERE AppointmentID = @aid AND (PatientID = @uid OR @role = 'admin')`,
        {
          aid:  { type: sql.Int,         value: appointmentID },
          uid:  { type: sql.Int,         value: userID },
          role: { type: sql.NVarChar(20),value: req.user.role },
        }
      );
      if (apptCheck.recordset.length === 0) {
        // Remove the file that was just uploaded
        fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'Appointment not found or access denied.' });
      }
    }

    const result = await query(
      `INSERT INTO MedicalDocuments
         (UploaderID, AppointmentID, StoredFileName, OriginalFileName, MimeType, FileSizeBytes)
       OUTPUT INSERTED.DocumentID, INSERTED.StoredFileName, INSERTED.OriginalFileName,
              INSERTED.MimeType, INSERTED.FileSizeBytes, INSERTED.UploadedAt
       VALUES (@uid, @aid, @stored, @original, @mime, @size)`,
      {
        uid:      { type: sql.Int,          value: userID },
        aid:      { type: sql.Int,          value: appointmentID },
        stored:   { type: sql.NVarChar(255),value: req.file.filename },
        original: { type: sql.NVarChar(255),value: req.file.originalname.substring(0, 255) },
        mime:     { type: sql.NVarChar(100),value: req.file.mimetype },
        size:     { type: sql.Int,          value: req.file.size },
      }
    );

    const doc = result.recordset[0];
    await auditLog(userID, 'FILE_UPLOAD', 'Document', doc.DocumentID, req);
    logger.info('File uploaded', { documentID: doc.DocumentID, userID, mime: req.file.mimetype });

    return res.status(201).json({
      message: 'File uploaded successfully.',
      document: doc,
    });
  } catch (err) {
    // Clean up uploaded file on error
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    next(err);
  }
};

// ── GET /api/v1/files/:id ─────────────────────────────────
// OWASP A01 — Ownership check before serving file
const downloadFile = async (req, res, next) => {
  try {
    const documentID = parseInt(req.params.id, 10);
    const { userID, role } = req.user;

    const result = await query(
      `SELECT DocumentID, UploaderID, StoredFileName, OriginalFileName, MimeType
       FROM MedicalDocuments WHERE DocumentID = @id`,
      { id: { type: sql.Int, value: documentID } }
    );

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const doc = result.recordset[0];

    // Only owner or admin/doctor can download
    if (role !== 'admin' && role !== 'doctor' && doc.UploaderID !== userID) {
      await auditLog(userID, 'FILE_DOWNLOAD_DENIED', 'Document', documentID, req);
      return res.status(403).json({ error: 'Access denied. You do not own this document.' });
    }

    const uploadDir = process.env.UPLOAD_PATH || path.join(__dirname, '../uploads');
    const filePath  = path.join(uploadDir, doc.StoredFileName);

    // Prevent path traversal — ensure resolved path is inside uploadDir
    const resolvedPath = path.resolve(filePath);
    if (!resolvedPath.startsWith(path.resolve(uploadDir))) {
      logger.error('Path traversal attempt blocked', { documentID, userID });
      return res.status(400).json({ error: 'Invalid file path.' });
    }

    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'File not found on disk.' });
    }

    await auditLog(userID, 'FILE_DOWNLOAD', 'Document', documentID, req);

    res.setHeader('Content-Type', doc.MimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(doc.OriginalFileName)}"`
    );
    // Prevent browser from executing the file
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.sendFile(resolvedPath);
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/v1/files/:id ──────────────────────────────
// Owner or admin only
const deleteFile = async (req, res, next) => {
  try {
    const documentID = parseInt(req.params.id, 10);
    const { userID, role } = req.user;

    const result = await query(
      'SELECT DocumentID, UploaderID, StoredFileName FROM MedicalDocuments WHERE DocumentID = @id',
      { id: { type: sql.Int, value: documentID } }
    );

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const doc = result.recordset[0];

    if (role !== 'admin' && doc.UploaderID !== userID) {
      return res.status(403).json({ error: 'Access denied. You do not own this document.' });
    }

    // Delete DB record first
    await query(
      'DELETE FROM MedicalDocuments WHERE DocumentID = @id',
      { id: { type: sql.Int, value: documentID } }
    );

    // Delete file from disk
    const uploadDir = process.env.UPLOAD_PATH || path.join(__dirname, '../uploads');
    const filePath  = path.resolve(path.join(uploadDir, doc.StoredFileName));
    if (filePath.startsWith(path.resolve(uploadDir)) && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await auditLog(userID, 'FILE_DELETE', 'Document', documentID, req);
    logger.info('File deleted', { documentID, by: userID });

    return res.status(200).json({ message: 'Document deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/v1/files ─────────────────────────────────────
// List files: patients see own, doctors see all, admins see all
const listFiles = async (req, res, next) => {
  try {
    const { userID, role } = req.user;
    let params = {};
    let where = '';

    if (role === 'patient') {
      where = 'WHERE m.UploaderID = @uid';
      params.uid = { type: sql.Int, value: userID };
    }

    const result = await query(
      `SELECT m.DocumentID, m.OriginalFileName, m.MimeType, m.FileSizeBytes,
              m.UploadedAt, m.AppointmentID,
              u.FullName AS UploaderName
       FROM MedicalDocuments m
       JOIN Users u ON m.UploaderID = u.UserID
       ${where}
       ORDER BY m.UploadedAt DESC`,
      params
    );

    return res.status(200).json({ documents: result.recordset });
  } catch (err) {
    next(err);
  }
};

module.exports = { uploadFile, downloadFile, deleteFile, listFiles };
