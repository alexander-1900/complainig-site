const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');

const UPLOAD_DIR = path.resolve(__dirname, '../storage/attachments');

// Dry-run by default. Pass { execute: true } to delete.
// Retention defaults are conservative; confirm legal hold before shortening.
const cleanup = async ({ execute = false, securityDays = 180, blockedDays = 7, orphanHours = 24 } = {}) => {
  const { sequelize } = require('../config/db');
  const report = { deletedLogs: 0, deletedBlocks: 0, deletedFiles: [], dryRun: !execute };

  const cutoffLogs = new Date(Date.now() - securityDays * 24 * 60 * 60 * 1000);
  const cutoffBlocks = new Date(Date.now() - blockedDays * 24 * 60 * 60 * 1000);

  const [[logCount]] = await sequelize.query(
    'SELECT COUNT(*)::int AS c FROM security_logs WHERE created_at < :cutoff',
    { replacements: { cutoff: cutoffLogs } }
  ).catch(() => [[{ c: 0 }]]);
  report.logCandidates = logCount ? logCount.c : 0;

  if (execute) {
    const SecurityLog = require('../models/SecurityLog');
    const BlockedIP = require('../models/BlockedIP');
    report.deletedLogs = await SecurityLog.destroy({ where: { createdAt: { [Op.lt]: cutoffLogs } } }).catch(() => 0);
    report.deletedBlocks = await BlockedIP.destroy({ where: { expires_at: { [Op.lt]: cutoffBlocks } } }).catch(() => 0);
  }

  // Orphan files: on disk but not referenced in complaints.attachments
  try {
    const Complaint = require('../models/Complaint');
    const rows = await Complaint.findAll({ attributes: ['attachments'] });
    const referenced = new Set();
    rows.forEach((r) => {
      (r.attachments || []).forEach((a) => {
        const fn = typeof a === 'string' ? a : a.filename;
        if (fn) referenced.add(fn);
      });
    });
    const cutoffFile = Date.now() - orphanHours * 60 * 60 * 1000;
    const entries = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR) : [];
    for (const name of entries) {
      if (name === '.gitkeep') continue;
      if (referenced.has(name)) continue;
      const fp = path.join(UPLOAD_DIR, name);
      try {
        const st = fs.statSync(fp);
        if (st.mtimeMs < cutoffFile) {
          if (execute) fs.unlinkSync(fp);
          report.deletedFiles.push(name);
        }
      } catch (e) {}
    }
  } catch (e) {
    report.filesError = e.message;
  }

  return report;
};

if (require.main === module) {
  const execute = process.argv.includes('--execute');
  cleanup({ execute }).then((r) => {
    console.log(JSON.stringify(r, null, 2));
    process.exit(0);
  }).catch((e) => { console.error(e); process.exit(1); });
}

module.exports = cleanup;
