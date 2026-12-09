
const express = require('express');
const mongoose = require('mongoose');
const Activity = require('../models/Activity');
const Company = require('../models/Company');
const authenticate = require('../middleware/authenticate');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();

const INTENT_POINTS = {
  HomepageView: 5,
  ProductView: 10,
  PricingView: 20,
  BrochureDownload: 15,
  ContactFormSubmission: 30,
};

// Existing RepeatedVisit rows are included only when reconciling scores on
// transaction-unsupported deployments. New client-submitted repeats are rejected.
const STORED_EVENT_POINTS = { ...INTENT_POINTS, RepeatedVisit: 10 };

function isDuplicateEvent(error) {
  return error?.code === 11000;
}

function isTransactionUnsupported(error) {
  const candidates = [error, error?.cause, error?.originalError, error?.errorResponse];
  return candidates.some((candidate) =>
    candidate?.code === 20 ||
    /transaction numbers are only allowed on a replica set member or mongos/i.test(candidate?.message || ''),
  );
}

function activityCompanyFilter(req, companyId) {
  const filter = { _id: companyId, archivedAt: null };
  if (req.auth.role === 'Sales Representative') {
    filter.assignedSalesRepresentativeId = req.auth.userId;
  }
  return filter;
}

function scorePointsPipeline(points) {
  return [{
    $set: {
      intentScore: {
        $min: [
          100,
          { $add: [{ $ifNull: ['$intentScore', 0] }, points] },
        ],
      },
    },
  }];
}

function scoreReconciliationPipeline(score) {
  return [{
    $set: {
      // `$max` prevents a stale concurrent reconciliation from lowering score.
      intentScore: { $max: [{ $ifNull: ['$intentScore', 0] }, score] },
    },
  }];
}

async function reconcileCompanyScore(companyId, session) {
  const branches = Object.entries(STORED_EVENT_POINTS).map(([eventType, points]) => ({
    case: { $eq: ['$eventType', eventType] },
    then: points,
  }));
  const aggregate = Activity.aggregate([
    { $match: { companyId: new mongoose.Types.ObjectId(companyId) } },
    {
      $group: {
        _id: null,
        total: {
          $sum: { $switch: { branches, default: 0 } },
        },
      },
    },
  ]);
  if (session) aggregate.session(session);
  const [result] = await aggregate;
  const score = Math.min(100, result?.total || 0);
  return Company.findOneAndUpdate(
    { _id: companyId, archivedAt: null },
    scoreReconciliationPipeline(score),
    { new: true, updatePipeline: true, ...(session ? { session } : {}) },
  );
}

async function persistWithoutTransaction(activityData) {
  let activity;
  try {
    [activity] = await Activity.create([activityData]);
  } catch (error) {
    if (!isDuplicateEvent(error)) throw error;
    const company = await reconcileCompanyScore(activityData.companyId);
    return { duplicate: true, company };
  }

  let company;
  try {
    company = await reconcileCompanyScore(activityData.companyId);
  } catch (scoreError) {
    // A retry is safe because reconciliation derives the score from unique,
    // persisted events instead of incrementing it again.
    try {
      company = await reconcileCompanyScore(activityData.companyId);
    } catch {
      throw scoreError;
    }
  }

  return { activity, company, duplicate: false };
}

async function persistActivity(activityData, points) {
  if (typeof mongoose.connection.transaction !== 'function') {
    return persistWithoutTransaction(activityData);
  }

  try {
    return await mongoose.connection.transaction(async (session) => {
      const [activity] = await Activity.create([activityData], { session });
      const company = await Company.findOneAndUpdate(
        { _id: activityData.companyId, archivedAt: null },
        scorePointsPipeline(points),
        { new: true, session, updatePipeline: true },
      );
      if (!company) {
        const error = new Error('Company is no longer active.');
        error.statusCode = 404;
        throw error;
      }
      return { activity, company, duplicate: false };
    });
  } catch (error) {
    if (isDuplicateEvent(error)) {
      // Also repairs a partially scored event left by an older/nontransactional
      // deployment, while deriving the score from unique stored Activity rows.
      const company = await reconcileCompanyScore(activityData.companyId);
      return { duplicate: true, company };
    }
    if (isTransactionUnsupported(error)) {
      return persistWithoutTransaction(activityData);
    }
    throw error;
  }
}

