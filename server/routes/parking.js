const express = require('express');
const axios = require('axios');
const router = express.Router();

const ML_URL = process.env.ML_SERVICE_URL || 'http://localhost:8001';

// GET /api/parking/status - current zone occupancy
router.get('/status', async (req, res) => {
  try {
    const { data } = await axios.get(`${ML_URL}/parking/status`, { timeout: 5000 });
    res.json(data);
  } catch (err) {
    res.status(503).json({ error: 'ML service offline', details: err.message });
  }
});

// GET /api/parking/history - recent entry/exit log
router.get('/history', async (req, res) => {
  try {
    const limit = req.query.limit || 50;
    const { data } = await axios.get(`${ML_URL}/parking/history?limit=${limit}`, { timeout: 5000 });
    res.json(data);
  } catch (err) {
    res.status(503).json({ error: 'ML service offline', details: err.message });
  }
});

module.exports = router;
