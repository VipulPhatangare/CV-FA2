require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const expressWs = require('express-ws');
const path = require('path');

const detectionRoutes = require('./routes/detection');
const parkingRoutes = require('./routes/parking');
const analyticsRoutes = require('./routes/analytics');

const app = express();
expressWs(app);

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: process.env.CLIENT_URL || '*' }));
app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// ── MongoDB Connection ────────────────────────────────────────────────────────
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/anpr_db';
mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => {
    console.warn('⚠️  MongoDB connection failed:', err.message);
    console.warn('Running without DB persistence');
  });

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/detection', detectionRoutes);
app.use('/api/parking', parkingRoutes);
app.use('/api/analytics', analyticsRoutes);

// Health check
app.get('/api/health', async (req, res) => {
  const mlStatus = await checkMLService();
  res.json({
    status: 'ok',
    server: 'Node.js BFF',
    ml_service: mlStatus,
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  });
});

// WebSocket proxy to ML service WebSocket
const WebSocket = require('ws');
app.ws('/ws/stream', (ws, req) => {
  const ML_WS_URL = process.env.ML_SERVICE_URL
    ? process.env.ML_SERVICE_URL.replace('http', 'ws') + '/ws/stream'
    : 'ws://localhost:8001/ws/stream';

  let mlWs;
  try {
    mlWs = new WebSocket(ML_WS_URL);
  } catch (e) {
    ws.send(JSON.stringify({ success: false, error: 'ML service unavailable' }));
    return;
  }

  mlWs.on('open', () => console.log('WS: Connected to ML service'));
  mlWs.on('message', (data) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data.toString());
    }
  });
  mlWs.on('error', (err) => {
    console.error('ML WS error:', err.message);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ success: false, error: 'ML WebSocket error' }));
    }
  });
  mlWs.on('close', () => {
    if (ws.readyState === WebSocket.OPEN) ws.close();
  });

  ws.on('message', (data) => {
    if (mlWs.readyState === WebSocket.OPEN) {
      mlWs.send(data);
    }
  });
  ws.on('close', () => mlWs.close());
});

async function checkMLService() {
  const axios = require('axios');
  const ML_URL = process.env.ML_SERVICE_URL || 'http://localhost:8001';
  try {
    const { data } = await axios.get(`${ML_URL}/health`, { timeout: 3000 });
    return data.status === 'ok' ? 'online' : 'degraded';
  } catch {
    return 'offline';
  }
}

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 BFF Server running on port ${PORT}`);
  console.log(`🔗 ML Service: ${process.env.ML_SERVICE_URL || 'http://localhost:8001'}`);
});
