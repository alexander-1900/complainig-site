require('dotenv').config();
const { sequelize } = require('./config/db');
const User = require('./models/User');

/**
 * DATABASE SEEDING SCRIPT
 * Initializes the administrative accounts for the Aflou Wilaya.
 * This script should be run once during the initial setup.
 * Passwords MUST come from env (GOV_PASSWORD / SEC_PASSWORD) — never hardcode.
 */
const seedAdminUsers = async () => {
  try {
    // Ensure database connection is active
    await sequelize.authenticate();
    console.log('Database connected for seeding.');

    // Sync models (ensures tables exist)
    await sequelize.sync();

    const govPassword = process.env.GOV_PASSWORD;
    const secPassword = process.env.SEC_PASSWORD;
    if (!govPassword || !secPassword) {
      console.error('Missing GOV_PASSWORD / SEC_PASSWORD env vars. Refusing to seed with defaults.');
      process.exitCode = 1;
      return;
    }

    // 1. Initialize Governor Account
    const [governor, govCreated] = await User.findOrCreate({
      where: { username: 'aflou_governor' },
      defaults: {
        password: govPassword, // Will be hashed automatically by User model hook
        role: 'governor'
      }
    });

    if (govCreated) {
      console.log('SUCCESS: Governor account created (aflou_governor). Change password after first login.');
    } else {
      console.log('NOTICE: Governor account already exists (password not overwritten).');
    }

    // 2. Initialize Secretary Account
    const [secretary, secCreated] = await User.findOrCreate({
      where: { username: 'aflou_secretary' },
      defaults: {
        password: secPassword, // Will be hashed automatically by User model hook
        role: 'secretary'
      }
    });

    if (secCreated) {
      console.log('SUCCESS: Secretary account created (aflou_secretary).');
    } else {
      console.log('NOTICE: Secretary account already exists.');
    }

    console.log('Seeding process completed successfully.');
  } catch (error) {
    console.error('CRITICAL SEEDING ERROR:', error);
    process.exitCode = 1;
  } finally {
    // Close the database connection cleanly, preserving failure exit code
    try {
      await sequelize.close();
    } catch (e) {
      console.error('Seed DB close failed:', e.message);
      process.exitCode = process.exitCode || 1;
    }
    process.exit(process.exitCode || 0);
  }
};

// Execute the seeding
seedAdminUsers();
