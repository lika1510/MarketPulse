const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Activity = require('../src/models/Activity');
const Company = require('../src/models/Company');
const User = require('../src/models/User');
const activityRouter = require('../src/routes/activities');

const testSecret = 'activity-scoring-test-secret-material-32bytes';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function responseMock() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function postHandlers() {
  const route = activityRouter.stack.find((layer) => layer.route?.path === '/' && layer.route.methods.post);
  assert.ok(route, 'POST / activity route exists');
  return [
    ...activityRouter.stack.filter((layer) => !layer.route).map((layer) => layer.handle),
    ...route.route.stack.map((layer) => layer.handle),
  ];
}

async function requestActivity({ role = 'Sales Manager', userId, companyId, eventId, eventType = 'HomepageView' }) {
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Activity scoring test' },
    body: { eventId, companyId: companyId.toString(), visitorId: 'visitor-1', sessionId: 'session-1', eventType },
    query: {}, params: {}, id: 'activity-scoring-test', ip: '127.0.0.1',
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = responseMock();
  let nextError;
  for (const handler of postHandlers()) {
    let nextCalled = false;
    await handler(req, res, (error) => {
      if (error) nextError = error;
      nextCalled = true;
    });
    if (!nextCalled || nextError) break;
  }
  return { req, res, nextError };
}

function setup(context, { role = 'Sales Manager', userId = new mongoose.Types.ObjectId(), companyId = new mongoose.Types.ObjectId(), companyAssignedTo = userId, initialScore = 0, transactionSupported = false } = {}) {
  const records = new Map();
  const company = { _id: companyId, intentScore: initialScore, assignedSalesRepresentativeId: companyAssignedTo };
  let rejectScoreUpdates = 0;
  let companyFilterSeen;
  const transactionSession = { id: 'activity-test-session' };
  const companyUpdateOptions = [];
  const activityCreateOptions = [];
  let transactionCalls = 0;

  context.mock.method(User, 'findById', (id) => ({ select: async () => ({ _id: id, role }) }));
  context.mock.method(mongoose.connection, 'transaction', async (callback) => {
    transactionCalls += 1;
    if (transactionSupported) return callback(transactionSession);
    const error = new Error('Transactions are not supported by a standalone server.');
    error.code = 20;
    throw error;
  });
  context.mock.method(Company, 'findOne', async (filter) => {
    companyFilterSeen = filter;
    const matchesId = String(filter._id) === String(companyId);
    const matchesAssignment = !filter.assignedSalesRepresentativeId || String(filter.assignedSalesRepresentativeId) === String(company.assignedSalesRepresentativeId);
    return matchesId && matchesAssignment ? company : null;
  });
  context.mock.method(Activity, 'create', async ([data], options) => {
    activityCreateOptions.push(options);
    if (records.has(data.eventId)) {
      const error = new Error('duplicate eventId');
      error.code = 11000;
      throw error;
    }
    const saved = { ...data, _id: new mongoose.Types.ObjectId() };
    records.set(data.eventId, saved);
    return [saved];
  });
  context.mock.method(Activity, 'aggregate', (pipeline) => {
    const matchedCompanyId = String(pipeline[0].$match.companyId);
    const points = { HomepageView: 5, ProductView: 10, PricingView: 20, BrochureDownload: 15, ContactFormSubmission: 30, RepeatedVisit: 10 };
    const total = [...records.values()]
      .filter((record) => String(record.companyId) === matchedCompanyId)
      .reduce((sum, record) => sum + (points[record.eventType] || 0), 0);
    return Promise.resolve(total ? [{ _id: null, total }] : []);
  });
  context.mock.method(Company, 'findOneAndUpdate', async (filter, pipeline, options) => {
    assert.equal(String(filter._id), String(companyId));
    companyUpdateOptions.push(options);
    if (rejectScoreUpdates > 0) {
      rejectScoreUpdates -= 1;
      throw new Error('temporary score update failure');
    }
    const expression = pipeline[0].$set.intentScore;
    if (expression.$max) {
      company.intentScore = Math.max(company.intentScore || 0, expression.$max[1]);
    } else {
      const points = expression.$min[1].$add[1];
      company.intentScore = Math.min(100, (company.intentScore || 0) + points);
    }
    return company;
  });

  return {
    records,
    company,
    userId,
    companyId,
    transactionSession,
    companyUpdateOptions,
    activityCreateOptions,
    get transactionCalls() { return transactionCalls; },
    get companyFilterSeen() { return companyFilterSeen; },
    failNextScoreUpdates(count = 1) { rejectScoreUpdates = count; },
  };
}

