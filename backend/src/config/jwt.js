const JWT_ALGORITHM = 'HS256';
const JWT_ISSUER = 'marketpulse-api';
const JWT_AUDIENCE = 'marketpulse-client';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    const error = new Error(
      'JWT_SECRET must contain at least 32 bytes of secret material.',
    );
    error.statusCode = 500;
    throw error;
  }

  return secret;
}

function getJwtExpiresIn() {
  const expiresIn = process.env.JWT_EXPIRES_IN;

  if (!expiresIn || !/^\d+(s|m|h|d)$/.test(expiresIn)) {
    const error = new Error(
      'JWT_EXPIRES_IN must use a duration such as 15m, 1h, or 7d.',
    );
    error.statusCode = 500;
    throw error;
  }

  return expiresIn;
}

module.exports = {
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
  getJwtSecret,
  getJwtExpiresIn,
};
