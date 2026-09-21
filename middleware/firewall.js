const BlockedIP = require('../models/BlockedIP');
const { Op } = require('sequelize');

const firewall = async (req, res, next) => {
  const ip = req.ip;

  try {
    const blocked = await BlockedIP.findOne({
      where: {
        ip_address: ip,
        expires_at: { [Op.gt]: new Date() }
      }
    });

    if (blocked) {
      return res.status(403).json({ success: false, error: 'Forbidden: IP access blocked due to security policy.' });
    }
  } catch (err) {
    // Fail-open for availability (DB cold-start / outage), but log loudly.
    console.error('[FIREWALL] BlockedIP lookup failed, allowing request:', err.message);
  }

  next();
};

module.exports = firewall;
