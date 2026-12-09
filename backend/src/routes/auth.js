const bcrypt = require('bcrypt');
const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Company = require('../models/Company');
const Lead = require('../models/Lead');
const Task = require('../models/Task');
const Notification = require('../models/Notification');
const Campaign = require('../models/Campaign');
const { recordAuditEvent } = require('../services/auditService');
const authenticate = require('../middleware/authenticate');
const auditUserCreation = require('../middleware/auditUserCreation');
const authorizeRoles = require('../middleware/authorizeRoles');
const { sendPasswordResetEmail } = require('../services/passwordResetEmail');
const {
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
  getJwtExpiresIn,
  getJwtSecret,
} = require('../config/jwt');

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 12;
const MAX_PASSWORD_BYTES = 72;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_ACCEPTED_MESSAGE =
  'If an account exists for that email, password reset instructions will be sent.';

async function processPasswordResetRequest(email) {
  const user = await User.findOne({ email }).select('_id');
  if (!user) return;

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: expiresAt,
      },
    },
  );

  try {
    await sendPasswordResetEmail(email, token);
  } catch {
    await User.updateOne(
      { _id: user._id, passwordResetTokenHash: tokenHash },
      { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } },
    );
  }
}

router.get(
  '/users/sales-representatives',
  authenticate,
  authorizeRoles('Admin', 'Sales Manager'),
  async (req, res, next) => {
    try {
      const representatives = await User.find({ role: 'Sales Representative' })
        .select('_id email')
        .sort({ email: 1 });

      return res.status(200).json({
        users: representatives.map((user) => ({
          id: user._id.toString(),
          email: user.email,
        })),
      });
    } catch (error) {
      return next(error);
    }
  },
);

router.get(
  '/users/task-assignees',
  authenticate,
  authorizeRoles('Admin', 'Sales Manager'),
  async (req, res, next) => {
    try {
      const filter = req.auth.role === 'Sales Manager'
        ? { role: 'Sales Representative' }
        : {};
      const users = await User.find(filter)
        .select('_id email role')
        .sort({ email: 1 });

      return res.status(200).json({
        users: users.map((user) => ({
          id: user._id.toString(),
          email: user.email,
          role: user.role,
        })),
      });
    } catch (error) {
      return next(error);
    }
  },
);

async function auditUserManagement(req, action, outcome, resourceId, details = {}) {
  await recordAuditEvent({
    actor: { userId: req.auth.userId, role: req.auth.role },
    action,
    resourceType: 'USER',
    resourceId,
    outcome,
    request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
    ...details,
  });
}

router.get('/users', authenticate, authorizeRoles('Admin'), async (req, res, next) => {
  try {
    const users = await User.find({}).select('_id email role createdAt').sort({ createdAt: -1 }).lean();
    await auditUserManagement(req, 'USER_LIST_READ', 'SUCCESS');
    return res.status(200).json({ users: users.map((user) => ({ id: String(user._id), email: user.email, role: user.role, createdAt: user.createdAt })) });
  } catch (error) {
    return next(error);
  }
});

