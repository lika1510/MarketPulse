
const express = require('express');
const mongoose = require('mongoose');
const Company = require('../models/Company');
const User = require('../models/User');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();

const createRoles = ['Admin', 'Sales Manager'];
const viewRoles = [
  'Admin',
  'Sales Manager',
  'Marketing Manager',
  'Sales Representative',
];

const createFields = [
  'companyName',
  'website',
  'industry',
  'location',
  'employeeCount',
  'annualRevenue',
  'status',
];

const updateFields = [
  'companyName',
  'website',
  'industry',
  'location',
  'employeeCount',
  'annualRevenue',
  'status',
];

function requestDetails(req) {
  return {
    requestId: req.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  };
}

async function audit(req, action, outcome, details = {}) {
  return recordAuditEvent({
    actor: {
      userId: req.auth.userId,
      role: req.auth.role,
    },
    action,
    resourceType: 'COMPANY',
    outcome,
    request: requestDetails(req),
    ...details,
  });
}

function hasOnlyAllowedFields(body, allowedFields) {
  return (
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.keys(body).every((field) => allowedFields.includes(field))
  );
}

function validationStatus(error) {
  if (
    error instanceof mongoose.Error.ValidationError ||
    error instanceof mongoose.Error.CastError
  ) {
    return 400;
  }

  return 500;
}

async function requireRole(req, res, allowedRoles, action) {
  if (allowedRoles.includes(req.auth.role)) {
    return true;
  }

  await audit(req, action, 'DENIED');
  res.status(403).json({ message: 'You are not allowed to perform this action.' });
  return false;
}

async function recordFailure(req, action, error, resourceId) {
  await audit(req, action, 'FAILURE', {
    resourceId,
    reason: error.message,
  });
}

router.use(authenticate);

// GET /api/companies
router.get('/', async (req, res, next) => {
  try {
    if (!viewRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const filter = { archivedAt: null };

    if (req.auth.role === 'Sales Representative') {
      filter.assignedSalesRepresentativeId = req.auth.userId;
    }

    const companies = await Company.find(filter).sort({ createdAt: -1 });

    return res.status(200).json({ companies });
  } catch (error) {
    return next(error);
  }
});

// GET /api/companies/:id
router.get('/:id', async (req, res, next) => {
  try {
    if (!viewRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid company ID.' });
    }

    const company = await Company.findOne({
      _id: req.params.id,
      archivedAt: null,
    });

    if (!company) {
      return res.status(404).json({ message: 'Company not found.' });
    }

    if (
      req.auth.role === 'Sales Representative' &&
      String(company.assignedSalesRepresentativeId) !== req.auth.userId
    ) {
      return res.status(404).json({ message: 'Company not found.' });
    }

    return res.status(200).json({ company });
  } catch (error) {
    return next(error);
  }
});

// POST /api/companies
router.post('/', async (req, res, next) => {
  const action = 'COMPANY_CREATION';

  try {
    await audit(req, action, 'ATTEMPTED');

    if (!(await requireRole(req, res, createRoles, action))) {
      return;
    }

    if (!hasOnlyAllowedFields(req.body, createFields)) {
      await audit(req, action, 'FAILURE', {
        reason: 'Request contains unsupported fields or an invalid body.',
      });
      return res.status(400).json({ message: 'Invalid company fields.' });
    }

    const company = new Company({
      ...req.body,
      status: req.body.status || 'Prospect',
    });

    await company.save();

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      after: company,
    });

    return res.status(201).json({ company });
  } catch (error) {
    try {
      await recordFailure(req, action, error);
    } catch (auditError) {
      return next(auditError);
    }

    if (error.code === 11000) {
      return res.status(409).json({ message: 'A company with this information already exists.' });
    }

    return res.status(validationStatus(error)).json({
      message: validationStatus(error) === 400
        ? 'Company validation failed.'
        : 'Unable to create company.',
    });
  }
});

// PATCH /api/companies/:id
router.patch('/:id', async (req, res, next) => {
  const action = 'COMPANY_UPDATE';
  let company;

  try {
    await audit(req, action, 'ATTEMPTED', {
      resourceId: req.params.id,
    });

    if (!(await requireRole(req, res, createRoles, action))) {
      return;
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      await audit(req, action, 'FAILURE', {
        resourceId: req.params.id,
        reason: 'Invalid company ID.',
      });
      return res.status(400).json({ message: 'Invalid company ID.' });
    }

    if (!hasOnlyAllowedFields(req.body, updateFields) ||
        Object.keys(req.body).length === 0) {
      await audit(req, action, 'FAILURE', {
        resourceId: req.params.id,
        reason: 'Request contains unsupported fields or no update fields.',
      });
      return res.status(400).json({ message: 'Invalid company fields.' });
    }

    company = await Company.findOne({
      _id: req.params.id,
      archivedAt: null,
    });

    if (!company) {
      await audit(req, action, 'FAILURE', {
        resourceId: req.params.id,
        reason: 'Company not found or archived.',
      });
      return res.status(404).json({ message: 'Company not found.' });
    }

    const before = company.toObject();

    for (const [field, value] of Object.entries(req.body)) {
      company.set(field, value);
    }

    await company.save();

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      before,
      after: company,
    });

    return res.status(200).json({ company });
  } catch (error) {
    try {
      await recordFailure(req, action, error, company?._id || req.params.id);
    } catch (auditError) {
      return next(auditError);
    }

    return res.status(validationStatus(error)).json({
      message: validationStatus(error) === 400
        ? 'Company validation failed.'
        : 'Unable to update company.',
    });
  }
});

module.exports = router;
