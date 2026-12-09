const express = require('express');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();

router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.auth.userId })
      .sort({ createdAt: -1 });

    if (req.auth.role === 'Admin') {
      await recordAuditEvent({
        actor: { userId: req.auth.userId, role: req.auth.role },
        action: 'NOTIFICATION_LIST_READ',
        resourceType: 'Notification',
        outcome: 'SUCCESS',
        request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
      });
    }

    return res.status(200).json({ notifications });
  } catch (error) {
    return next(error);
  }
});

router.patch('/:id/read', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid notification ID.' });
    }

    if (req.auth.role === 'Admin') {
      await recordAuditEvent({
        actor: { userId: req.auth.userId, role: req.auth.role },
        action: 'NOTIFICATION_MARK_READ',
        resourceType: 'Notification',
        resourceId: req.params.id,
        outcome: 'ATTEMPTED',
        request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
      });
    }

    const notification = await Notification.findOne({
      _id: req.params.id,
      userId: req.auth.userId,
    });

    if (!notification) {
      if (req.auth.role === 'Admin') {
        await recordAuditEvent({
          actor: { userId: req.auth.userId, role: req.auth.role },
          action: 'NOTIFICATION_MARK_READ',
          resourceType: 'Notification',
          resourceId: req.params.id,
          outcome: 'FAILURE',
          reason: 'Notification not found for the authenticated User.',
          request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
        });
      }
      return res.status(404).json({ message: 'Notification not found.' });
    }

    const before = req.auth.role === 'Admin' ? notification.toObject() : undefined;
    if (!notification.readAt) {
      notification.readAt = new Date();
      await notification.save();
    }

    if (req.auth.role === 'Admin') {
      await recordAuditEvent({
        actor: { userId: req.auth.userId, role: req.auth.role },
        action: 'NOTIFICATION_MARK_READ',
        resourceType: 'Notification',
        resourceId: notification._id,
        outcome: 'SUCCESS',
        before,
        after: notification,
        request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
      });
    }

    return res.status(200).json({ notification });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
