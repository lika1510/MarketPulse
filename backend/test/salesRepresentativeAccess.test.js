const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Activity = require('../src/models/Activity');
const Company = require('../src/models/Company');
const Contact = require('../src/models/contacts');
const User = require('../src/models/User');
const activityRouter = require('../src/routes/activities');
const companyRouter = require('../src/routes/companies');
const contactRouter = require('../src/routes/contact');

const testSecret = 'sales-representative-access-test-secret';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;
let authenticatedUserId;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function routeHandlers(router, path, method) {
  const layer = router.stack.find((item) => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  return [
    ...router.stack.filter((item) => !item.route).map((item) => item.handle),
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

async function invoke(handlers, { role = 'Sales Representative', params = {}, query = {} } = {}) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Sales Representative access test' },
    params,
    query,
    body: {},
    id: 'sales-representative-test',
    ip: '127.0.0.1',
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

test('Sales Representatives cannot retrieve a Company assigned to someone else', async (context) => {
  mockAuthentication(context);
  let filter;
  context.mock.method(Company, 'findOne', async (value) => { filter = value; return null; });

  const result = await invoke(routeHandlers(companyRouter, '/:id', 'get'), {
    params: { id: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 404);
  assert.equal(filter.assignedSalesRepresentativeId, result.userId.toString());
  assert.equal(filter.archivedAt, null);
});

test('Sales Representative Company list is filtered to assigned accounts', async (context) => {
  mockAuthentication(context);
  let filter;
  context.mock.method(Company, 'find', (value) => {
    filter = value;
    return { sort: async () => [] };
  });

  const result = await invoke(routeHandlers(companyRouter, '/', 'get'));

  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(filter, {
    archivedAt: null,
    assignedSalesRepresentativeId: result.userId.toString(),
  });
});

test('Sales Representative Contact list is limited to assigned Companies', async (context) => {
  mockAuthentication(context);
  const assignedCompanyId = new mongoose.Types.ObjectId();
  context.mock.method(Company, 'find', (filter) => {
    assert.deepEqual(filter, {
      archivedAt: null,
      assignedSalesRepresentativeId: authenticatedUserId,
    });
    return { select: async (fields) => {
      assert.equal(fields, '_id');
      return [{ _id: assignedCompanyId }];
    } };
  });
  context.mock.method(Contact, 'find', (filter) => {
    assert.deepEqual(filter, { companyId: { $in: [assignedCompanyId] } });
    return { sort: async () => [] };
  });

  const result = await invoke(routeHandlers(contactRouter, '/', 'get'));

  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(result.res.body.contacts, []);
});

test('read-only Company viewers do not receive archive administration history', async (context) => {
  mockAuthentication(context);
  const companyId = new mongoose.Types.ObjectId();
  context.mock.method(Company, 'findOne', async () => ({
    _id: companyId,
    assignedSalesRepresentativeId: authenticatedUserId,
    archiveRequests: [{ reason: 'Private archive review reason' }],
    toObject() {
      return {
        _id: this._id,
        assignedSalesRepresentativeId: this.assignedSalesRepresentativeId,
        archiveRequests: this.archiveRequests,
      };
    },
  }));

  for (const role of ['Sales Representative', 'Marketing Manager']) {
    const result = await invoke(routeHandlers(companyRouter, '/:id', 'get'), {
      role,
      params: { id: companyId.toString() },
    });
    assert.equal(result.res.statusCode, 200);
    assert.equal(result.res.body.company.archiveRequests, undefined);
  }
});

test('Sales Representatives cannot retrieve buying activity for an unassigned Company', async (context) => {
  mockAuthentication(context);
  let filter;
  context.mock.method(Company, 'findOne', (value) => {
    filter = value;
    return { select() { return this; }, lean: async () => null };
  });
  context.mock.method(Activity, 'find', () => assert.fail('Activity query must not run for an inaccessible Company'));

  const result = await invoke(routeHandlers(activityRouter, '/', 'get'), {
    query: { companyId: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 404);
  assert.equal(filter.assignedSalesRepresentativeId, result.userId.toString());
  assert.equal(filter.archivedAt, null);
});

test('Buying activity response omits visitor and session identifiers', async (context) => {
  mockAuthentication(context);
  const companyId = new mongoose.Types.ObjectId();
  const event = {
    _id: new mongoose.Types.ObjectId(),
    companyId,
    eventType: 'PricingView',
    occurredAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  context.mock.method(Company, 'findOne', () => ({
    select() { return this; }, lean: async () => ({ _id: companyId }),
  }));
  context.mock.method(Activity, 'find', (filter) => {
    assert.equal(String(filter.companyId), companyId.toString());
    return {
      select(fields) { assert.equal(fields, 'companyId eventType occurredAt'); return this; },
      sort(order) { assert.deepEqual(order, { occurredAt: -1 }); return this; },
      lean: async () => [event],
    };
  });

  const result = await invoke(routeHandlers(activityRouter, '/', 'get'), {
    query: { companyId: companyId.toString() },
  });

  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(result.res.body.activities, [event]);
  assert.equal('visitorId' in result.res.body.activities[0], false);
  assert.equal('sessionId' in result.res.body.activities[0], false);
});
