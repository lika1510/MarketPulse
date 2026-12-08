
const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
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

function createToken(role) {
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
    select: async (field) => {
      assert.equal(field, 'role');
      return user;
    },
  }));

  return user;
}

function mockAuditLog(context) {
  const entries = [];

  context.mock.method(AuditLog, 'create', async (entry) => {
    entries.push(entry);

    return {
      _id: new mongoose.Types.ObjectId(),
      ...entry,
    };
  });

  return entries;
}

async function startServer() {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return server;
}

async function sendRequest(server, path, options = {}) {
  const url = `http://127.0.0.1:${server.address().port}${path}`;

  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
}

async function closeServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test('unauthenticated user cannot create an account', async () => {
  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/users', {
      method: 'POST',
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'StrongPassword123!',
        role: 'Sales Representative',
      }),
    });

    assert.equal(response.status, 401);
  } finally {
    await closeServer(server);
  }
});

test('Sales Manager cannot create an account', async (context) => {
  mockAuthenticatedUser(context, 'Sales Manager');
  mockAuditLog(context);

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/users', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${createToken('Sales Manager')}`,
      },
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'StrongPassword123!',
        role: 'Sales Representative',
      }),
    });

    assert.equal(response.status, 403);
  } finally {
    await closeServer(server);
  }
});

test('Admin can create a user with a hashed password', async (context) => {
  mockAuthenticatedUser(context, 'Admin');
  const auditEntries = mockAuditLog(context);

  let savedUser;

  context.mock.method(User, 'create', async (data) => {
    savedUser = data;

    return {
      _id: new mongoose.Types.ObjectId(),
      email: data.email,
      role: data.role,
      passwordHash: data.passwordHash,
      createdAt: new Date(),
    };
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/users', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${createToken('Admin')}`,
      },
      body: JSON.stringify({
        email: '  NewUser@Example.com ',
        password: 'StrongPassword123!',
        role: 'Sales Representative',
      }),
    });

    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.user.email, 'newuser@example.com');
    assert.equal(body.user.role, 'Sales Representative');
    assert.equal(body.user.passwordHash, undefined);
    assert.notEqual(savedUser.passwordHash, 'StrongPassword123!');

    const bcrypt = require('bcrypt');

    assert.equal(
      await bcrypt.compare(
        'StrongPassword123!',
        savedUser.passwordHash,
      ),
      true,
    );

    assert.equal(auditEntries.length, 2);
    assert.equal(auditEntries[0].outcome, 'ATTEMPTED');
    assert.equal(auditEntries[1].outcome, 'SUCCESS');
    assert.equal(auditEntries[1].action, 'USER_CREATION');
    assert.equal(auditEntries[1].after.email, 'newuser@example.com');
    assert.equal(auditEntries[1].after.passwordHash, undefined);
  } finally {
    await closeServer(server);
  }
});

test('Admin user creation is blocked when the initial audit write fails', async (context) => {
  mockAuthenticatedUser(context, 'Admin');

  context.mock.method(AuditLog, 'create', async () => {
    throw new Error('Audit storage unavailable');
  });

  let userCreationCalled = false;

  context.mock.method(User, 'create', async () => {
    userCreationCalled = true;
    throw new Error('User creation should not be reached');
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/users', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${createToken('Admin')}`,
      },
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'StrongPassword123!',
        role: 'Sales Representative',
      }),
    });

    assert.equal(response.status, 500);
    assert.equal(userCreationCalled, false);
  } finally {
    await closeServer(server);
  }
});

test('Admin cannot create a user with an invalid role', async (context) => {
  mockAuthenticatedUser(context, 'Admin');
  mockAuditLog(context);

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/users', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${createToken('Admin')}`,
      },
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'StrongPassword123!',
        role: 'SuperAdmin',
      }),
    });

    assert.equal(response.status, 400);
  } finally {
    await closeServer(server);
  }
});

test('duplicate email returns 409', async (context) => {
  mockAuthenticatedUser(context, 'Admin');
  mockAuditLog(context);

  context.mock.method(User, 'create', async () => {
    const error = new Error('Duplicate email');
    error.code = 11000;
    throw error;
  });

  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/users', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${createToken('Admin')}`,
      },
      body: JSON.stringify({
        email: 'existing@example.com',
        password: 'StrongPassword123!',
        role: 'Sales Representative',
      }),
    });

    assert.equal(response.status, 409);
  } finally {
    await closeServer(server);
  }
});

test('public registration endpoint is unavailable', async () => {
  const server = await startServer();

  try {
    const response = await sendRequest(server, '/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'StrongPassword123!',
      }),
    });

    assert.equal(response.status, 404);
  } finally {
    await closeServer(server);
  }
});
