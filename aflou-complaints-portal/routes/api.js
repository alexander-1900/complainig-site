const express = require('express');
const router = express.Router();

const { submitComplaint, trackComplaint } = require('../controllers/complaintController');
const uploadSecure = require('../middleware/uploadSecure');
const { complaintSubmissionLimiter, trackingLookupLimiter } = require('../middleware/rateLimiter');

/**
 * PUBLIC CITIZEN ENDPOINTS
 */

// Submit a new complaint (Rate limited + Secure Upload)
// 'documents' is the expected field name from the frontend
router.post(
  '/submit', 
  complaintSubmissionLimiter, 
  uploadSecure.array('documents', 3), 
  submitComplaint
);

// Track an existing complaint (Rate limited)
router.post(
  '/track/:code', 
  trackingLookupLimiter, 
  trackComplaint
);

module.exports = router;
