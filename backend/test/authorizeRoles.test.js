const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const authorizeRoles = require('../src/middleware/authorizeRoles');

const testSecret = 'role-middleware-test-secret-only';
const approvedRoles = [
  'Admin',
  'Sales Manager',
  'Sales Representative',
  'Marketing Manager',
];

const previousJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
test.after(() => {
  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

function mockUserLookup(context, usersById) {
  context.mock.method(User, 'findById', (id) => ({
    select: async (fields) => {
      assert.equal(fields, 'role');
      return usersById.get(String(id)) || null;
    },
  }));
}

async function invokeProtectedMiddleware(allowedRole, authorization) {
  const req = {
    headers: authorization ? { authorization } : {},
    get(name) {
      return this.headers[name.toLowerCase()];
    },
  };
  const res = {
    statusCode: 200,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await authorizeRoles(allowedRole)(req, res, () => {
    res.status(200).json({ userId: req.auth.userId, role: req.auth.role });
  });

  return res;
}

function createUser(role) {
  const id = new mongoose.Types.ObjectId().toString();
  return { _id: { toString: () => id }, role };
}

function createToken(userId, expiresIn = '1h') {
  return jwt.sign({ sub: userId }, testSecret, { expiresIn });
}

test('missing token returns 401', async (context) => {
  mockUserLookup(context, new Map());
  const response = await invokeProtectedMiddleware('Admin');
  assert.equal(response.statusCode, 401);
});

test('malformed token returns 401', async (context) => {
  mockUserLookup(context, new Map());
  const response = await invokeProtectedMiddleware('Admin', 'Bearer not-a-jwt');
  assert.equal(response.statusCode, 401);
});

test('expired token returns 401', async (context) => {
  mockUserLookup(context, new Map());
  const token = createToken(new mongoose.Types.ObjectId().toString(), '-1s');

  const response = await invokeProtectedMiddleware('Admin', `Bearer ${token}`);
  assert.equal(response.statusCode, 401);
});

test('valid token for a missing or deleted User returns 401', async (context) => {
  mockUserLookup(context, new Map());
  const token = createToken(new mongoose.Types.ObjectId().toString());

  const response = await invokeProtectedMiddleware('Admin', `Bearer ${token}`);
  assert.equal(response.statusCode, 401);
});

test('authenticated user with a disallowed role returns 403', async (context) => {
  const user = createUser('Sales Representative');
  mockUserLookup(context, new Map([[user._id.toString(), user]]));
  const token = createToken(user._id.toString());

  const response = await invokeProtectedMiddleware('Admin', `Bearer ${token}`);
  assert.equal(response.statusCode, 403);
});

for (const role of approvedRoles) {
  test(`${role} can access a route that explicitly allows that role`, async (context) => {
    const user = createUser(role);
    mockUserLookup(context, new Map([[user._id.toString(), user]]));
    const token = createToken(user._id.toString());

    const response = await invokeProtectedMiddleware(role, `Bearer ${token}`);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, {
      userId: user._id.toString(),
      role,
    });
  });
}
