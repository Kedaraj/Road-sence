const express = require('express');
const Incident = require('../models/Incident');
const Alert = require('../models/Alert');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();
const CONSTRUCTION_ONLY_TYPES = ['pothole', 'road_damage', 'waterlogging'];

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

    // Police should NOT see pothole, road_damage, or waterlogging reports
    if (req.user.role === 'police') {
      if (req.query.type) {
        if (CONSTRUCTION_ONLY_TYPES.includes(req.query.type)) {
          return res.json([]);
        }
      } else {
        filter.type = { $nin: CONSTRUCTION_ONLY_TYPES };
      }
    }

    // Ambulance drivers should NOT receive/see accidents where ambulance was not requested
    if (req.user.role === 'ambulance') {
      filter.$or = [
        { type: { $ne: 'accident' } },
        { type: 'accident', ambulanceRequired: true },
        { type: 'accident', tags: 'ambulance_required' },
        { assignedTo: req.user.id },
      ];
    }

    const isAdmin = req.user.role === 'admin';
    const isAuthority = ['admin', 'police', 'ambulance', 'construction'].includes(req.user.role);
    const maxLimit = isAdmin ? 500 : 200;

    const incidents = await Incident.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(req.query.limit) || (isAdmin ? 500 : 100), maxLimit))
      .populate('reportedBy', isAuthority ? 'name role email phone' : 'name role')
      .populate('assignedTo', isAuthority ? 'name role email badge department' : 'name role');

    res.json(incidents);
  } catch (err) {
    console.error('[Incidents] GET error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/incidents/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const isAuthority = ['admin', 'police', 'ambulance', 'construction'].includes(req.user.role);
    const incident = await Incident.findById(req.params.id)
      .populate('reportedBy', isAuthority ? 'name role email phone' : 'name role')
      .populate('assignedTo', isAuthority ? 'name role email badge department' : 'name role');
    if (!incident) return res.status(404).json({ message: 'Incident not found' });
    if (
      req.user.role === 'ambulance' &&
      incident.type === 'accident' &&
      !incident.ambulanceRequired &&
      !(Array.isArray(incident.tags) && incident.tags.includes('ambulance_required')) &&
      String(incident.assignedTo?._id || incident.assignedTo || '') !== req.user.id
    ) {
      return res.status(403).json({ message: 'Not dispatched to ambulance' });
    }
    if (req.user.role === 'police' && CONSTRUCTION_ONLY_TYPES.includes(incident.type)) {
      return res.status(403).json({ message: 'Not dispatched to police' });
    }
    res.json(incident);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/incidents
router.post('/', auth, async (req, res) => {
  try {
    const { skipAutoAlert, ...body } = req.body;
    const isAccident = body.type === 'accident';
    const hasAmbTag = Array.isArray(body.tags) && body.tags.includes('ambulance_required');
    const ambulanceRequired = isAccident
      ? (body.ambulanceRequired === true || body.ambulanceRequired === 'true' || hasAmbTag)
      : false;

    const reporterPhone = body.reporterPhone ? String(body.reporterPhone).trim() : '';
    const incident = new Incident({
      ...body,
      ...(reporterPhone ? { reporterPhone } : {}),
      ambulanceRequired,
      reportedBy: req.user.id,
    });
    await incident.save();

    if (reporterPhone) {
      try {
        await User.findOneAndUpdate(
          { _id: req.user.id, $or: [{ phone: { $exists: false } }, { phone: '' }, { phone: null }] },
          { $set: { phone: reporterPhone } }
        );
      } catch (e) {}
    }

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
    const isConstructionOnly = CONSTRUCTION_ONLY_TYPES.includes(incident.type);
    const isRoadBlock =
      !isConstructionOnly &&
      (incident.type === 'construction' ||
        incident.tags?.includes('road_block') ||
        (incident.title && incident.title.includes('[ROAD BLOCK]')));

    if (io) {
      if (isAccident) {
        // Urgent dispatch to Police; to Ambulance ONLY when ambulanceRequired is true
        io.to('police').emit('incident-update', { type: 'new', incident, silent: false });
        if (ambulanceRequired) {
          io.to('ambulance').emit('incident-update', { type: 'new', incident, silent: false });
        }
        // Silent notification to Admin and Citizens (not sent to 'all' if ambulanceRequired is false)
        io.to('admin').emit('incident-update', { type: 'new', incident, silent: true });
        io.to('user').emit('incident-update', { type: 'new', incident, silent: true });
      } else if (isConstructionOnly) {
        // Pothole, road damage, waterlogging: send ONLY to Construction Authority & Admin (never Police)
        io.to('construction').emit('incident-update', { type: 'new', incident, silent: false });
        io.to('admin').emit('incident-update', { type: 'new', incident, silent: true });
      } else {
        if (targetRole && !(targetRole === 'construction' && isRoadBlock)) {
          io.to(targetRole).emit('incident-update', { type: 'new', incident, silent: false });
        }
        io.to('admin').emit('incident-update', { type: 'new', incident, silent: true });
        if (isRoadBlock) {
          io.to('police').emit('incident-update', { type: 'new', incident, silent: true });
          io.to('ambulance').emit('incident-update', { type: 'new', incident, silent: true });
          io.to('user').emit('incident-update', { type: 'new', incident, silent: false });
          io.to('all').emit('incident-update', { type: 'new', incident, silent: false });
        } else {
          io.to('user').emit('incident-update', { type: 'new', incident, silent: true });
        }
      }
    }

    if (!skipAutoAlert) {
      try {
        const isRoad = isConstructionOnly || incident.type === 'construction';
        const isMedical = incident.type === 'medical';

        const urgentRoles = isAccident
          ? (ambulanceRequired ? ['police', 'ambulance'] : ['police'])
          : isRoadBlock
          ? ['user', 'all']
          : isRoad
          ? ['construction']
          : isMedical
          ? ['ambulance']
          : ['police'];

        // Notice: when isAccident && !ambulanceRequired, do NOT include 'ambulance' or 'all'.
        // When isConstructionOnly (pothole, road_damage, waterlogging), notify ONLY Construction + Admin.
        const silentRoles = isAccident
          ? ['admin', 'user']
          : isConstructionOnly
          ? ['admin']
          : ['admin', 'user'].filter(r => !urgentRoles.includes(r));

        const targetRoles = Array.from(new Set([...urgentRoles, ...silentRoles]));

        const issueLabelMap = {
          accident: 'Accident',
          traffic_jam: 'Traffic Jam',
          traffic: 'Traffic',
          pothole: 'Pothole',
          road_damage: 'Road Damage',
          waterlogging: 'Waterlogging',
          illegal_parking: 'Illegal Parking',
          medical: 'Medical',
          construction: 'Construction',
          crime: 'Crime',
          flood: 'Flood',
        };
        const issueLabel = issueLabelMap[incident.type] || (incident.type ? incident.type.replace(/_/g, ' ') : 'Civic Report');
        const rawTitle = incident.title || issueLabel;
        const alertTitle = isRoadBlock
          ? (rawTitle.startsWith('🚧') ? rawTitle : `🚧 ${rawTitle}`)
          : rawTitle.toLowerCase().includes(issueLabel.toLowerCase())
          ? `⚠️ ${rawTitle}`
          : `⚠️ [${issueLabel}] ${rawTitle}`;

        const alert = new Alert({
          title: alertTitle,
          message: isAccident && !ambulanceRequired
            ? `${incident.description || 'Accident reported'} (Police dispatch only)`
            : incident.description || `${issueLabel} reported at ${incident.location?.address || 'Unknown location'}`,
          type: isRoad ? 'traffic' : (isMedical || (isAccident && ambulanceRequired)) ? 'emergency' : 'warning',
          issueType: incident.type,
          relatedIncident: incident._id,
          severity: incident.priority === 'critical' ? 'critical' : incident.priority === 'high' ? 'high' : 'medium',
          targetRoles,
          silent: isAccident && !ambulanceRequired,
          location: incident.location,
          createdBy: req.user.id,
        });
        await alert.save();

        if (io) {
          const alertObj = alert.toObject();
          urgentRoles.forEach(r => io.to(r).emit('new-alert', { ...alertObj, silent: false }));
          silentRoles.forEach(r => io.to(r).emit('new-alert', { ...alertObj, silent: true }));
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
    const existing = await Incident.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Incident not found' });

    const allowed = {};
    if (req.body.status !== undefined) allowed.status = req.body.status;
    if (req.body.priority !== undefined) allowed.priority = req.body.priority;
    if (req.body.assignedTo !== undefined) allowed.assignedTo = req.body.assignedTo;
    if (req.body.notes !== undefined) allowed.notes = req.body.notes;
    if (req.body.workReport !== undefined) allowed.workReport = String(req.body.workReport).trim();

    if (req.body.progress !== undefined && !Number.isNaN(Number(req.body.progress))) {
      allowed.progress = Math.max(0, Math.min(100, Math.round(Number(req.body.progress))));
    } else if (allowed.status === 'resolved' || allowed.status === 'closed') {
      allowed.progress = 100;
    } else if (allowed.status === 'in_progress' && (existing.progress || 0) < 25) {
      allowed.progress = 50;
    }

    if (allowed.progress === 100 && allowed.status === undefined && existing.status !== 'resolved' && existing.status !== 'closed') {
      allowed.status = 'resolved';
    }
    if (allowed.status === 'resolved' || allowed.status === 'closed') {
      allowed.resolvedAt = req.body.resolvedAt || existing.resolvedAt || new Date();
    }

    const updateOp = { $set: allowed };
    const shouldLog =
      req.body.workReport !== undefined ||
      req.body.progress !== undefined ||
      req.body.status !== undefined ||
      req.body.notes !== undefined;

    if (shouldLog) {
      let updaterName = req.user.role ? req.user.role.toUpperCase() : 'Authority';
      try {
        const u = await User.findById(req.user.id).select('name role');
        if (u?.name) updaterName = u.name;
      } catch {}

      const finalProgress = allowed.progress !== undefined ? allowed.progress : (existing.progress || 0);
      const finalStatus = allowed.status || existing.status;
      const roleKey = ['police', 'ambulance', 'construction', 'admin'].includes(req.user.role)
        ? req.user.role
        : null;
      const roleReportText =
        allowed.workReport !== undefined
          ? allowed.workReport
          : allowed.notes !== undefined
          ? allowed.notes
          : existing.roleReports?.[roleKey]?.report;

      if (roleKey) {
        allowed[`roleReports.${roleKey}`] = {
          progress: finalProgress,
          ...(roleReportText ? { report: roleReportText } : {}),
          status: finalStatus,
          updatedByName: updaterName,
          updatedAt: new Date(),
        };
      }

      const logMessage =
        allowed.workReport ||
        allowed.notes ||
        `Work progress ${finalProgress}% (${String(finalStatus).replace(/_/g, ' ')})`;

      updateOp.$push = {
        workLogs: {
          message: logMessage,
          progress: finalProgress,
          status: finalStatus,
          updatedByName: updaterName,
          updatedByRole: req.user.role,
          updatedAt: new Date(),
        },
      };
    }

    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      updateOp,
      { new: true, runValidators: true }
    )
      .populate('reportedBy', 'name role email phone')
      .populate('assignedTo', 'name role email badge department');
    if (!incident) return res.status(404).json({ message: 'Incident not found' });

    const io = req.app.get('io');
    if (io) {
      const rooms = CONSTRUCTION_ONLY_TYPES.includes(incident.type)
        ? ['admin', 'construction', 'user']
        : incident.type === 'accident' && !incident.ambulanceRequired
        ? ['admin', 'police', 'user']
        : ['admin', 'police', 'ambulance', 'construction', 'user', 'all'];
      rooms.forEach(room => {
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
      const rooms = CONSTRUCTION_ONLY_TYPES.includes(incident.type)
        ? ['admin', 'construction']
        : ['admin', 'police', 'ambulance', 'construction', 'user', 'all'];
      rooms.forEach(room => {
        io.to(room).emit('incident-update', { type: 'delete', id: req.params.id });
      });
    }

    res.json({ message: 'Incident deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
