const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const { roles } = require('../models/User');

const validActorRoles = [...roles, 'System'];

const sensitiveFieldPattern =
  /password|token|secret|authorization|cookie|api.?key|credential|private.?key|session|jwt/i;

function sanitizeSnapshot(value, active = new WeakSet()) {
  if (value == null || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value;
  }

  if (value instanceof mongoose.Types.ObjectId) {
    return value.toString();
  }

  if (Buffer.isBuffer(value)) {
    return '[REDACTED]';
  }

  if (value instanceof Map) {
    value = Object.fromEntries(value);
  }

  const plainValue =
    typeof value.toObject === 'function'
      ? value.toObject({
          depopulate: true,
          getters: false,
          virtuals: false,
        })
      : value;

  if (active.has(plainValue)) {
    return '[Circular]';
  }

  active.add(plainValue);

  try {
    if (Array.isArray(plainValue)) {
      return plainValue.map((item) => sanitizeSnapshot(item, active));
    }

    const sanitized = {};

    for (const [key, item] of Object.entries(plainValue)) {
      if (sensitiveFieldPattern.test(key)) {
        continue;
      }

      sanitized[key] = sanitizeSnapshot(item, active);
    }

    return sanitized;
  } finally {
    active.delete(plainValue);
  }
}

function requiredText(value, fieldName) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${fieldName} is required.`);
  }

  return value.trim();
}

async function recordAuditEvent({
  actor,
  action,
  resourceType,
  resourceId,
  outcome,
  before,
  after,
  reason,
  request,
}) {
  if (!actor || typeof actor !== 'object') {
    throw new TypeError('An audit actor is required.');
  }

  if (!validActorRoles.includes(actor.role)) {
    throw new TypeError('A valid audit actor role is required.');
  }

  if (actor.role !== 'System' && !mongoose.isValidObjectId(actor.userId)) {
    throw new TypeError(
      'A valid user ID is required for a non-system audit actor.',
    );
  }

  const normalizedAction = requiredText(action, 'Audit action').toUpperCase();
  const normalizedResourceType = requiredText(
    resourceType,
    'Audit resource type',
  );

  if (!AuditLog.outcomes.includes(outcome)) {
    throw new TypeError('A valid audit outcome is required.');
  }

  if (reason !== undefined && typeof reason !== 'string') {
    throw new TypeError('Audit reason must be a string.');
  }

  const entry = {
    actorRole: actor.role,
    action: normalizedAction,
    resourceType: normalizedResourceType,
    outcome,
  };

  if (actor.role !== 'System') {
    entry.actorUserId = actor.userId;
  }

  if (resourceId != null) {
    entry.resourceId = String(resourceId);
  }

  if (before !== undefined) {
    entry.before = sanitizeSnapshot(before);
  }

  if (after !== undefined) {
    entry.after = sanitizeSnapshot(after);
  }

  if (reason !== undefined) {
    entry.reason = reason.trim();
  }

  if (request) {
    entry.request = {
      requestId: request.requestId,
      ipAddress: request.ipAddress,
      userAgent: request.userAgent,
    };
  }

  return AuditLog.create(entry);
}

module.exports = {
  recordAuditEvent,
  sanitizeSnapshot,
};