router.patch('/users/:id', authenticate, authorizeRoles('Admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    await auditUserManagement(req, 'USER_UPDATE', 'ATTEMPTED', id);
    if (!mongoose.isValidObjectId(id) || !isJsonObject(req.body)) {
      return res.status(400).json({ error: { message: 'Invalid User update.' } });
    }
    const fields = Object.keys(req.body);
    if (fields.length === 0 || fields.some((field) => !['email', 'role'].includes(field))) {
      return res.status(400).json({ error: { message: 'Only email and role can be updated.' } });
    }
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: { message: 'User not found.' } });

    const updates = {};
    if (Object.hasOwn(req.body, 'email')) {
      const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!emailPattern.test(email)) return res.status(400).json({ error: { message: 'A valid email is required.' } });
      updates.email = email;
    }
    if (Object.hasOwn(req.body, 'role')) {
      if (!User.roles.includes(req.body.role)) return res.status(400).json({ error: { message: 'A valid role is required.' } });
      if (String(user._id) === req.auth.userId && req.body.role !== 'Admin') {
        return res.status(409).json({ error: { message: 'You cannot remove your own Admin access.' } });
      }
      if (user.role === 'Admin' && req.body.role !== 'Admin' && await User.countDocuments({ role: 'Admin' }) <= 1) {
        return res.status(409).json({ error: { message: 'The last Admin account cannot be demoted.' } });
      }
      if (user.role === 'Sales Representative' && req.body.role !== 'Sales Representative') {
        const [companyAssignments, leadAssignments] = await Promise.all([
          Company.countDocuments({ assignedSalesRepresentativeId: user._id }),
          Lead.countDocuments({ assignedSalesRepresentativeId: user._id }),
        ]);
        if (companyAssignments || leadAssignments) {
          return res.status(409).json({ error: { message: 'Reassign this User’s Companies and Leads before changing their role.' } });
        }
      }
      updates.role = req.body.role;
    }

    const before = { email: user.email, role: user.role };
    Object.assign(user, updates);
    await user.save();
    await auditUserManagement(req, 'USER_UPDATE', 'SUCCESS', user._id, { before, after: { email: user.email, role: user.role } });
    return res.status(200).json({ user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: { message: 'An account with this email already exists.' } });
    return next(error);
  }
});

router.delete('/users/:id', authenticate, authorizeRoles('Admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    await auditUserManagement(req, 'USER_DELETE', 'ATTEMPTED', id);
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: { message: 'Invalid User ID.' } });
    if (id === req.auth.userId) return res.status(409).json({ error: { message: 'You cannot delete your own account.' } });
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: { message: 'User not found.' } });
    if (user.role === 'Admin' && await User.countDocuments({ role: 'Admin' }) <= 1) {
      return res.status(409).json({ error: { message: 'The last Admin account cannot be deleted.' } });
    }
    const userObjectId = new mongoose.Types.ObjectId(id);
    const [companies, leads, tasks, notifications, campaigns, auditEvents] = await Promise.all([
      Company.countDocuments({ $or: [
        { assignedSalesRepresentativeId: userObjectId },
        { archivedByUserId: userObjectId },
        { 'archiveRequests.requestedByUserId': userObjectId },
        { 'archiveRequests.decidedByUserId': userObjectId },
      ] }),
      Lead.countDocuments({ assignedSalesRepresentativeId: userObjectId }),
      Task.countDocuments({ assignedToUserId: userObjectId }),
      Notification.countDocuments({ userId: userObjectId }),
      Campaign.countDocuments({ createdByUserId: userObjectId }),
      (mongoose.models.AuditLog ? mongoose.model('AuditLog').countDocuments({ actorUserId: userObjectId }) : 0),
    ]);
    if (companies || leads || tasks || notifications || campaigns || auditEvents) {
      return res.status(409).json({ error: { message: 'This User is referenced by existing records and cannot be deleted.' } });
    }
    await user.deleteOne();
    await auditUserManagement(req, 'USER_DELETE', 'SUCCESS', id, { before: { email: user.email, role: user.role } });
    return res.status(200).json({ message: 'User deleted.' });
  } catch (error) {
    return next(error);
  }
});

function isJsonObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function publicUser(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

router.post('/forgot-password', async (req, res, next) => {
  if (!isJsonObject(req.body)) {
    return res.status(400).json({ error: { message: 'A JSON object is required.' } });
  }

  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';

  if (!email || !emailPattern.test(email)) {
    return res.status(400).json({ error: { message: 'A valid email is required.' } });
  }

  const response = res.status(202).json({ message: PASSWORD_RESET_ACCEPTED_MESSAGE });
  // Run lookup and delivery after the generic response so response timing does
  // not disclose whether an account exists. Log only a fixed message on failure.
  void processPasswordResetRequest(email).catch(() => {
    console.error('Password reset request processing failed.');
  });
  return response;
});

router.post('/reset-password', async (req, res, next) => {
  if (!isJsonObject(req.body)) {
    return res.status(400).json({ error: { message: 'A JSON object is required.' } });
  }

  const { token, password } = req.body;
  if (
    typeof token !== 'string' ||
    !/^[a-f\d]{64}$/i.test(token) ||
    typeof password !== 'string' ||
    password.length === 0 ||
    Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    return res.status(400).json({
      error: { message: 'A valid reset token and password of at most 72 UTF-8 bytes are required.' },
    });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = new Date();
    const candidate = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: now },
    }).select('_id');

    if (!candidate) {
      return res.status(400).json({
        error: { message: 'This password reset link is invalid or expired.' },
      });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await User.findOneAndUpdate(
      {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now },
      },
      {
        $set: { passwordHash },
        $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
      },
      { new: true, runValidators: true },
    );

    if (!user) {
      return res.status(400).json({
        error: { message: 'This password reset link is invalid or expired.' },
      });
    }

    return res.status(200).json({ message: 'Password reset successfully. You can now sign in.' });
  } catch (error) {
    return next(error);
  }
});

