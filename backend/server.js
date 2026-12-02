require('dotenv').config();
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const storage = require('./storage');
const { startGrpcServers } = require('./grpc/server');
const { verifyMailer } = require('./mail/transport');

const app = express();
app.disable('x-powered-by');
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN ? process.env.FRONTEND_ORIGIN.split(',').map(x => x.trim()) : true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: "Studn't API" }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/doubts', require('./routes/doubts'));
app.use('/api/replies', require('./routes/replies'));
app.use('/api/events', require('./routes/events'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/uploads', require('./routes/uploads'));
app.use('/api/sessions', require('./routes/sessions'));

// Uploaded files are served from the same origin as the API.
app.use('/uploads', express.static(storage.rootPath, { maxAge: '7d', fallthrough: true }));

app.use((req, res) => res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` }));
app.use((err, _req, res, _next) => {
  console.error(err);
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

    // Reports which mail driver is active; a bad Gmail password is logged, never fatal.
    await verifyMailer();

    app.listen(PORT, () => console.log(`Studn't API running at http://localhost:${PORT}`));
  })
  .catch(err => { console.error('Could not start API:', err.message); process.exit(1); });
