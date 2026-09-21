const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config();
const logger = require('./utils/logger');

// Optional cookie-parser (fallback to minimal parser if not installed)
let cookieParser = null;
try {
  cookieParser = require('cookie-parser');
} catch (e) {
  console.warn('[BOOT] cookie-parser not installed, using minimal cookie parser');
}

// Internal Imports
const { connectDB, sequelize } = require('./config/db');
const firewall = require('./middleware/firewall');
require('./models/SecurityLog');
require('./models/BlockedIP');
const apiRoutes = require('./routes/api');
const adminRoutes = require('./routes/admin');

/**
 * SERVER INITIALIZATION
 * Aflou Complaints Portal - Master Integration
 */
const app = express();

// 1. Trust proxy: 1 behind nginx, 0 for direct exposure (prevents XFF spoof -> rate-limit bypass)
const behindProxy = process.env.BEHIND_PROXY !== 'false';
app.set('trust proxy', behindProxy ? 1 : false);
if (process.env.NODE_ENV !== 'production') {
  logger.info({ behindProxy }, '[BOOT] trust proxy configured');
}

// 2. Cookie parsing (needed for httpOnly admin JWT, Bearer still supported)
if (cookieParser) {
  app.use(cookieParser());
} else {
  app.use((req, res, next) => {
    req.cookies = {};
    const header = req.headers.cookie;
    if (header) {
      header.split(';').forEach((part) => {
        const idx = part.indexOf('=');
        if (idx > -1) {
          const k = part.slice(0, idx).trim();
          const v = decodeURIComponent(part.slice(idx + 1).trim());
          if (k) req.cookies[k] = v;
        }
      });
    }
    next();
  });
}

// 3. Security Middleware (Firewall must come early, fail-open on DB outage)
app.use(firewall);

// Request ID for audit correlation
app.use((req, res, next) => {
  req.requestId = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

// 4. Global Security Middlewares
// Helmet: Hardens HTTP headers (CSP, HSTS, NoSniff, etc.)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"]
    }
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  referrerPolicy: { policy: 'no-referrer' }
}));

// CORS: explicit allowlist, same-origin needs no CORS. Fail-closed when unset.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
if (!allowedOrigins.length) {
  logger.warn('[BOOT] ALLOWED_ORIGINS unset: cross-origin credentialed requests will be denied (same-origin unaffected)');
}
const corsOptions = {
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // same-origin / curl / mobile
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('CORS origin denied'));
  },
  methods: 'GET,POST,PATCH,DELETE,OPTIONS',
  allowedHeaders: 'Content-Type,Authorization,X-Requested-With,X-CSRF-Guard,X-Request-Id',
  credentials: true,
  optionsSuccessStatus: 200
};
app.use(cors(corsOptions));

// 3. Payload Parsing & Rate Limiting Controls
// Limits payload size to 10kb to prevent ReDoS and memory exhaustion attacks
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// 4. Static Asset Management
// Admin panel must not be cached/stored; public assets use default caching.
app.use((req, res, next) => {
  if (req.path === '/admin.html' || req.path.startsWith('/js/admin-script.js')) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// Health (no auth, minimal detail, split TTL to avoid DB churn)
let healthCache = { at: 0, body: null, status: 503 };
app.get('/health', async (req, res) => {
  const now = Date.now();
  const ttl = healthCache.body && healthCache.body.ok ? 10000 : 5000;
  if (healthCache.body && (now - healthCache.at) < ttl) {
    return res.status(healthCache.status).json(healthCache.body);
  }
  let db = 'down';
  let redis = 'down';
  try { await sequelize.authenticate(); db = 'up'; } catch (e) {}
  try {
    const rc = require('./config/redis');
    if (rc && rc.isOpen) { await rc.ping(); redis = 'up'; }
  } catch (e) {}
  const ok = db === 'up';
  healthCache = { at: now, body: { ok, db, redis }, status: ok ? 200 : 503 };
  res.status(healthCache.status).json(healthCache.body);
});

// 5. API Route Mounting
app.use('/api', apiRoutes); // Public citizen endpoints
app.use('/aflou-gov-gate', adminRoutes); // Secured admin endpoints (Hidden path)

// 6. Root Redirection
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/index.html'));
});

// 404 JSON (before error handler)
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not found.' });
});

// 7. Global Error-Handling Middleware
// Critical Security Control: Prevents Information Leakage
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const msg = err && err.message ? String(err.message) : '';
  if (msg === 'CORS origin denied') {
    return res.status(403).json({ success: false, error: 'Origin not allowed.' });
  }
  // Handle Multer specific errors (e.g., file size, invalid type)
  if (err && (err.name === 'MulterError' || msg.includes('Invalid file type'))) {
    return res.status(400).json({
      success: false,
      error: msg || 'File upload error'
    });
  }
  if (err && (err.type === 'entity.too.large' || err.status === 413 || msg.includes('too large'))) {
    return res.status(413).json({ success: false, error: 'Payload too large.' });
  }

  // Log the error internally for auditing and debugging (PII-redacted via logger)
  logger.error({
    message: msg,
    stack: process.env.NODE_ENV === 'development' ? err.stack : 'REDACTED',
    path: req.path,
    requestId: req.requestId,
    ip: req.ip
  }, '[INTERNAL ERROR LOG]');

  // Return a generic, safe response to the client
  // Mitigates OWASP Improper Error Handling (Leaking database/system details)
  res.status((err && err.status) || 500).json({
    error: 'Internal Server Error',
    message: 'An unexpected security event or system error occurred. Our IT division has been notified.'
  });
});

/**
 * SERVER STARTUP
 * Synchronizes models and begins listening for traffic.
 */
const PORT = process.env.PORT || 3000;

// Safe sync: no alter in production. One-time missing-column fix runs first.
const syncOptions = { alter: false };

const ensureSchema = async () => {
  try {
    await sequelize.query('ALTER TABLE complaints ADD COLUMN IF NOT EXISTS citizen_email VARCHAR(255);');
    await sequelize.query('CREATE INDEX IF NOT EXISTS idx_security_ip_created ON security_logs (ip_address, created_at);');
    await sequelize.query('CREATE INDEX IF NOT EXISTS idx_complaint_status_created ON complaints (status, created_at);');
  } catch (e) {
    logger.warn({ msg: e.message }, '[BOOT] ensureSchema check failed (may be first boot)');
  }
};

let server = null;
const start = async () => {
  try {
    await connectDB();
    await ensureSchema();
    await sequelize.sync(syncOptions);
    server = app.listen(PORT, () => {
      logger.info('--------------------------------------------------');
      logger.info('Aflou Complaints Portal is ONLINE');
      logger.info({ port: PORT, env: process.env.NODE_ENV || 'production', sync: syncOptions }, 'startup');
      logger.info('--------------------------------------------------');
    });
  } catch (err) {
    logger.error({ err }, 'Failed to sync database');
    process.exit(1);
  }
};

const shutdown = async () => {
  logger.info('SIGTERM received, closing gracefully');
  try { if (server) await new Promise((r) => server.close(r)); } catch (e) {}
  try { await sequelize.close(); } catch (e) {}
  try {
    const rc = require('./config/redis');
    if (rc && rc.isOpen) await rc.quit();
  } catch (e) {}
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

if (require.main === module) start();

module.exports = app;
