const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Notification = require('../src/models/Notification');
const User = require('../src/models/User');
const notificationRouter = require('../src/routes/notifications');

const testSecret = 'notification-routes-test-secret-material';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;
let authenticatedUserId;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function routeHandlers(path, method) {
  const layer = notificationRouter.stack.find((item) => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  return [
    ...notificationRouter.stack.filter((item) => !item.route).map((item) => item.handle),
    ...layer.route.stack.map((item) => item.handle),
  ];
}

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function invoke(handlers, { role = 'Sales Representative', params = {} } = {}) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}` },
    params,
    query: {},
    body: {},
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = responseMock();
  for (const handler of handlers) {
    let nextCalled = false;
    await handler(req, res, () => { nextCalled = true; });
    if (!nextCalled) break;
  }
  return { req, res, userId };
}

function mockAuthentication(context) {
  context.mock.method(User, 'findById', (id) => {
    authenticatedUserId = String(id);
    return { select: async () => ({ _id: id, role: authenticatedRole }) };
  });
}

test('notification listing is limited to the authenticated User', async (context) => {
  mockAuthentication(context);
  let filter;
  context.mock.method(Notification, 'find', (value) => {
    filter = value;
    return { sort: async () => [] };
  });

  const result = await invoke(routeHandlers('/', 'get'));

  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(filter, { userId: result.userId.toString() });
  assert.deepEqual(result.res.body.notifications, []);
});

test('a User cannot mark another User notification as read', async (context) => {
  mockAuthentication(context);
  context.mock.method(Notification, 'findOne', async (filter) => {
    assert.equal(filter.userId, authenticatedUserId);
    return null;
  });
  const result = await invoke(routeHandlers('/:id/read', 'patch'), {
    params: { id: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 404);
});

test('a User can mark their own unread notification as read', async (context) => {
  mockAuthentication(context);
  let saved = false;
  context.mock.method(Notification, 'findOne', async (filter) => ({
    _id: filter._id,
    userId: filter.userId,
    type: 'TASK_DUE',
    readAt: null,
    async save() { saved = true; },
  }));

  const result = await invoke(routeHandlers('/:id/read', 'patch'), {
    params: { id: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 200);
  assert.equal(saved, true);
  assert.equal(result.res.body.notification.type, 'TASK_DUE');
  assert.ok(result.res.body.notification.readAt instanceof Date);
});
