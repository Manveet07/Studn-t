require('dotenv').config();
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const storage = require('./storage');
const { startGrpcServers } = require('./grpc/server');
const { startDoubtExpiryJob } = require('./services/doubtExpiry');

const app = express();
const dns = require("dns").promises;

async function checkMongoDNS() {
    try {
        const records = await dns.resolveSrv(
            "_mongodb._tcp.studnt-cluster.8kkkazr.mongodb.net"
        );

        console.log("MongoDB DNS successful:", records);
    } catch (error) {
        console.error("MongoDB DNS failed:", error);
    }
}

checkMongoDNS();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// FRONTEND_ORIGIN may list deployed origins; local development is served from
// either 127.0.0.1 or localhost, so both loopback forms are always allowed.
// Without this, opening the Vite app at localhost:5173 makes API calls fail
// with a CORS error that the UI can only report as "cannot reach the backend".
const configuredOrigins = String(process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const LOOPBACK_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

app.use(cors({
  origin(origin, callback) {
    if (!origin || configuredOrigins.includes(origin) || LOOPBACK_ORIGIN.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '1mb' }));

// A health check that only says "ok" cannot notice a wedged database. Render's
// healthcheck would keep a broken instance in rotation forever, so ping Mongo
// and report 503 when it is unreachable.
app.get('/api/health', async (_req, res) => {
  let dbUp = false;
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.admin().ping();
      dbUp = true;
    }
  } catch (error) {
    dbUp = false;
  }

  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    service: "Studn't API",
    db: dbUp ? 'up' : 'down',
    uptimeSeconds: Math.round(process.uptime())
  });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/doubts', require('./routes/doubts'));
app.use('/api/replies', require('./routes/replies'));
app.use('/api/events', require('./routes/events'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/uploads', require('./routes/uploads'));
app.use('/api/sessions', require('./routes/sessions'));

// Uploaded files use the selected durable or local storage driver.
if (storage.driver === 'gridfs') {
  app.get('/uploads/:key', async (req, res, next) => {
    try {
      const file = await storage.getFile(req.params.key);
      if (!file) return res.status(404).json({ message: 'File not found.' });

      res.set({
        'Content-Type': file.mime,
        'Content-Length': String(file.size),
        'Cache-Control': 'public, max-age=604800',
        'X-Content-Type-Options': 'nosniff'
      });
      file.stream.on('error', (error) => {
        if (res.headersSent) return res.destroy(error);
        next(error);
      });
      file.stream.pipe(res);
    } catch (error) {
      next(error);
    }
  });
} else {
  app.use('/uploads', express.static(storage.rootPath, { maxAge: '7d', fallthrough: true }));
}

app.use((req, res) => res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` }));
app.use((err, _req, res, _next) => {
  if (res.headersSent) return _next(err);
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON request.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request body is too large.' });
  console.error(err.message);
  if (err.code === 11000) return res.status(409).json({ message: 'Username or email already exists.' });
  if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
  if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid ID format.' });
  res.status(500).json({ message: process.env.NODE_ENV === 'production' ? 'Internal server error.' : err.message });
});

const PORT = process.env.PORT || 5000;

connectDB()
  .then(async () => {
    // The gRPC services live in this same process on loopback ports. A failure
    // here (port already taken) is reported but does not take REST down.
    try {
      await startGrpcServers();
    } catch (error) {
      console.error('gRPC services failed to start:', error.message);
    }

    // Expire very old unanswered doubts in the background (and once now).
    startDoubtExpiryJob();

    app.listen(PORT, () => console.log(`Studn't API running at http://localhost:${PORT}`));
  })
  .catch(err => { console.error('Could not start API:', err.message); process.exit(1); });
