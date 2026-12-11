require('dotenv').config();
const dns = require('dns');
try {
  dns.setDefaultResultOrder('ipv4first');
} catch (e) {}
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

const auth = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const incidentRoutes = require('./routes/incidents');
const alertRoutes = require('./routes/alerts');
const complaintRoutes = require('./routes/complaints');
const dashboardRoutes = require('./routes/dashboard');
const userRoutes = require('./routes/users');
const locationRoutes = require('./routes/locations');
const zoneRoutes = require('./routes/zones');

const app = express();
const server = http.createServer(app);

// Validate JWT secret early in production
auth.getJwtSecret();

// ─── Socket.IO ───────────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',').map(s => s.trim()) : true,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.set('io', io);

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (token) {
    try {
      socket.user = jwt.verify(token, auth.getJwtSecret());
    } catch (err) {
      return next(new Error('Unauthorized socket token'));
    }
  }
  next();
});

io.on('connection', (socket) => {
  socket.on('join-role', (role) => {
    if (role === 'all') {
      socket.join('all');
      return;
    }
    if (socket.user && (socket.user.role === role || socket.user.role === 'admin')) {
      socket.join(role);
    }
  });
});

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({
  origin: process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',').map(s => s.trim()) : true,
  credentials: true,
}));
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/zones', zoneRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'CivicConnect Backend Running',
    dbState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date(),
  });
});

// ─── Static Frontend Serving (Production / Unified Hosting) ──────────────────
const candidateDistPaths = [
  path.join(__dirname, '../../civicconnectdashboard-main/dist'),
  path.join(__dirname, '../public'),
  path.join(__dirname, '../../dist'),
  path.join(__dirname, '../dist'),
];
const distPath = candidateDistPaths.find(p => fs.existsSync(p));
if (distPath) {
  console.log(`[Static] Serving web build from: ${distPath}`);
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// ─── MongoDB Connection ──────────────────────────────────────────────────────
const User = require('./models/User');

async function seedDevUsersIfRequested() {
  if (process.env.NODE_ENV === 'production' || process.env.ENABLE_DEV_SEED !== 'true') {
    return;
  }
  try {
    const count = await User.countDocuments();
    if (count === 0) {
      const devSeedAccounts = [
        { name: 'City Admin',         email: 'admin@civic.com',        password: 'password123', role: 'admin',        badge: 'ADM-001', department: 'City Authority' },
        { name: 'Officer Ramesh',     email: 'police@civic.com',       password: 'password123', role: 'police',       badge: 'POL-042', department: 'Traffic Police' },
        { name: 'Dr. Priya Sharma',   email: 'ambulance@civic.com',    password: 'password123', role: 'ambulance',    badge: 'AMB-007', department: 'Emergency Services' },
        { name: 'Suresh Kumar (PWD)', email: 'construction@civic.com', password: 'password123', role: 'construction', badge: 'CON-015', department: 'PWD Belagavi' },
      ];
      for (const u of devSeedAccounts) {
        await User.create(u);
      }
      console.log('[Seed] Dev accounts seeded (ENABLE_DEV_SEED=true)');
    }
  } catch (e) {
    console.warn('[Seed] Warning during dev seed:', e.message);
  }
}

async function startDatabase() {
  const isProd = process.env.NODE_ENV === 'production';
  let MONGODB_URI = process.env.MONGODB_URI;

  if (MONGODB_URI) {
    MONGODB_URI = MONGODB_URI.trim();
    if (MONGODB_URI.endsWith('?')) {
      MONGODB_URI += 'retryWrites=true&w=majority';
    } else if (!MONGODB_URI.includes('retryWrites=')) {
      MONGODB_URI += (MONGODB_URI.includes('?') ? '&' : '?') + 'retryWrites=true&w=majority';
    }

    try {
      console.log('[MongoDB] Connecting to database...');
      await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 12000 });
      console.log('[MongoDB] Connected successfully.');
      await seedDevUsersIfRequested();
      return;
    } catch (err) {
      console.error(`[MongoDB] Connection failed: ${err.message}`);
      if (isProd) {
        process.exit(1);
      }
    }
  } else if (isProd) {
    console.error('[MongoDB] FATAL: MONGODB_URI must be set in production.');
    process.exit(1);
  }

  // Local development fallback when MONGODB_URI is unavailable
  try {
    console.log('[MongoDB] Starting local development fallback database...');
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);
    console.log(`[MongoDB] Local development database active at: ${uri}`);
    await seedDevUsersIfRequested();
  } catch (err) {
    console.error('[MongoDB] Fatal error starting local database:', err.message);
    process.exit(1);
  }
}

startDatabase().then(() => {
  const PORT = process.env.PORT || 5000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] CivicConnect Backend running at http://localhost:${PORT}`);
    console.log(`[Server] API: http://localhost:${PORT}/api`);
  });
});

module.exports = { io };
