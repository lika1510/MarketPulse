const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const {
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
  getJwtSecret,
} = require('../config/jwt');

async function authenticate(req, res, next) {
  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      error: { message: 'A valid Bearer token is required.' },
    });
  }

  let payload;

  try {
    payload = jwt.verify(match[1], getJwtSecret(), {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch (error) {
    if (error.statusCode) {
      return next(error);
    }

    return res.status(401).json({
      error: { message: 'The access token is invalid or expired.' },
    });
  }

  if (
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    !mongoose.isValidObjectId(payload.sub)
  ) {
    return res.status(401).json({
      error: { message: 'The access token is invalid or expired.' },
    });
  }

  try {
    const user = await User.findById(payload.sub).select('role');

    if (!user) {
      return res.status(401).json({
        error: { message: 'The access token is invalid or expired.' },
      });
    }

    req.auth = {
      userId: user._id.toString(),
      role: user.role,
    };

    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = authenticate;
