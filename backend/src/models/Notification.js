const mongoose = require('mongoose');

const notificationTypes = [
  'HIGH_INTENT',
  'NEW_LEAD_ASSIGNED',
  'TASK_DUE',
  'LEAD_STATUS_CHANGED',
  'CAMPAIGN_TARGET_REACHED',
];

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      required: true,
      enum: notificationTypes,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

notificationSchema.index({ userId: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);
module.exports = Notification;
module.exports.notificationTypes = notificationTypes;
