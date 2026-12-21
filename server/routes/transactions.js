const express = require('express');
const router = express.Router();
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const transactionController = require('../controllers/transactionController');

const authenticateUser = passport.authenticate('jwt', { session: false });

const transactionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many transaction requests. Please slow down.' }
});

const receiptAiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many receipt processing requests. Please wait a moment.' }
});

router.use(authenticateUser);
router.use(transactionLimiter);

// GET /api/transactions - Get transactions
router.get('/', transactionController.getTransactions);

// POST /api/transactions - Add a new transaction
router.post('/', transactionController.addTransaction);

// POST /api/transactions/filtered - Get filtered transactions
router.post('/filtered', transactionController.getFilteredTransactions);

// POST /api/transactions/receipt - Add transaction from receipt (OCR)
router.post('/receipt', transactionController.addTransactionFromReceipt);

// POST /api/transactions/receipt/batch - Add multiple transactions from receipt (batch processing)
router.post('/receipt/batch', transactionController.addMultipleTransactionsFromReceipt);

// POST /api/transactions/process-receipt - Process receipt with OCR
router.post('/process-receipt', receiptAiLimiter, transactionController.processReceipt);

// POST /api/transactions/process-receipt-gemini - Process receipt with Gemini AI
router.post('/process-receipt-gemini', receiptAiLimiter, transactionController.processReceiptWithGemini);

// POST /api/transactions/upload-receipt - Upload receipt file
router.post('/upload-receipt', receiptAiLimiter, transactionController.uploadReceipt);

// DELETE /api/transactions/:id - Delete a transaction
router.delete('/:id', transactionController.deleteTransaction);

// GET /api/transactions/stats - Get transaction statistics
router.get('/stats', transactionController.getTransactionStats);

// GET /api/transactions/categories - Get all available categories
router.get('/categories', transactionController.getCategories);

// Error handling middleware for this router
router.use((error, req, res, next) => {
  console.error('Transaction route error:', error.message);
  res.status(500).json({
    error: 'Transaction operation failed'
  });
});

module.exports = router;