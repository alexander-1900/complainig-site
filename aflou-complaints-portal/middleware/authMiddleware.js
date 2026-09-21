const jwt = require('jsonwebtoken');
require('dotenv').config();

/**
 * AUTHENTICATION MIDDLEWARE
 * Verifies the JWT Bearer Token in the Authorization header.
 */
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  if (!token) {
    return res.status(401).json({ error: 'Access Denied: No token provided.' });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      console.error(`AUTH ERROR: Invalid token attempt from IP ${req.ip}`);
      return res.status(403).json({ error: 'Access Denied: Invalid or expired token.' });
    }
    
    // Attach verified user payload to the request
    req.user = user;
    next();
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
