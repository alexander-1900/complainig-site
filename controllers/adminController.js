const Complaint = require('../models/Complaint');
const User = require('../models/User');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const { normalizeUsername } = require('../utils/validation');

const UPLOAD_DIR = path.resolve(__dirname, '../storage/attachments');

// Backwards-compat: old rows stored attachments as ["file.jpg"], new as [{filename,...}]
const normalizeAttachmentsForClient = (attachments) => {
  if (!Array.isArray(attachments)) return [];
  return attachments.map((att) => {
    if (typeof att === 'string') return { filename: att, originalName: att };
    return att;
  });
};

const complaintToJSON = (c) => {
  const json = c.toJSON ? c.toJSON() : c;
  return { ...json, attachments: normalizeAttachmentsForClient(json.attachments) };
};

/**
 * ADMIN LOGIN
 * Verifies credentials and returns a JWT token.
 */
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!process.env.JWT_SECRET) {
      console.error('Login Error: JWT_SECRET missing');
      return res.status(500).json({ error: 'Server misconfigured.' });
    }

    // 1. Find user by username (normalize like model setter)
    const cleanUsername = normalizeUsername(username || '');
    const user = await User.findOne({ where: { username: cleanUsername } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    // 2. Verify password
    const isMatch = await user.validPassword(password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    // 3. Generate JWT
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
    );

    // Dual-auth: httpOnly cookie + token in body (backwards-compat for old admin UI)
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('adminToken', token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'strict',
      maxAge: 60 * 60 * 1000,
      path: '/'
    });

    res.status(200).json({ token, role: user.role, username: user.username });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ error: 'Internal server error during login.' });
  }
};

exports.logout = async (req, res) => {
  res.clearCookie('adminToken', { path: '/' });
  res.status(200).json({ success: true, message: 'Logged out.' });
};

exports.me = async (req, res) => {
  // req.user set by authenticateToken
  res.status(200).json({ id: req.user.id, username: req.user.username, role: req.user.role });
};

/**
 * SECRETARY ACTION: GET DASHBOARD
 * View ONLY anonymous complaints pending screening.
 */
exports.getSecretaryDashboard = async (req, res) => {
  try {
    const complaints = await Complaint.findAll({
      where: { status: 'pending_secretary' },
      order: [['createdAt', 'DESC']]
    });
    res.status(200).json(complaints.map(complaintToJSON));
  } catch (error) {
    res.status(500).json({ error: 'Failed to load secretary dashboard.' });
  }
};

/**
 * SECRETARY ACTION: SCREEN COMPLAINT
 * Approve (send to Governor) or Reject (mark as Spam).
 */
exports.processSecretaryAction = async (req, res) => {
  try {
    const { id, action } = req.body; // action: 'approve' or 'reject'
    
    const complaint = await Complaint.findOne({
      where: { id, status: 'pending_secretary' }
    });

    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found or already processed.' });
    }

    if (action === 'approve') {
      complaint.status = 'pending_governor';
    } else if (action === 'reject') {
      complaint.status = 'spam';
    } else {
      return res.status(400).json({ error: 'Invalid action.' });
    }

    await complaint.save();
    res.status(200).json({ message: `Complaint successfully ${action}ed.` });
  } catch (error) {
    res.status(500).json({ error: 'Failed to process secretary action.' });
  }
};

/**
 * GOVERNOR ACTION: GET DASHBOARD
 * View ALL complaints approved for final resolution, including archived ones.
 */
exports.getGovernorDashboard = async (req, res) => {
  try {
    const { Op } = require('sequelize');
    const complaints = await Complaint.findAll({
      where: {
        status: { [Op.in]: ['pending_governor', 'resolved'] }
      },
      order: [
        ['status', 'ASC'], // Pending first
        ['createdAt', 'DESC']
      ]
    });
    res.status(200).json(complaints.map(complaintToJSON));
  } catch (error) {
    res.status(500).json({ error: 'Failed to load governor dashboard.' });
  }
};

/**
 * GOVERNOR ACTION: RESOLVE COMPLAINT
 * Mark the case as finished.
 */
