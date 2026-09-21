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
      max: parseInt(process.env.DB_POOL_MAX || '20', 10),
      min: parseInt(process.env.DB_POOL_MIN || '2', 10),
      acquire: parseInt(process.env.DB_POOL_ACQUIRE || '30000', 10),
      idle: parseInt(process.env.DB_POOL_IDLE || '10000', 10)
    },
    dialectOptions: {
      connectTimeoutMillis: 10000,
      statement_timeout: 15000,
      idle_in_transaction_session_timeout: 30000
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
