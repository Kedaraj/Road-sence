const mongoose = require('mongoose');

const zoneSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  location: { type: String, required: true, trim: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  status: {
    type: String,
    enum: ['active', 'completed', 'paused'],
    default: 'active',
  },
  workers: { type: Number, default: 12, min: 1 },
  progress: { type: Number, default: 10, min: 0, max: 100 },
  endDate: { type: String, default: 'TBD' },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('Zone', zoneSchema);
