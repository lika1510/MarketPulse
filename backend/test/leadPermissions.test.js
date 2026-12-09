const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const Contact = require('../src/models/contacts');
const Lead = require('../src/models/Lead');
const User = require('../src/models/User');
const Notification = require('../src/models/Notification');
const leadRouter = require('../src/routes/Leads');

const testSecret = 'lead-permissions-test-secret-material';
const previousJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
});

function routeHandlers(path, method) {
  const layer = leadRouter.stack.find((item) =>
    item.route?.path === path && item.route.methods[method],
  );
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  const routerMiddleware = leadRouter.stack
    .filter((item) => !item.route)
    .map((item) => item.handle);
  return [...routerMiddleware, ...layer.route.stack.map((item) => item.handle)];
}

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function invoke(handlers, { role, body = {}, params = {} }) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256',
    issuer: 'marketpulse-api',
    audience: 'marketpulse-client',
    expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Test' },
    body,
    params,
    id: 'test-request',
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
  context.mock.method(User, 'findById', (userId) => ({
    select: async () => ({ _id: userId, role: authenticatedRole }),
  }));
  context.mock.method(Notification, 'create', async ({ userId, type }) => ({
    _id: new mongoose.Types.ObjectId(),
    userId: new mongoose.Types.ObjectId(String(userId)),
    type,
    readAt: null,
    createdAt: new Date(),
  }));
}

test('Sales Representatives only list Leads assigned to their authenticated User', async (context) => {
  mockAuthentication(context);
  let capturedFilter;
  context.mock.method(Lead, 'find', (filter) => {
    capturedFilter = filter;
    return {
      populate() { return this; },
      sort: async () => [],
    };
  });

  const { res, userId } = await invoke(routeHandlers('/', 'get'), { role: 'Sales Representative' });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(capturedFilter, { assignedSalesRepresentativeId: userId.toString() });
});

test('Sales Representatives cannot retrieve a Lead assigned to another User', async (context) => {
  mockAuthentication(context);
  let capturedFilter;
  context.mock.method(Lead, 'findOne', (filter) => {
    capturedFilter = filter;
    return {
      populate() { return this; },
      then(resolve, reject) { return Promise.resolve(null).then(resolve, reject); },
    };
  });

  const result = await invoke(routeHandlers('/:id', 'get'), {
    role: 'Sales Representative',
    params: { id: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 404);
  assert.equal(capturedFilter._id, result.req.params.id);
  assert.equal(capturedFilter.assignedSalesRepresentativeId, result.userId.toString());
});

test('Marketing Managers can view all Leads but cannot update them', async (context) => {
  mockAuthentication(context);
  context.mock.method(Lead, 'find', (filter) => {
    assert.deepEqual(filter, {});
    return { populate() { return this; }, sort: async () => [] };
  });
  context.mock.method(AuditLog, 'create', async (entry) => entry);

  const listResult = await invoke(routeHandlers('/', 'get'), { role: 'Marketing Manager' });
  assert.equal(listResult.res.statusCode, 200);

  const updateResult = await invoke(routeHandlers('/:id', 'patch'), {
    role: 'Marketing Manager',
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { status: 'Qualified' },
  });
  assert.equal(updateResult.res.statusCode, 403);
  assert.equal(updateResult.res.body.message, 'Access denied.');
});

test('Sales Representatives cannot change their Lead assignment', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Lead, 'findOne', () => {
    assert.fail('Assignment changes must be rejected before querying the Lead');
  });

  const result = await invoke(routeHandlers('/:id', 'patch'), {
    role: 'Sales Representative',
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { assignedSalesRepresentativeId: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 403);
  assert.equal(result.res.body.message, 'You cannot reassign a lead.');
});

test('Sales Representatives cannot move assigned Leads to another Company or Contact', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Lead, 'findOne', () => {
    assert.fail('Reference changes must be rejected before loading the Lead');
  });

  const result = await invoke(routeHandlers('/:id', 'patch'), {
    role: 'Sales Representative',
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { companyId: new mongoose.Types.ObjectId().toString() },
  });

  assert.equal(result.res.statusCode, 403);
  assert.equal(result.res.body.message, 'You cannot change a Lead company or contact.');
});

test('Sales Representatives can update an assigned Lead without changing its owner', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  let capturedFilter;
  const document = {
    _id: new mongoose.Types.ObjectId(),
    companyId: new mongoose.Types.ObjectId(),
    contactId: new mongoose.Types.ObjectId(),
    assignedSalesRepresentativeId: new mongoose.Types.ObjectId(),
    estimatedValue: 100,
    status: 'New',
    toObject() { return { ...this }; },
    set(field, value) { this[field] = value; },
    async save() {},
  };
  context.mock.method(Lead, 'findOne', (filter) => {
    capturedFilter = filter;
    document.assignedSalesRepresentativeId = new mongoose.Types.ObjectId(
      filter.assignedSalesRepresentativeId,
    );
    return document;
  });

  const result = await invoke(routeHandlers('/:id', 'patch'), {
    role: 'Sales Representative',
    params: { id: document._id.toString() },
    body: { status: 'Contacted' },
  });

  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(capturedFilter, {
    _id: document._id.toString(),
    assignedSalesRepresentativeId: result.userId.toString(),
  });
  assert.equal(result.res.body.lead.status, 'Contacted');
  assert.equal(String(result.res.body.lead.assignedSalesRepresentativeId), String(document.assignedSalesRepresentativeId));
});

