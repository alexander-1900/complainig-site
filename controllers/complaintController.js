const Complaint = require('../models/Complaint');
const crypto = require('crypto');
const fs = require('fs');
const { validatePhone, validateNIN, validatePriority } = require('../utils/validation');
const { sendSuccess, sendError } = require('../utils/response');
const { triggerSecurityAlert } = require('../utils/security');

const TRACKING_CODE_RE = /^AFLOU-\d{4}-[A-F0-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cleanupFiles = (files) => {
  (files || []).forEach((f) => {
    try {
      if (f && f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
    } catch (e) { console.error('Cleanup failed:', e.message); }
  });
};

const normalizeAttachments = (files) => {
  return (files || []).map((f) => ({
    filename: f.filename,
    originalName: f.originalname,
    mimetype: f.mimetype,
    size: f.size
  }));
};

/**
 * CITIZEN ACTION: SUBMIT COMPLAINT
 * Includes handling for uploaded files and automatic cleanup on failure.
 */
const submitComplaint = async (req, res) => {
  const uploadedFiles = req.files || [];

  try {
    const { fullname, phone, email, subject, description, complaintType, nin, commune, category, address, fn_priority, an_priority } = req.body;

    const rawPriority = (complaintType === 'normal' ? fn_priority : an_priority) || 'normal';
    const priority = validatePriority(rawPriority);
    if (!priority) {
      cleanupFiles(uploadedFiles);
      return sendError(res, 'Invalid priority value.', 400);
    }

    // Basic content validation -> 400, not 500 from Sequelize
    if (typeof subject !== 'string' || subject.trim().length < 5 || subject.trim().length > 255) {
      cleanupFiles(uploadedFiles);
      return sendError(res, 'Subject must be 5-255 characters.', 400);
    }
    if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 10000) {
      cleanupFiles(uploadedFiles);
      return sendError(res, 'Description must be 10-10000 characters.', 400);
    }

    // Generate unique tracking code (fail cleanly on persistent collision)
    let trackingCode = null;
    for (let i = 0; i < 5; i++) {
      const candidate = `AFLOU-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      if (!(await Complaint.findOne({ where: { trackingCode: candidate } }))) {
        trackingCode = candidate;
        break;
      }
    }
    if (!trackingCode) {
      cleanupFiles(uploadedFiles);
      return sendError(res, 'Could not generate tracking code, please retry.', 500);
    }

    let status = 'pending_secretary';
    let citizenName = null, citizenPhone = null, citizenEmail = null;
    let cleanNIN = null;

    if (complaintType === 'normal') {
      const cleanPhone = validatePhone(phone);
      cleanNIN = validateNIN(nin);
      if (!fullname || typeof fullname !== 'string' || !fullname.trim() || !cleanPhone || !cleanNIN) {
        cleanupFiles(uploadedFiles);
        return sendError(res, 'Valid Name, Phone, and NIN required.', 400);
      }
      if (email && (typeof email !== 'string' || !EMAIL_RE.test(email.trim()))) {
        cleanupFiles(uploadedFiles);
        return sendError(res, 'Invalid email format.', 400);
      }

      citizenName = fullname.trim();
      citizenPhone = cleanPhone;
      citizenEmail = email ? email.trim() : null;
      status = 'pending_governor';
    } else if (complaintType !== 'anonymous') {
      await triggerSecurityAlert(req, 'Illegal complaint type attempt', 'medium');
      cleanupFiles(uploadedFiles);
      return sendError(res, 'Invalid complaint type.', 400);
    }

    // Persist complaint (attachments as objects for admin UI)
    try {
      await Complaint.create({
        trackingCode,
        complaintType,
        citizenName,
        citizenPhone,
        citizenEmail,
        title: subject.trim(),
        content: description.trim(),
        attachments: normalizeAttachments(uploadedFiles),
        status,
        priority,
        metadata: { nin: complaintType === 'normal' ? cleanNIN : null, commune, category, address }
      });
    } catch (dbErr) {
      cleanupFiles(uploadedFiles);
      if (dbErr && dbErr.name === 'SequelizeValidationError') {
        return sendError(res, dbErr.errors.map((e) => e.message).join(', '), 400);
      }
      throw dbErr;
    }

    sendSuccess(res, { trackingCode }, 'Complaint submitted successfully.', 201);
  } catch (error) {
    console.error('[CRITICAL] Submission Error:', error);
    cleanupFiles(uploadedFiles);
    sendError(res, 'An internal error occurred during submission.');
  }
};

/**
 * CITIZEN ACTION: TRACK COMPLAINT
 */
const trackComplaint = async (req, res) => {
  try {
    const rawCode = req.params.code;
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const rawIdentifier = req.body ? req.body.identifier : undefined;
    const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.replace(/\s/g, '').trim()
      : (rawIdentifier != null ? String(rawIdentifier).trim() : '');

    if (!TRACKING_CODE_RE.test(code)) {
      return sendError(res, 'Invalid tracking information.', 404);
    }

    const complaint = await Complaint.findOne({ where: { trackingCode: code } });

    if (!complaint) {
      await triggerSecurityAlert(req, 'Tracking attempt for unknown code', 'low');
      return sendError(res, 'Invalid tracking information.', 404);
    }

    if (complaint.complaintType === 'normal') {
      const metaNIN = complaint.metadata && complaint.metadata.nin ? String(complaint.metadata.nin).trim() : '';
      if (!identifier || (complaint.citizenPhone !== identifier && metaNIN !== identifier)) {
        await triggerSecurityAlert(req, 'Suspicious tracking attempt (Enumeration or IDOR)', 'low');
        return sendError(res, 'Invalid tracking information.', 404);
      }
    }

    sendSuccess(res, { title: complaint.title, status: complaint.status, createdAt: complaint.createdAt });
  } catch (error) {
    console.error('[CRITICAL] Tracking Error:', error);
    sendError(res, 'Failed to retrieve tracking information.');
  }
};

module.exports = { submitComplaint, trackComplaint };
