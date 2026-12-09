const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const healthRouter = require('../src/routes/health');

const healthHandler = healthRouter.stack.find((layer) => layer.route?.path === '/health')?.route.stack[0].handle;

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('health reports server and disconnected database status separately', () => {
  const previousState = mongoose.connection.readyState;
  mongoose.connection.readyState = 0;
  const res = responseMock();

  healthHandler({}, res);

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, {
    server: { status: 'ok' },
    database: { status: 'disconnected' },
  });
  mongoose.connection.readyState = previousState;
});

test('health returns success when MongoDB is connected', () => {
  const previousState = mongoose.connection.readyState;
  mongoose.connection.readyState = 1;
  const res = responseMock();

  healthHandler({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    server: { status: 'ok' },
    database: { status: 'connected' },
  });
  mongoose.connection.readyState = previousState;
});
