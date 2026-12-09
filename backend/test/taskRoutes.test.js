const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const Lead = require('../src/models/Lead');
const Task = require('../src/models/Task');
const User = require('../src/models/User');
const taskRouter = require('../src/routes/tasks');

const testSecret = 'task-routes-test-secret-material-32-bytes';
const previousJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = testSecret;
let authenticatedRole;

test.after(() => {
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
});

function handlers(path, method) {
  const layer = taskRouter.stack.find((item) => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} route exists`);
  return [
    ...taskRouter.stack.filter((item) => !item.route).map((item) => item.handle),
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

async function invoke(stack, { role, body = {}, params = {}, query = {} }) {
  authenticatedRole = role;
  const userId = new mongoose.Types.ObjectId();
  const token = jwt.sign({ sub: userId.toString() }, testSecret, {
    algorithm: 'HS256',
    issuer: 'marketpulse-api',
    audience: 'marketpulse-client',
    expiresIn: '1h',
  });
  const req = {
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'Task test' },
    body,
    params,
    query,
    id: 'task-test-request',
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

function mockAudit(context) {
  context.mock.method(AuditLog, 'create', async (entry) => entry);
}

function mockTaskList(context, onFilter) {
  context.mock.method(Task, 'find', (filter) => {
    onFilter(filter);
    return {
      populate() { return this; },
      sort: async () => [],
    };
  });
}

test('Sales Representatives list only their own Tasks', async (context) => {
  mockAuthentication(context);
  let filter;
  mockTaskList(context, (value) => { filter = value; });
  const result = await invoke(handlers('/', 'get'), { role: 'Sales Representative' });
  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(filter, { assignedToUserId: result.userId.toString() });
});

test('Sales Managers list only Tasks assigned to Sales Representatives', async (context) => {
  mockAuthentication(context);
  const representativeId = new mongoose.Types.ObjectId();
  context.mock.method(User, 'find', (filter) => {
    assert.deepEqual(filter, { role: 'Sales Representative' });
    return { select: async (fields) => {
      assert.equal(fields, '_id');
      return [{ _id: representativeId }];
    } };
  });
  let taskFilter;
  mockTaskList(context, (value) => { taskFilter = value; });

  const result = await invoke(handlers('/', 'get'), { role: 'Sales Manager' });
  assert.equal(result.res.statusCode, 200);
  assert.deepEqual(taskFilter, { assignedToUserId: { $in: [representativeId] } });
});

test('Marketing Managers cannot access Tasks', async (context) => {
  mockAuthentication(context);
  const result = await invoke(handlers('/', 'get'), { role: 'Marketing Manager' });
  assert.equal(result.res.statusCode, 403);
});

test('Sales Representatives cannot reassign an existing Task', async (context) => {
  mockAuthentication(context);
  mockAudit(context);
  context.mock.method(Task, 'findOne', () => assert.fail('Should reject before loading a Task'));
  const result = await invoke(handlers('/:id', 'patch'), {
    role: 'Sales Representative',
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { assignedToUserId: new mongoose.Types.ObjectId().toString() },
  });
  assert.equal(result.res.statusCode, 403);
  assert.equal(result.res.body.message, 'You cannot reassign a Task.');
});

test('Sales Representatives create Tasks assigned to themselves', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  let companyAccessUserId;
  mockAuthentication(context);
  mockAudit(context);
  context.mock.method(Company, 'findById', () => ({ select: async () => ({ _id: companyId }) }));
  context.mock.method(Company, 'findOne', (filter) => ({
    select: async () => {
      assert.equal(String(filter._id), companyId.toString());
      companyAccessUserId = filter.assignedSalesRepresentativeId;
      return { _id: companyId };
    },
  }));
  context.mock.method(Task.prototype, 'save', async function saveTask() {});
  const result = await invoke(handlers('/', 'post'), {
    role: 'Sales Representative',
    body: { companyId: companyId.toString(), status: 'Pending' },
  });
  assert.equal(result.res.statusCode, 201);
  assert.equal(companyAccessUserId, result.userId.toString());
  assert.equal(String(result.res.body.task.assignedToUserId), result.userId.toString());
});

test('Admins may assign Tasks to any existing User; Sales Managers assign only to Sales Representatives', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  const assigneeId = new mongoose.Types.ObjectId();
  mockAuthentication(context);
  mockAudit(context);
  context.mock.method(Company, 'findById', () => ({ select: async () => ({ _id: companyId }) }));
  context.mock.method(Task.prototype, 'save', async function saveTask() {});
  context.mock.method(User, 'findOne', (filter) => ({
    select: async (fields) => {
      assert.equal(fields, '_id');
      assert.deepEqual(filter, { _id: assigneeId.toString(), role: 'Sales Representative' });
      return { _id: assigneeId };
    },
  }));

  const adminResult = await invoke(handlers('/', 'post'), {
    role: 'Admin',
    body: {
      companyId: companyId.toString(),
      assignedToUserId: assigneeId.toString(),
      status: 'Pending',
    },
  });
  assert.equal(adminResult.res.statusCode, 201);
  assert.equal(String(adminResult.res.body.task.assignedToUserId), assigneeId.toString());

  const result = await invoke(handlers('/', 'post'), {
    role: 'Sales Manager',
    body: {
      companyId: companyId.toString(),
      assignedToUserId: assigneeId.toString(),
      status: 'Pending',
    },
  });
  assert.equal(result.res.statusCode, 201);
  assert.equal(String(result.res.body.task.assignedToUserId), assigneeId.toString());
});

test('Overdue filtering excludes Completed Tasks and uses dueAt', async (context) => {
  mockAuthentication(context);
  let filter;
  mockTaskList(context, (value) => { filter = value; });
  const result = await invoke(handlers('/', 'get'), {
    role: 'Admin',
    query: { overdue: 'true', status: 'Pending' },
  });
  assert.equal(result.res.statusCode, 200);
  assert.equal(filter.status.$ne, 'Completed');
  assert.equal(filter.status.$eq, 'Pending');
  assert.ok(filter.dueAt.$lt instanceof Date);
});
