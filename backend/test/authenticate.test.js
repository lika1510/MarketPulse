const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const authenticate = require('../src/middleware/authenticate');

const testSecret = 'authentication-test-secret-only-32-bytes';

const previousJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;

test.after(() => {
  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

function mockUserLookup(context, user) {
  context.mock.method(User, 'findById', () => ({
    select: async (fields) => {
      assert.equal(fields, 'role');
      return user;
    },
  }));
}

function createUser(role = 'Admin') {
  const id = new mongoose.Types.ObjectId().toString();

  return {
    _id: { toString: () => id },
    role,
  };
}

function createToken(
  sub,
  expiresIn = '1h',
  issuer = 'marketpulse-api',
  audience = 'marketpulse-client',
) {
  return jwt.sign({ sub }, testSecret, {
    expiresIn,
    algorithm: 'HS256',
    issuer,
    audience,
  });
}

async function invokeAuthentication(authorization) {
  const req = {
    headers: authorization ? { authorization } : {},
    get(name) {
      return this.headers[name.toLowerCase()];
    },
  };

  const res = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  let nextCalled = false;

  await authenticate(req, res, () => {
    nextCalled = true;
  });

  return { req, res, nextCalled };
}

test('missing token returns 401', async () => {
  const { res, nextCalled } = await invokeAuthentication();

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('malformed token returns 401', async () => {
  const { res, nextCalled } = await invokeAuthentication('Bearer not-a-jwt');

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('expired token returns 401', async () => {
  const token = createToken(new mongoose.Types.ObjectId().toString(), '-1s');
  const { res } = await invokeAuthentication(`Bearer ${token}`);

  assert.equal(res.statusCode, 401);
});

test('valid token for a deleted User returns 401', async (context) => {
  mockUserLookup(context, null);

  const token = createToken(new mongoose.Types.ObjectId().toString());
  const { res } = await invokeAuthentication(`Bearer ${token}`);

  assert.equal(res.statusCode, 401);
});

test('valid token authenticates the current database user', async (context) => {
  const user = createUser('Sales Manager');
  mockUserLookup(context, user);

  const token = createToken(user._id.toString());
  const { req, res, nextCalled } = await invokeAuthentication(`Bearer ${token}`);

  assert.equal(res.statusCode, 200);
  assert.equal(nextCalled, true);
  assert.deepEqual(req.auth, {
    userId: user._id.toString(),
    role: 'Sales Manager',
  });
});


test('token with incorrect issuer returns 401', async () => {
  const token = createToken(
    new mongoose.Types.ObjectId().toString(),
    '1h',
    'incorrect-issuer',
  );

  const { res } = await invokeAuthentication(`Bearer ${token}`);
  assert.equal(res.statusCode, 401);
});

test('token with incorrect audience returns 401', async () => {
  const token = createToken(
    new mongoose.Types.ObjectId().toString(),
    '1h',
    'marketpulse-api',
    'incorrect-audience',
  );

  const { res } = await invokeAuthentication(`Bearer ${token}`);
  assert.equal(res.statusCode, 401);
});

test('invalid user ID in token returns 401', async () => {
  const token = createToken('not-a-valid-user-id');
  const { res } = await invokeAuthentication(`Bearer ${token}`);

  assert.equal(res.statusCode, 401);
});
