
const { recordAuditEvent } = require('../services/auditService');

async function auditUserCreation(req, res, next) {
  try {
    const isAdmin = req.auth.role === 'Admin';

    await recordAuditEvent({
      actor: {
        userId: req.auth.userId,
        role: req.auth.role,
      },
      action: 'USER_CREATION',
      resourceType: 'USER',
      outcome: isAdmin ? 'ATTEMPTED' : 'DENIED',
      request: {
        requestId: req.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    });

    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = auditUserCreation;
