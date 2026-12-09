const express = require('express');
const mongoose = require('mongoose');
const Task = require('../models/Task');
const Company = require('../models/Company');
const Lead = require('../models/Lead');
const User = require('../models/User');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();
const taskStatuses = ['Pending', 'In Progress', 'Completed'];
const managerRoles = ['Admin', 'Sales Manager'];
const taskRoles = ['Admin', 'Sales Manager', 'Sales Representative'];
const allowedFields = ['assignedToUserId', 'companyId', 'leadId', 'dueAt', 'status'];

router.use(authenticate);

async function audit(req, action, outcome, details = {}) {
  return recordAuditEvent({
    actor: { userId: req.auth.userId, role: req.auth.role },
    action,
    resourceType: 'TASK',
    outcome,
    request: {
      requestId: req.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    },
    ...details,
  });
}

function validBody(body) {
  return Boolean(
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.keys(body).length > 0 &&
    Object.keys(body).every((field) => allowedFields.includes(field)),
  );
}

function parseDueAt(value) {
  if (value == null || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function populateTaskQuery(query) {
  return query
    .populate('assignedToUserId', 'email role')
    .populate('companyId', 'companyName archivedAt')
    .populate({
      path: 'leadId',
      select: 'companyId contactId estimatedValue status',
      populate: [
        { path: 'companyId', select: 'companyName archivedAt' },
        { path: 'contactId', select: 'firstName lastName email' },
      ],
    });
}

async function validateReferences(req, data) {
  if (!data.companyId && !data.leadId) {
    return 'A Task must reference a Company, a Lead, or both.';
  }

  if (data.companyId && !mongoose.isValidObjectId(data.companyId)) {
    return 'Invalid Company reference.';
  }
  if (data.leadId && !mongoose.isValidObjectId(data.leadId)) {
    return 'Invalid Lead reference.';
  }
  if (!mongoose.isValidObjectId(data.assignedToUserId)) {
    return 'A valid assigned User is required.';
  }

  const [company, lead, assignee] = await Promise.all([
    data.companyId ? Company.findById(data.companyId).select('_id') : null,
    data.leadId
      ? (req.auth.role === 'Sales Representative'
        ? Lead.findOne({ _id: data.leadId, assignedSalesRepresentativeId: req.auth.userId })
        : Lead.findById(data.leadId)).select('companyId')
      : null,
    req.auth.role === 'Sales Manager'
      ? User.findOne({ _id: data.assignedToUserId, role: 'Sales Representative' }).select('_id')
      : User.findById(data.assignedToUserId).select('_id'),
  ]);

  if (data.companyId && !company) {
    return 'The referenced Company does not exist or is not accessible.';
  }
  if (data.leadId && !lead) {
    return 'The referenced Lead does not exist or is not accessible.';
  }
  if (!assignee) {
    return req.auth.role === 'Sales Manager'
      ? 'Tasks can only be assigned to a Sales Representative.'
      : 'The assigned User does not exist.';
  }
  if (company && lead && String(lead.companyId) !== String(data.companyId)) {
    return 'The Lead must belong to the selected Company.';
  }

  if (req.auth.role === 'Sales Representative' && data.companyId) {
    const visibleCompany = await Company.findOne({
      _id: data.companyId,
      assignedSalesRepresentativeId: req.auth.userId,
    }).select('_id');
    if (!visibleCompany) return 'The referenced Company is not accessible.';
  }

  return null;
}

router.get('/', async (req, res, next) => {
  try {
    if (!taskRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const filter = {};
    if (req.auth.role === 'Sales Representative') {
      filter.assignedToUserId = req.auth.userId;
    } else if (req.auth.role === 'Sales Manager') {
      if (req.query.assignedToUserId) {
        const representative = mongoose.isValidObjectId(req.query.assignedToUserId)
          ? await User.findOne({ _id: req.query.assignedToUserId, role: 'Sales Representative' }).select('_id')
          : null;
        if (!representative) return res.status(400).json({ message: 'Invalid task assignee filter.' });
        filter.assignedToUserId = req.query.assignedToUserId;
      } else {
        const representatives = await User.find({ role: 'Sales Representative' }).select('_id');
        filter.assignedToUserId = { $in: representatives.map((user) => user._id) };
      }
    }

    if (req.query.status) {
      if (!taskStatuses.includes(req.query.status)) {
        return res.status(400).json({ message: 'Invalid task status filter.' });
      }
      filter.status = req.query.status;
    }

    if (req.query.assignedToUserId) {
      if (!mongoose.isValidObjectId(req.query.assignedToUserId)) {
        return res.status(400).json({ message: 'Invalid User filter.' });
      }
      if (
        req.auth.role === 'Sales Representative' &&
        req.query.assignedToUserId !== req.auth.userId
      ) {
        return res.status(403).json({ message: 'Access denied.' });
      }
      if (req.auth.role === 'Sales Manager' && !filter.assignedToUserId) {
        const representative = await User.findOne({
          _id: req.query.assignedToUserId,
          role: 'Sales Representative',
        }).select('_id');
        if (!representative) return res.status(400).json({ message: 'Invalid task assignee filter.' });
      }
      filter.assignedToUserId = req.query.assignedToUserId;
    }

    if (req.query.overdue !== undefined) {
      if (!['true', 'false'].includes(req.query.overdue)) {
        return res.status(400).json({ message: 'Invalid overdue filter.' });
      }
      const now = new Date();
      if (req.query.overdue === 'true') {
        filter.status = { $ne: 'Completed' };
        if (req.query.status) filter.status.$eq = req.query.status;
        filter.dueAt = { $lt: now };
      } else {
        filter.$or = [
          { status: 'Completed' },
          { dueAt: { $exists: false } },
          { dueAt: null },
          { dueAt: { $gte: now } },
        ];
      }
    }

    const tasks = await populateTaskQuery(Task.find(filter)).sort({ dueAt: 1, createdAt: -1 });
    return res.status(200).json({ tasks });
  } catch (error) {
    return next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!taskRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID.' });
    }

    const filter = { _id: req.params.id };
    if (req.auth.role === 'Sales Representative') {
      filter.assignedToUserId = req.auth.userId;
    }
    const task = await populateTaskQuery(Task.findOne(filter));
    if (!task) return res.status(404).json({ message: 'Task not found.' });
    if (
      req.auth.role === 'Sales Manager' &&
      !(await User.findOne({ _id: task.assignedToUserId, role: 'Sales Representative' }).select('_id'))
    ) {
      return res.status(404).json({ message: 'Task not found.' });
    }
    return res.status(200).json({ task });
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  const action = 'TASK_CREATION';
  let saved = false;
  try {
    await audit(req, action, 'ATTEMPTED');
    if (!taskRoles.includes(req.auth.role)) {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }
    if (!validBody(req.body) || !Object.hasOwn(req.body, 'status')) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid task fields.' });
      return res.status(400).json({ message: 'Invalid task fields.' });
    }
    if (!taskStatuses.includes(req.body.status)) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid task status.' });
      return res.status(400).json({ message: 'Invalid task status.' });
    }
    const dueAt = Object.hasOwn(req.body, 'dueAt') ? parseDueAt(req.body.dueAt) : null;
    if (dueAt === undefined) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid task due date.' });
      return res.status(400).json({ message: 'Invalid task due date.' });
    }

    let assignedToUserId;
    if (req.auth.role === 'Sales Representative') {
      if (
        req.body.assignedToUserId &&
        req.body.assignedToUserId !== req.auth.userId
      ) {
        await audit(req, action, 'DENIED', { reason: 'Representatives create tasks assigned to themselves.' });
        return res.status(403).json({ message: 'You can only assign a Task to yourself.' });
      }
      assignedToUserId = req.auth.userId;
    } else {
      assignedToUserId = req.body.assignedToUserId;
    }

    const data = {
      companyId: req.body.companyId || undefined,
      leadId: req.body.leadId || undefined,
      assignedToUserId,
      dueAt,
      status: req.body.status,
    };
    const referenceError = await validateReferences(req, data);
    if (referenceError) {
      await audit(req, action, 'FAILURE', { reason: referenceError });
      return res.status(400).json({ message: referenceError });
    }

    const task = new Task(data);
    await task.save();
    saved = true;
    await audit(req, action, 'SUCCESS', { resourceId: task._id, after: task });
    return res.status(201).json({ task });
  } catch (error) {
    if (saved) return next(error);
    try {
      await audit(req, action, 'FAILURE', { reason: error.message });
    } catch (auditError) {
      return next(auditError);
    }
    return res.status(error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError ? 400 : 500)
      .json({ message: 'Unable to create Task.' });
  }
});

