let pino = null;
try { pino = require('pino'); } catch (e) { pino = null; }

const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.nin',
  '*.citizenPhone',
  '*.phone',
  'phone',
  'password',
];

let base;
if (pino) {
  base = pino({
    level: process.env.LOG_LEVEL || 'info',
    redact: { paths: redactPaths, censor: '[REDACTED]' },
  });
} else {
  const fmt = (level, ...args) => {
    const ts = new Date().toISOString();
    if (level === 'error') console.error(`[${ts}] ERROR:`, ...args);
    else if (level === 'warn') console.warn(`[${ts}] WARN:`, ...args);
    else console.log(`[${ts}] INFO:`, ...args);
  };
  base = {
    info: (...a) => fmt('info', ...a),
    warn: (...a) => fmt('warn', ...a),
    error: (...a) => fmt('error', ...a),
    child: () => base,
  };
}

module.exports = base;
