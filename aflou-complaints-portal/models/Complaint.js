const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/db');

class Complaint extends Model {}

Complaint.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
      allowNull: false
    },
    trackingCode: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      field: 'tracking_code'
    },
    complaintType: {
      type: DataTypes.ENUM('normal', 'anonymous'),
      allowNull: false,
      defaultValue: 'normal',
      field: 'complaint_type'
    },
    citizenName: {
      type: DataTypes.STRING,
      allowNull: true,
      field: 'citizen_name'
    },
    citizenPhone: {
      type: DataTypes.STRING,
      allowNull: true,
      field: 'citizen_phone'
    },
    citizenEmail: {
      type: DataTypes.STRING,
      allowNull: true,
      field: 'citizen_email'
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [5, 255]
      }
    },
    content: {
      type: DataTypes.TEXT,
      allowNull: false,
      validate: {
        notEmpty: true
      }
    },
    attachments: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: []
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: true
    },
    priority: {
      type: DataTypes.ENUM('normal', 'urgent', 'very_urgent'),
      defaultValue: 'normal',
      allowNull: false
    },
    status: {
      type: DataTypes.ENUM(
        'pending_secretary',
        'pending_governor',
        'spam',
        'resolved'
      ),
      allowNull: false,
      defaultValue: 'pending_secretary'
    }
  },
  {
    sequelize,
    modelName: 'Complaint',
    tableName: 'complaints',
    indexes: [
      {
        unique: true,
        fields: ['tracking_code'],
        name: 'idx_complaint_tracking_code'
      },
      {
        fields: ['status'],
        name: 'idx_complaint_status'
      },
      {
        fields: ['citizen_name'],
        name: 'idx_complaint_citizen_name'
      },
      {
        fields: ['citizen_phone'],
        name: 'idx_complaint_citizen_phone'
      }
    ]
  }
);

module.exports = Complaint;
