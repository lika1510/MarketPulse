const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const authenticateSocket = require('../src/middleware/authenticateSocket');

const testSecret = 'socket-auth-test-secret-material-32bytes';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function tokenFor(userId) {
  return jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
}

test('Socket.IO authentication accepts a valid JWT and attaches the current User ID', async (context) => {
  const userId = new mongoose.Types.ObjectId();
  context.mock.method(User, 'findById', (id) => ({ select: async () => ({ _id: id }) }));
  const socket = { handshake: { auth: { token: tokenFor(userId) } }, data: {} };
  let error;

  await authenticateSocket(socket, (value) => { error = value; });

  assert.equal(error, undefined);
  assert.equal(socket.data.userId, userId.toString());
});

test('Socket.IO authentication rejects missing or invalid credentials', async () => {
  const socket = { handshake: { auth: {} }, data: {} };
  let error;

  await authenticateSocket(socket, (value) => { error = value; });

  assert.match(error.message, /unauthorized/i);
});

test('Socket.IO authentication rejects tokens for deleted Users', async (context) => {
  const userId = new mongoose.Types.ObjectId();
  context.mock.method(User, 'findById', () => ({ select: async () => null }));
  const socket = { handshake: { auth: { token: tokenFor(userId) } }, data: {} };
  let error;

  await authenticateSocket(socket, (value) => { error = value; });

  assert.match(error.message, /unauthorized/i);
});
