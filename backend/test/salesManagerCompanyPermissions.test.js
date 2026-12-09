const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const User = require('../src/models/User');
const companyRouter = require('../src/routes/companies');

const testSecret = 'sales-manager-companies-test-secret-material';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function routeHandlers(path, method) {
  const layer = companyRouter.stack.find((item) => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  return [
    ...companyRouter.stack.filter((item) => !item.route).map((item) => item.handle),
    ...layer.route.stack.map((item) => item.handle),
  ];
}

function mockResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function invoke(stack, { role, params = {}, body = {} }) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Company role test' },
    params,
    body,
    query: {},
    id: 'company-role-test',
    ip: '127.0.0.1',
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = mockResponse();
  for (const handler of stack) {
    let nextCalled = false;
    await handler(req, res, () => { nextCalled = true; });
    if (!nextCalled) break;
  }
  return { req, res, userId };
}

function mockAuthentication(context) {
  context.mock.method(User, 'findById', (id) => ({
    select: async () => ({ _id: id, role: authenticatedRole }),
  }));
}

test('Sales Managers cannot directly archive Companies', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Company, 'findOne', () => assert.fail('Direct archive must be denied before loading the Company'));

  const result = await invoke(routeHandlers('/:id/archive', 'post'), {
    role: 'Sales Manager',
    params: { id: new mongoose.Types.ObjectId().toString() },
  });
  assert.equal(result.res.statusCode, 403);
});

test('Sales Representatives and Marketing Managers cannot archive or restore Companies', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Company, 'findOne', () => assert.fail('Archive must be denied before loading the Company'));
  context.mock.method(Company, 'findById', () => assert.fail('Restore must be denied before loading the Company'));

  const companyId = new mongoose.Types.ObjectId().toString();
  for (const role of ['Sales Representative', 'Marketing Manager']) {
    const archive = await invoke(routeHandlers('/:id/archive', 'post'), {
      role, params: { id: companyId },
    });
    const restore = await invoke(routeHandlers('/:id/restore', 'post'), {
      role, params: { id: companyId },
    });

    assert.equal(archive.res.statusCode, 403);
    assert.equal(restore.res.statusCode, 403);
  }
});

test('Sales Managers can see their archive request decisions, including archived Companies', async (context) => {
  mockAuthentication(context);
  const companyId = new mongoose.Types.ObjectId();
  const requestId = new mongoose.Types.ObjectId();
  const anotherUserId = new mongoose.Types.ObjectId();
  let authenticatedUserId;
  context.mock.method(Company, 'find', (filter) => {
    authenticatedUserId = filter['archiveRequests.requestedByUserId'];
    return {
      select(fields) {
        assert.equal(fields, 'companyName archiveRequests');
        return this;
      },
      lean: async () => [{
        _id: companyId,
        companyName: 'Former Customer',
        archiveRequests: [
          {
            _id: requestId,
            requestedByUserId: authenticatedUserId,
            reason: 'Duplicate account',
            status: 'Approved',
            requestedAt: new Date('2025-01-01T00:00:00Z'),
            decidedAt: new Date('2025-01-02T00:00:00Z'),
          },
          {
            _id: new mongoose.Types.ObjectId(),
            requestedByUserId: anotherUserId,
            reason: 'Another manager request',
            status: 'Pending',
          },
        ],
      }],
    };
  });

  const result = await invoke(routeHandlers('/archive-requests/mine', 'get'), { role: 'Sales Manager' });
  assert.equal(result.res.statusCode, 200);
  assert.equal(authenticatedUserId, result.userId.toString());
  assert.equal(result.res.body.requests.length, 1);
  assert.equal(String(result.res.body.requests[0].companyId), companyId.toString());
  assert.equal(String(result.res.body.requests[0].requestId), requestId.toString());
  assert.equal(result.res.body.requests[0].status, 'Approved');
});

test('non-Managers cannot read the Sales Manager archive request list', async (context) => {
  mockAuthentication(context);
  context.mock.method(Company, 'find', () => assert.fail('Denied role must not query archive requests'));
  const result = await invoke(routeHandlers('/archive-requests/mine', 'get'), { role: 'Admin' });
  assert.equal(result.res.statusCode, 403);
});
