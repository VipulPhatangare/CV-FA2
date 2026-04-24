const mongoose = require('mongoose');

const DetectionResultSchema = new mongoose.Schema({
  plate_text: { type: String, required: true, uppercase: true, trim: true },
  confidence: { type: Number, min: 0, max: 1 },
  bbox: { type: [Number], default: [] },  // [xmin, ymin, xmax, ymax]
  zone: { type: String, default: 'Unknown' },
  timestamp: { type: String },
});

const DetectionSchema = new mongoose.Schema({
  imageId: { type: String, index: true },
  source: { type: String, enum: ['upload', 'webcam', 'api'], default: 'upload' },
  filename: { type: String },
  detections: [DetectionResultSchema],
  processingTimeMs: { type: Number },
  annotatedImageB64: { type: String },  // stored but not returned in lists
}, {
  timestamps: true  // adds createdAt, updatedAt
});

// Index for recent lookups
DetectionSchema.index({ createdAt: -1 });
DetectionSchema.index({ 'detections.plate_text': 1 });

module.exports = mongoose.model('Detection', DetectionSchema);
