const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Company = require('../src/models/Company');
const Contact = require('../src/models/contacts');
const Lead = require('../src/models/Lead');
const User = require('../src/models/User');
const Campaign = require('../src/models/Campaign');
const dashboardRouter = require('../src/routes/dashboard');

const testSecret = 'dashboard-route-test-secret-material-only';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function routeHandlers() {
  const route = dashboardRouter.stack.find((layer) => layer.route?.path === '/');
  assert.ok(route, 'GET / dashboard route exists');
  return [
    ...dashboardRouter.stack.filter((layer) => !layer.route).map((layer) => layer.handle),
    ...route.route.stack.map((layer) => layer.handle),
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

function mockQuery(data) {
  return {
    select() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => data,
  };
}

function setupDatabaseMocks(context) {
  const companyId = new mongoose.Types.ObjectId();
  const representativeId = new mongoose.Types.ObjectId();
  const companyFilters = [];
  let companyFindCalls = 0;
  const leadPipelines = [];

  context.mock.method(Company, 'find', (filter) => {
    companyFilters.push(filter);
    companyFindCalls += 1;
    return mockQuery(companyFindCalls === 1 ? [{ _id: companyId }] : [
      { _id: companyId, companyName: 'Intent Co', intentScore: 82 },
    ]);
  });
  context.mock.method(Company, 'countDocuments', async () => 1);
  context.mock.method(Company, 'aggregate', async () => [{ _id: 'Manufacturing', count: 1 }]);
  context.mock.method(Contact, 'countDocuments', async () => 2);
  context.mock.method(Campaign, 'countDocuments', async (filter) => {
    assert.deepEqual(filter, { status: 'Active', archivedAt: null });
    return 4;
  });
  context.mock.method(Lead, 'countDocuments', async (filter) => filter.status === 'Converted' ? 1 : 3);
  context.mock.method(Lead, 'aggregate', async (pipeline) => {
    leadPipelines.push(pipeline);
    if (pipeline[1]?.$group?._id === null) return [{ total: 125000 }];
    if (pipeline[1]?.$group?._id === '$status') return [{ _id: 'New', count: 2 }, { _id: 'Converted', count: 1 }];
    if (pipeline[1]?.$group?._id?.$dateToString) return [{ _id: '2026-11', count: 3 }];
    return [{ _id: representativeId, leads: 3, convertedLeads: 1, revenuePipeline: 125000 }];
  });
  context.mock.method(User, 'find', (filter) => mockQuery([
    { _id: representativeId, email: 'rep@example.com' },
  ]));

  return { companyId, representativeId, companyFilters, leadPipelines };
}

async function invoke(context, role, userId) {
  authenticatedRole = role;
  const token = jwt.sign({ sub: String(userId) }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  context.mock.method(User, 'findById', (id) => ({
    select: async () => ({ _id: id, role: authenticatedRole }),
  }));

  const req = {
    headers: { authorization: `Bearer ${token}` },
    query: {},
    params: {},
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = responseMock();
  for (const handler of routeHandlers()) {
    let nextCalled = false;
    await handler(req, res, (error) => {
      if (error) throw error;
      nextCalled = true;
    });
    if (!nextCalled) break;
  }
  return { req, res };
}

test('Sales Representative dashboard is scoped to assigned Companies and Leads', async (context) => {
  const { companyId, representativeId, companyFilters, leadPipelines } = setupDatabaseMocks(context);
  const { res } = await invoke(context, 'Sales Representative', representativeId);

  assert.equal(res.statusCode, 200);
  assert.equal(companyFilters[0].assignedSalesRepresentativeId.toString(), representativeId.toString());
  assert.equal(companyFilters[1].assignedSalesRepresentativeId.toString(), representativeId.toString());
  assert.deepEqual(leadPipelines[0][0].$match.assignedSalesRepresentativeId, representativeId);
  assert.equal(res.body.summary.totalContacts, 2);
  assert.equal(res.body.summary.revenuePipeline, 125000);
  assert.equal(res.body.summary.activeCampaigns, 4);
  assert.equal(res.body.charts.campaignPerformance, undefined);
  assert.equal(res.body.charts.highIntentCompanies[0].companyId, companyId.toString());
  assert.equal(res.body.charts.salesRepresentativePerformance[0].salesRepresentative, 'rep@example.com');
});

for (const role of ['Admin', 'Sales Manager', 'Marketing Manager']) {
  test(`${role} dashboard returns real aggregate datasets without Sales Representative filters`, async (context) => {
    const { companyFilters, leadPipelines, representativeId } = setupDatabaseMocks(context);
    const { res } = await invoke(context, role, new mongoose.Types.ObjectId());

    assert.equal(res.statusCode, 200);
    assert.deepEqual(companyFilters[0], { archivedAt: null });
    assert.deepEqual(companyFilters[1], { archivedAt: null, intentScore: { $gte: 70 } });
    assert.deepEqual(leadPipelines[0][0].$match, { status: { $in: ['New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation'] } });
    assert.equal(res.body.summary.conversionRate, 33.3);
    assert.equal(res.body.charts.salesRepresentativePerformance[0].salesRepresentativeId, representativeId.toString());
  });
}
