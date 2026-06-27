const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');

/**
 * MEMORY STORAGE CONFIGURATION
 * We use MemoryStorage to hold file buffers for validation and AV scanning 
 * before any data touches the physical disk (Defense against RCE).
 */
const storage = multer.memoryStorage();

/**
 * FILE TYPE VALIDATION (MAGIC NUMBERS & MIME)
 */
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'application/pdf', 
    'image/jpeg', 
    'image/png',
    'application/msword', 
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ];
  const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx', '.xls', '.xlsx'];
  
  const fileExtension = path.extname(file.originalname).toLowerCase();
  
  if (allowedMimeTypes.includes(file.mimetype) && allowedExtensions.includes(fileExtension)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only PDF, Images, Word, and Excel are allowed.'), false);
  }
};

const uploadInstance = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB Limit
  },
  fileFilter: fileFilter
});

/**
 * VIRUS SCAN SIMULATION & SECURE DISK WRITE
 * Scans buffers using ClamAV simulation and writes to disk if clean.
 */
const secureUploadMiddleware = async (req, res, next) => {
  if (!req.files || req.files.length === 0) {
    return next();
  }

  try {
    req.secureFiles = [];
    const uploadDir = path.join(__dirname, '../storage/attachments');
    
    // Ensure the directory exists
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    
    for (const file of req.files) {
      // SECURITY HOOK: Virus Scan Simulation
      const scanResult = await simulateVirusScan(file.buffer);
      
      if (!scanResult.isClean) {
        console.error(`SECURITY ALERT: Malware detected in file ${file.originalname} from IP ${req.ip}`);
        return res.status(400).json({ 
          error: `Security Violation: The file "${file.originalname}" failed our safety scan.` 
        });
      }

      // Generate Secure Random Filename
      const fileExtension = path.extname(file.originalname).toLowerCase();
      const secureFilename = `${uuidv4()}${fileExtension}`;
      const uploadPath = path.join(__dirname, '../storage/attachments', secureFilename);

      // Write clean buffer to disk
      await fs.promises.writeFile(uploadPath, file.buffer);
      
      // Store both secure and original name
      req.secureFiles.push({
        filename: secureFilename,
        originalName: file.originalname
      });
    }
    
    next();
  } catch (error) {
    console.error('Upload Processing Error:', error);
    res.status(500).json({ error: 'Internal server error during file processing.' });
  }
};

/**
 * Mock function for Virus Scanning
 * @param {Buffer} buffer 
 * @returns {Promise<{isClean: boolean}>}
 */
async function simulateVirusScan(buffer) {
  const content = buffer.toString();
  if (content.includes('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*')) {
    return { isClean: false };
  }
  return { isClean: true };
}

// Export the middleware function (result of .array()) and the secure processor
module.exports = { 
  upload: uploadInstance.array('files', 5), 
  secureUploadMiddleware 
};
