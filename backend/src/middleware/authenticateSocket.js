const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const {
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
  getJwtSecret,
} = require('../config/jwt');

async function authenticateSocket(socket, next) {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string' || !token) {
    return next(new Error('Unauthorized'));
  }

  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    if (
      typeof payload !== 'object' ||
      typeof payload.sub !== 'string' ||
      !mongoose.isValidObjectId(payload.sub)
    ) {
      return next(new Error('Unauthorized'));
    }

    const user = await User.findById(payload.sub).select('_id');
    if (!user) return next(new Error('Unauthorized'));

    socket.data.userId = user._id.toString();
    return next();
  } catch {
    return next(new Error('Unauthorized'));
  }
}

module.exports = authenticateSocket;
