const mongoose = require('mongoose');

const mongoUrl = process.env.MONGO_URL;

if (!mongoUrl) {
  console.error('❌ MONGO_URL environment variable is not set.');
  if (process.env.NODE_ENV === 'production') {
    process.exit(1);
  }
}

if (mongoUrl) {
  mongoose
    .connect(mongoUrl, {
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 10000
    })
    .then(() => {
      console.log('✅ MongoDB Connected Successfully');
      console.log('Database:', mongoose.connection.db?.databaseName || 'connected');
    })
    .catch((err) => {
      console.error('❌ MongoDB connection failed:', err.message);
      if (process.env.NODE_ENV === 'production') {
        process.exit(1);
      }
    });
}

mongoose.connection.on('error', (err) => {
  console.error('❌ MongoDB connection error event:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('⚠️ MongoDB disconnected');
});