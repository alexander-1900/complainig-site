const BlockedIP = require('../models/BlockedIP');
const { Op } = require('sequelize');

const firewall = async (req, res, next) => {
  const ip = req.ip;

  const blocked = await BlockedIP.findOne({
    where: {
      ip_address: ip,
      expires_at: { [Op.gt]: new Date() }
    }
  });

  if (blocked) {
    return res.status(403).json({ success: false, error: 'Forbidden: IP access blocked due to security policy.' });
  }

  next();
};

module.exports = firewall;
