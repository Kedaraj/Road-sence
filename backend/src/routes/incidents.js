const express = require('express');
const Incident = require('../models/Incident');
const Alert = require('../models/Alert');
const auth = require('../middleware/auth');

const router = express.Router();

// GET /api/incidents
router.get('/', auth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.priority) filter.priority = req.query.priority;
    if (req.query.type) filter.type = req.query.type;
    if (req.query.mine === 'true') {
      filter.reportedBy = req.user.id;
    }

    const incidents = await Incident.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(req.query.limit) || 100, 200))
      .populate('reportedBy', 'name role')
      .populate('assignedTo', 'name role');

    res.json(incidents);
  } catch (err) {
    console.error('[Incidents] GET error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/incidents/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const incident = await Incident.findById(req.params.id)
      .populate('reportedBy', 'name role')
      .populate('assignedTo', 'name role');
    if (!incident) return res.status(404).json({ message: 'Incident not found' });
    res.json(incident);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/incidents
router.post('/', auth, async (req, res) => {
  try {
    const { skipAutoAlert, ...body } = req.body;
    const incident = new Incident({
      ...body,
      reportedBy: req.user.id,
    });
    await incident.save();

    try {
      await incident.populate('reportedBy', 'name role email phone');
    } catch (e) {}

    const io = req.app.get('io');
    const roleMap = {
      accident: 'police',
      traffic: 'police',
      traffic_jam: 'police',
      crime: 'police',
      illegal_parking: 'police',
      medical: 'ambulance',
      construction: 'construction',
      pothole: 'construction',
      road_damage: 'construction',
      flood: 'construction',
      waterlogging: 'construction',
    };
    const targetRole = roleMap[incident.type];
    const isRoadBlock =
      incident.type === 'construction' ||
      incident.tags?.includes('road_block') ||
      (incident.title && incident.title.includes('[ROAD BLOCK]'));

    if (io) {
      if (targetRole && !(targetRole === 'construction' && isRoadBlock)) {
        io.to(targetRole).emit('incident-update', { type: 'new', incident });
      }
      io.to('admin').emit('incident-update', { type: 'new', incident });
      if (incident.type === 'accident' || incident.priority === 'critical') {
        io.to('ambulance').emit('incident-update', { type: 'new', incident });
        io.to('police').emit('incident-update', { type: 'new', incident });
      }
      if (isRoadBlock) {
        io.to('user').emit('incident-update', { type: 'new', incident });
        io.to('all').emit('incident-update', { type: 'new', incident });
      } else {
        io.to('user').emit('incident-update', { type: 'new', incident });
      }
    }

    if (!skipAutoAlert) {
      try {
        const isRoad = ['pothole', 'road_damage', 'waterlogging', 'construction'].includes(incident.type);
        const isMedical = incident.type === 'medical';

        const targetRoles = isRoadBlock
          ? ['user', 'all', 'admin', 'police', 'ambulance']
          : isRoad
          ? ['construction', 'admin', 'all']
          : isMedical
          ? ['ambulance', 'admin', 'all']
          : ['police', 'admin', 'all'];

        const alert = new Alert({
          title: isRoadBlock
            ? (incident.title?.startsWith('🚧') ? incident.title : `🚧 ${incident.title}`)
            : `⚠️ ${incident.title || (incident.type ? incident.type.toUpperCase() : 'CIVIC REPORT')}`,
          message: incident.description || `${incident.type} reported at ${incident.location?.address || 'Unknown location'}`,
          type: isRoad ? 'traffic' : isMedical ? 'emergency' : 'warning',
          severity: incident.priority === 'critical' ? 'critical' : incident.priority === 'high' ? 'high' : 'medium',
          targetRoles,
          location: incident.location,
          createdBy: req.user.id,
        });
        await alert.save();

        if (io) {
          targetRoles.forEach(r => io.to(r).emit('new-alert', alert));
        }
      } catch (alertErr) {
        console.warn('[Incidents] Alert creation error:', alertErr.message);
      }
    }

    res.status(201).json(incident);
  } catch (err) {
    console.error('[Incidents] POST error:', err);
    res.status(500).json({ message: err.message || 'Server error' });
  }
});

// PUT /api/incidents/:id (authority only)
router.put('/:id', auth, auth.requireRole('police', 'ambulance', 'construction', 'admin'), async (req, res) => {
  try {
    const allowed = {};
    if (req.body.status !== undefined) allowed.status = req.body.status;
    if (req.body.priority !== undefined) allowed.priority = req.body.priority;
    if (req.body.assignedTo !== undefined) allowed.assignedTo = req.body.assignedTo;
    if (req.body.notes !== undefined) allowed.notes = req.body.notes;
    if (allowed.status === 'resolved' || allowed.status === 'closed') {
      allowed.resolvedAt = req.body.resolvedAt || new Date();
    }

    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      { $set: allowed },
      { new: true, runValidators: true }
    );
    if (!incident) return res.status(404).json({ message: 'Incident not found' });

    const io = req.app.get('io');
    if (io) {
      ['admin', 'police', 'ambulance', 'construction', 'user', 'all'].forEach(room => {
        io.to(room).emit('incident-update', { type: 'update', incident });
      });
    }

    res.json(incident);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/incidents/:id (admin only)
router.delete('/:id', auth, auth.requireRole('admin'), async (req, res) => {
  try {
    const incident = await Incident.findByIdAndDelete(req.params.id);
    if (!incident) return res.status(404).json({ message: 'Incident not found' });

    const io = req.app.get('io');
    if (io) {
      ['admin', 'police', 'ambulance', 'construction', 'user', 'all'].forEach(room => {
        io.to(room).emit('incident-update', { type: 'delete', id: req.params.id });
      });
    }

    res.json({ message: 'Incident deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
