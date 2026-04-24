const express = require('express');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const router = express.Router();
const Detection = require('../models/Detection');

const ML_URL = process.env.ML_SERVICE_URL || 'http://localhost:8001';

// Multer: store upload in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files allowed'), false);
  }
});

/**
 * POST /api/detection/upload
 * Upload image file → detect plates → return results + save to MongoDB
 */
router.post('/upload', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    const includeCv = req.query.cv_stages === 'true';
    const form = new FormData();
    form.append('file', req.file.buffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype
    });

    const mlResponse = await axios.post(
      `${ML_URL}/detect/upload?include_cv_stages=${includeCv}`,
      form,
      {
        headers: form.getHeaders(),
        timeout: 120000,
        maxContentLength: Infinity,
        maxBodyLength: Infinity
      }
    );

    const result = mlResponse.data;

    // Save to MongoDB
    try {
      await Detection.create({
        imageId: result.image_id,
        source: 'upload',
        filename: req.file.originalname,
        detections: result.detections,
        processingTimeMs: result.processing_time_ms,
        annotatedImageB64: result.annotated_image_b64
      });
    } catch (dbErr) {
      console.warn('DB save failed:', dbErr.message);
    }

    res.json(result);
  } catch (err) {
    if (err.response) {
      res.status(err.response.status).json({ error: err.response.data?.detail || 'ML service error' });
    } else {
      console.error('Upload route error:', err.message);
      res.status(500).json({ error: 'Detection failed: ' + err.message });
    }
  }
});

/**
 * POST /api/detection/base64
 * Send base64 image (webcam frame) → detect → return results
 */
router.post('/base64', async (req, res) => {
  try {
    const { image_b64, include_cv_stages } = req.body;
    if (!image_b64) return res.status(400).json({ error: 'Missing image_b64' });

    const mlResponse = await axios.post(
      `${ML_URL}/detect/base64`,
      { image_b64, include_cv_stages: !!include_cv_stages },
      { timeout: 120000 }
    );

    const result = mlResponse.data;

    // Save webcam detections with results
    if (result.detections && result.detections.length > 0) {
      try {
        await Detection.create({
          imageId: result.image_id,
          source: 'webcam',
          detections: result.detections,
          processingTimeMs: result.processing_time_ms,
          annotatedImageB64: result.annotated_image_b64
        });
      } catch (dbErr) {
        console.warn('DB save failed:', dbErr.message);
      }
    }

    res.json(result);
  } catch (err) {
    if (err.response) {
      res.status(err.response.status).json({ error: err.response.data?.detail || 'ML service error' });
    } else {
      res.status(500).json({ error: 'Detection failed: ' + err.message });
    }
  }
});

/**
 * GET /api/detection/history
 * Return recent detections from MongoDB
 */
router.get('/history', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const detections = await Detection.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('-annotatedImageB64'); // don't return large base64 in list
    res.json(detections);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/detection/:id
 * Return single detection with annotated image
 */
router.get('/:id', async (req, res) => {
  try {
    const det = await Detection.findById(req.params.id);
    if (!det) return res.status(404).json({ error: 'Not found' });
    res.json(det);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/detection/cv/stages
 * Return classical CV stages info from ML service
 */
router.get('/cv/stages', async (req, res) => {
  try {
    const { data } = await axios.get(`${ML_URL}/cv/stages`, { timeout: 5000 });
    res.json(data);
  } catch {
    res.status(503).json({ error: 'ML service offline' });
  }
});

module.exports = router;
