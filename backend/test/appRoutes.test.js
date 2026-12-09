const assert = require('node:assert/strict');
const test = require('node:test');

const app = require('../src/app');
const campaignRouter = require('../src/routes/campaigns');

test('Express app mounts the Campaign API at /api/campaigns', () => {
  const campaignMount = app.router.stack.find((layer) => layer.handle === campaignRouter);

  assert.ok(campaignMount, 'Campaign router should be registered with the application');
  assert.ok(campaignMount.match('/api/campaigns'));
});
