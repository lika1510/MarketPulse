
const express = require('express');
const mongoose = require('mongoose');
const Lead = require('../models/Lead');
const Company = require('../models/Company');
const Contact = require('../models/contacts');
const User = require('../models/User');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent } = require('../services/auditService');
const { createNotificationForUser } = require('../services/notificationService');

const router = express.Router();

const viewRoles = [
  'Admin',
  'Sales Manager',
  'Sales Representative',
  'Marketing Manager',
];

const manageRoles = ['Admin', 'Sales Manager'];

const allowedFields = [
  'companyId',
  'contactId',
  'assignedSalesRepresentativeId',
  'estimatedValue',
  'status',
];

const leadStatuses = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Converted',
  'Lost',
];

router.use(authenticate);

async function audit(req, action, outcome, details = {}) {
  return recordAuditEvent({
    actor: {
      userId: req.auth.userId,
      role: req.auth.role,
    },
    action,
    resourceType: 'LEAD',
    outcome,
    request: {
      requestId: req.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    },
    ...details,
  });
}

async function notifyAssignedRepresentative(userId) {
  try {
    await createNotificationForUser({ userId, type: 'NEW_LEAD_ASSIGNED' });
  } catch {
    // Keep a saved Lead successful if optional real-time notification delivery fails.
    console.error('Unable to persist a new-lead-assigned notification.');
  }
}

function validBody(body) {
  return (
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.keys(body).length > 0 &&
    Object.keys(body).every((field) => allowedFields.includes(field))
  );
}

function visibleLeadFilter(req) {
  if (req.auth.role === 'Sales Representative') {
    return {
      assignedSalesRepresentativeId: req.auth.userId,
    };
  }

  return {};
}

async function canAccessCompany(req, companyId) {
  if (!mongoose.isValidObjectId(companyId)) return false;

  const filter = {
    _id: companyId,
    archivedAt: null,
  };

  if (req.auth.role === 'Sales Representative') {
    filter.assignedSalesRepresentativeId = req.auth.userId;
  }

  return Boolean(await Company.findOne(filter));
}

async function validLeadReferences(data) {
  const company = await Company.findOne({
    _id: data.companyId,
    archivedAt: null,
  });

  if (!company) {
    return 'An active company must be selected.';
  }

  const contact = await Contact.findById(data.contactId);

  if (
    !contact ||
    String(contact.companyId) !== String(data.companyId)
  ) {
    return 'The contact must belong to the selected company.';
  }

  const representative = await User.findOne({
    _id: data.assignedSalesRepresentativeId,
    role: 'Sales Representative',
  });

  if (!representative) {
    return 'A valid Sales Representative must be assigned.';
  }

  return null;
}

// GET /api/leads
router.get('/', async (req, res, next) => {
  try {
    if (!viewRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const leads = await Lead.find(visibleLeadFilter(req))
      .populate('companyId', 'companyName')
      .populate('contactId', 'firstName lastName email')
      .populate(
        'assignedSalesRepresentativeId',
        'firstName lastName email',
      )
      .sort({ createdAt: -1 });

    return res.status(200).json({ leads });
  } catch (error) {
    return next(error);
  }
});

// GET /api/leads/:id
router.get('/:id', async (req, res, next) => {
  try {
    if (!viewRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid lead ID.' });
    }

    const lead = await Lead.findOne({
      _id: req.params.id,
      ...visibleLeadFilter(req),
    })
      .populate('companyId', 'companyName')
      .populate('contactId', 'firstName lastName email')
      .populate(
        'assignedSalesRepresentativeId',
        'firstName lastName email',
      );

    if (!lead) {
      return res.status(404).json({ message: 'Lead not found.' });
    }

    return res.status(200).json({ lead });
  } catch (error) {
    return next(error);
  }
});

// POST /api/leads
router.post('/', async (req, res, next) => {
  const action = 'LEAD_CREATION';
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED');

    if (!manageRoles.includes(req.auth.role)) {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (
      !validBody(req.body) ||
      !['companyId', 'contactId', 'assignedSalesRepresentativeId',
        'estimatedValue', 'status'].every(
        (field) => Object.hasOwn(req.body, field),
      )
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid lead fields.',
      });

      return res.status(400).json({ message: 'Invalid lead fields.' });
    }

    if (
      !mongoose.isValidObjectId(req.body.companyId) ||
      !mongoose.isValidObjectId(req.body.contactId) ||
      !mongoose.isValidObjectId(req.body.assignedSalesRepresentativeId)
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid reference ID.',
      });

      return res.status(400).json({ message: 'Invalid reference ID.' });
    }

    if (
      typeof req.body.estimatedValue !== 'number' ||
      !Number.isFinite(req.body.estimatedValue) ||
      req.body.estimatedValue < 0 ||
      !leadStatuses.includes(req.body.status)
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid lead value or status.',
      });

      return res.status(400).json({
        message: 'Invalid estimated value or lead status.',
      });
    }

    const referenceError = await validLeadReferences(req.body);

    if (referenceError) {
      await audit(req, action, 'FAILURE', {
        reason: referenceError,
      });

      return res.status(400).json({ message: referenceError });
    }

    const lead = new Lead(req.body);

    await lead.save();
    saved = true;
    await notifyAssignedRepresentative(lead.assignedSalesRepresentativeId);

    await audit(req, action, 'SUCCESS', {
      resourceId: lead._id,
      after: lead,
    });

    return res.status(201).json({ lead });
  } catch (error) {
    if (saved) return next(error);

    try {
      await audit(req, action, 'FAILURE', {
        reason: error.message,
      });
    } catch (auditError) {
      return next(auditError);
    }

    return res.status(
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError ? 400 : 500,
    ).json({ message: 'Unable to create lead.' });
  }
});

