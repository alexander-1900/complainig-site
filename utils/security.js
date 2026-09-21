const SecurityLog = require('../models/SecurityLog');
const BlockedIP = require('../models/BlockedIP');
const { Op } = require('sequelize');

const triggerSecurityAlert = async (req, reason, severity = 'medium') => {
  const ip = req ? req.ip : 'unknown';

  try {
    await SecurityLog.create({
      ip_address: ip,
      attempted_route: req ? req.originalUrl : 'unknown',
      severity,
      reason
    });

    // Only medium/high count toward auto-block; low (e.g. tracking typos) never blocks.
    if (severity === 'low') return;

    // Threshold: 5 medium/high severity logs within 10 minutes
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const logCount = await SecurityLog.count({
      where: {
        ip_address: ip,
        severity: { [Op.in]: ['medium', 'high'] },
        createdAt: { [Op.gt]: tenMinutesAgo }
      }
    });

    if (logCount >= 5) {
      await BlockedIP.upsert({
        ip_address: ip,
        reason: 'Automated threshold trigger: Multiple security violations',
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
      });
    }
  } catch (e) {
    // Never let audit logging crash the request path.
    console.error('[SECURITY] triggerSecurityAlert failed:', e.message);
  }
};

module.exports = { triggerSecurityAlert };
