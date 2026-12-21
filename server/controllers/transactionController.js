const crypto = require('crypto');
const Transaction = require('../models/Transaction');
const gemini = require('../config/gemini');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { runOCR } = require('./ocrController');
const { invalidateUserCache } = require('../services/expenseIntelligenceCache');

// Shared uploads directory matching express.static('/uploads', ...) in server/index.js
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

const MIME_TO_EXT = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'application/pdf': '.pdf'
};

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadsDir);
    },
    filename: function (req, file, cb) {
        const ext = MIME_TO_EXT[file.mimetype] || '.bin';
        cb(null, `receipt-${crypto.randomUUID()}${ext}`);
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit
        files: 1
    },
    fileFilter: function (req, file, cb) {
        if (Object.prototype.hasOwnProperty.call(MIME_TO_EXT, file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only JPEG, PNG, and PDF files are allowed.'), false);
        }
    }
});

function resolveUploadedReceiptPath(receiptUrl) {
    if (typeof receiptUrl !== 'string' || !receiptUrl.trim()) {
        const err = new Error('Receipt URL is required');
        err.statusCode = 400;
        throw err;
    }
    const safeFilename = path.basename(receiptUrl.trim());
    const resolved = path.resolve(uploadsDir, safeFilename);
    const normalizedRoot = path.resolve(uploadsDir) + path.sep;
    if (!resolved.startsWith(normalizedRoot)) {
        const err = new Error('Invalid receipt file path');
        err.statusCode = 400;
        throw err;
    }
    if (!fs.existsSync(resolved)) {
        const err = new Error('Uploaded receipt file was not found on server. Please re-upload the receipt.');
        err.statusCode = 404;
        throw err;
    }
    return resolved;
}

// Get transactions (supports optional ?page=&limit= pagination without breaking array response)
exports.getTransactions = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const hasPagination = req.query?.page !== undefined || req.query?.limit !== undefined;
        if (hasPagination) {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 50));
            const skip = (page - 1) * limit;
            const [transactions, total] = await Promise.all([
                Transaction.find({ userId }).sort({ date: -1 }).skip(skip).limit(limit),
                Transaction.countDocuments({ userId })
            ]);
            res.set('X-Total-Count', String(total));
            return res.json(transactions);
        }

        const transactions = await Transaction.find({ userId }).sort({ date: -1 }).limit(2000);
        res.json(transactions);
    } catch (err) {
        console.error('Error fetching transactions:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to fetch transactions'
        });
    }
};

// Get filtered transactions
exports.getFilteredTransactions = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const filters = req.body || {};
        const transactions = await Transaction.getFilteredTransactions(filters, userId);
        res.json(transactions);
    } catch (err) {
        console.error('Error fetching filtered transactions:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to fetch filtered transactions'
        });
    }
};

// Add a new transaction
exports.addTransaction = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const { type, amount, date, category, notes, text, source = 'manual' } = req.body || {};

        if (!type || !['income', 'expense'].includes(type)) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Transaction type must be either "income" or "expense"'
            });
        }

        if (typeof text !== 'string' || text.trim() === '') {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Transaction description is required'
            });
        }

        if (typeof category !== 'string' || !category.trim()) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Category is required'
            });
        }

        const parsedAmount = Number(amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Amount must be a valid positive number'
            });
        }

        const transaction = new Transaction({
            userId,
            type,
            text: text.trim(),
            amount: parsedAmount,
            date: date ? new Date(date) : new Date(),
            category,
            notes: typeof notes === 'string' ? notes : '',
            source
        });

        const savedTransaction = await transaction.save();
        invalidateUserCache(userId);

        res.status(201).json(savedTransaction);
    } catch (err) {
        console.error('Error adding transaction:', err.message);

        if (err.name === 'ValidationError') {
            return res.status(400).json({
                error: 'Validation error',
                message: Object.values(err.errors).map(e => e.message).join(', ')
            });
        }

        res.status(500).json({
            error: 'Server error',
            message: 'Failed to add transaction'
        });
    }
};

// Add transaction from receipt (OCR)
exports.addTransactionFromReceipt = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const { type, amount, date, category, notes, text, receiptUrl, source = 'receipt' } = req.body || {};

        if (!type || !['income', 'expense'].includes(type)) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Transaction type must be either "income" or "expense"'
            });
        }

        if (typeof text !== 'string' || text.trim() === '') {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Transaction description is required'
            });
        }

        if (typeof category !== 'string' || !category.trim()) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Category is required'
            });
        }

        if (!receiptUrl) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Receipt URL is required for receipt transactions'
            });
        }

        const parsedAmount = Number(amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Amount must be a valid positive number'
            });
        }

        const transaction = new Transaction({
            userId,
            type,
            text: text.trim(),
            amount: parsedAmount,
            date: date ? new Date(date) : new Date(),
            category,
            notes: typeof notes === 'string' ? notes : '',
            source,
            receiptUrl
        });

        const savedTransaction = await transaction.save();
        invalidateUserCache(userId);

        res.status(201).json(savedTransaction);
    } catch (err) {
        console.error('Error adding receipt transaction:', err.message);

        if (err.name === 'ValidationError') {
            return res.status(400).json({
                error: 'Validation error',
                message: Object.values(err.errors).map(e => e.message).join(', ')
            });
        }

        res.status(500).json({
            error: 'Server error',
            message: 'Failed to add receipt transaction'
        });
    }
};

