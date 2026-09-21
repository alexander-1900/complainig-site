const redis = require('redis');
require('dotenv').config();

/**
 * REDIS CLIENT INITIALIZATION
 * Configured for high-performance caching and rate-limit persistence.
 */
const redisClient = redis.createClient({
  url: process.env.REDIS_URL,
  password: process.env.REDIS_PASSWORD
});

redisClient.on('error', (err) => console.error('Redis Client Error', err));
redisClient.on('connect', () => console.log('Redis connected successfully for Rate Limiting.'));

(async () => {
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }
})();

module.exports = redisClient;
