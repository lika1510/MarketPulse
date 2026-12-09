const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const Contact = require('../src/models/contacts');
const Lead = require('../src/models/Lead');
const User = require('../src/models/User');
const contactRouter = require('../src/routes/contact');

const secret = 'contact-route-test-secret-material';
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = secret;

test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

function handlers(path, method) {
  const route = contactRouter.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]);
  assert.ok(route, `${method.toUpperCase()} ${path} exists`);
  return [...contactRouter.stack.filter((layer) => !layer.route).map((layer) => layer.handle), ...route.route.stack.map((layer) => layer.handle)];
}

async function invoke(context, path, method, { body = {}, params = {}, role = 'Admin' } = {}) {
  const userId = new mongoose.Types.ObjectId();
  context.mock.method(User, 'findById', (id) => ({ select: async () => ({ _id: id, role }) }));
  const token = jwt.sign({ sub: userId.toString() }, secret, { algorithm: 'HS256', issuer: 'marketpulse-api', audience: 'marketpulse-client', expiresIn: '1h' });
  const req = { headers: { authorization: `Bearer ${token}` }, body, params, id: 'contact-route-test', ip: '127.0.0.1', get(name) { return this.headers[name.toLowerCase()]; } };
  const res = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
  for (const handler of handlers(path, method)) {
    let called = false;
    await handler(req, res, (error) => { if (error) throw error; called = true; });
    if (!called) break;
  }
  return res;
}

test('Contact model rejects malformed email addresses', async (context) => {
  context.mock.method(Company, 'findOne', async () => ({ _id: new mongoose.Types.ObjectId() }));
  const contact = new Contact({ firstName: 'Test', lastName: 'Person', email: 'not-an-email', companyId: new mongoose.Types.ObjectId() });
  await assert.rejects(contact.validate(), (error) => Boolean(error.errors.email));
});

test('Contact cannot be moved to another Company while Leads reference it', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const targetCompanyId = new mongoose.Types.ObjectId();
  const contact = {
    _id: new mongoose.Types.ObjectId(), companyId, firstName: 'Test', lastName: 'Person', email: 'test@example.test',
    toObject() { return { ...this }; }, set(field, value) { this[field] = value; }, async save() { assert.fail('Linked Contact must not move.'); },
  };
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Contact, 'findById', async () => contact);
  context.mock.method(Company, 'findOne', async () => ({ _id: targetCompanyId }));
  context.mock.method(Lead, 'exists', async () => true);

  const result = await invoke(context, '/:id', 'patch', { params: { id: contact._id.toString() }, body: { companyId: targetCompanyId.toString() } });
  assert.equal(result.statusCode, 409);
});

test('Contact deletion is blocked when a Lead references it', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const contact = { _id: new mongoose.Types.ObjectId(), companyId, async deleteOne() { assert.fail('Lead-linked Contact must not be deleted.'); }, toObject() { return { ...this }; } };
  context.mock.method(AuditLog, 'create', async (entry) => entry);
  context.mock.method(Contact, 'findById', async () => contact);
  context.mock.method(Company, 'findOne', async () => ({ _id: companyId }));
  context.mock.method(Lead, 'exists', async () => true);

  const result = await invoke(context, '/:id', 'delete', { params: { id: contact._id.toString() } });
  assert.equal(result.statusCode, 409);
});
