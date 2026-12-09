const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Campaign = require('../src/models/Campaign');
const CampaignAccount = require('../src/models/CampaignAccount');
const Company = require('../src/models/Company');
const User = require('../src/models/User');
const campaignRouter = require('../src/routes/campaigns');

const testSecret = 'campaigns-test-secret-material-32bytes';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function routeHandlers(path, method) {
  const layer = campaignRouter.stack.find((item) => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  return [...campaignRouter.stack.filter((item) => !item.route).map((item) => item.handle), ...layer.route.stack.map((item) => item.handle)];
}

function responseMock() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

async function invoke(handlers, { role, body = {}, params = {}, query = {} }) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, { algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h' });
  const req = { headers: { authorization: `Bearer ${token}` }, body, params, query, get(name) { return this.headers[name.toLowerCase()]; } };
  const res = responseMock();
  for (const handler of handlers) {
    let called = false;
    await handler(req, res, (error) => { if (error) throw error; called = true; });
    if (!called) break;
  }
  return { req, res, userId };
}

function mockAuth(context) {
  context.mock.method(User, 'findById', (id) => ({ select: async () => ({ _id: id, role: authenticatedRole }) }));
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(mongoose.connection, 'transaction', async (callback) => callback(undefined));
}

test('Campaign schema preserves target criteria, statuses, creator, archival, and unique account association', () => {
  assert.deepEqual(Campaign.schema.path('status').enumValues, ['Draft', 'Active', 'Completed']);
  assert.deepEqual(Campaign.schema.path('targetCompanySizes').embeddedSchemaType.enumValues, ['Small', 'Medium', 'Large']);
  const pairIndex = CampaignAccount.schema.indexes().find(([keys, options]) => keys.campaignId === 1 && keys.companyId === 1 && options.unique);
  assert.ok(pairIndex, 'campaignId + companyId has the approved unique compound index');
  for (const field of ['campaignName', 'targetIndustry', 'targetLocation', 'minimumIntentScore', 'createdByUserId', 'archivedAt']) {
    assert.ok(Campaign.schema.path(field), `${field} is present`);
  }
});

test('Admin and Marketing Manager can create campaigns; other roles cannot', async (context) => {
  mockAuth(context);
  context.mock.method(Campaign, 'create', async (data) => ({ _id: new mongoose.Types.ObjectId(), ...data }));
  const body = { campaignName: 'Spring outreach', targetIndustry: 'Jewellery', targetLocation: 'Mumbai', minimumIntentScore: 40, targetCompanySizes: ['Small', 'Medium'], status: 'Draft' };
  for (const role of ['Admin', 'Marketing Manager']) {
    const result = await invoke(routeHandlers('/', 'post'), { role, body });
    assert.equal(result.res.statusCode, 201);
    assert.equal(String(result.res.body.campaign.createdByUserId), result.userId.toString());
  }
  for (const role of ['Sales Manager', 'Sales Representative']) {
    const result = await invoke(routeHandlers('/', 'post'), { role, body });
    assert.equal(result.res.statusCode, 403);
  }
});

test('campaign audience accepts only active Companies that match target criteria', async (context) => {
  const campaignId = new mongoose.Types.ObjectId();
  const companyId = new mongoose.Types.ObjectId();
  mockAuth(context);
  context.mock.method(Campaign, 'findOne', async () => ({
    _id: campaignId,
    targetIndustry: 'Jewellery',
    targetLocation: 'Mumbai',
    minimumIntentScore: 40,
    targetCompanySizes: ['Small'],
  }));
  context.mock.method(Company, 'find', async () => [{
    _id: companyId,
    industry: 'Jewellery',
    location: { city: 'Mumbai' },
    intentScore: 55,
    companySize: 'Small',
  }]);
  context.mock.method(CampaignAccount, 'deleteMany', async () => ({ deletedCount: 0 }));
  context.mock.method(CampaignAccount, 'insertMany', async (items) => items);
  context.mock.method(CampaignAccount, 'find', () => ({
    populate() { return this; },
    lean: async () => [{ campaignId, companyId }],
  }));

  const result = await invoke(routeHandlers('/:id/audience', 'post'), {
    role: 'Marketing Manager',
    params: { id: campaignId.toString() },
    body: { companyIds: [companyId.toString()] },
  });

  assert.equal(result.res.statusCode, 200);
  assert.equal(result.res.body.accounts.length, 1);
});

test('archiving a Campaign keeps its CampaignAccount associations', async (context) => {
  const campaignId = new mongoose.Types.ObjectId();
  mockAuth(context);
  context.mock.method(Campaign, 'findOneAndUpdate', async (filter, update) => {
    assert.deepEqual(filter, { _id: campaignId.toString(), archivedAt: null });
    assert.ok(update.$set.archivedAt instanceof Date);
    return { _id: campaignId, archivedAt: update.$set.archivedAt };
  });
  context.mock.method(CampaignAccount, 'deleteMany', () => assert.fail('Archiving must preserve audience history.'));

  const result = await invoke(routeHandlers('/:id/archive', 'post'), {
    role: 'Admin',
    params: { id: campaignId.toString() },
  });
  assert.equal(result.res.statusCode, 200);
});
