const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const { handleUpload, handleExtract } = require('../controllers/ocrController');

const authenticateUser = passport.authenticate('jwt', { session: false });

const ocrRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many OCR requests. Please try again later.' }
});

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer with strict size & MIME limits
const upload = multer({
  dest: uploadsDir,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/webp',
      'application/pdf'
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, GIF, BMP, WEBP, and PDF files are allowed.'), false);
    }
  }
});

// Error handling middleware for multer
const handleMulterError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
    }
    return res.status(400).json({ error: 'File upload error: ' + error.message });
  } else if (error) {
    return res.status(400).json({ error: error.message });
  }
  next();
};

// Protected OCR endpoints
router.get('/test', authenticateUser, (req, res) => {
  res.json({
    success: true,
    message: 'OCR route is accessible',
    timestamp: new Date().toISOString()
  });
});

router.post('/upload-financial-doc', authenticateUser, ocrRateLimiter, upload.single('file'), handleMulterError, handleUpload);
router.post('/extract-financial-info', authenticateUser, ocrRateLimiter, handleExtract);

module.exports = router;