const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const User = require('../src/models/User');
const companyRouter = require('../src/routes/companies');

const testSecret = 'company-archived-list-test-secret-material';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function handlersForRoute(path, method) {
  const route = companyRouter.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]);
  assert.ok(route, `${method.toUpperCase()} ${path} route exists`);
  return [
    ...companyRouter.stack.filter((layer) => !layer.route).map((layer) => layer.handle),
    ...route.route.stack.map((layer) => layer.handle),
  ];
}

async function invoke(context, role, { path = '/archived', method = 'get', params = {}, body = {} } = {}) {
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  context.mock.method(User, 'findById', (id) => ({ select: async () => ({ _id: id, role }) }));
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Archived companies test' },
    body, params, query: {}, id: 'archived-company-test', ip: '127.0.0.1',
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  for (const handler of handlersForRoute(path, method)) {
    let nextCalled = false;
    await handler(req, res, (error) => {
      if (error) throw error;
      nextCalled = true;
    });
    if (!nextCalled) break;
  }
  return { res, userId };
}

test('Admin can retrieve previously archived Companies for restore', async (context) => {
  const archived = [{ _id: new mongoose.Types.ObjectId(), companyName: 'Archived Co' }];
  let filter;
  const auditEntries = [];
  context.mock.method(Company, 'find', (value) => {
    filter = value;
    return { sort: async () => archived };
  });
  context.mock.method(AuditLog, 'create', async (entry) => { auditEntries.push(entry); return entry; });

  const { res: response } = await invoke(context, 'Admin');

  assert.equal(response.statusCode, 200);
  assert.deepEqual(filter, { archivedAt: { $exists: true, $ne: null } });
  assert.deepEqual(response.body.companies, archived);
  assert.equal(auditEntries[0].action, 'COMPANY_ARCHIVED_LIST_READ');
  assert.equal(auditEntries[0].outcome, 'SUCCESS');
});

test('non-Admins cannot list archived Companies', async (context) => {
  context.mock.method(Company, 'find', () => assert.fail('Archived Companies must not be queried'));
  let auditEntry;
  context.mock.method(AuditLog, 'create', async (entry) => { auditEntry = entry; return entry; });

  const { res: response } = await invoke(context, 'Sales Manager');

  assert.equal(response.statusCode, 403);
  assert.equal(auditEntry.action, 'COMPANY_ARCHIVED_LIST_READ');
  assert.equal(auditEntry.outcome, 'DENIED');
});

test('Admin can restore an archived Company through the API', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const archivedAt = new Date('2025-01-01T00:00:00Z');
  const company = {
    _id: companyId,
    companyName: 'Restorable Company',
    archivedAt,
    archivedByUserId: new mongoose.Types.ObjectId(),
    toObject() { return { _id: this._id, companyName: this.companyName, archivedAt: this.archivedAt }; },
    async save() { this.saved = true; return this; },
  };
  let filter;
  context.mock.method(Company, 'findOne', async (value) => { filter = value; return company; });
  context.mock.method(AuditLog, 'create', async (entry) => entry);

  const { res } = await invoke(context, 'Admin', {
    path: '/:id/restore', method: 'post', params: { id: companyId.toString() },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(filter._id, companyId.toString());
  assert.ok(filter.archivedAt.$exists);
  assert.equal(company.archivedAt, undefined);
  assert.equal(company.archivedByUserId, undefined);
  assert.equal(company.saved, true);
  assert.equal(res.body.company.archivedAt, undefined);
});

test('Admin approval archives the Company and preserves the embedded decision', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const requestId = new mongoose.Types.ObjectId();
  const pendingRequest = { _id: requestId, status: 'Pending', reason: 'Duplicate account' };
  const company = {
    _id: companyId,
    companyName: 'Requested Archive',
    archiveRequests: { id: (id) => String(id) === String(requestId) ? pendingRequest : null },
    toObject() { return { _id: this._id, companyName: this.companyName, archiveRequests: [pendingRequest] }; },
    async save() { this.saved = true; return this; },
  };
  context.mock.method(Company, 'findById', async () => company);
  context.mock.method(AuditLog, 'create', async (entry) => entry);

  const { res, userId } = await invoke(context, 'Admin', {
    path: '/:id/archive-requests/:requestId', method: 'patch',
    params: { id: companyId.toString(), requestId: requestId.toString() },
    body: { decision: 'Approved' },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(pendingRequest.status, 'Approved');
  assert.equal(String(pendingRequest.decidedByUserId), userId.toString());
  assert.ok(pendingRequest.decidedAt instanceof Date);
  assert.ok(company.archivedAt instanceof Date);
  assert.equal(String(company.archivedByUserId), userId.toString());
  assert.equal(company.saved, true);
});
