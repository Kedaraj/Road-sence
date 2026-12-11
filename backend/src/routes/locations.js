const express = require('express');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();

// In-memory location store for fast real-time access (auto-pruned)
const activeLocations = new Map();
const LOCATION_TTL_MS = 10 * 60 * 1000;

function pruneLocations() {
  const cutoff = Date.now() - LOCATION_TTL_MS;
  for (const [id, loc] of activeLocations) {
    if (new Date(loc.updatedAt).getTime() <= cutoff) {
      activeLocations.delete(id);
    }
  }
}

// POST /api/locations - update own location
router.post('/', auth, async (req, res) => {
  try {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'Valid lat and lng required' });
    }

    pruneLocations();

    const entry = {
      userId: req.user.id,
      role: req.user.role,
      lat,
      lng,
      updatedAt: new Date(),
    };
    activeLocations.set(req.user.id, entry);

    User.findByIdAndUpdate(req.user.id, {
      $set: { 'location.lat': lat, 'location.lng': lng, 'location.updatedAt': new Date() }
    }).catch(console.error);

    const io = req.app.get('io');
    if (io) io.to('admin').emit('location-update', entry);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/locations/active - active unit locations (authority only)
router.get('/active', auth, auth.requireRole('police', 'ambulance', 'construction', 'admin'), async (req, res) => {
  try {
    pruneLocations();
    res.json(Array.from(activeLocations.values()));
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
