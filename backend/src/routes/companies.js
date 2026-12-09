
const express = require('express');
const mongoose = require('mongoose');
const Company = require('../models/Company');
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

const updateFields = [...createFields];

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

function companyForViewer(company, role) {
  if (!['Sales Representative', 'Marketing Manager'].includes(role)) return company;
  const record = typeof company.toObject === 'function' ? company.toObject() : { ...company };
  delete record.archiveRequests;
  return record;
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

  res.status(403).json({
    message: 'You are not allowed to perform this action.',
  });

  return false;
}

async function recordFailure(req, action, error, resourceId) {
  await audit(req, action, 'FAILURE', {
    resourceId,
    reason: error.message,
  });
}

router.use(authenticate);

// GET /api/companies/archive-requests/mine
// Sales Managers can track their requests, including requests for archived Companies.
router.get('/archive-requests/mine', async (req, res, next) => {
  try {
    if (req.auth.role !== 'Sales Manager') {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const companies = await Company.find({
      'archiveRequests.requestedByUserId': req.auth.userId,
    })
      .select('companyName archiveRequests')
      .lean();

    const requests = companies.flatMap((company) =>
      (company.archiveRequests || [])
        .filter((request) => String(request.requestedByUserId) === req.auth.userId)
        .map((request) => ({
          companyId: company._id,
          companyName: company.companyName,
          requestId: request._id,
          reason: request.reason,
          status: request.status,
          requestedAt: request.requestedAt,
          decidedAt: request.decidedAt,
        })),
    );

    return res.status(200).json({ requests });
  } catch (error) {
    return next(error);
  }
});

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

    return res.status(200).json({
      companies: companies.map((company) => companyForViewer(company, req.auth.role)),
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/companies/archived
// Archived records remain discoverable so Admins can restore them after reload.
router.get('/archived', async (req, res, next) => {
  const action = 'COMPANY_ARCHIVED_LIST_READ';
  try {
    if (req.auth.role !== 'Admin') {
      await audit(req, action, 'DENIED', { reason: 'Only Admins may view archived Companies.' });
      return res.status(403).json({ message: 'Access denied.' });
    }

    const companies = await Company.find({
      archivedAt: { $exists: true, $ne: null },
    }).sort({ archivedAt: -1 });

    await audit(req, action, 'SUCCESS', {
      reason: 'Admin viewed archived Companies.',
    });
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

    const companyFilter = {
      _id: req.params.id,
      archivedAt: null,
    };
    if (req.auth.role === 'Sales Representative') {
      companyFilter.assignedSalesRepresentativeId = req.auth.userId;
    }

    const company = await Company.findOne(companyFilter);

    if (!company) {
      return res.status(404).json({ message: 'Company not found.' });
    }

    return res.status(200).json({ company: companyForViewer(company, req.auth.role) });
  } catch (error) {
    return next(error);
  }
});

// POST /api/companies
router.post('/', async (req, res, next) => {
  const action = 'COMPANY_CREATION';
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED');

    if (!(await requireRole(req, res, createRoles, action))) return;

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
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      after: company,
    });

    return res.status(201).json({ company });
  } catch (error) {
    if (saved) return next(error);

    try {
      await recordFailure(req, action, error);
    } catch (auditError) {
      return next(auditError);
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'A company with this information already exists.',
      });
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
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', {
      resourceId: req.params.id,
    });

    if (!(await requireRole(req, res, createRoles, action))) return;

    if (!mongoose.isValidObjectId(req.params.id)) {
      await audit(req, action, 'FAILURE', {
        resourceId: req.params.id,
        reason: 'Invalid company ID.',
      });

      return res.status(400).json({ message: 'Invalid company ID.' });
    }

    if (
      !hasOnlyAllowedFields(req.body, updateFields) ||
      Object.keys(req.body).length === 0
    ) {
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
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      before,
      after: company,
    });

    return res.status(200).json({ company });
  } catch (error) {
    if (saved) return next(error);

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

// POST /api/companies/:id/archive-requests
// Sales Manager submits an archive request.
router.post('/:id/archive-requests', async (req, res, next) => {
  const action = 'COMPANY_ARCHIVE_REQUEST';
  const resourceId = req.params.id;
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', { resourceId });

    if (!(await requireRole(req, res, ['Sales Manager'], action))) return;

    if (!mongoose.isValidObjectId(resourceId)) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Invalid company ID.',
      });

      return res.status(400).json({ message: 'Invalid company ID.' });
    }

    const reason = typeof req.body?.reason === 'string'
      ? req.body.reason.trim()
      : '';

    if (!reason) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'An archive request reason is required.',
      });

      return res.status(400).json({
        message: 'An archive request reason is required.',
      });
    }

    const company = await Company.findOne({
      _id: resourceId,
      archivedAt: null,
    });

    if (!company) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Company not found or already archived.',
      });

      return res.status(404).json({
        message: 'Active company not found.',
      });
    }

    const before = company.toObject();

    company.archiveRequests.push({
      requestedByUserId: req.auth.userId,
      reason,
      status: 'Pending',
    });

    await company.save();
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      before,
      after: company,
      reason,
    });

    return res.status(201).json({
      message: 'Archive request submitted.',
      company,
    });
  } catch (error) {
    if (saved) return next(error);

    try {
      await recordFailure(req, action, error, resourceId);
    } catch (auditError) {
      return next(auditError);
    }

    return res.status(validationStatus(error)).json({
      message: validationStatus(error) === 400
        ? 'Archive request validation failed.'
        : 'Unable to submit archive request.',
    });
  }
});

