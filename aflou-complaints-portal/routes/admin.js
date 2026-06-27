const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticateToken, checkRole } = require('../middleware/authMiddleware');
const { adminLoginLimiter } = require('../middleware/rateLimiter');

/**
 * ADMINISTRATIVE GATEWAY
 * Secured by JWT and RBAC
 */

// Public Login within the Admin Gateway (Protected by Rate Limiter)
router.post('/login', adminLoginLimiter, adminController.login);

// Apply global authentication to remaining routes
router.use(authenticateToken);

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
