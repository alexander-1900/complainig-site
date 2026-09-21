const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/db');

class BlockedIP extends Model {}

BlockedIP.init({
  ip_address: { type: DataTypes.STRING, primaryKey: true },
  reason: { type: DataTypes.TEXT, allowNull: false },
  blocked_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  expires_at: { type: DataTypes.DATE, allowNull: false }
}, { sequelize, modelName: 'BlockedIP', tableName: 'blocked_ips' });

module.exports = BlockedIP;
