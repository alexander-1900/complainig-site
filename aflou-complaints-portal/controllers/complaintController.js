const Complaint = require('../models/Complaint');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { validatePhone, validateNIN } = require('../utils/validation');
const { sendSuccess, sendError } = require('../utils/response');
const { triggerSecurityAlert } = require('../utils/security');

/**
 * CITIZEN ACTION: SUBMIT COMPLAINT
 * Includes handling for uploaded files and automatic cleanup on failure.
 */
const submitComplaint = async (req, res) => {
  const uploadedFiles = req.files || [];

  try {
    const { fullname, phone, email, subject, description, complaintType, nin, commune, category, address, fn_priority, an_priority } = req.body;

    const priority = (complaintType === 'normal' ? fn_priority : an_priority) || 'normal';

    // Generate unique tracking code
    let trackingCode;
    for (let i = 0; i < 5; i++) {
      trackingCode = `AFLOU-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      if (!(await Complaint.findOne({ where: { trackingCode } }))) break;
    }

    let status = 'pending_secretary';
    let citizenName = null, citizenPhone = null, citizenEmail = null;

    if (complaintType === 'normal') {
      const cleanPhone = validatePhone(phone);
      const cleanNIN = validateNIN(nin);
      if (!fullname || !cleanPhone || !cleanNIN) {
        // Cleanup files if validation fails
        uploadedFiles.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
        return sendError(res, 'Valid Name, Phone, and NIN required.', 400);
      }

      citizenName = fullname;
      citizenPhone = cleanPhone;
      citizenEmail = email || null;
      status = 'pending_governor';
    } else if (complaintType !== 'anonymous') {
      await triggerSecurityAlert(req, 'Illegal complaint type attempt', 'medium');
      uploadedFiles.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
      return sendError(res, 'Invalid complaint type.', 400);
    }

    // Persist complaint
    await Complaint.create({
      trackingCode, 
      complaintType, 
      citizenName, 
      citizenPhone, 
      citizenEmail,
      title: subject, 
      content: description, 
      attachments: uploadedFiles.map(f => f.filename), 
      status, 
      priority,
      metadata: { nin: nin || null, commune, category, address }
    });

    sendSuccess(res, { trackingCode }, 'Complaint submitted successfully.', 201);
  } catch (error) {
    console.error('[CRITICAL] Submission Error:', error);
    
    // CRITICAL: Cleanup files on DB transaction or persistence failure
    uploadedFiles.forEach(f => {
      try { 
        if (fs.existsSync(f.path)) fs.unlinkSync(f.path); 
      } catch (e) { console.error('Cleanup failed:', e); }
    });
    
    sendError(res, 'An internal error occurred during submission.');
  }
};

/**
 * CITIZEN ACTION: TRACK COMPLAINT
 */
const trackComplaint = async (req, res) => {
  try {
    const { code } = req.params;
    const { identifier } = req.body; 

    const complaint = await Complaint.findOne({ where: { trackingCode: code } });

    if (!complaint || (complaint.complaintType === 'normal' && complaint.citizenPhone !== identifier && complaint.metadata.nin !== identifier)) {
      await triggerSecurityAlert(req, 'Suspicious tracking attempt (Enumeration or IDOR)', 'medium');
      return sendError(res, 'Invalid tracking information.', 404);
    }

    sendSuccess(res, { title: complaint.title, status: complaint.status, createdAt: complaint.createdAt });
  } catch (error) {
    console.error('[CRITICAL] Tracking Error:', error);
    sendError(res, 'Failed to retrieve tracking information.');
  }
};

module.exports = { submitComplaint, trackComplaint };
