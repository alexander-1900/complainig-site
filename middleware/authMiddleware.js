const jwt = require('jsonwebtoken');
require('dotenv').config();

const User = require('../models/User');
const userCache = new Map();

/**
 * AUTHENTICATION MIDDLEWARE
 * Verifies the JWT Bearer Token in the Authorization header.
 */
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const bearer = authHeader && authHeader.split(' ')[1]; // Bearer <token>
  const cookieToken = req.cookies && req.cookies.adminToken;
  const token = bearer || cookieToken;

  if (!token) {
    return res.status(401).json({ error: 'Access Denied: No token provided.' });
  }
  if (!process.env.JWT_SECRET) {
    console.error('AUTH ERROR: JWT_SECRET missing');
    return res.status(500).json({ error: 'Server misconfigured.' });
  }

  jwt.verify(token, process.env.JWT_SECRET, async (err, user) => {
    if (err) {
      console.error(`AUTH ERROR: Invalid token attempt from IP ${req.ip}`);
      return res.status(403).json({ error: 'Access Denied: Invalid or expired token.' });
    }

    req.user = user;
    req.authFromCookie = Boolean(cookieToken && !bearer);

    // Re-validate DB on sensitive actions only (cached 60s): process/resolve/download.
    const sensitive =
      req.path.includes('/secretary/process') ||
      req.path.includes('/governor/resolve') ||
      req.path.includes('/attachments/');
    if (!sensitive) return next();

    try {
      const now = Date.now();
      const cached = userCache.get(user.id);
      if (cached && cached.exp > now) {
        if (cached.role !== user.role || cached.username !== user.username) {
          return res.status(403).json({ error: 'Access Denied: role changed, please re-login.' });
        }
        return next();
      }
      const dbUser = await User.findByPk(user.id);
      if (!dbUser || dbUser.username !== user.username || dbUser.role !== user.role) {
        return res.status(403).json({ error: 'Access Denied: account changed, please re-login.' });
      }
      userCache.set(user.id, { role: dbUser.role, username: dbUser.username, exp: now + 60 * 1000 });
      return next();
    } catch (e) {
      console.error('AUTH revalidation failed (fail-closed):', e.message);
      return res.status(503).json({ error: 'Auth store unavailable, retry shortly.' });
    }
  });
};

/**
 * ROLE-BASED ACCESS CONTROL (RBAC) WRAPPER
 * Restricts access based on user role (governor vs secretary).
 * @param {Array<string>} allowedRoles 
 */
const checkRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      console.warn(`SECURITY WARNING: Unauthorized access attempt by ${req.user ? req.user.username : 'Unknown'} (Role: ${req.user ? req.user.role : 'None'}) to ${req.originalUrl}`);
      
      return res.status(403).json({ 
        error: 'Forbidden: You do not have the required permissions for this action.' 
      });
    }
    next();
  };
};

module.exports = {
  authenticateToken,
  checkRole
};
