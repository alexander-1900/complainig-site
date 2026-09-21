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
  // Dual-verification: MIME type + Extension
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
  const allowedExts = ['.jpg', '.jpeg', '.png', '.pdf'];
  
  const ext = path.extname(file.originalname).toLowerCase();
  
  if (allowedTypes.includes(file.mimetype) && allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only JPG, PNG, and PDF are allowed.'), false);
  }
};

const uploadSecure = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 3 // Max 3 files per request
  }
});

module.exports = uploadSecure;
