const assert = require('node:assert/strict');
const test = require('node:test');
const authorizeRoles = require('../src/middleware/authorizeRoles');

const approvedRoles = [
  'Admin',
  'Sales Manager',
  'Sales Representative',
  'Marketing Manager',
];

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function invokeMiddleware(role, allowedRoles) {
  const req = role ? { auth: { role } } : {};
  const res = createResponse();
  let nextCalled = false;

  authorizeRoles(...allowedRoles)(req, res, () => {
    nextCalled = true;
  });

  return { res, nextCalled };
}

test('missing authentication returns 401', () => {
  const { res, nextCalled } = invokeMiddleware(null, ['Admin']);

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('authenticated user with a disallowed role returns 403', () => {
  const { res, nextCalled } = invokeMiddleware(
    'Sales Representative',
    ['Admin'],
  );

  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

for (const role of approvedRoles) {
  test(`${role} can access a route that explicitly allows that role`, () => {
    const { res, nextCalled } = invokeMiddleware(role, [role]);

    assert.equal(res.statusCode, 200);
    assert.equal(nextCalled, true);
  });
}

test('allows access when a user has one of multiple permitted roles', () => {
  const { res, nextCalled } = invokeMiddleware(
    'Sales Manager',
    ['Admin', 'Sales Manager'],
  );

  assert.equal(res.statusCode, 200);
  assert.equal(nextCalled, true);
});

test('rejects middleware configured without roles', () => {
  assert.throws(() => authorizeRoles(), TypeError);
});

test('rejects middleware configured with an invalid role', () => {
  assert.throws(() => authorizeRoles('Superuser'), TypeError);
});