// PATCH /api/companies/:id/archive-requests/:requestId
// Admin approves or rejects an archive request.
router.patch('/:id/archive-requests/:requestId', async (req, res, next) => {
  const action = 'COMPANY_ARCHIVE_REQUEST_DECISION';
  const resourceId = req.params.id;
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', { resourceId });

    if (!(await requireRole(req, res, ['Admin'], action))) return;

    if (
      !mongoose.isValidObjectId(resourceId) ||
      !mongoose.isValidObjectId(req.params.requestId)
    ) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Invalid company or archive request ID.',
      });

      return res.status(400).json({
        message: 'Invalid company or archive request ID.',
      });
    }

    const decision = req.body?.decision;

    if (!['Approved', 'Rejected'].includes(decision)) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Decision must be Approved or Rejected.',
      });

      return res.status(400).json({
        message: 'Decision must be Approved or Rejected.',
      });
    }

    const company = await Company.findById(resourceId);

    if (!company) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Company not found.',
      });

      return res.status(404).json({ message: 'Company not found.' });
    }

    const archiveRequest = company.archiveRequests.id(
      req.params.requestId,
    );

    if (!archiveRequest) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Archive request not found.',
      });

      return res.status(404).json({
        message: 'Archive request not found.',
      });
    }

    if (archiveRequest.status !== 'Pending') {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Archive request has already been decided.',
      });

      return res.status(409).json({
        message: 'This archive request has already been decided.',
      });
    }

    if (decision === 'Approved' && company.archivedAt) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Company is already archived.',
      });

      return res.status(409).json({
        message: 'Company is already archived.',
      });
    }

    const before = company.toObject();

    archiveRequest.status = decision;
    archiveRequest.decidedByUserId = req.auth.userId;
    archiveRequest.decidedAt = new Date();

    if (decision === 'Approved') {
      company.archivedAt = new Date();
      company.archivedByUserId = req.auth.userId;
    }

    await company.save();
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      before,
      after: company,
      reason: `Archive request ${decision.toLowerCase()}.`,
    });

    return res.status(200).json({
      message: `Archive request ${decision.toLowerCase()}.`,
      company,
    });
  } catch (error) {
    if (saved) return next(error);

    try {
      await recordFailure(req, action, error, resourceId);
    } catch (auditError) {
      return next(auditError);
    }

    return res.status(validationStatus(error)).json({
      message: validationStatus(error) === 400
        ? 'Archive decision validation failed.'
        : 'Unable to decide archive request.',
    });
  }
});

// POST /api/companies/:id/archive
// Admin directly archives an active company.
router.post('/:id/archive', async (req, res, next) => {
  const action = 'COMPANY_DIRECT_ARCHIVE';
  const resourceId = req.params.id;
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', { resourceId });

    if (!(await requireRole(req, res, ['Admin'], action))) return;

    if (!mongoose.isValidObjectId(resourceId)) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Invalid company ID.',
      });

      return res.status(400).json({ message: 'Invalid company ID.' });
    }

    const company = await Company.findOne({
      _id: resourceId,
      archivedAt: null,
    });

    if (!company) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Active company not found.',
      });

      return res.status(404).json({
        message: 'Active company not found.',
      });
    }

    const before = company.toObject();

    company.archivedAt = new Date();
    company.archivedByUserId = req.auth.userId;

    await company.save();
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      before,
      after: company,
    });

    return res.status(200).json({
      message: 'Company archived.',
      company,
    });
  } catch (error) {
    if (saved) return next(error);

    try {
      await recordFailure(req, action, error, resourceId);
    } catch (auditError) {
      return next(auditError);
    }

    return res.status(validationStatus(error)).json({
      message: validationStatus(error) === 400
        ? 'Company archive validation failed.'
        : 'Unable to archive company.',
    });
  }
});

// POST /api/companies/:id/restore
// Only Admin can restore an archived company.
router.post('/:id/restore', async (req, res, next) => {
  const action = 'COMPANY_RESTORE';
  const resourceId = req.params.id;
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', { resourceId });

    if (!(await requireRole(req, res, ['Admin'], action))) return;

    if (!mongoose.isValidObjectId(resourceId)) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Invalid company ID.',
      });

      return res.status(400).json({ message: 'Invalid company ID.' });
    }

    const company = await Company.findOne({
      _id: resourceId,
      archivedAt: { $exists: true, $ne: null },
    });

    if (!company) {
      await audit(req, action, 'FAILURE', {
        resourceId,
        reason: 'Archived company not found.',
      });

      return res.status(404).json({
        message: 'Archived company not found.',
      });
    }

    const before = company.toObject();

    company.archivedAt = undefined;
    company.archivedByUserId = undefined;

    await company.save();
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: company._id,
      before,
      after: company,
    });

    return res.status(200).json({
      message: 'Company restored.',
      company,
    });
  } catch (error) {
    if (saved) return next(error);

    try {
      await recordFailure(req, action, error, resourceId);
    } catch (auditError) {
      return next(auditError);
    }

    return res.status(validationStatus(error)).json({
      message: validationStatus(error) === 400
        ? 'Company restore validation failed.'
        : 'Unable to restore company.',
    });
  }
});

module.exports = router;
