const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();
const AUTHORITY_ROLES = ['police', 'ambulance', 'construction', 'admin'];
const ALLOWED_ROLES = [...AUTHORITY_ROLES, 'user'];

function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role, email: user.email },
    auth.getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    const { password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });
    if (user.isActive === false) return res.status(403).json({ message: 'Account is deactivated' });

    const match = await user.comparePassword(password);
    if (!match) return res.status(401).json({ message: 'Invalid credentials' });

    user.lastSeen = new Date();
    await user.save();

    const token = signToken(user);
    res.json({
      token,
      role: user.role,
      _id: user._id,
      name: user.name,
      email: user.email,
      badge: user.badge,
      department: user.department,
      phone: user.phone,
    });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const { password, role, badge, department, phone, inviteCode } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ message: 'All required fields must be filled' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Invalid role selected' });
    }

    // If AUTHORITY_INVITE_CODE is configured, require it for authority registration
    if (AUTHORITY_ROLES.includes(role) && process.env.AUTHORITY_INVITE_CODE) {
      if (!inviteCode || inviteCode !== process.env.AUTHORITY_INVITE_CODE) {
        return res.status(403).json({ message: 'Invalid or missing authority authorization code' });
      }
    }

    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: 'Email already registered' });

    const user = new User({
      name,
      email,
      password,
      role,
      ...(badge ? { badge: String(badge).trim() } : {}),
      ...(department ? { department: String(department).trim() } : {}),
      ...(phone ? { phone: String(phone).trim() } : {}),
    });
    await user.save();

    const token = signToken(user);
    res.status(201).json({
      token,
      role: user.role,
      _id: user._id,
      name: user.name,
      email: user.email,
      badge: user.badge,
      department: user.department,
      phone: user.phone,
    });
  } catch (err) {
    console.error('[Auth] Register error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/auth/me
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