// Add multiple transactions from receipt (batch processing)
exports.addMultipleTransactionsFromReceipt = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const { transactions, receiptUrl, source = 'receipt' } = req.body || {};

        if (!Array.isArray(transactions) || transactions.length === 0) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Transactions array is required and must not be empty'
            });
        }
        if (transactions.length > 50) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Maximum 50 transactions can be saved in a single batch'
            });
        }

        if (!receiptUrl) {
            return res.status(400).json({
                error: 'Validation error',
                message: 'Receipt URL is required for receipt transactions'
            });
        }

        const savedTransactions = [];
        const errors = [];

        for (let i = 0; i < transactions.length; i++) {
            const transactionData = transactions[i] || {};

            try {
                if (!transactionData.type || !['income', 'expense'].includes(transactionData.type)) {
                    errors.push(`Transaction ${i + 1}: Invalid transaction type`);
                    continue;
                }

                if (typeof transactionData.text !== 'string' || transactionData.text.trim() === '') {
                    errors.push(`Transaction ${i + 1}: Description is required`);
                    continue;
                }

                if (!transactionData.category) {
                    errors.push(`Transaction ${i + 1}: Category is required`);
                    continue;
                }

                const parsedAmount = Number(transactionData.amount);
                if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
                    errors.push(`Transaction ${i + 1}: Amount must be a valid positive number`);
                    continue;
                }

                const transaction = new Transaction({
                    userId,
                    type: transactionData.type,
                    text: transactionData.text.trim(),
                    amount: parsedAmount,
                    date: transactionData.date ? new Date(transactionData.date) : new Date(),
                    category: transactionData.category,
                    notes: transactionData.notes || '',
                    source,
                    receiptUrl: `${receiptUrl}-${i}`,
                    extractedData: transactionData.extractedFields || {},
                    ocrConfidence: transactionData.confidence || 1.0,
                    needsReview: transactionData.needsReview || false,
                    processingTime: transactionData.processingTime || 0
                });

                const savedTransaction = await transaction.save();
                savedTransactions.push(savedTransaction);
            } catch (error) {
                errors.push(`Transaction ${i + 1}: ${error.message}`);
            }
        }

        if (savedTransactions.length > 0) {
            invalidateUserCache(userId);
        }

        res.status(201).json({
            success: true,
            transactions: savedTransactions,
            errors: errors.length > 0 ? errors : undefined
        });
    } catch (err) {
        console.error('Error adding multiple transactions:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to add multiple transactions'
        });
    }
};

// Process receipt upload and extract data using real OCR + Gemini (never returns fabricated mock transactions)
exports.processReceipt = async (req, res) => {
    try {
        const { receiptUrl, fileType } = req.body || {};
        const filePath = resolveUploadedReceiptPath(receiptUrl);
        const startTime = Date.now();
        const extractedData = await extractTransactionDataWithGemini(filePath, fileType || 'image/jpeg');

        res.json({
            success: true,
            extractedData,
            message: `Successfully extracted ${extractedData.transactionCount} transaction(s) from receipt`,
            processingTime: Date.now() - startTime
        });
    } catch (err) {
        console.error('Error processing receipt:', err.message);
        const status = Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 500
            ? err.statusCode
            : 422;
        res.status(status).json({
            error: status === 404 ? 'Not found' : 'Receipt processing error',
            message: err.message || 'Failed to extract receipt transactions'
        });
    }
};

// Process receipt with Gemini AI using real OCR text extraction
exports.processReceiptWithGemini = async (req, res) => {
    try {
        const { receiptUrl, fileSize, fileType } = req.body || {};
        const filePath = resolveUploadedReceiptPath(receiptUrl);
        const startTime = Date.now();

        const geminiResponse = await extractTransactionDataWithGemini(filePath, fileType || 'image/jpeg');

        res.json({
            success: true,
            extractedData: geminiResponse,
            message: 'Successfully processed receipt with Gemini AI',
            processingTime: Date.now() - startTime,
            fileInfo: {
                size: fileSize,
                type: fileType,
                source: 'ocr+gemini'
            }
        });
    } catch (err) {
        console.error('Error processing receipt with Gemini:', err.message);
        const status = Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 500
            ? err.statusCode
            : 422;
        res.status(status).json({
            error: 'Receipt extraction failed',
            message: err.message || 'Failed to process receipt with Gemini AI'
        });
    }
};

