const bcrypt = require('bcrypt');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { recordAuditEvent } = require('../services/auditService');
const authenticate = require('../middleware/authenticate');
const auditUserCreation = require('../middleware/auditUserCreation');
const authorizeRoles = require('../middleware/authorizeRoles');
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
