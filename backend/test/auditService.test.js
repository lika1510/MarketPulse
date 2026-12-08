const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');
const {
  recordAuditEvent,
  sanitizeSnapshot,
} = require('../src/services/auditService');

test('removes sensitive fields recursively from audit snapshots', () => {
  const snapshot = {
    companyName: 'Example Ltd',
    password: 'do-not-store',
    nested: {
      accessToken: 'do-not-store',
      employeeCount: 25,
    },
    api_key: 'do-not-store',
  };

  assert.deepEqual(sanitizeSnapshot(snapshot), {
    companyName: 'Example Ltd',
    nested: {
      employeeCount: 25,
    },
  });
});

test('converts ObjectIds to strings and preserves dates', () => {
  const id = new mongoose.Types.ObjectId();
  const date = new Date('2026-01-01T00:00:00.000Z');

  const result = sanitizeSnapshot({ id, date });

  assert.equal(result.id, id.toString());
  assert.equal(result.date, date);
});

test('requires a valid actor', async () => {
  await assert.rejects(
    recordAuditEvent({
      action: 'COMPANY_UPDATED',
      resourceType: 'Company',
      outcome: 'SUCCESS',
    }),
    /audit actor is required/i,
  );

  await assert.rejects(
    recordAuditEvent({
      actor: { role: 'Admin', userId: 'invalid-id' },
      action: 'COMPANY_UPDATED',
      resourceType: 'Company',
      outcome: 'SUCCESS',
    }),
    /valid user ID is required/i,
  );
});

test('creates an audit entry with sanitized snapshots', async (context) => {
  const userId = new mongoose.Types.ObjectId();
  let savedEntry;

  context.mock.method(AuditLog, 'create', async (entry) => {
    savedEntry = entry;
    return entry;
  });

  await recordAuditEvent({
    actor: { userId, role: 'Admin' },
    action: 'company_updated',
    resourceType: 'Company',
    resourceId: 'company-123',
    outcome: 'SUCCESS',
    before: {
      companyName: 'Old Name',
      passwordHash: 'must-not-be-stored',
    },
    after: {
      companyName: 'New Name',
      nested: { refreshToken: 'must-not-be-stored', status: 'Customer' },
    },
    reason: 'Corrected company details',
    request: {
      requestId: 'request-123',
      userAgent: 'Test Agent',
    },
  });

  assert.equal(savedEntry.actorUserId, userId);
  assert.equal(savedEntry.actorRole, 'Admin');
  assert.equal(savedEntry.action, 'COMPANY_UPDATED');
  assert.equal(savedEntry.resourceType, 'Company');
  assert.equal(savedEntry.resourceId, 'company-123');
  assert.equal(savedEntry.outcome, 'SUCCESS');
  assert.deepEqual(savedEntry.before, { companyName: 'Old Name' });
  assert.deepEqual(savedEntry.after, {
    companyName: 'New Name',
    nested: { status: 'Customer' },
  });
  assert.equal(savedEntry.reason, 'Corrected company details');
  assert.equal(savedEntry.request.requestId, 'request-123');
});

test('does not mistake repeated object references for circular references', () => {
  const shared = { status: 'Active' };
  const result = sanitizeSnapshot({
    first: shared,
    second: shared,
  });

  assert.deepEqual(result, {
    first: { status: 'Active' },
    second: { status: 'Active' },
  });
});

test('rejects invalid actor roles and outcomes before saving', async () => {
  const userId = new mongoose.Types.ObjectId();

  await assert.rejects(
    recordAuditEvent({
      actor: { userId, role: 'Unknown Role' },
      action: 'TEST',
      resourceType: 'Test',
      outcome: 'SUCCESS',
    }),
    /valid audit actor role/i,
  );

  await assert.rejects(
    recordAuditEvent({
      actor: { userId, role: 'Admin' },
      action: 'TEST',
      resourceType: 'Test',
      outcome: 'UNKNOWN',
    }),
    /valid audit outcome/i,
  );
});
