const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticateToken, checkRole } = require('../middleware/authMiddleware');
const csrfGuard = require('../middleware/csrf');
const adminIP = require('../middleware/adminIP');
const { adminLoginLimiter } = require('../middleware/rateLimiter');

/**
 * ADMINISTRATIVE GATEWAY
 * Secured by JWT and RBAC
 */

// Defense-in-depth IP gate (nginx allow/deny remains primary).
// Skips automatically when ADMIN_IP_WHITELIST is unset.
router.use(adminIP);

// Public Login within the Admin Gateway (Protected by Rate Limiter)
router.post('/login', adminLoginLimiter, adminController.login);

// Apply global authentication + CSRF guard (cookie-auth) to remaining routes
router.get('/me', authenticateToken, adminController.me);
router.post('/logout', authenticateToken, csrfGuard, adminController.logout);
router.use(authenticateToken, csrfGuard);

// --- SECRETARY ROUTES ---
router.get(
  '/secretary/dashboard', 
  checkRole(['secretary']), 
  adminController.getSecretaryDashboard
);

router.post(
  '/secretary/process', 
  checkRole(['secretary']), 
  adminController.processSecretaryAction
);

// --- GOVERNOR ROUTES ---
router.get(
  '/governor/dashboard', 
  checkRole(['governor']), 
  adminController.getGovernorDashboard
);

router.patch(
  '/governor/resolve/:id', 
  checkRole(['governor']), 
  adminController.resolveGovernorComplaint
);

// --- GENERAL ADMIN ROUTES ---
router.get(
  '/complaint/:id',
  checkRole(['governor', 'secretary']),
  adminController.getComplaintById
);

router.get(
  '/attachments/:filename',
  checkRole(['governor', 'secretary']),
  adminController.downloadAttachment
);

module.exports = router;
