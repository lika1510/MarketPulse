const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const bcrypt = require('bcrypt');
const User = require('../src/models/User');
const authRouter = require('../src/routes/auth');

const testEnv = {
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  FRONTEND_URL: process.env.FRONTEND_URL,
};
process.env.JWT_SECRET = 'password-reset-test-secret-material-32-bytes';
process.env.JWT_EXPIRES_IN = '1h';
process.env.RESEND_API_KEY = 'resend-test-key-never-for-production';
process.env.RESEND_FROM_EMAIL = 'MarketPulse Test <test@example.com>';
process.env.FRONTEND_URL = 'http://localhost:5173';

test.after(() => {
  for (const [key, value] of Object.entries(testEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function routeHandlers(path) {
  const layer = authRouter.stack.find((item) => item.route?.path === path && item.route.methods.post);
  assert.ok(layer, `POST ${path} route exists`);
  return layer.route.stack.map((item) => item.handle);
}

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function invoke(path, body) {
  const req = { body };
  const res = responseMock();
  for (const handler of routeHandlers(path)) {
    let nextCalled = false;
    await handler(req, res, (error) => {
      if (error) throw error;
      nextCalled = true;
    });
    if (!nextCalled) break;
  }
  return res;
}

function waitForCallback() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test('forgot password gives a generic response and stores only a hashed, expiring token', async (context) => {
  const userId = '65b100000000000000000001';
  const emailCalled = waitForCallback();
  let storedHash;
  let currentPasswordHash;
  let expiresAt;
  let emailPayload;
  context.mock.method(User, 'findOne', (filter) => ({
    select: async () => filter.email
      ? { _id: userId, email: 'known@example.com', passwordHash: currentPasswordHash }
      : { _id: userId },
  }));
  context.mock.method(User, 'updateOne', async (filter, update) => {
    storedHash = update.$set?.passwordResetTokenHash;
    expiresAt = update.$set?.passwordResetExpiresAt;
    return { acknowledged: true };
  });
  let consumedUpdate;
  context.mock.method(User, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.passwordResetTokenHash, storedHash);
    consumedUpdate = update;
    currentPasswordHash = update.$set.passwordHash;
    return { _id: userId };
  });
  context.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.headers.Authorization, `Bearer ${process.env.RESEND_API_KEY}`);
    emailPayload = JSON.parse(options.body);
    emailCalled.resolve();
    return { ok: true };
  });

  const before = Date.now();
  const response = await invoke('/forgot-password', { email: 'Known@Example.com' });
  assert.equal(response.statusCode, 202);
  assert.match(response.body.message, /if an account exists/i);

  await emailCalled.promise;
  const token = new URL(emailPayload.text.match(/https?:\/\/\S+/)[0]).searchParams.get('token');
  assert.match(token, /^[a-f\d]{64}$/);
  assert.equal(storedHash, crypto.createHash('sha256').update(token).digest('hex'));
  assert.notEqual(storedHash, token);
  assert.ok(expiresAt.getTime() >= before + 30 * 60 * 1000 - 1000);
  assert.ok(expiresAt.getTime() <= before + 30 * 60 * 1000 + 3000);
  assert.deepEqual(emailPayload.to, ['known@example.com']);

  const resetResponse = await invoke('/reset-password', { token, password: 'new-password-from-email-link' });
  assert.equal(resetResponse.statusCode, 200);
  assert.equal(consumedUpdate.$unset.passwordResetTokenHash, 1);
  assert.equal(await bcrypt.compare('new-password-from-email-link', consumedUpdate.$set.passwordHash), true);

  const loginResponse = await invoke('/login', { email: 'known@example.com', password: 'new-password-from-email-link' });
  assert.equal(loginResponse.statusCode, 200);
  assert.equal(loginResponse.body.user.email, 'known@example.com');
  assert.ok(loginResponse.body.token);
});

test('unknown email receives the same accepted response without sending mail', async (context) => {
  context.mock.method(User, 'findOne', () => ({ select: async () => null }));
  context.mock.method(User, 'updateOne', () => assert.fail('No token should be stored for an unknown email'));
  context.mock.method(global, 'fetch', () => assert.fail('No email should be sent for an unknown email'));

  const response = await invoke('/forgot-password', { email: 'unknown@example.com' });
  assert.equal(response.statusCode, 202);
  assert.equal(response.body.message, 'If an account exists for that email, password reset instructions will be sent.');
});

test('email delivery failure keeps the generic response and clears the issued token', async (context) => {
  const cleanupCalled = waitForCallback();
  let updateCount = 0;
  context.mock.method(User, 'findOne', () => ({ select: async () => ({ _id: '65b100000000000000000001' }) }));
  context.mock.method(User, 'updateOne', async () => {
    updateCount += 1;
    if (updateCount === 2) cleanupCalled.resolve();
    return { acknowledged: true };
  });
  context.mock.method(global, 'fetch', async () => { throw new Error('provider failure'); });

  const response = await invoke('/forgot-password', { email: 'known@example.com' });
  assert.equal(response.statusCode, 202);
  assert.match(response.body.message, /if an account exists/i);
  await cleanupCalled.promise;
  assert.equal(updateCount, 2);
});

test('password reset hashes the new password and atomically consumes the token', async (context) => {
  const token = 'a'.repeat(64);
  let consumed = false;
  let updateFilter;
  let update;
  context.mock.method(User, 'findOne', () => ({
    select: async () => consumed ? null : { _id: '65b100000000000000000001' },
  }));
  context.mock.method(User, 'findOneAndUpdate', async (filter, changes) => {
    updateFilter = filter;
    update = changes;
    if (consumed) return null;
    consumed = true;
    return { _id: '65b100000000000000000001' };
  });

  const firstResponse = await invoke('/reset-password', { token, password: 'new-secure-password' });
  assert.equal(firstResponse.statusCode, 200);
  assert.equal(updateFilter.passwordResetTokenHash, crypto.createHash('sha256').update(token).digest('hex'));
  assert.ok(updateFilter.passwordResetExpiresAt.$gt instanceof Date);
  assert.equal(update.$unset.passwordResetTokenHash, 1);
  assert.equal(update.$unset.passwordResetExpiresAt, 1);
  assert.notEqual(update.$set.passwordHash, 'new-secure-password');
  assert.equal(await bcrypt.compare('new-secure-password', update.$set.passwordHash), true);

  const reusedResponse = await invoke('/reset-password', { token, password: 'another-password' });
  assert.equal(reusedResponse.statusCode, 400);
  assert.match(reusedResponse.body.error.message, /invalid or expired/i);
});

test('expired, malformed, and oversized reset requests are rejected', async (context) => {
  context.mock.method(User, 'findOne', () => ({ select: async () => null }));
  context.mock.method(User, 'findOneAndUpdate', async () => null);

  const expired = await invoke('/reset-password', { token: 'b'.repeat(64), password: 'valid-length' });
  assert.equal(expired.statusCode, 400);
  assert.match(expired.body.error.message, /invalid or expired/i);

  const malformed = await invoke('/reset-password', { token: 'not-a-token', password: 'valid-length' });
  assert.equal(malformed.statusCode, 400);

  const oversized = await invoke('/reset-password', { token: 'c'.repeat(64), password: 'é'.repeat(37) });
  assert.equal(oversized.statusCode, 400);
});
