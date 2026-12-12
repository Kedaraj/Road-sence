const express = require('express');
const Complaint = require('../models/Complaint');
const auth = require('../middleware/auth');

const router = express.Router();

// GET /api/complaints
router.get('/', auth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    if (req.user.role === 'user') filter.reportedBy = req.user.id;

    const isAuthority = ['admin', 'police', 'ambulance', 'construction'].includes(req.user.role);
    const complaints = await Complaint.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('reportedBy', isAuthority ? 'name role email phone' : 'name role')
      .populate('assignedTo', 'name role');
    res.json(complaints);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/complaints
router.post('/', auth, async (req, res) => {
  try {
    const complaint = new Complaint({ ...req.body, reportedBy: req.user.id });
    await complaint.save();
    try {
      await complaint.populate('reportedBy', 'name role email phone');
    } catch (e) {}
    res.status(201).json(complaint);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/complaints/:id (authority only)
router.put('/:id', auth, auth.requireRole('police', 'ambulance', 'construction', 'admin'), async (req, res) => {
  try {
    const updates = { ...req.body };
    if (updates.status === 'resolved') updates.resolvedAt = new Date();
    const complaint = await Complaint.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate('reportedBy', 'name role email phone')
      .populate('assignedTo', 'name role');
    if (!complaint) return res.status(404).json({ message: 'Complaint not found' });
    res.json(complaint);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
