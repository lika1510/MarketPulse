
const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const companyRouter = require('../src/routes/companies');
const errorHandler = require('../src/middleware/errorHandler');
const User = require('../src/models/User');
const Company = require('../src/models/Company');
const AuditLog = require('../src/models/AuditLog');

const testSecret = 'marketpulse-route-test-secret-at-least-32-bytes';
const previousSecret = process.env.JWT_SECRET;

process.env.JWT_SECRET = testSecret;

test.after(() => {
  if (previousSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousSecret;
  }
});

function createToken() {
  return jwt.sign(
    { sub: new mongoose.Types.ObjectId().toString() },
    testSecret,
    {
      algorithm: 'HS256',
      issuer: 'marketpulse-api',
      audience: 'marketpulse-client',
      expiresIn: '1h',
    },
  );
}

function mockAuthenticatedUser(context, role) {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    role,
  };

  context.mock.method(User, 'findById', () => ({
    select: async () => user,
  }));

  return user;
}

function mockAuditLog(context) {
  const entries = [];

  context.mock.method(AuditLog, 'create', async (entry) => {
    entries.push(entry);
    return { _id: new mongoose.Types.ObjectId(), ...entry };
  });

  return entries;
}

async function startServer() { return {}; }

async function sendRequest(server, path, options = {}) {
  const routePath = path.replace(/^\/api\/companies/, '') || '/';
  const method = (options.method || 'GET').toLowerCase();
  const route = companyRouter.stack.find((layer) =>
    layer.route?.path === routePath && layer.route.methods[method]);
  if (!route) return { status: 404, json: async () => ({}) };

  const headers = Object.fromEntries(Object.entries({
    Authorization: `Bearer ${createToken()}`,
    ...(options.headers || {}),
  }).map(([name, value]) => [name.toLowerCase(), value]));
  const req = {
    body: options.body ? JSON.parse(options.body) : {},
    headers,
    params: {},
    query: {},
    path: routePath,
    ip: '127.0.0.1',
    id: 'company-route-test',
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = {
    statusCode: 200,
    body: undefined,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; },
  };

  const handlers = [
    ...companyRouter.stack.filter((layer) => !layer.route).map((layer) => layer.handle),
    ...route.route.stack.map((layer) => layer.handle),
  ];
  for (const handler of handlers) {
    let nextCalled = false;
    let nextError;
    await handler(req, res, (error) => {
      nextCalled = true;
      nextError = error;
    });
    if (nextError) {
      errorHandler(nextError, req, res, () => {});
      break;
    }
    if (!nextCalled) break;
  }

  return { status: res.statusCode, json: async () => res.body };
}

async function closeServer() {}

test('Admin can create a company and both audit events are recorded', async (context) => {
  mockAuthenticatedUser(context, 'Admin');
  const entries = mockAuditLog(context);

  context.mock.method(Company.prototype, 'save', async function save() {
    await this.validate();
    return this;
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/companies', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'MarketPulse Customer',
        industry: 'Technology',
        location: { city: 'Mumbai' },
        employeeCount: 40,
      }),
    });

    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.company.companyName, 'MarketPulse Customer');
    assert.equal(body.company.status, 'Prospect');
    assert.equal(body.company.companySize, 'Small');
    assert.equal(entries.length, 2);
    assert.equal(entries[0].outcome, 'ATTEMPTED');
    assert.equal(entries[1].outcome, 'SUCCESS');
    assert.equal(entries[1].action, 'COMPANY_CREATION');
  } finally {
    await closeServer(server);
  }
});

test('Sales Representative cannot create a company', async (context) => {
  mockAuthenticatedUser(context, 'Sales Representative');
  const entries = mockAuditLog(context);

  let saveCalled = false;

  context.mock.method(Company.prototype, 'save', async function save() {
    saveCalled = true;
    return this;
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/companies', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Restricted Company',
        industry: 'Technology',
        employeeCount: 20,
      }),
    });

    assert.equal(response.status, 403);
    assert.equal(saveCalled, false);
    assert.equal(entries[0].outcome, 'ATTEMPTED');
    assert.equal(entries[1].outcome, 'DENIED');
  } finally {
    await closeServer(server);
  }
});

test('Sales Representative sees only assigned companies', async (context) => {
  const user = mockAuthenticatedUser(context, 'Sales Representative');
  mockAuditLog(context);

  const companies = [{ companyName: 'Assigned Company' }];
  let receivedFilter;

  context.mock.method(Company, 'find', (filter) => {
    receivedFilter = filter;
    return {
      sort: async () => companies,
    };
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/companies');
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body.companies, companies);
    assert.equal(
      String(receivedFilter.assignedSalesRepresentativeId),
      String(user._id),
    );
    assert.equal(receivedFilter.archivedAt, null);
  } finally {
    await closeServer(server);
  }
});

test('Admin can list all non-archived companies', async (context) => {
  mockAuthenticatedUser(context, 'Admin');
  mockAuditLog(context);

  let receivedFilter;

  context.mock.method(Company, 'find', (filter) => {
    receivedFilter = filter;
    return {
      sort: async () => [],
    };
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/companies');

    assert.equal(response.status, 200);
    assert.equal(receivedFilter.archivedAt, null);
    assert.equal(
      Object.hasOwn(receivedFilter, 'assignedSalesRepresentativeId'),
      false,
    );
  } finally {
    await closeServer(server);
  }
});

test('Company creation is blocked when the initial audit write fails', async (context) => {
  mockAuthenticatedUser(context, 'Admin');

  context.mock.method(AuditLog, 'create', async () => {
    throw new Error('Audit storage unavailable');
  });

  let saveCalled = false;

  context.mock.method(Company.prototype, 'save', async function save() {
    saveCalled = true;
    return this;
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/companies', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Blocked Company',
        industry: 'Technology',
        employeeCount: 20,
      }),
    });

    assert.equal(response.status, 500);
    assert.equal(saveCalled, false);
  } finally {
    await closeServer(server);
  }
});