// Extract transaction data using real OCR text and Gemini AI (no fake mock fallback)
const extractTransactionDataWithGemini = async (filePath, fileType) => {
    const ocrText = await runOCR(filePath, fileType);
    if (!ocrText || ocrText.trim().length < 5) {
        const err = new Error('Could not extract readable text from the uploaded receipt image or PDF.');
        err.statusCode = 422;
        throw err;
    }

    const sanitizedOcrText = ocrText.trim().slice(0, 15000);
    const prompt = `
        You are an expert at extracting transaction data from receipt text. Analyze ONLY the verified receipt OCR text below and extract structured transactions in strict JSON format:

        {
            "type": "single" or "multiple",
            "transactionCount": number,
            "transactions": [
                {
                    "id": number,
                    "type": "expense" or "income",
                    "amount": number,
                    "date": "YYYY-MM-DD",
                    "category": "string",
                    "text": "description",
                    "notes": "string",
                    "confidence": number,
                    "needsReview": boolean,
                    "extractedFields": {
                        "merchant": "string",
                        "location": "string",
                        "time": "HH:MM",
                        "tax": number,
                        "total": number,
                        "itemCount": number,
                        "paymentMethod": "string"
                    }
                }
            ],
            "summary": {
                "totalAmount": number,
                "merchant": "string",
                "date": "YYYY-MM-DD"
            }
        }

        Rules:
        1. Extract only values clearly present in the OCR text; do not invent merchants or amounts.
        2. Choose category from: Food & Dining, Transportation, Housing, Utilities, Healthcare, Entertainment, Shopping, Education, Travel, Insurance, Other.
        3. Return ONLY valid JSON with no markdown or extra commentary.

        RECEIPT OCR TEXT:
        """
        ${sanitizedOcrText}
        """
    `;

    const response = await gemini(prompt);
    let parsedResponse;
    try {
        const jsonMatch = String(response || '').match(/\{[\s\S]*\}/);
        parsedResponse = JSON.parse(jsonMatch ? jsonMatch[0] : response);
    } catch {
        const err = new Error('Gemini returned an unparseable receipt extraction response.');
        err.statusCode = 422;
        throw err;
    }

    if (!parsedResponse || !Array.isArray(parsedResponse.transactions) || parsedResponse.transactions.length === 0) {
        const err = new Error('No valid transactions could be identified from the receipt.');
        err.statusCode = 422;
        throw err;
    }

    return parsedResponse;
};

// Delete a transaction
exports.deleteTransaction = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const { id } = req.params;

        if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(400).json({
                error: 'Invalid ID format',
                message: 'Transaction ID is not valid'
            });
        }

        const transaction = await Transaction.findOneAndDelete({ _id: id, userId });

        if (!transaction) {
            return res.status(404).json({
                error: 'Not found',
                message: 'Transaction not found or you do not have permission to delete it'
            });
        }

        invalidateUserCache(userId);
        res.json({
            message: 'Transaction deleted successfully',
            id,
            deletedTransaction: transaction
        });
    } catch (err) {
        console.error('Error deleting transaction:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to delete transaction'
        });
    }
};

// Get transaction statistics
exports.getTransactionStats = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                error: 'Authentication error',
                message: 'User not authenticated'
            });
        }

        const stats = await Transaction.getSummary(userId);
        res.json(stats);
    } catch (err) {
        console.error('Error getting stats:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to get statistics'
        });
    }
};

// Get categories
exports.getCategories = async (req, res) => {
    try {
        const categories = [
            'Salary', 'Freelance', 'Business', 'Investment', 'Bonus', 'Other Income',
            'Food & Dining', 'Transportation', 'Housing', 'Utilities', 'Healthcare',
            'Entertainment', 'Shopping', 'Education', 'Travel', 'Insurance', 'Other'
        ];
        res.json(categories);
    } catch (err) {
        console.error('Error getting categories:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to get categories'
        });
    }
};

// Upload receipt file into unified uploadsDir with random UUID filename
exports.uploadReceipt = async (req, res) => {
    try {
        upload.single('receipt')(req, res, async function (err) {
            if (err) {
                return res.status(400).json({
                    error: 'File upload error',
                    message: err.message
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    error: 'Validation error',
                    message: 'Receipt file is required'
                });
            }

            const receiptUrl = `uploads/${req.file.filename}`;

            res.json({
                success: true,
                message: 'Receipt uploaded successfully',
                receiptUrl,
                fileInfo: {
                    originalname: req.file.originalname,
                    mimetype: req.file.mimetype,
                    size: req.file.size
                }
            });
        });
    } catch (err) {
        console.error('Error uploading receipt:', err.message);
        res.status(500).json({
            error: 'Server error',
            message: 'Failed to upload receipt'
        });
    }
};