async function auditAdminActivity(req, outcome, details = {}) {
  if (req.auth.role !== 'Admin') return;
  return recordAuditEvent({
    actor: { userId: req.auth.userId, role: req.auth.role },
    action: 'ACTIVITY_RECORD',
    resourceType: 'Activity',
    outcome,
    request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
    ...details,
  });
}

router.use(authenticate);

// GET /api/activities?companyId=...
// Company access is checked server-side; Sales Representatives only see activity
// for active Companies assigned to their own User account.
router.get('/', async (req, res, next) => {
  try {
    const allowedRoles = [
      'Admin',
      'Sales Manager',
      'Sales Representative',
      'Marketing Manager',
    ];
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const { companyId } = req.query;
    if (!companyId || !mongoose.isValidObjectId(companyId)) {
      return res.status(400).json({ message: 'A valid companyId is required.' });
    }

    const companyFilter = activityCompanyFilter(req, companyId);

    const company = await Company.findOne(companyFilter).select('_id').lean();
    if (!company) {
      return res.status(404).json({ message: 'Company not found.' });
    }

    const activities = await Activity.find({ companyId: company._id })
      .select('companyId eventType occurredAt')
      .sort({ occurredAt: -1 })
      .lean();

    return res.status(200).json({ activities });
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    await auditAdminActivity(req, 'ATTEMPTED', {
      resourceId: req.body?.companyId,
      reason: 'Activity recording requested.',
    });

    const {
      eventId,
      companyId,
      visitorId,
      sessionId,
      eventType,
      occurredAt,
    } = req.body || {};

    if (
      !eventId ||
      !mongoose.isValidObjectId(companyId) ||
      !visitorId ||
      !sessionId ||
      !Object.hasOwn(INTENT_POINTS, eventType)
    ) {
      await auditAdminActivity(req, 'FAILURE', {
        resourceId: companyId,
        reason: 'Activity fields or event type were invalid.',
      });
      return res.status(400).json({
        message: 'All event fields are required and eventType must be valid.',
      });
    }

    if (occurredAt && Number.isNaN(Date.parse(occurredAt))) {
      await auditAdminActivity(req, 'FAILURE', {
        resourceId: companyId,
        reason: 'Invalid activity occurredAt date.',
      });
      return res.status(400).json({
        message: 'Invalid occurredAt date.',
      });
    }

    const company = await Company.findOne(activityCompanyFilter(req, companyId));

    if (!company) {
      await auditAdminActivity(req, 'FAILURE', {
        resourceId: companyId,
        reason: 'Active Company not found.',
      });
      return res.status(404).json({
        message: 'Active company not found.',
      });
    }

    const activityData = {
      eventId,
      companyId,
      visitorId,
      sessionId,
      eventType,
      ...(occurredAt ? { occurredAt: new Date(occurredAt) } : {}),
    };
    const points = INTENT_POINTS[eventType];
    const result = await persistActivity(activityData, points);
    const updatedCompany = result.company;

    if (!updatedCompany) {
      await auditAdminActivity(req, 'FAILURE', {
        resourceId: companyId,
        reason: 'Company became inactive before Buying Intent could be updated.',
      });
      return res.status(404).json({
        message: 'Company is no longer active.',
      });
    }

    await auditAdminActivity(req, 'SUCCESS', {
      resourceId: companyId,
      before: { intentScore: company.intentScore },
      after: { intentScore: updatedCompany.intentScore },
      reason: result.duplicate
        ? 'Duplicate activity event ignored; score reconciled from stored events.'
        : `Recorded ${eventType} activity (+${points} Buying Intent points).`,
    });

    return res.status(result.duplicate ? 200 : 201).json({
      message: result.duplicate ? 'Duplicate event ignored.' : 'Activity recorded.',
      ...(result.activity ? { activity: result.activity } : {}),
      duplicate: result.duplicate,
      intentScore: updatedCompany.intentScore,
    });
  } catch (error) {
    try {
      await auditAdminActivity(req, 'FAILURE', {
        resourceId: req.body?.companyId,
        reason: 'Activity recording failed.',
      });
    } catch (auditError) {
      return next(auditError);
    }
    next(error);
  }
});

module.exports = router;
module.exports.intentPoints = INTENT_POINTS;
