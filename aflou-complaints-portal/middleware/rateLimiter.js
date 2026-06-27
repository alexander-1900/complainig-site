const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const redisClient = require('../config/redis');

/**
 * CITIZEN COMPLAINT SUBMISSION RATE LIMITER
 * Restricts to 1 submission per 5 minutes per IP.
 */
const complaintSubmissionLimiter = rateLimit({
  store: new RedisStore({
    sendCommand: (...args) => redisClient.sendCommand(args),
  }),
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 10, // Increased for testing
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many complaints submitted. To prevent spam, please wait 5 minutes before submitting another."
  }
});

/**
 * TRACKING LOOKUP RATE LIMITER
 * Restricts to 20 requests per minute per IP.
 */
const trackingLookupLimiter = rateLimit({
  store: new RedisStore({
    sendCommand: (...args) => redisClient.sendCommand(args),
  }),
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 20, 
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many tracking attempts. Please try again later."
  }
});

/**
 * ADMIN LOGIN RATE LIMITER
 * Prevents brute-force attacks on official accounts.
 */
const adminLoginLimiter = rateLimit({
  store: new RedisStore({
    sendCommand: (...args) => redisClient.sendCommand(args),
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 failed attempts per 15 mins
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many login attempts. Access to this IP has been temporarily restricted for security."
  }
});

module.exports = {
  complaintSubmissionLimiter,
  trackingLookupLimiter,
  adminLoginLimiter
};
