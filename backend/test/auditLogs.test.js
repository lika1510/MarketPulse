const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const auditRouter = require('../src/routes/auditLogs');

const testSecret = 'audit-history-route-test-secret-material';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function routeHandlers(path, method) {
  const layer = auditRouter.stack.find((item) => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  return [
    ...auditRouter.stack.filter((item) => !item.route).map((item) => item.handle),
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

async function invoke(handlers, { role = 'Admin', query = {} } = {}) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Audit history test' },
    query,
    params: {},
    body: {},
    id: 'audit-history-test',
    ip: '127.0.0.1',
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = responseMock();
  for (const handler of handlers) {
    let nextCalled = false;
    await handler(req, res, (error) => {
      if (error) throw error;
      nextCalled = true;
    });
    if (!nextCalled) break;
  }
  return { req, res, userId };
}

function mockAuthentication(context) {
  context.mock.method(User, 'findById', (id) => ({
    select: async () => ({ _id: id, role: authenticatedRole }),
  }));
}

test('Admin can search and filter durable audit history; reading is itself audited', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  let filter;
  context.mock.method(AuditLog, 'find', (value) => {
    filter = value;
    return {
      populate(path, fields) { assert.equal(path, 'actorUserId'); assert.equal(fields, 'email'); return this; },
      sort(valueSort) { assert.deepEqual(valueSort, { occurredAt: -1 }); return this; },
      skip(value) { assert.equal(value, 25); return this; },
      limit(value) { assert.equal(value, 25); return this; },
      lean: async () => [{
        _id: new mongoose.Types.ObjectId(),
        actorUserId: { _id: new mongoose.Types.ObjectId(), email: 'admin@example.com' },
        actorRole: 'Admin',
        action: 'COMPANY_UPDATE',
        resourceType: 'Company',
        resourceId: new mongoose.Types.ObjectId().toString(),
        outcome: 'SUCCESS',
        before: { status: 'Prospect' },
        after: { status: 'Customer' },
        occurredAt: new Date('2026-01-01T00:00:00Z'),
      }],
    };
  });
  context.mock.method(AuditLog, 'countDocuments', async () => 51);
  context.mock.method(User, 'find', (query) => {
    assert.equal(query.email.source, 'admin');
    return { select() { return this; }, lean: async () => [{ _id: new mongoose.Types.ObjectId() }] };
  });

  const result = await invoke(routeHandlers('/', 'get'), {
    query: {
      page: '2', limit: '25', q: 'admin', actorRole: 'Admin', outcome: 'SUCCESS',
      action: 'COMPANY', resourceType: 'Company', from: '2026-01-01', to: '2026-01-31',
    },
  });

  assert.equal(result.res.statusCode, 200);
  assert.equal(filter.actorRole, 'Admin');
  assert.equal(filter.outcome, 'SUCCESS');
  assert.ok(filter.$or);
  assert.ok(filter.occurredAt.$gte instanceof Date);
  assert.equal(result.res.body.pagination.total, 51);
  assert.equal(result.res.body.pagination.totalPages, 3);
  assert.equal(result.res.body.records[0].actorUserId.email, 'admin@example.com');
  assert.equal(result.res.body.records[0].before.status, 'Prospect');
});

test('non-Admins cannot read audit history and denied attempts are logged', async (context) => {
  mockAuthentication(context);
  let entry;
  context.mock.method(AuditLog, 'create', async (value) => { entry = value; return value; });
  context.mock.method(AuditLog, 'find', () => assert.fail('Only Admins may query audit history'));

  const result = await invoke(routeHandlers('/', 'get'), { role: 'Sales Manager' });

  assert.equal(result.res.statusCode, 403);
  assert.equal(entry.action, 'AUDIT_HISTORY_READ');
  assert.equal(entry.outcome, 'DENIED');
  assert.equal(entry.actorRole, 'Sales Manager');
});

test('audit history route exposes no mutation or deletion endpoints', () => {
  const routeMethods = auditRouter.stack.filter((item) => item.route).flatMap((item) => Object.keys(item.route.methods));
  assert.deepEqual(routeMethods, ['get']);
});
