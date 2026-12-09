require('dotenv').config();

const http = require('node:http');
const { Server } = require('socket.io');
const app = require('./app');
const { connectDatabase } = require('./config/database');
const authenticateSocket = require('./middleware/authenticateSocket');
const { setSocketServer } = require('./services/socketService');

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

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: 'http://localhost:5173' },
  });
  setSocketServer(io);
  io.use(authenticateSocket);
  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
  });

  server.listen(port, () => {
    console.log(`MarketPulse backend listening on port ${port}.`);
  });
}

startServer();
