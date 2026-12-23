const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { AppError } = require('./errorHandler');

const ALLOWED_MIMES = {
  '.xlsx': [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
    'application/zip',
  ],
  '.csv': ['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream'],
  '.docx': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream',
    'application/zip',
  ],
  '.doc': ['application/msword', 'application/octet-stream'],
  '.pdf': ['application/pdf', 'application/octet-stream'],
  '.txt': ['text/plain', 'application/octet-stream'],
};

const safeUnlink = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore cleanup error
    }
  }
};

/**
 * Verify actual file content via magic bytes / header inspection rather than trusting file extension alone.
 */
const verifyUploadedFile = (req, _res, next) => {
  if (!req.file) return next();
  const filePath = req.file.path;
  const ext = path.extname(req.file.originalname).toLowerCase();

  try {
    const stat = fs.statSync(filePath);
    if (stat.size === 0) {
      safeUnlink(filePath);
      return next(new AppError('Uploaded file is empty.', 400));
    }

    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(Math.min(1024, stat.size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);

    if (ext === '.xlsx' || ext === '.docx') {
      // ZIP local file header: PK\x03\x04
      if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) {
        safeUnlink(filePath);
        return next(new AppError(`Invalid or corrupted ${ext.toUpperCase()} file signature.`, 400));
      }
    } else if (ext === '.pdf') {
      if (!buf.slice(0, 5).toString('ascii').startsWith('%PDF-')) {
        safeUnlink(filePath);
        return next(new AppError('Invalid or corrupted PDF file signature.', 400));
      }
    } else if (ext === '.doc') {
      const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      if (buf.length < 8 || !buf.slice(0, 8).equals(ole)) {
        safeUnlink(filePath);
        return next(new AppError('Invalid or corrupted DOC file signature.', 400));
      }
    } else if (ext === '.csv' || ext === '.txt') {
      // Reject binary files (null bytes) or executable headers (PE/ELF)
      const isPE = buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a; // MZ
      const isELF = buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
      if (buf.includes(0x00) || isPE || isELF) {
        safeUnlink(filePath);
        return next(new AppError('Uploaded text/CSV file contains invalid binary or executable content.', 400));
      }
    }

    next();
  } catch (err) {
    safeUnlink(filePath);
    next(new AppError('Failed to verify uploaded file integrity.', 400));
  }
};

const createUploader = (subFolder, allowedExts, maxSizeMB = 10) => {
  const destDir = path.join(__dirname, '..', 'uploads', subFolder);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destDir),
    filename: (_req, file, cb) => {
      const base = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}-${base}`);
    },
  });

  const fileFilter = (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExts.includes(ext)) {
      return cb(new AppError(`Unsupported file type "${ext}". Allowed: ${allowedExts.join(', ')}`, 400));
    }
    const allowedMimes = ALLOWED_MIMES[ext] || [];
    if (file.mimetype && allowedMimes.length > 0 && !allowedMimes.includes(file.mimetype)) {
      return cb(new AppError(`Invalid MIME type "${file.mimetype}" for ${ext} file.`, 400));
    }
    cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: { fileSize: maxSizeMB * 1024 * 1024 },
  });
};

const uploadQuestionBank = createUploader('question-banks', ['.xlsx', '.csv', '.docx'], 10);
const uploadSyllabusDoc = createUploader('syllabi', ['.pdf', '.docx', '.doc', '.txt'], 15);
const uploadTemplateFile = createUploader('templates', ['.xlsx', '.csv'], 10);
const uploadEmailAttachments = createUploader('email-attachments', ['.pdf', '.docx', '.doc', '.xlsx', '.csv', '.txt'], 5);

module.exports = { uploadQuestionBank, uploadSyllabusDoc, uploadTemplateFile, uploadEmailAttachments, verifyUploadedFile, safeUnlink };
