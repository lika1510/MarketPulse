const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

const databaseStates = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

router.get('/health', (req, res) => {
  const databaseStatus = databaseStates[mongoose.connection.readyState] || 'unknown';
  const isDatabaseConnected = mongoose.connection.readyState === 1;

  res.status(isDatabaseConnected ? 200 : 503).json({
    server: { status: 'ok' },
    database: { status: databaseStatus },
  });
});

module.exports = router;
