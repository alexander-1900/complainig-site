const Complaint = require('../models/Complaint');
const User = require('../models/User');
const jwt = require('jsonwebtoken');

/**
 * ADMIN LOGIN
 * Verifies credentials and returns a JWT token.
 */
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;

    // 1. Find user by username
    const user = await User.findOne({ where: { username } });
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

    res.status(200).json({ token });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ error: 'Internal server error during login.' });
  }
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
    res.status(200).json(complaints);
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
    res.status(200).json(complaints);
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

    res.status(200).json(complaint);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch complaint details.' });
  }
};

/**
 * ADMIN ACTION: DOWNLOAD ATTACHMENT
 * Securely streams files from the disk to the client.
 */
exports.downloadAttachment = async (req, res) => {
  try {
    const { filename } = req.params;
    const filePath = path.join(__dirname, '../storage/attachments', filename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found.' });
    }

    // Performance Optimization: Stream the file instead of reading it into memory
    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      console.error('Streaming error:', err);
      res.status(500).end();
    });
    
    // Set appropriate content type (basic detection)
    const ext = path.extname(filename).toLowerCase();
    const mimeTypes = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    };
    
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    
    stream.pipe(res);
  } catch (error) {
    res.status(500).json({ error: 'Failed to download file.' });
  }
};
