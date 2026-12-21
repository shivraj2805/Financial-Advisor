
// Load environment variables
const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");

const path = require("path");
const bodyParser = require("body-parser");
const cookieParser = require("cookie-parser");
const passport = require("passport");




// Environment variables are loaded from .env file
// Make sure to create a .env file with all required variables

console.log('Environment variables loaded:', {
  PORT: process.env.PORT,
  JWT_SECRET: process.env.JWT_SECRET ? 'SET' : 'NOT SET',
  MONGO_URL: process.env.MONGO_URL ? 'SET' : 'NOT SET',
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ? 'SET' : 'NOT SET',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ? 'SET' : 'NOT SET'
});

// Debug: Show actual values (without sensitive data)
console.log('🔍 Environment Debug:', {
  PORT: process.env.PORT,
  MONGO_URL: process.env.MONGO_URL ? process.env.MONGO_URL.substring(0, 20) + '...' : 'NOT SET',
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ? process.env.GOOGLE_CLIENT_ID.substring(0, 20) + '...' : 'NOT SET'
});



require('./models/db');

// Passport configuration
require('./config/passport');

const financialAdviceRoutes = require("./routes/financialAdvice");
const businessTypesRoutes = require("./routes/businessTypes");
const addRoutes = require("./routes/add");
const communityRoutes = require('./routes/community');
const successStoriesRoutes = require("./routes/successStories")
const schemesRoutes = require("./routes/schemeRoutes");
const ocrRoutes = require("./routes/ocr");
const transactionsRouter = require('./routes/transactions');
const meetingsRoutes = require('./routes/meetings');
const authRoutes = require('./routes/authRoutes');
const voiceNavigationRoutes = require('./routes/voiceNavigation');
const { router: voiceAnalyticsRoutes } = require('./routes/voiceAnalytics');

const gamesRoutes = require('./routes/games');
const enhancedGamesRoutes = require('./routes/enhancedGames');
const sipRoutes = require('./routes/sipRoutes');
const mutualFundRoutes = require('./routes/mutualFundRoutes');
const retirementRoutes = require('./routes/retirementRoutes');
const financialGoalRoutes = require('./routes/financialGoalRoutes');
const expenseIntelligenceRoutes = require('./routes/expenseIntelligenceRoutes');
const {
  startNavSyncScheduler,
  recoverStaleSyncState
} = require('./services/navSyncService');

const app = express();
const http = require('http').createServer(app);
const { Server } = require('socket.io');
const PORT = process.env.PORT || 8080;

// Allow exact explicit origins + optional env overrides + exact project Vercel preview subdomains
const envAllowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(
  new Set([
    ...(process.env.NODE_ENV !== 'production'
      ? [
          'http://localhost:3000',
          'http://localhost:8080',
          'http://127.0.0.1:3000',
          'http://127.0.0.1:8080'
        ]
      : []),
    'https://finadvisior.vercel.app',
    'https://finadvisorapp.vercel.app',
    'https://financial-advisior.vercel.app',
    'https://financial-advisior-wppj.onrender.com',
    'https://financial-advisior.onrender.com',
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.trim()] : []),
    ...envAllowedOrigins
  ])
);

const allowedPreviewOriginPatterns = [
  /^https:\/\/[a-z0-9-]+\.finadvisior\.vercel\.app$/i,
  /^https:\/\/[a-z0-9-]+\.finadvisorapp\.vercel\.app$/i,
  /^https:\/\/[a-z0-9-]+\.financial-advisior\.vercel\.app$/i
];

function isOriginAllowed(origin) {
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const normalizedOrigin = `${parsed.protocol}//${parsed.host}`;
  if (allowedOrigins.includes(normalizedOrigin)) {
    return true;
  }

  if (
    process.env.NODE_ENV !== 'production' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    (parsed.protocol === 'http:' || parsed.protocol === 'https:')
  ) {
    return true;
  }

  return allowedPreviewOriginPatterns.some((pattern) =>
    pattern.test(normalizedOrigin)
  );
}

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);

