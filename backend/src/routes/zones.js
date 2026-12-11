const express = require('express');
const Zone = require('../models/Zone');
const auth = require('../middleware/auth');

const router = express.Router();

// GET /api/zones
router.get('/', auth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    const zones = await Zone.find(filter).sort({ createdAt: -1 }).limit(100);
    res.json(zones);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/zones
router.post('/', auth, auth.requireRole('construction', 'admin'), async (req, res) => {
  try {
    const { name, location, lat, lng, workers, progress, endDate, incidentId } = req.body;
    if (!name || !location || typeof lat !== 'number' || typeof lng !== 'number') {
      return res.status(400).json({ message: 'Name, location, lat, and lng are required' });
    }
    const zone = new Zone({
      name: name.trim(),
      location: location.trim(),
      lat,
      lng,
      workers: workers || 12,
      progress: progress ?? 10,
      endDate: endDate || 'TBD',
      incidentId,
      createdBy: req.user.id,
    });
    await zone.save();
    res.status(201).json(zone);
  } catch (err) {
    res.status(500).json({ message: err.message || 'Server error' });
  }
});

// PUT /api/zones/:id
router.put('/:id', auth, auth.requireRole('construction', 'admin'), async (req, res) => {
  try {
    const allowed = {};
    if (req.body.name !== undefined) allowed.name = req.body.name;
    if (req.body.location !== undefined) allowed.location = req.body.location;
    if (req.body.status !== undefined) allowed.status = req.body.status;
    if (req.body.workers !== undefined) allowed.workers = req.body.workers;
    if (req.body.progress !== undefined) allowed.progress = req.body.progress;
    if (req.body.endDate !== undefined) allowed.endDate = req.body.endDate;

    const zone = await Zone.findByIdAndUpdate(req.params.id, { $set: allowed }, { new: true });
    if (!zone) return res.status(404).json({ message: 'Zone not found' });
    res.json(zone);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/zones/:id
router.delete('/:id', auth, auth.requireRole('construction', 'admin'), async (req, res) => {
  try {
    const zone = await Zone.findByIdAndDelete(req.params.id);
    if (!zone) return res.status(404).json({ message: 'Zone not found' });
    res.json({ message: 'Zone deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
