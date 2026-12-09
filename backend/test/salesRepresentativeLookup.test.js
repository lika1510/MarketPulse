const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const authRouter = require('../src/routes/auth');

const testSecret = 'sales-representative-lookup-test-secret';
const previousJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
});

function lookupRoute(path = '/users/sales-representatives') {
  const layer = authRouter.stack.find((item) =>
    item.route?.path === path && item.route.methods.get,
  );
  assert.ok(layer, 'Sales Representative lookup route exists');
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

async function invokeRoute(role, handlers = lookupRoute()) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256',
    issuer: 'marketpulse-api',
    audience: 'marketpulse-client',
    expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}` },
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = responseMock();

  for (const handler of handlers) {
    let nextCalled = false;
    await handler(req, res, () => { nextCalled = true; });
    if (!nextCalled) break;
  }

  return { req, res };
}

test('Admin and Sales Manager can retrieve safe Sales Representative choices', async (context) => {
  const representativeId = new mongoose.Types.ObjectId();
  const representatives = [{ _id: representativeId, email: 'rep@example.test' }];

  context.mock.method(User, 'findById', () => ({
    select: async () => ({ _id: new mongoose.Types.ObjectId(), role: authenticatedRole }),
  }));
  context.mock.method(User, 'find', (filter) => {
    assert.deepEqual(filter, { role: 'Sales Representative' });
    return {
      select(fields) {
        assert.equal(fields, '_id email');
        return this;
      },
      sort(sortOrder) {
        assert.deepEqual(sortOrder, { email: 1 });
        return Promise.resolve(representatives);
      },
    };
  });

  for (const role of ['Admin', 'Sales Manager']) {
    const { res } = await invokeRoute(role);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      users: [{ id: representativeId.toString(), email: 'rep@example.test' }],
    });
    assert.equal(JSON.stringify(res.body).includes('passwordHash'), false);
  }
});

test('Sales Representatives and Marketing Managers cannot list assignment choices', async (context) => {
  context.mock.method(User, 'findById', (id) => ({
    select: async () => ({ _id: id, role: authenticatedRole }),
  }));
  context.mock.method(User, 'find', () => {
    assert.fail('Disallowed roles must not query Users');
  });

  for (const role of ['Sales Representative', 'Marketing Manager']) {
    const handlers = lookupRoute();
    const { res } = await invokeRoute(role, handlers);
    assert.equal(res.statusCode, 403);
  }
});

test('Task assignee lookup returns all Users to Admins and Sales Representatives to Sales Managers', async (context) => {
  const users = [
    { _id: new mongoose.Types.ObjectId(), email: 'admin@example.test', role: 'Admin' },
    { _id: new mongoose.Types.ObjectId(), email: 'rep@example.test', role: 'Sales Representative' },
  ];
  context.mock.method(User, 'findById', (id) => ({
    select: async () => ({ _id: id, role: authenticatedRole }),
  }));
  context.mock.method(User, 'find', (filter) => ({
    select(fields) {
      assert.equal(fields, '_id email role');
      assert.deepEqual(filter, authenticatedRole === 'Admin' ? {} : { role: 'Sales Representative' });
      return this;
    },
    sort(order) {
      assert.deepEqual(order, { email: 1 });
      const selected = authenticatedRole === 'Admin'
        ? users
        : users.filter((user) => user.role === 'Sales Representative');
      return Promise.resolve(selected);
    },
  }));

  for (const role of ['Admin', 'Sales Manager']) {
    const result = await invokeRoute(role, lookupRoute('/users/task-assignees'));
    const expectedUsers = role === 'Admin'
      ? users
      : users.filter((user) => user.role === 'Sales Representative');
    assert.equal(result.res.statusCode, 200);
    assert.deepEqual(result.res.body.users, expectedUsers.map((user) => ({
      id: user._id.toString(),
      email: user.email,
      role: user.role,
    })));
  }
});
