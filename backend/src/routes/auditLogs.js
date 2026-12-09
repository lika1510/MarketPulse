const express = require('express');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent, sanitizeSnapshot } = require('../services/auditService');

const router = express.Router();
const outcomes = AuditLog.outcomes;
const validActorRoles = [...User.roles, 'System'];
const validDates = (from, to) => {
  const fromDate = from ? new Date(from) : undefined;
  const toDate = to ? new Date(to) : undefined;
  if ((from && Number.isNaN(fromDate.getTime())) || (to && Number.isNaN(toDate.getTime()))) return null;
  if (fromDate && toDate && fromDate > toDate) return null;
  if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    toDate.setUTCHours(23, 59, 59, 999);
  }
  return { fromDate, toDate };
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

router.use(authenticate);

router.get('/', async (req, res, next) => {
  const actor = { userId: req.auth.userId, role: req.auth.role };
  try {
    if (req.auth.role !== 'Admin') {
      await recordAuditEvent({
        actor,
        action: 'AUDIT_HISTORY_READ',
        resourceType: 'AuditLog',
        outcome: 'DENIED',
        reason: 'Only Admins may view audit history.',
        request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
      });
      return res.status(403).json({ message: 'Access denied.' });
    }

    const page = Number.parseInt(req.query.page, 10) || 1;
    const limit = Math.min(Number.parseInt(req.query.limit, 10) || 25, 100);
    if (page < 1 || limit < 1) return res.status(400).json({ message: 'Invalid pagination values.' });

    const { fromDate, toDate } = validDates(req.query.from, req.query.to) || {};
    if ((req.query.from || req.query.to) && !fromDate && !toDate) {
      return res.status(400).json({ message: 'Invalid audit date range.' });
    }
    if (req.query.actorRole && !validActorRoles.includes(req.query.actorRole)) {
      return res.status(400).json({ message: 'Invalid actor role.' });
    }
    if (req.query.outcome && !outcomes.includes(req.query.outcome)) {
      return res.status(400).json({ message: 'Invalid audit outcome.' });
    }

    const filter = {};
    if (req.query.actorRole) filter.actorRole = req.query.actorRole;
    if (req.query.outcome) filter.outcome = req.query.outcome;
    if (req.query.resourceType) filter.resourceType = new RegExp(`^${escapeRegex(String(req.query.resourceType).trim())}$`, 'i');
    if (req.query.action) filter.action = new RegExp(escapeRegex(String(req.query.action).trim()), 'i');
    if (fromDate || toDate) {
      filter.occurredAt = {};
      if (fromDate) filter.occurredAt.$gte = fromDate;
      if (toDate) filter.occurredAt.$lte = toDate;
    }

    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const search = new RegExp(escapeRegex(req.query.q.trim().slice(0, 100)), 'i');
      const matchingUsers = await User.find({ email: search }).select('_id').lean();
      filter.$or = [
        { action: search },
        { resourceType: search },
        { resourceId: search },
        { reason: search },
        { actorRole: search },
        { actorUserId: { $in: matchingUsers.map((user) => user._id) } },
      ];
    }

    const [records, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('actorUserId', 'email')
        .sort({ occurredAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    await recordAuditEvent({
      actor,
      action: 'AUDIT_HISTORY_READ',
      resourceType: 'AuditLog',
      outcome: 'SUCCESS',
      reason: 'Audit history viewed.',
      request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
    });

    return res.status(200).json({
      records: records.map((record) => sanitizeSnapshot(record)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