exports.resolveGovernorComplaint = async (req, res) => {
  try {
    const { id } = req.params;

    const complaint = await Complaint.findOne({
      where: { id, status: 'pending_governor' }
    });

    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found or not in governor queue.' });
    }

    complaint.status = 'resolved';
    await complaint.save();

    res.status(200).json({ message: 'Complaint resolved and archived.' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to resolve complaint.' });
  }
};

/**
 * ADMIN ACTION: GET SINGLE COMPLAINT
 * Fetch full details for a specific ID.
 */
exports.getComplaintById = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.user;
    
    const complaint = await Complaint.findByPk(id);

    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    // SECURITY: BOLA Protection
    // Secretary can only view complaints that are in their queue (pending_secretary)
    if (role === 'secretary' && complaint.status !== 'pending_secretary') {
      console.warn(`SECURITY ALERT: Secretary ${req.user.username} attempted to view unauthorized complaint ${id}`);
      return res.status(403).json({ error: 'Forbidden: You do not have access to this case.' });
    }

    res.status(200).json(complaintToJSON(complaint));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch complaint details.' });
  }
};

/**
 * ADMIN ACTION: DOWNLOAD ATTACHMENT
 * Securely streams files from the disk to the client.
 */
const SAFE_FILENAME_RE = /^[a-f0-9-]{32,40}\.(jpg|jpeg|png|pdf|doc|docx|xls|xlsx)$/i;

exports.downloadAttachment = async (req, res) => {
  try {
    const { filename } = req.params;
    if (typeof filename !== 'string' || !filename || filename.includes('\0')) {
      return res.status(400).json({ error: 'Invalid filename.' });
    }
    // Block traversal: strict allowlist (uploadSecure only creates these names)
    if (!SAFE_FILENAME_RE.test(filename)) {
      return res.status(400).json({ error: 'Invalid filename.' });
    }
    const filePath = path.resolve(UPLOAD_DIR, filename);
    if (!filePath.startsWith(UPLOAD_DIR + path.sep) && filePath !== path.join(UPLOAD_DIR, filename)) {
      return res.status(400).json({ error: 'Invalid filename.' });
    }

    // Ownership: filename must be referenced by a complaint the role may access.
    // Secretary may only fetch files from pending_secretary complaints.
    try {
      const { sequelize } = require('../config/db');
      const [rows] = await sequelize.query(
        "SELECT id, status, attachments FROM complaints WHERE attachments::text LIKE :like LIMIT 20",
        { replacements: { like: `%${filename}%` } }
      );
      const linked = (rows || []).filter((r) => {
        const atts = Array.isArray(r.attachments) ? r.attachments : [];
        return atts.some((a) => (typeof a === 'string' ? a === filename : a && a.filename === filename));
      });
      if (!linked.length) {
        return res.status(404).json({ error: 'File not found.' });
      }
      if (req.user && req.user.role === 'secretary' && !linked.some((r) => r.status === 'pending_secretary')) {
        console.warn(`SECURITY ALERT: Secretary ${req.user.username} attempted unauthorized download ${filename}`);
        return res.status(403).json({ error: 'Forbidden: You do not have access to this file.' });
      }
    } catch (e) {
      console.error('Download ownership check failed:', e.message);
      return res.status(503).json({ error: 'File store unavailable, retry shortly.' });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found.' });
    }

    // Performance Optimization: Stream the file instead of reading it into memory
    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      console.error('Streaming error:', err);
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });

    // Set appropriate content type (basic detection)
    const ext = path.extname(filename).toLowerCase();
    const mimeTypes = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };

    const safeName = path.basename(filename).replace(/"/g, '');
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // Audit trail (low severity, never blocks). Best-effort only.
    try {
      const SecurityLog = require('../models/SecurityLog');
      SecurityLog.create({
        ip_address: req.ip,
        attempted_route: `${req.originalUrl} by ${req.user ? req.user.username : 'unknown'}`,
        severity: 'low',
        reason: `Attachment download: ${safeName}`
      }).catch(() => {});
    } catch (e) {}

    stream.pipe(res);
  } catch (error) {
    console.error('Download error:', error.message);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to download file.' });
  }
};
