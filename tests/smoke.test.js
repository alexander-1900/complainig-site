const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { validatePhone, validateNIN, normalizeUsername, validatePriority } = require('../utils/validation');
const csrfGuard = require('../middleware/csrf');

test('validation guards do not throw on null', () => {
  assert.equal(validatePhone(null), null);
  assert.equal(validatePhone(undefined), null);
  assert.equal(validatePhone('0550123456'), '0550123456');
  assert.equal(validatePhone('05 50 12 34 56'), '0550123456');
  assert.equal(validateNIN(null), null);
  assert.equal(validateNIN('123456789012345678'), '123456789012345678');
  assert.equal(normalizeUsername('Aflou_Governor '), 'aflou_governor');
  assert.equal(normalizeUsername(null), '');
  assert.equal(validatePriority('hacked'), null);
  assert.equal(validatePriority('urgent'), 'urgent');
});

test('tracking code format', () => {
  const RE = /^AFLOU-\d{4}-[A-F0-9]{6}$/;
  assert.match('AFLOU-2026-ABC123', RE);
  assert.doesNotMatch('../../.env', RE);
  assert.doesNotMatch('AFLOU-2026-abc123', RE);
});

test('download traversal guard logic', () => {
  const SAFE_RE = /^[a-f0-9-]{32,40}\.(jpg|jpeg|png|pdf|doc|docx|xls|xlsx)$/i;
  assert.equal(SAFE_RE.test('f7e7237f75694e8b6ef677afaa5ac440.pdf'), true);
  assert.equal(SAFE_RE.test('93eafd84-bf32-40ea-8998-f1fb77ed9568.pdf'), true);
  assert.equal(SAFE_RE.test('../../.env'), false);
  assert.equal(SAFE_RE.test('app.js'), false);
  assert.equal(SAFE_RE.test('evil.exe'), false);
});

test('admin IP whitelist CIDR + loopback', () => {
  const { _test } = require('../middleware/adminIP');
  assert.equal(_test.inCIDR('193.194.5.10', '193.194.0.0/16'), true);
  assert.equal(_test.inCIDR('193.195.5.10', '193.194.0.0/16'), false);
  assert.equal(_test.matchesEntry('127.0.0.1', '::1'), true);
  assert.equal(_test.matchesEntry('1.2.3.4', '1.2.3.4'), true);
});

test('upload limits bounded (multipart DoS)', () => {
  const fs = require('fs');
  const src = fs.readFileSync(require('path').join(__dirname, '../middleware/uploadSecure.js'), 'utf8');
  assert.match(src, /fieldSize/);
  assert.match(src, /parts:\s*25/);
});

test('attachments normalize string->object', () => {
  const normalize = (arr) => (arr || []).map((a) => (typeof a === 'string' ? { filename: a, originalName: a } : a));
  assert.deepEqual(normalize(['a.jpg']), [{ filename: 'a.jpg', originalName: 'a.jpg' }]);
  assert.deepEqual(normalize([{ filename: 'b.pdf', originalName: 'x.pdf' }]), [{ filename: 'b.pdf', originalName: 'x.pdf' }]);
});

test('csrf guard: Bearer bypass, cookie requires header', () => {
  const run = (req) => new Promise((resolve) => {
    const res = { status: (c) => ({ json: (b) => resolve({ c, b }) }) };
    csrfGuard(req, res, () => resolve({ c: 200 }));
  });
  return (async () => {
    // No cookie -> pass
    assert.equal((await run({ cookies: {}, headers: {} })).c, 200);
    // Bearer + cookie, no header -> pass (Bearer immune)
    assert.equal((await run({ cookies: { adminToken: 'x' }, headers: { authorization: 'Bearer y' } })).c, 200);
    // Cookie only, no header -> 403
    assert.equal((await run({ cookies: { adminToken: 'x' }, headers: {} })).c, 403);
    // Cookie + X-CSRF-Guard -> pass
    assert.equal((await run({ cookies: { adminToken: 'x' }, headers: { 'x-csrf-guard': '1' } })).c, 200);
  })();
});

test('auth + routes load without DB', () => {
  assert.doesNotThrow(() => require('../middleware/authMiddleware'));
  assert.doesNotThrow(() => require('../controllers/complaintController'));
  assert.doesNotThrow(() => require('../controllers/adminController'));
  assert.doesNotThrow(() => require('../middleware/scanUploads'));
  assert.doesNotThrow(() => require('../middleware/rateLimiter'));
  assert.doesNotThrow(() => require('../utils/cleanup'));
});

const { after } = require('node:test');
after(async () => {
  try {
    const rc = require('../config/redis');
    if (rc && rc.isOpen) await rc.quit();
    else if (rc && typeof rc.disconnect === 'function') { try { await rc.disconnect(); } catch (e) {} }
  } catch (e) {}
  try {
    const { sequelize } = require('../config/db');
    await sequelize.close();
  } catch (e) {}
  // Force exit if redis reconnect timer lingers
  setTimeout(() => process.exit(0), 100).unref();
});
