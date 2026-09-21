const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/db');

class SecurityLog extends Model {}

SecurityLog.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  ip_address: { type: DataTypes.STRING, allowNull: false },
  attempted_route: { type: DataTypes.STRING, allowNull: false },
  payload_risk_score: { type: DataTypes.INTEGER, defaultValue: 0 },
  severity: { type: DataTypes.ENUM('low', 'medium', 'high', 'critical'), defaultValue: 'low' },
  reason: { type: DataTypes.TEXT, allowNull: false }
}, { sequelize, modelName: 'SecurityLog', tableName: 'security_logs' });

module.exports = SecurityLog;
