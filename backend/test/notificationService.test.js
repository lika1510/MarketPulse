const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const Notification = require('../src/models/Notification');
const User = require('../src/models/User');
const { setSocketServer } = require('../src/services/socketService');
const { createNotificationForUser } = require('../src/services/notificationService');

test('notification types and readAt schema support approved event types', async () => {
  assert.deepEqual(Notification.notificationTypes, [
    'HIGH_INTENT',
    'NEW_LEAD_ASSIGNED',
    'TASK_DUE',
    'LEAD_STATUS_CHANGED',
    'CAMPAIGN_TARGET_REACHED',
  ]);
  const unread = new Notification({ userId: new mongoose.Types.ObjectId(), type: 'HIGH_INTENT' });
  await unread.validate();
  assert.equal(unread.readAt, null);
  await assert.rejects(new Notification({
    userId: new mongoose.Types.ObjectId(), type: 'UNAPPROVED_TYPE',
  }).validate(), (error) => Boolean(error.errors.type));
});

test('explicit-recipient notification persists before delivery to that User room', async (context) => {
  const userId = new mongoose.Types.ObjectId();
  context.mock.method(User, 'findById', () => ({ select: async () => ({ _id: userId }) }));
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  const notification = {
    _id: new mongoose.Types.ObjectId(),
    userId,
    type: 'NEW_LEAD_ASSIGNED',
    readAt: null,
    createdAt,
  };
  let persisted = false;
  context.mock.method(Notification, 'create', async (document) => {
    assert.deepEqual(document, { userId: userId.toString(), type: 'NEW_LEAD_ASSIGNED' });
    persisted = true;
    return notification;
  });
  let room;
  let event;
  let payload;
  setSocketServer({
    to(value) {
      room = value;
      return { emit(name, valuePayload) { event = name; payload = valuePayload; } };
    },
  });
  context.after(() => setSocketServer(null));

  const result = await createNotificationForUser({ userId: userId.toString(), type: 'NEW_LEAD_ASSIGNED' });

  assert.equal(result, notification);
  assert.equal(persisted, true);
  assert.equal(room, `user:${userId}`);
  assert.equal(event, 'notification:new');
  assert.deepEqual(payload, {
    id: notification._id.toString(),
    userId: userId.toString(),
    type: 'NEW_LEAD_ASSIGNED',
    readAt: null,
    createdAt,
  });
});

test('notification creation rejects an unknown recipient before persistence', async (context) => {
  context.mock.method(User, 'findById', () => ({ select: async () => null }));
  context.mock.method(Notification, 'create', () => assert.fail('No notification may be written for an unknown User'));

  await assert.rejects(
    createNotificationForUser({ userId: new mongoose.Types.ObjectId().toString(), type: 'HIGH_INTENT' }),
    /recipient User not found/i,
  );
});
