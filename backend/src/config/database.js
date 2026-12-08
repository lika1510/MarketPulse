const mongoose = require('mongoose');

async function connectDatabase() {
  const { MONGODB_URI } = process.env;

  if (!MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured. Set it in backend/.env.');
  }

  try {
    await mongoose.connect(MONGODB_URI);
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    throw error;
  }

  console.log('MongoDB connection established.');
}

module.exports = { connectDatabase };
