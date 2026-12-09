const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { emitNotificationToUser } = require('./socketService');

// Recipient selection is intentionally supplied by the caller. No business
// event currently has an approved recipient mapping in project.md.
async function createNotificationForUser({ userId, type }) {
  if (!mongoose.isValidObjectId(userId)) {
    throw new TypeError('A valid notification recipient User ID is required.');
  }

  const user = await User.findById(userId).select('_id');
  if (!user) throw new Error('Notification recipient User not found.');

  const notification = await Notification.create({ userId, type });
  const payload = {
    id: notification._id.toString(),
    userId: notification.userId.toString(),
    type: notification.type,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };

  emitNotificationToUser(userId, payload);
  return notification;
}

module.exports = { createNotificationForUser };
