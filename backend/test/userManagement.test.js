const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const Lead = require('../src/models/Lead');
const User = require('../src/models/User');
const authRouter = require('../src/routes/auth');

const secret = 'user-management-tests-secret-material';
const priorSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = secret;
let currentRole;

test.after(() => {
  if (priorSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = priorSecret;
});

function routeHandlers(path, method) {
  const route = authRouter.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]);
  assert.ok(route, `${method.toUpperCase()} ${path} exists`);
  return route.route.stack.map((layer) => layer.handle);
}

async function invoke(context, path, method, { role = 'Admin', params = {}, body = {} } = {}) {
  currentRole = role;
  const actorId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: actorId.toString() }, secret, { algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h' });
  const req = { headers: { authorization: `Bearer ${token}` }, params, body, id: 'user-management-test', ip: '127.0.0.1', get(name) { return this.headers[name.toLowerCase()]; } };
  const res = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
  for (const handler of routeHandlers(path, method)) {
    let nextCalled = false;
    await handler(req, res, (error) => { if (error) throw error; nextCalled = true; });
    if (!nextCalled) break;
  }
  return { req, res, actorId };
}

test('Admin User list returns safe account fields and is Admin-only', async (context) => {
  const userId = new mongoose.Types.ObjectId();
  context.mock.method(User, 'findById', (id) => ({ select: async () => ({ _id: id, role: currentRole }) }));
  context.mock.method(User, 'find', (filter) => {
    assert.deepEqual(filter, {});
    return {
      select(fields) { assert.equal(fields, '_id email role createdAt'); return this; },
      sort(order) { assert.deepEqual(order, { createdAt: -1 }); return this; },
      lean: async () => [{ _id: userId, email: 'staff@example.test', role: 'Marketing Manager', passwordHash: 'must-not-leak' }],
    };
  });
  context.mock.method(AuditLog, 'create', async (entry) => entry);

  const allowed = await invoke(context, '/users', 'get', { role: 'Admin' });
  assert.equal(allowed.res.statusCode, 200);
  assert.deepEqual(allowed.res.body.users, [{ id: userId.toString(), email: 'staff@example.test', role: 'Marketing Manager', createdAt: undefined }]);
  assert.equal(JSON.stringify(allowed.res.body).includes('passwordHash'), false);

  const denied = await invoke(context, '/users', 'get', { role: 'Sales Manager' });
  assert.equal(denied.res.statusCode, 403);
});

test('Admin role changes cannot invalidate existing Company assignments', async (context) => {
  const adminId = new mongoose.Types.ObjectId();
  const repId = new mongoose.Types.ObjectId();
  const target = {
    _id: repId,
    email: 'rep@example.test',
    role: 'Sales Representative',
    async save() { assert.fail('An assigned representative must not be demoted.'); },
  };
  context.mock.method(User, 'findById', (id) => {
    const query = {
      select: async () => ({ _id: adminId, role: currentRole }),
      then(resolve, reject) { return Promise.resolve(String(id) === repId.toString() ? target : null).then(resolve, reject); },
    };
    return query;
  });
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Company, 'countDocuments', async () => 1);
  context.mock.method(Lead, 'countDocuments', async () => 0);

  const result = await invoke(context, '/users/:id', 'patch', {
    role: 'Admin', params: { id: repId.toString() }, body: { role: 'Sales Manager' },
  });
  assert.equal(result.res.statusCode, 409);
  assert.match(result.res.body.error.message, /reassign/i);
});
