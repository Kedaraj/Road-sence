const mongoose = require('mongoose');

const incidentSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  type: {
    type: String,
    enum: [
      'accident',
      'medical',
      'fire',
      'construction',
      'flood',
      'traffic',
      'traffic_jam',
      'crime',
      'pothole',
      'road_damage',
      'waterlogging',
      'illegal_parking',
      'other'
    ],
    default: 'other',
  },
  description: { type: String },
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'resolved', 'closed'],
    default: 'pending',
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium',
  },
  location: {
    lat: { type: Number },
    lng: { type: Number },
    address: { type: String },
  },
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reporterPhone: { type: String, trim: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  images: [{ type: String }],
  tags: [{ type: String }],
  ambulanceRequired: { type: Boolean, default: false },
  progress: { type: Number, min: 0, max: 100, default: 0 },
  workReport: { type: String, trim: true },
  roleReports: {
    police: {
      progress: { type: Number, min: 0, max: 100 },
      report: { type: String, trim: true },
      status: { type: String },
      updatedByName: { type: String },
      updatedAt: { type: Date },
    },
    ambulance: {
      progress: { type: Number, min: 0, max: 100 },
      report: { type: String, trim: true },
      status: { type: String },
      updatedByName: { type: String },
      updatedAt: { type: Date },
    },
    construction: {
      progress: { type: Number, min: 0, max: 100 },
      report: { type: String, trim: true },
      status: { type: String },
      updatedByName: { type: String },
      updatedAt: { type: Date },
    },
    admin: {
      progress: { type: Number, min: 0, max: 100 },
      report: { type: String, trim: true },
      status: { type: String },
      updatedByName: { type: String },
      updatedAt: { type: Date },
    },
  },
  workLogs: [
    {
      message: { type: String },
      progress: { type: Number, min: 0, max: 100 },
      status: { type: String },
      updatedByName: { type: String },
      updatedByRole: { type: String },
      updatedAt: { type: Date, default: Date.now },
    },
  ],
  resolvedAt: { type: Date },
  notes: { type: String },
}, { timestamps: true });

module.exports = mongoose.model('Incident', incidentSchema);
