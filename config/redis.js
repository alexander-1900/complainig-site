const redis = require('redis');
require('dotenv').config();

/**
 * REDIS CLIENT INITIALIZATION
 * Configured for high-performance caching and rate-limit persistence.
 */
const redisConfig = {
  url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  socket: {
    connectTimeout: 5000,
    // Stop infinite reconnect storms in dev/test; limiters fall back to memory.
    reconnectStrategy: (retries) => {
      if (process.env.NODE_ENV === 'test') return false;
      if (retries > 5) return false;
      return Math.min(retries * 200, 2000);
    }
  }
};
// Only pass password when non-empty (empty string can trigger AUTH errors)
if (process.env.REDIS_PASSWORD) {
  redisConfig.password = process.env.REDIS_PASSWORD;
}
const redisClient = redis.createClient(redisConfig);

redisClient.on('error', (err) => console.error('Redis Client Error', err));
redisClient.on('connect', () => console.log('Redis connected successfully for Rate Limiting.'));

if (process.env.NODE_ENV !== 'test') {
  (async () => {
    try {
      if (!redisClient.isOpen) {
        await redisClient.connect();
      }
    } catch (err) {
      // Do not crash boot when Redis is down; rate limiters fall back to memory.
      console.error('[REDIS] Initial connect failed, using memory fallback:', err.message);
    }
  })();
} else {
  // In tests: never auto-connect, avoid open handles + async noise. Limiters use memory.
  try { redisClient.on('error', () => {}); } catch (e) {}
}

module.exports = redisClient;
