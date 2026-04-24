const express = require('express');
const axios = require('axios');
const router = express.Router();
const Detection = require('../models/Detection');

const ML_URL = process.env.ML_SERVICE_URL || 'http://localhost:8001';

// GET /api/analytics - combined analytics
router.get('/', async (req, res) => {
  try {
    const [mlAnalytics, dbStats] = await Promise.allSettled([
      axios.get(`${ML_URL}/parking/analytics`, { timeout: 5000 }),
      Detection.aggregate([
        { $group: {
            _id: '$source',
            count: { $sum: 1 },
            avgProcessingMs: { $avg: '$processingTimeMs' }
        }},
        { $project: { source: '$_id', count: 1, avgProcessingMs: { $round: ['$avgProcessingMs', 1] } }}
      ])
    ]);

    res.json({
      parking: mlAnalytics.status === 'fulfilled' ? mlAnalytics.value.data : null,
      database: dbStats.status === 'fulfilled' ? dbStats.value : null,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/analytics/summary - quick dashboard numbers
router.get('/summary', async (req, res) => {
  try {
    const [total, today] = await Promise.all([
      Detection.countDocuments(),
      Detection.countDocuments({
        createdAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) }
      })
    ]);

    const mlResp = await axios.get(`${ML_URL}/parking/analytics`, { timeout: 5000 })
      .catch(() => ({ data: {} }));

    res.json({
      total_detections: total,
      detections_today: today,
      unique_plates: mlResp.data.unique_plates || 0,
      avg_processing_ms: await Detection.aggregate([
        { $group: { _id: null, avg: { $avg: '$processingTimeMs' }}}
      ]).then(r => Math.round(r[0]?.avg || 0)).catch(() => 0)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/analytics/training - proxy training metrics
router.get('/training', async (req, res) => {
  try {
    const { data } = await axios.get(`${ML_URL}/training/metrics`, { timeout: 5000 });
    res.json(data);
  } catch (err) {
    res.status(503).json({ error: 'ML service offline or training not run yet' });
  }
});

module.exports = router;