app.use(cors({
  origin: function (origin, callback) {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(new Error('CORS policy: Origin not allowed'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  exposedHeaders: ['Content-Length']
}));

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(
  '/uploads',
  passport.authenticate('jwt', { session: false }),
  express.static(path.join(__dirname, 'uploads'))
);

// Passport middleware
app.use(passport.initialize());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/financial-advice", financialAdviceRoutes);
app.use("/api/business-types", businessTypesRoutes);
app.use("/api/add", addRoutes);
app.use('/api/communities', communityRoutes);
app.use("/api/success-stories",successStoriesRoutes );
app.use("/api/schemes", schemesRoutes);
app.use("/api/ocr", ocrRoutes);
app.use('/api/transactions', transactionsRouter);
app.use('/api/meetings', meetingsRoutes);
app.use('/api/voice-navigation', voiceNavigationRoutes);
app.use('/api/voice-analytics', voiceAnalyticsRoutes);

app.use('/api/games', gamesRoutes);
app.use('/api/enhanced-games', enhancedGamesRoutes);
app.use('/api/sip', sipRoutes);
app.use('/api/mutual-funds', mutualFundRoutes);
app.use('/api/retirement', retirementRoutes);
app.use('/api/financial-goals', financialGoalRoutes);
app.use('/api/expenses/intelligence', expenseIntelligenceRoutes);

app.get("/ping", (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady && process.env.MONGO_URL) {
    return res.status(503).json({ ok: false, status: "degraded", db: "disconnected" });
  }
  return res.status(200).json({ ok: true, status: "healthy", db: dbReady ? "connected" : "unconfigured" });
});

app.get("/health", (req, res) => {
  const stateMap = { 0: "disconnected", 1: "connected", 2: "connecting", 3: "disconnecting" };
  const readyState = mongoose.connection.readyState;
  const healthy = readyState === 1;
  return res.status(healthy ? 200 : 503).json({
    ok: healthy,
    status: healthy ? "healthy" : "degraded",
    database: stateMap[readyState] || "unknown",
    uptimeSeconds: Math.round(process.uptime())
  });
});

// Centralized error handler for malformed JSON, CORS rejections, and unhandled errors
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({ success: false, error: "Invalid JSON request body." });
  }
  if (err?.message && err.message.startsWith("CORS policy")) {
    return res.status(403).json({ success: false, error: "CORS origin not allowed." });
  }
  const status = Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
    ? err.statusCode
    : 500;
  if (status >= 500) {
    console.error("Unhandled Express error:", err?.message || "Unknown error");
  }
  return res.status(status).json({
    success: false,
    error: status < 500 && err?.message ? err.message : "Internal server error"
  });
});

// --- SOCKET.IO SETUP ---
const io = new Server(http, {
  cors: {
    origin: function (origin, callback) {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error("CORS policy: Origin not allowed"));
    },
    methods: ["GET", "POST"],
    credentials: true
  }
});

function extractSocketToken(socket) {
  const authToken = socket.handshake?.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.replace(/^Bearer\s+/i, "").trim();
  }
  const headerAuth = socket.handshake?.headers?.authorization;
  if (typeof headerAuth === "string" && headerAuth.startsWith("Bearer ")) {
    return headerAuth.slice(7).trim();
  }
  const cookieHeader = socket.handshake?.headers?.cookie || "";
  const match = cookieHeader.match(/(?:^|;\s*)token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

io.use((socket, next) => {
  try {
    const token = extractSocketToken(socket);
    if (!token || !process.env.JWT_SECRET) {
      return next(new Error("Authentication required"));
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded?.sub) {
      return next(new Error("Invalid authentication token"));
    }
    socket.userId = String(decoded.sub);
    return next();
  } catch {
    return next(new Error("Authentication failed"));
  }
});

io.on('connection', (socket) => {
  socket.on('joinCommunity', (communityId) => {
    if (typeof communityId === 'string' && communityId.trim() && communityId.length <= 100) {
      socket.join(communityId.trim());
    }
  });

  socket.on('sendMessage', (data) => {
    if (!data || typeof data.communityId !== 'string' || !data.communityId.trim() || data.communityId.length > 100) {
      return;
    }
    if (typeof data.message !== 'string' || !data.message.trim() || data.message.length > 2000) {
      return;
    }
    socket.to(data.communityId.trim()).emit('newMessage', {
      message: data.message,
      senderId: socket.userId,
      timestamp: new Date().toISOString()
    });
  });
});

app.set('io', io);

// Serve React frontend in production
// if (process.env.NODE_ENV === "production") {
//   app.use(express.static(path.join(__dirname, "../client/build")));
//   app.get("*", (req, res) => {
//     res.sendFile(path.join(__dirname, "../client/build", "index.html"));
//   });
// }

const server = http.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  recoverStaleSyncState().catch((err) => {
    console.error('⚠️ NAV sync state recovery warning:', err.message);
  });
  if (process.env.MF_SYNC_ENABLED === 'true') {
    startNavSyncScheduler();
    console.log('📅 Mutual Fund NAV daily sync scheduler enabled');
  }
});

function gracefulShutdown(signal) {
  console.log(`Received ${signal}. Closing HTTP server and database connections...`);
  server.close(async () => {
    try {
      await mongoose.connection.close(false);
    } catch {
      // Ignore close errors during shutdown
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Add error handling for unhandled errors
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error.message);
});

process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled Rejection:', reason instanceof Error ? reason.message : 'Unknown rejection');
});

// Add error handling for the HTTP server
http.on('error', (error) => {
  console.error('❌ HTTP Server Error:', error.message);
});