router.patch('/:id', async (req, res, next) => {
  const action = 'TASK_UPDATE';
  let saved = false;
  try {
    await audit(req, action, 'ATTEMPTED', { resourceId: req.params.id });
    if (!taskRoles.includes(req.auth.role)) {
      await audit(req, action, 'DENIED');
      return res.status(403).json({ message: 'Access denied.' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      await audit(req, action, 'FAILURE', { resourceId: req.params.id, reason: 'Invalid task ID.' });
      return res.status(400).json({ message: 'Invalid task ID.' });
    }
    if (!validBody(req.body)) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid task fields.' });
      return res.status(400).json({ message: 'Invalid task fields.' });
    }
    if (req.auth.role === 'Sales Representative' && Object.hasOwn(req.body, 'assignedToUserId')) {
      await audit(req, action, 'DENIED', { reason: 'Representatives cannot reassign Tasks.' });
      return res.status(403).json({ message: 'You cannot reassign a Task.' });
    }

    const filter = { _id: req.params.id };
    if (req.auth.role === 'Sales Representative') filter.assignedToUserId = req.auth.userId;
    const task = await Task.findOne(filter);
    if (!task) {
      await audit(req, action, 'FAILURE', { reason: 'Task not found or not assigned to this User.' });
      return res.status(404).json({ message: 'Task not found.' });
    }
    if (
      req.auth.role === 'Sales Manager' &&
      !(await User.findOne({ _id: task.assignedToUserId, role: 'Sales Representative' }).select('_id'))
    ) {
      await audit(req, action, 'FAILURE', { reason: 'Task is outside the Sales Manager team scope.' });
      return res.status(404).json({ message: 'Task not found.' });
    }

    if (Object.hasOwn(req.body, 'status') && !taskStatuses.includes(req.body.status)) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid task status.' });
      return res.status(400).json({ message: 'Invalid task status.' });
    }
    const dueAt = Object.hasOwn(req.body, 'dueAt') ? parseDueAt(req.body.dueAt) : task.dueAt;
    if (dueAt === undefined) {
      await audit(req, action, 'FAILURE', { reason: 'Invalid task due date.' });
      return res.status(400).json({ message: 'Invalid task due date.' });
    }

    const data = {
      companyId: Object.hasOwn(req.body, 'companyId') ? req.body.companyId || undefined : task.companyId,
      leadId: Object.hasOwn(req.body, 'leadId') ? req.body.leadId || undefined : task.leadId,
      assignedToUserId: req.auth.role === 'Sales Representative'
        ? req.auth.userId
        : (req.body.assignedToUserId || task.assignedToUserId),
      dueAt,
      status: req.body.status || task.status,
    };
    const referencesChanged = ['companyId', 'leadId', 'assignedToUserId'].some((field) => Object.hasOwn(req.body, field));
    if (referencesChanged) {
      const referenceError = await validateReferences(req, data);
      if (referenceError) {
        await audit(req, action, 'FAILURE', { reason: referenceError });
        return res.status(400).json({ message: referenceError });
      }
    }

    const before = task.toObject();
    for (const [field, value] of Object.entries(req.body)) task.set(field, field === 'dueAt' ? dueAt : value);
    await task.save();
    saved = true;
    await audit(req, action, 'SUCCESS', { resourceId: task._id, before, after: task });
    return res.status(200).json({ task });
  } catch (error) {
    if (saved) return next(error);
    try {
      await audit(req, action, 'FAILURE', { resourceId: req.params.id, reason: error.message });
    } catch (auditError) {
      return next(auditError);
    }
    return res.status(error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError ? 400 : 500)
      .json({ message: 'Unable to update Task.' });
  }
});

module.exports = router;