test('approved activity contributions remain unchanged and RepeatedVisit stays in the source schema', () => {
  assert.deepEqual(activityRouter.intentPoints, {
    HomepageView: 5,
    ProductView: 10,
    PricingView: 20,
    BrochureDownload: 15,
    ContactFormSubmission: 30,
  });
  assert.doesNotThrow(() => new Activity({
    eventId: 'historical-repeated-event',
    companyId: new mongoose.Types.ObjectId(),
    visitorId: 'visitor-1',
    sessionId: 'session-1',
    eventType: 'RepeatedVisit',
  }));
});

test('replaying the same eventId does not award its points twice', async (context) => {
  const state = setup(context);
  const first = await requestActivity({ ...state, eventId: 'unique-event' });
  const replay = await requestActivity({ ...state, eventId: 'unique-event' });

  assert.equal(first.res.statusCode, 201);
  assert.equal(first.res.body.intentScore, 5);
  assert.equal(replay.res.statusCode, 200);
  assert.equal(replay.res.body.duplicate, true);
  assert.equal(replay.res.body.intentScore, 5);
  assert.equal(state.records.size, 1);
});

test('transactional activity creation uses Mongoose update-pipeline options and updates Company intent', async (context) => {
  const state = setup(context, { transactionSupported: true });
  const result = await requestActivity({ ...state, eventId: 'transactional-event', eventType: 'ProductView' });

  assert.equal(result.res.statusCode, 201);
  assert.equal(result.res.body.intentScore, 10);
  assert.equal(state.company.intentScore, 10);
  assert.equal(state.records.size, 1);
  assert.equal(state.transactionCalls, 1);
  assert.equal(state.activityCreateOptions[0].session, state.transactionSession);
  assert.equal(state.companyUpdateOptions[0].session, state.transactionSession);
  assert.equal(state.companyUpdateOptions[0].updatePipeline, true);
});

test('nontransactional score reconciliation enables Mongoose update pipelines', async (context) => {
  const state = setup(context);
  const result = await requestActivity({ ...state, eventId: 'reconciliation-event', eventType: 'PricingView' });

  assert.equal(result.res.statusCode, 201);
  assert.equal(result.res.body.intentScore, 20);
  assert.equal(state.companyUpdateOptions[0].updatePipeline, true);
});

test('different client event IDs cannot submit RepeatedVisit to inflate scores', async (context) => {
  const state = setup(context);
  const first = await requestActivity({ ...state, eventId: 'repeat-attempt-one', eventType: 'RepeatedVisit' });
  const second = await requestActivity({ ...state, eventId: 'repeat-attempt-two', eventType: 'RepeatedVisit' });

  assert.equal(first.res.statusCode, 400);
  assert.equal(second.res.statusCode, 400);
  assert.equal(state.records.size, 0);
  assert.equal(state.company.intentScore, 0);
});

test('Sales Representatives cannot submit activity for another representative’s Company', async (context) => {
  const repId = new mongoose.Types.ObjectId();
  const state = setup(context, {
    role: 'Sales Representative',
    userId: repId,
    companyAssignedTo: new mongoose.Types.ObjectId(),
  });
  // The Company query mock rejects the record because it is not assigned to this user.
  const result = await requestActivity({ ...state, eventId: 'unauthorized-event' });

  assert.equal(result.res.statusCode, 404);
  assert.equal(state.companyFilterSeen.assignedSalesRepresentativeId, repId.toString());
  assert.equal(state.records.size, 0);
  assert.equal(state.company.intentScore, 0);
});

test('score is capped at 100', async (context) => {
  const state = setup(context, { initialScore: 95 });
  for (let index = 0; index < 9; index += 1) {
    state.records.set(`prior-product-${index}`, {
      eventId: `prior-product-${index}`,
      companyId: state.companyId,
      eventType: 'ProductView',
    });
  }
  state.records.set('prior-homepage', {
    eventId: 'prior-homepage', companyId: state.companyId, eventType: 'HomepageView',
  });

  const result = await requestActivity({ ...state, eventId: 'cap-pricing', eventType: 'PricingView' });

  assert.equal(result.res.statusCode, 201);
  assert.equal(result.res.body.intentScore, 100);
  assert.equal(state.company.intentScore, 100);
});

test('a failed score update is recovered on an event replay without double scoring', async (context) => {
  const state = setup(context);
  state.failNextScoreUpdates(2);
  const first = await requestActivity({ ...state, eventId: 'recoverable-event' });
  assert.ok(first.nextError, 'first request reports the failed score update');
  assert.equal(state.records.size, 1, 'activity persisted before the fallback score write failed');
  assert.equal(state.company.intentScore, 0);

  const retry = await requestActivity({ ...state, eventId: 'recoverable-event' });

  assert.equal(retry.res.statusCode, 200);
  assert.equal(retry.res.body.duplicate, true);
  assert.equal(retry.res.body.intentScore, 5);
  assert.equal(state.records.size, 1);
});