// PATCH /api/leads/:id
router.patch('/:id', async (req, res, next) => {
  const action = 'LEAD_UPDATE';
  let saved = false;

  try {
    await audit(req, action, 'ATTEMPTED', {
      resourceId: req.params.id,
    });

    if (!manageRoles.includes(req.auth.role) &&
        req.auth.role !== 'Sales Representative') {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid lead ID.',
      });

      return res.status(400).json({ message: 'Invalid lead ID.' });
    }

    if (!validBody(req.body)) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid lead fields.',
      });

      return res.status(400).json({ message: 'Invalid lead fields.' });
    }

    // Sales Representatives cannot change lead assignment.
    if (
      req.auth.role === 'Sales Representative' &&
      Object.hasOwn(req.body, 'assignedSalesRepresentativeId')
    ) {
      await audit(req, action, 'DENIED', {
        reason: 'Sales Representatives cannot reassign leads.',
      });

      return res.status(403).json({
        message: 'You cannot reassign a lead.',
      });
    }

    if (
      req.auth.role === 'Sales Representative' &&
      (Object.hasOwn(req.body, 'companyId') || Object.hasOwn(req.body, 'contactId'))
    ) {
      await audit(req, action, 'DENIED', {
        reason: 'Sales Representatives cannot change Lead account or Contact references.',
      });

      return res.status(403).json({
        message: 'You cannot change a Lead company or contact.',
      });
    }

    const lead = await Lead.findOne({
      _id: req.params.id,
      ...visibleLeadFilter(req),
    });

    if (!lead) {
      await audit(req, action, 'FAILURE', {
        reason: 'Lead not found or not assigned to this representative.',
      });

      return res.status(404).json({ message: 'Lead not found.' });
    }

    const updatedData = {
      companyId: req.body.companyId || lead.companyId,
      contactId: req.body.contactId || lead.contactId,
      assignedSalesRepresentativeId:
        req.body.assignedSalesRepresentativeId ||
        lead.assignedSalesRepresentativeId,
      estimatedValue: Object.hasOwn(req.body, 'estimatedValue')
        ? req.body.estimatedValue
        : lead.estimatedValue,
      status: req.body.status || lead.status,
    };

    if (
      req.body.estimatedValue !== undefined &&
      (
        typeof req.body.estimatedValue !== 'number' ||
        !Number.isFinite(req.body.estimatedValue) ||
        req.body.estimatedValue < 0
      )
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid estimated value.',
      });

      return res.status(400).json({
        message: 'Estimated value must be a non-negative number.',
      });
    }

    if (
      req.body.status !== undefined &&
      !leadStatuses.includes(req.body.status)
    ) {
      await audit(req, action, 'FAILURE', {
        reason: 'Invalid lead status.',
      });

      return res.status(400).json({ message: 'Invalid lead status.' });
    }

    if (
      req.body.companyId !== undefined ||
      req.body.contactId !== undefined ||
      req.body.assignedSalesRepresentativeId !== undefined
    ) {
      if (
        !mongoose.isValidObjectId(updatedData.companyId) ||
        !mongoose.isValidObjectId(updatedData.contactId) ||
        !mongoose.isValidObjectId(
          updatedData.assignedSalesRepresentativeId,
        )
      ) {
        await audit(req, action, 'FAILURE', {
          reason: 'Invalid reference ID.',
        });

        return res.status(400).json({ message: 'Invalid reference ID.' });
      }

      const referenceError = await validLeadReferences(updatedData);

      if (referenceError) {
        await audit(req, action, 'FAILURE', {
          reason: referenceError,
        });

        return res.status(400).json({ message: referenceError });
      }
    }

    const before = lead.toObject();

    for (const [field, value] of Object.entries(req.body)) {
      lead.set(field, value);
    }

    await lead.save();
    saved = true;

    if (String(before.assignedSalesRepresentativeId) !== String(lead.assignedSalesRepresentativeId)) {
      await notifyAssignedRepresentative(lead.assignedSalesRepresentativeId);
    }

    await audit(req, action, 'SUCCESS', {
      resourceId: lead._id,
      before,
      after: lead,
    });

    return res.status(200).json({ lead });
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

    return res.status(
      error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError ? 400 : 500,
    ).json({ message: 'Unable to update lead.' });
  }
});

module.exports = router;
