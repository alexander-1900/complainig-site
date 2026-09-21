const rateLimit = require('express-rate-limit');
const redisClient = require('../config/redis');

let RedisStore = null;
try {
  ({ RedisStore } = require('rate-limit-redis'));
} catch (e) {
  console.error('[RATE-LIMIT] rate-limit-redis unavailable, using memory store:', e.message);
}

// Fail-open to MemoryStore when Redis is down/unconnected so API stays up.
const buildStore = () => {
  try {
    if (RedisStore && redisClient && redisClient.isOpen) {
      return new RedisStore({
        sendCommand: (...args) => redisClient.sendCommand(args),
      });
    }
  } catch (e) {
    console.error('[RATE-LIMIT] RedisStore init failed, falling back to memory:', e.message);
  }
  return undefined; // express-rate-limit defaults to MemoryStore
};

const makeLimiter = (store, { windowMs, max, message }) => rateLimit({
  ...(store ? { store } : {}),
  windowMs,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message,
});

const submitStore = buildStore();
const trackStore = buildStore();
const loginStore = buildStore();

/**
 * CITIZEN COMPLAINT SUBMISSION RATE LIMITER
 */
const complaintSubmissionLimiter = makeLimiter(submitStore, {
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 10,
  message: {
    error: "Too many complaints submitted. To prevent spam, please wait 5 minutes before submitting another."
  }
});

/**
 * TRACKING LOOKUP RATE LIMITER
 * Restricts to 20 requests per minute per IP.
 */
const trackingLookupLimiter = makeLimiter(trackStore, {
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 20,
  message: {
    error: "Too many tracking attempts. Please try again later."
  }
});

/**
 * ADMIN LOGIN RATE LIMITER
 * Prevents brute-force attacks on official accounts.
 */
const adminLoginLimiter = makeLimiter(loginStore, {
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per 15 mins
  message: {
    error: "Too many login attempts. Access to this IP has been temporarily restricted for security."
  }
});

module.exports = {
  complaintSubmissionLimiter,
  trackingLookupLimiter,
  adminLoginLimiter
};
