const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

// Use the existing directory as per project structure
const UPLOAD_DIR = path.join(__dirname, '../storage/attachments');

// Ensure directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    // Filename obfuscation
    const ext = path.extname(file.originalname).toLowerCase();
    const fileName = crypto.randomBytes(16).toString('hex') + ext;
    cb(null, fileName);
  }
});

const fileFilter = (req, file, cb) => {
  // Dual-verification: MIME type + Extension (5 files, images + PDF + Office)
  const allowedTypes = [
    'image/jpeg', 'image/png', 'image/jpg', 'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ];
  const allowedExts = ['.jpg', '.jpeg', '.png', '.pdf', '.doc', '.docx', '.xls', '.xlsx'];

  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedTypes.includes(file.mimetype) && allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only JPG, PNG, PDF, Word and Excel are allowed.'), false);
  }
};

const uploadSecure = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 5, // Max 5 files per request (matches frontend promise)
    fields: 20, // ~12 text fields + margin
    fieldNameSize: 200,
    fieldSize: 20000, // 10k description + margin; multipart bypasses express.json 10kb
    parts: 25 // fields + files + margin (5 files + ~12 fields = ~17)
  }
});

module.exports = uploadSecure;
