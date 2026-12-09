
const express = require('express');
const mongoose = require('mongoose');
const Contact = require('../models/contacts');
const Company = require('../models/Company');
const Lead = require('../models/Lead');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();

const allowedRoles = [
  'Admin',
  'Sales Manager',
  'Sales Representative',
  'Marketing Manager',
];

const editableRoles = ['Admin', 'Sales Manager'];

const allowedFields = [
  'firstName',
  'lastName',
  'email',
  'phone',
  'designation',
  'companyId',
];

router.use(authenticate);

async function audit(req, action, outcome, details = {}) {
  return recordAuditEvent({
    actor: {
      userId: req.auth.userId,
      role: req.auth.role,
    },
    action,
    resourceType: 'CONTACT',
    outcome,
    request: {
      requestId: req.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    },
    ...details,
  });
}

function validBody(body, requireAll = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return false;
  }

  const fields = Object.keys(body);

  if (
    fields.length === 0 ||
    !fields.every((field) => allowedFields.includes(field))
  ) {
    return false;
  }

  if (requireAll) {
    return ['firstName', 'lastName', 'email', 'companyId']
      .every((field) => fields.includes(field));
  }

  return true;
}

async function visibleCompanyFilter(req) {
  const filter = { archivedAt: null };

  if (req.auth.role === 'Sales Representative') {
    filter.assignedSalesRepresentativeId = req.auth.userId;
  }

  return filter;
}

async function canAccessCompany(req, companyId) {
  if (!mongoose.isValidObjectId(companyId)) return false;

  const filter = await visibleCompanyFilter(req);
  filter._id = companyId;

  return Boolean(await Company.findOne(filter));
}

// GET /api/contacts
router.get('/', async (req, res, next) => {
  try {
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const companyFilter = await visibleCompanyFilter(req);
    const companies = await Company.find(companyFilter).select('_id');

    const contacts = await Contact.find({
      companyId: { $in: companies.map((company) => company._id) },
    }).sort({ createdAt: -1 });

    return res.status(200).json({ contacts });
  } catch (error) {
    return next(error);
  }
});

// GET /api/contacts/:id
router.get('/:id', async (req, res, next) => {
  try {
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid contact ID.' });
    }

    const contact = await Contact.findById(req.params.id);

    if (!contact || !(await canAccessCompany(req, contact.companyId))) {
      return res.status(404).json({ message: 'Contact not found.' });
    }

    return res.status(200).json({ contact });
  } catch (error) {
    return next(error);
  }
});

// POST /api/contacts
router.post('/', async (req, res, next) => {
  const action = 'CONTACT_CREATION';
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED');

    if (!editableRoles.includes(req.auth.role)) {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!validBody(req.body, true)) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid contact fields.',
      });
      return res.status(400).json({ message: 'Invalid contact fields.' });
    }

    if (!(await canAccessCompany(req, req.body.companyId))) {
      await audit(req, action, 'FAILURE', {
        reason: 'Company not found or not accessible.',
      });
      return res.status(404).json({ message: 'Company not found.' });
    }

    const contact = new Contact(req.body);
    await contact.save();
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: contact._id,
      after: contact,
    });

    return res.status(201).json({ contact });
  } catch (error) {
    if (saved) return next(error);

    try {
      await audit(req, action, 'FAILURE', {
        reason: error.message,
      });
    } catch (auditError) {
      return next(auditError);
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'This email already exists for the selected company.',
      });
    }

    return res.status(
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError ? 400 : 500,
    ).json({ message: 'Unable to create contact.' });
  }
});

// PATCH /api/contacts/:id
router.patch('/:id', async (req, res, next) => {
  const action = 'CONTACT_UPDATE';
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', {
      resourceId: req.params.id,
    });

    if (!editableRoles.includes(req.auth.role)) {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid contact ID.',
      });
      return res.status(400).json({ message: 'Invalid contact ID.' });
    }

    if (!validBody(req.body)) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid contact fields.',
      });
      return res.status(400).json({ message: 'Invalid contact fields.' });
    }

    const contact = await Contact.findById(req.params.id);

    if (
      !contact ||
      !(await canAccessCompany(req, contact.companyId))
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Contact not found or not accessible.',
      });
      return res.status(404).json({ message: 'Contact not found.' });
    }

    if (
      req.body.companyId &&
      !(await canAccessCompany(req, req.body.companyId))
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Target company not found or not accessible.',
      });
      return res.status(404).json({ message: 'Company not found.' });
    }

    if (
      req.body.companyId &&
      String(req.body.companyId) !== String(contact.companyId) &&
      await Lead.exists({ contactId: contact._id })
    ) {
      await audit(req, action, 'FAILURE', {
        resourceId: contact._id,
        reason: 'Contact is referenced by Leads and cannot be moved to another Company.',
      });
      return res.status(409).json({ message: 'This Contact is referenced by Leads and cannot be moved to another Company.' });
    }

    const before = contact.toObject();

    for (const [field, value] of Object.entries(req.body)) {
      contact.set(field, value);
    }

    await contact.save();
    saved = true;

    await audit(req, action, 'SUCCESS', {
      resourceId: contact._id,
      before,
      after: contact,
    });

    return res.status(200).json({ contact });
  } catch (error) {
    if (saved) return next(error);

    try {
      await audit(req, action, 'FAILURE', {
        resourceId: req.params.id,
        reason: error.message,
      });
    } catch (auditError) {
      return next(auditError);
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'This email already exists for the selected company.',
      });
    }

    return res.status(
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError ? 400 : 500,
    ).json({ message: 'Unable to update contact.' });
  }
});

router.delete('/:id', async (req, res, next) => {
  const action = 'CONTACT_DELETION';
  try {
    await audit(req, action, 'ATTEMPTED', { resourceId: req.params.id });
    if (!editableRoles.includes(req.auth.role)) {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid contact ID.' });
      return res.status(400).json({ message: 'Invalid contact ID.' });
    }
    const contact = await Contact.findById(req.params.id);
    if (!contact || !(await canAccessCompany(req, contact.companyId))) {
      await audit(req, action, 'FAILURE', { reason: 'Contact not found or not accessible.' });
      return res.status(404).json({ message: 'Contact not found.' });
    }
    if (await Lead.exists({ contactId: contact._id })) {
      await audit(req, action, 'FAILURE', { resourceId: contact._id, reason: 'Contact is referenced by one or more Leads.' });
      return res.status(409).json({ message: 'This Contact is referenced by Leads and cannot be deleted.' });
    }
    const before = contact.toObject();
    await contact.deleteOne();
    await audit(req, action, 'SUCCESS', { resourceId: contact._id, before });
    return res.status(200).json({ message: 'Contact deleted.' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;

