const approvedRoles = new Set([
  'Admin',
  'Sales Manager',
  'Sales Representative',
  'Marketing Manager',
]);

function authorizeRoles(...allowedRoles) {
  if (
    allowedRoles.length === 0 ||
    allowedRoles.some((role) => !approvedRoles.has(role))
  ) {
    throw new TypeError('authorizeRoles requires one or more approved roles.');
  }

  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({
        error: { message: 'Authentication is required.' },
      });
    }

    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({
        error: { message: 'You do not have permission to access this resource.' },
      });
    }

    return next();
  };
}

module.exports = authorizeRoles;
