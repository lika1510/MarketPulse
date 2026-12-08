
const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const AuditLog = require('../src/models/AuditLog');

function validAuditEntry(overrides = {}) {
  return new AuditLog({
    actorUserId: new mongoose.Types.ObjectId(),
    actorRole: 'Admin',
    action: 'COMPANY_UPDATED',
    resourceType: 'Company',
    resourceId: new mongoose.Types.ObjectId().toString(),
    outcome: 'SUCCESS',
    ...overrides,
  });
}

test('requires an actor, action, resource type, and valid outcome', async () => {
  const entry = new AuditLog();

  await assert.rejects(entry.validate(), (error) => {
    assert.ok(error instanceof mongoose.Error.ValidationError);
    assert.ok(error.errors.actorRole);
    assert.ok(error.errors.action);
    assert.ok(error.errors.resourceType);
    assert.ok(error.errors.outcome);
    return true;
  });

  await assert.rejects(
    validAuditEntry({ outcome: 'UNKNOWN' }).validate(),
    (error) => {
      assert.ok(error.errors.outcome);
      return true;
    },
  );
});

test('accepts a system event without a user ID', async () => {
  const entry = new AuditLog({
    actorRole: 'System',
    action: 'SCHEDULED_JOB_COMPLETED',
    resourceType: 'ScheduledJob',
    outcome: 'SUCCESS',
  });

  await entry.validate();
  assert.equal(entry.actorRole, 'System');
  assert.equal(entry.actorUserId, undefined);
});

test('requires a user ID for non-system actors', async () => {
  const entry = new AuditLog({
    actorRole: 'Admin',
    action: 'USER_CREATED',
    resourceType: 'User',
    outcome: 'SUCCESS',
  });

  await assert.rejects(entry.validate(), (error) => {
    assert.ok(error.errors.actorUserId);
    return true;
  });
});

test('sets an occurrence timestamp by default', async () => {
  const entry = validAuditEntry();

  await entry.validate();

  assert.ok(entry.occurredAt instanceof Date);
});

test('rejects saving an existing audit record', async () => {
  const entry = validAuditEntry();
  entry.$isNew = false;

  await assert.rejects(
    entry.save(),
    /Audit records are append-only/,
  );
});

test('rejects query-based updates and deletions', async () => {
  const operations = [
    AuditLog.updateOne({}, { action: 'CHANGED' }),
    AuditLog.updateMany({}, { action: 'CHANGED' }),
    AuditLog.findOneAndUpdate({}, { action: 'CHANGED' }),
    AuditLog.replaceOne({}, {}),
    AuditLog.findOneAndReplace({}, {}),
    AuditLog.deleteOne({}),
    AuditLog.deleteMany({}),
    AuditLog.findOneAndDelete({}),
  ];

  for (const operation of operations) {
    await assert.rejects(
      operation.exec(),
      /Audit records are append-only/,
    );
  }

  await assert.rejects(
    AuditLog.bulkWrite([
      {
        updateOne: {
          filter: {},
          update: { $set: { action: 'CHANGED' } },
        },
      },
    ]),
    /append-only/i,
  );
});

test('rejects document-level deletion of an audit record', async () => {
  const entry = validAuditEntry();
  entry.$isNew = false;

  await assert.rejects(
    entry.deleteOne(),
    /Audit records are append-only/,
  );
});
