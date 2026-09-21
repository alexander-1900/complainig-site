const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/db');
const bcrypt = require('bcryptjs');

class User extends Model {
  /**
   * INSTANCE METHOD: validPassword
   * Securely compares the provided password with the stored hash using bcrypt.
   * @param {string} password - The cleartext password from the user.
   * @returns {Promise<boolean>} - Result of the comparison.
   */
  async validPassword(password) {
    if (typeof password !== 'string' || !password) return false;
    if (!this.password) return false;
    return await bcrypt.compare(password, this.password);
  }
}

User.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
      allowNull: false
    },
    username: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      set(value) {
        // Enforce lowercase and remove spaces for security and normalization
        if (typeof value !== 'string') {
          this.setDataValue('username', value);
          return;
        }
        this.setDataValue('username', value.toLowerCase().replace(/\s+/g, '').trim());
      }
    },
    password: {
      type: DataTypes.STRING,
      allowNull: false
    },
    role: {
      type: DataTypes.ENUM('governor', 'secretary'),
      allowNull: false,
      defaultValue: 'secretary'
    }
  },
  {
    sequelize,
    modelName: 'User',
    tableName: 'users',
    hooks: {
      /**
       * HOOK: beforeSave
       * Automatically hashes the password before saving to the database.
       * Uses a salt factor of 12 for high-security hashing.
       */
      beforeSave: async (user) => {
        if (user.changed('password')) {
          const salt = await bcrypt.genSalt(12);
          user.password = await bcrypt.hash(user.password, salt);
        }
      }
    }
  }
);

module.exports = User;
