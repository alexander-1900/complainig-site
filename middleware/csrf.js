const csrfGuard = (req, res, next) => {
  const hasCookie = req.cookies && req.cookies.adminToken;
  const authHeader = req.headers.authorization || '';
  const hasBearer = authHeader.startsWith('Bearer ');
  // Only enforce when request relies on cookie (no Bearer). Bearer is CSRF-immune.
  if (!hasCookie || hasBearer) return next();
  const ok =
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    req.headers['x-csrf-guard'] === '1';
  if (!ok) {
    return res.status(403).json({ error: 'CSRF check failed: missing X-Requested-With / X-CSRF-Guard header.' });
  }
  next();
};

module.exports = csrfGuard;
