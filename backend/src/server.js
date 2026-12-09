require('dotenv').config();

const app = require('./app');
const { connectDatabase } = require('./config/database');

const port = Number(process.env.PORT) || 5001;

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    if (!process.env.MONGODB_URI) {
      console.error('Backend startup aborted: MONGODB_URI is not configured.');
    } else {
      console.error(
        `Backend startup aborted: MongoDB connection failed (${error.name || 'Error'}). Check MONGODB_URI and database availability.`,
      );
    }

    process.exitCode = 1;
    return;
  }

  app.listen(port, () => {
    console.log(`MarketPulse backend listening on port ${port}.`);
  });
}

startServer();
