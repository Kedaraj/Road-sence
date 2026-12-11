const express = require('express');
const Alert = require('../models/Alert');
const auth = require('../middleware/auth');

const router = express.Router();

// GET /api/alerts
router.get('/', auth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.isResolved !== undefined) filter.isResolved = req.query.isResolved === 'true';
    if (req.query.severity) filter.severity = req.query.severity;

    if (req.user.role !== 'admin') {
      filter.$or = [
        { targetRoles: { $in: ['all', req.user.role] } },
        { targetRoles: { $size: 0 } },
      ];
    }

    const alerts = await Alert.find(filter).sort({ createdAt: -1 }).limit(50);
    res.json(alerts);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/alerts (authority only)
router.post('/', auth, auth.requireRole('police', 'ambulance', 'construction', 'admin'), async (req, res) => {
  try {
    const alert = new Alert({ ...req.body, createdBy: req.user.id });
    await alert.save();

    const io = req.app.get('io');
    if (io) {
      const roles = alert.targetRoles?.length ? alert.targetRoles : ['all'];
      roles.forEach(role => io.to(role).emit('new-alert', alert));
    }

    res.status(201).json(alert);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/alerts/:id/resolve (authority only)
router.put('/:id/resolve', auth, auth.requireRole('police', 'ambulance', 'construction', 'admin'), async (req, res) => {
  try {
    const alert = await Alert.findByIdAndUpdate(
      req.params.id,
      { $set: { isResolved: true, resolvedAt: new Date(), resolvedBy: req.user.id } },
      { new: true }
    );
    if (!alert) return res.status(404).json({ message: 'Alert not found' });
    res.json(alert);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
