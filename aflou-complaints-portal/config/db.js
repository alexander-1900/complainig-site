const { Sequelize } = require('sequelize');
require('dotenv').config();

/**
 * DATABASE CONNECTION CONFIGURATION
 * Optimized for high concurrency (1000+ concurrent requests)
 * Using connection pooling to prevent resource exhaustion.
 */
const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    dialect: 'postgres',
    logging: process.env.DB_LOGGING === 'true' ? console.log : false,
    pool: {
      max: 50,         // Maximum number of connections in pool
      min: 10,         // Minimum number of connections in pool
      acquire: 30000,  // Maximum time (ms) to try and get connection before throwing error
      idle: 10000      // Maximum time (ms) that a connection can be idle before being released
    },
    define: {
      timestamps: true, // Automatically handle createdAt and updatedAt
      underscored: true // Use snake_case for database fields (security/consistency standard)
    }
  }
);

/**
 * AUTHENTICATE CONNECTION
 * Ensures the database is reachable before the application starts accepting traffic.
 */
const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log('PostgreSQL Connection has been established successfully with high-concurrency pooling.');
  } catch (error) {
    console.error('Unable to connect to the database:', error);
    process.exit(1); // Exit process with failure
  }
};

module.exports = { sequelize, connectDB };