router.post('/login', async (req, res, next) => {
  if (!isJsonObject(req.body)) {
    return res.status(400).json({
      error: { message: 'A JSON object is required.' },
    });
  }

  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const { password } = req.body;

  if (
    !email ||
    !emailPattern.test(email) ||
    typeof password !== 'string' ||
    !password
  ) {
    return res.status(400).json({
      error: { message: 'A valid email and password are required.' },
    });
  }

  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    return res.status(400).json({
      error: { message: 'Password exceeds the maximum supported length.' },
    });
  }

  try {
    const user = await User.findOne({ email }).select('+passwordHash');
    const passwordMatches =
      user && await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      return res.status(401).json({
        error: { message: 'Invalid email or password.' },
      });
    }

    const expiresIn = getJwtExpiresIn();
    const token = jwt.sign(
      { sub: user._id.toString() },
      getJwtSecret(),
      {
        algorithm: JWT_ALGORITHM,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn,
      },
    );

    return res.status(200).json({
      token,
      tokenType: 'Bearer',
      expiresIn,
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
});

router.post(
  '/users',
  authenticate,
  auditUserCreation,
  authorizeRoles('Admin'),

async (req, res, next) => {
  const auditContext = {
    actor: {
      userId: req.auth.userId,
      role: req.auth.role,
    },
    action: 'USER_CREATION',
    resourceType: 'USER',
    request: {
      requestId: req.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    },
  };

  async function recordOutcome(outcome, details = {}) {
    return recordAuditEvent({
      ...auditContext,
      outcome,
      ...details,
    });
  }

  async function rejectRequest(status, message) {
    try {
      await recordOutcome('FAILURE', { reason: message });
      return res.status(status).json({
        error: { message },
      });
    } catch (auditError) {
      return next(auditError);
    }
  }

  if (!isJsonObject(req.body)) {
    return rejectRequest(400, 'A JSON object is required.');
  }

  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';

  const { password, role } = req.body;

  if (!email || !emailPattern.test(email)) {
    return rejectRequest(400, 'A valid email is required.');
  }

  if (
    typeof password !== 'string' ||
    password.length === 0 ||
    Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    return rejectRequest(
      400,
      'Password must contain between 1 and 72 UTF-8 bytes.',
    );
  }

  if (!User.roles.includes(role)) {
    return rejectRequest(400, 'A valid user role is required.');
  }

  let user;

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    user = await User.create({
      email,
      passwordHash,
      role,
    });
  } catch (error) {
    if (error.code === 11000) {
      return rejectRequest(
        409,
        'An account with this email already exists.',
      );
    }

    try {
      await recordOutcome('FAILURE', {
        reason: 'User creation failed.',
      });
    } catch (auditError) {
      return next(auditError);
    }

    return next(error);
  }

  try {
    await recordOutcome('SUCCESS', {
      resourceId: user._id.toString(),
      after: {
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
      },
    });
  } catch (auditError) {
    try {
      await User.deleteOne({ _id: user._id });
    } catch (rollbackError) {
      auditError.rollbackError = rollbackError;
    }

    return next(auditError);
  }

  return res.status(201).json({
    user: publicUser(user),
  });
},
);

module.exports = router;