test('Admin and Sales Manager can create a Lead with matching Company and Contact references', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const contactId = new mongoose.Types.ObjectId();
  const representativeId = new mongoose.Types.ObjectId();
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Company, 'findOne', async (filter) => {
    assert.equal(String(filter._id), companyId.toString());
    assert.equal(filter.archivedAt, null);
    return { _id: companyId };
  });
  context.mock.method(Contact, 'findById', async (id) => {
    assert.equal(String(id), contactId.toString());
    return { _id: contactId, companyId };
  });
  context.mock.method(User, 'findOne', async (filter) => {
    assert.deepEqual(filter, { _id: representativeId.toString(), role: 'Sales Representative' });
    return { _id: representativeId, role: 'Sales Representative' };
  });
  context.mock.method(Lead.prototype, 'save', async () => {});

  for (const role of ['Admin', 'Sales Manager']) {
    const result = await invoke(routeHandlers('/', 'post'), {
      role,
      body: {
        companyId: companyId.toString(),
        contactId: contactId.toString(),
        assignedSalesRepresentativeId: representativeId.toString(),
        estimatedValue: 2400,
        status: 'New',
      },
    });

    assert.equal(result.res.statusCode, 201);
    assert.equal(String(result.res.body.lead.companyId), companyId.toString());
    assert.equal(String(result.res.body.lead.contactId), contactId.toString());
    assert.equal(String(result.res.body.lead.assignedSalesRepresentativeId), representativeId.toString());
  }
});

test('Admin and Sales Manager can update Leads and reassign them to a valid Sales Representative', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const contactId = new mongoose.Types.ObjectId();
  const representativeId = new mongoose.Types.ObjectId();
  const document = {
    _id: new mongoose.Types.ObjectId(),
    companyId,
    contactId,
    assignedSalesRepresentativeId: new mongoose.Types.ObjectId(),
    estimatedValue: 100,
    status: 'New',
    toObject() { return { ...this }; },
    set(field, value) { this[field] = value; },
    async save() {},
  };

  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Lead, 'findOne', async (filter) => {
    assert.equal(String(filter._id), document._id.toString());
    assert.equal(filter.assignedSalesRepresentativeId, undefined);
    return document;
  });
  context.mock.method(Company, 'findOne', async (filter) => {
    assert.equal(String(filter._id), companyId.toString());
    assert.equal(filter.archivedAt, null);
    return { _id: companyId };
  });
  context.mock.method(Contact, 'findById', async (id) => {
    assert.equal(String(id), contactId.toString());
    return { _id: contactId, companyId };
  });
  context.mock.method(User, 'findOne', async (filter) => {
    assert.deepEqual(filter, {
      _id: representativeId.toString(),
      role: 'Sales Representative',
    });
    return { _id: representativeId, role: 'Sales Representative' };
  });

  for (const role of ['Admin', 'Sales Manager']) {
    const result = await invoke(routeHandlers('/:id', 'patch'), {
      role,
      params: { id: document._id.toString() },
      body: {
        assignedSalesRepresentativeId: representativeId.toString(),
        status: 'Proposal',
      },
    });

    assert.equal(result.res.statusCode, 200);
    assert.equal(String(result.res.body.lead.assignedSalesRepresentativeId), representativeId.toString());
    assert.equal(result.res.body.lead.status, 'Proposal');
  }
});

test('all seven approved Lead statuses are accepted by the update API', async (context) => {
  const statuses = [
    'New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation', 'Converted', 'Lost',
  ];
  const document = {
    _id: new mongoose.Types.ObjectId(),
    companyId: new mongoose.Types.ObjectId(),
    contactId: new mongoose.Types.ObjectId(),
    assignedSalesRepresentativeId: new mongoose.Types.ObjectId(),
    estimatedValue: 100,
    status: 'New',
    toObject() { return { ...this }; },
    set(field, value) { this[field] = value; },
    async save() {},
  };

  assert.deepEqual(Lead.schema.path('status').enumValues, statuses);
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Lead, 'findOne', async () => document);

  for (const status of statuses) {
    const result = await invoke(routeHandlers('/:id', 'patch'), {
      role: 'Sales Manager',
      params: { id: document._id.toString() },
      body: { status },
    });
    assert.equal(result.res.statusCode, 200, `${status} should be accepted`);
    assert.equal(result.res.body.lead.status, status);
  }
});

test('Sales Representatives and Marketing Managers cannot create Leads', async (context) => {
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);

  for (const role of ['Sales Representative', 'Marketing Manager']) {
    const result = await invoke(routeHandlers('/', 'post'), { role, body: {} });
    assert.equal(result.res.statusCode, 403);
    assert.equal(result.res.body.message, 'Access denied.');
  }
});

test('Lead creation rejects a Contact from a different Company', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const otherCompanyId = new mongoose.Types.ObjectId();
  mockAuthentication(context);
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Company, 'findOne', async () => ({ _id: companyId }));
  context.mock.method(Contact, 'findById', async () => ({
    _id: new mongoose.Types.ObjectId(),
    companyId: otherCompanyId,
  }));
  context.mock.method(User, 'findOne', async () => {
    assert.fail('A mismatched Contact must be rejected before checking assignment');
  });
  context.mock.method(Lead.prototype, 'save', async () => {
    assert.fail('A Lead with a mismatched Contact must not be saved');
  });

  const result = await invoke(routeHandlers('/', 'post'), {
    role: 'Sales Manager',
    body: {
      companyId: companyId.toString(),
      contactId: new mongoose.Types.ObjectId().toString(),
      assignedSalesRepresentativeId: new mongoose.Types.ObjectId().toString(),
      estimatedValue: 120,
      status: 'New',
    },
  });

  assert.equal(result.res.statusCode, 400);
  assert.equal(result.res.body.message, 'The contact must belong to the selected company.');
});
