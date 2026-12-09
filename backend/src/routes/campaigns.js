const express = require('express');
const mongoose = require('mongoose');
const Campaign = require('../models/Campaign');
const CampaignAccount = require('../models/CampaignAccount');
const Company = require('../models/Company');
const Contact = require('../models/contacts');
const Lead = require('../models/Lead');
const Activity = require('../models/Activity');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const { recordAuditEvent } = require('../services/auditService');

const router = express.Router();
const campaignFields = [
  'campaignName', 'description', 'targetIndustry', 'targetLocation',
  'minimumIntentScore', 'targetCompanySizes', 'status',
  'startDate', 'endDate',
];
const managers = ['Admin', 'Marketing Manager'];
const viewRoles = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'];

router.use(authenticate);

async function auditAdminAction(req, action, outcome, resourceId, details = {}) {
  if (req.auth.role !== 'Admin') return;
  await recordAuditEvent({
    actor: { userId: req.auth.userId, role: req.auth.role },
    action,
    resourceType: 'CAMPAIGN',
    resourceId,
    outcome,
    request: { requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent') },
    ...details,
  });
}

function validCampaignBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const fields = Object.keys(body);
  return fields.length > 0 && fields.every((field) => campaignFields.includes(field));
}

function locationMatches(company, targetLocation) {
  const target = targetLocation.trim().toLowerCase();
  const location = company.location || {};
  return [location.city, location.state, location.country]
    .some((value) => typeof value === 'string' && value.trim().toLowerCase() === target);
}

function matchesCampaignTarget(company, campaign) {
  const sizeMatches = !campaign.targetCompanySizes?.length || campaign.targetCompanySizes.includes(company.companySize);
  return company.industry.toLowerCase() === campaign.targetIndustry.toLowerCase() &&
    locationMatches(company, campaign.targetLocation) &&
    Number(company.intentScore || 0) >= campaign.minimumIntentScore &&
    sizeMatches;
}

function transactionUnavailable(error) {
  return error?.code === 20 || error?.cause?.code === 20 ||
    /transactions are only allowed on a replica set member or mongos/i.test(error?.message || '');
}

async function replaceCampaignAudience(campaignId, companyIds) {
  const replace = async (session) => {
    const options = session ? { session } : undefined;
    await CampaignAccount.deleteMany({ campaignId }, options);
    if (companyIds.length) {
      await CampaignAccount.insertMany(
        companyIds.map((companyId) => ({ campaignId, companyId })),
        { ...(options || {}), ordered: true },
      );
    }
  };

  if (typeof mongoose.connection.transaction !== 'function') return replace();
  try {
    return await mongoose.connection.transaction(replace);
  } catch (error) {
    if (!transactionUnavailable(error)) throw error;
    return replace();
  }
}

async function campaignMetrics(campaignId) {
  const accounts = await CampaignAccount.find({ campaignId }).select('companyId').lean();
  const companyIds = accounts.map((account) => account.companyId);
  const [contactsTargeted, companies] = await Promise.all([
    companyIds.length ? Contact.countDocuments({ companyId: { $in: companyIds } }) : 0,
    companyIds.length ? Company.find({ _id: { $in: companyIds } }).select('companyName industry location intentScore') : [],
  ]);

  // Enquiry and conversion attribution to Campaigns has not been defined.
  // Return related records for inspection without presenting them as campaign results.
  const [enquiryActivityCount, convertedLeadCount] = companyIds.length
    ? await Promise.all([
      Activity.countDocuments({ companyId: { $in: companyIds }, eventType: 'ContactFormSubmission' }),
      Lead.countDocuments({ companyId: { $in: companyIds }, status: 'Converted' }),
    ])
    : [0, 0];

  return {
    targetedCompanyCount: accounts.length,
    targetedContactCount: contactsTargeted,
    memberCompanies: companies,
    relatedEnquiryActivityCount: enquiryActivityCount,
    relatedConvertedLeadCount: convertedLeadCount,
    campaignAttribution: 'unresolved',
  };
}

router.get('/', authorizeRoles(...viewRoles), async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true' && req.auth.role === 'Admin';
    const campaigns = await Campaign.find(includeArchived ? {} : { archivedAt: null }).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ campaigns });
  } catch (error) {
    return next(error);
  }
});

router.post('/', authorizeRoles(...managers), async (req, res, next) => {
  try {
    await auditAdminAction(req, 'CAMPAIGN_CREATE', 'ATTEMPTED');
    if (!validCampaignBody(req.body) ||
      !['campaignName', 'targetIndustry', 'targetLocation', 'minimumIntentScore'].every((field) => Object.hasOwn(req.body, field)) ||
      typeof req.body.campaignName !== 'string' || !req.body.campaignName.trim() ||
      typeof req.body.targetIndustry !== 'string' || !req.body.targetIndustry.trim() ||
      typeof req.body.targetLocation !== 'string' || !req.body.targetLocation.trim() ||
      !Number.isFinite(req.body.minimumIntentScore) || req.body.minimumIntentScore < 0 || req.body.minimumIntentScore > 100 ||
      (req.body.targetCompanySizes !== undefined && (!Array.isArray(req.body.targetCompanySizes) || req.body.targetCompanySizes.some((size) => !Campaign.companySizes.includes(size)))) ||
      (req.body.startDate !== undefined && Number.isNaN(Date.parse(req.body.startDate))) ||
      (req.body.endDate !== undefined && Number.isNaN(Date.parse(req.body.endDate))) ||
      (req.body.startDate && req.body.endDate && new Date(req.body.endDate) < new Date(req.body.startDate)) ||
      (req.body.status !== undefined && !Campaign.campaignStatuses.includes(req.body.status))) {
      return res.status(400).json({ message: 'Invalid campaign fields.' });
    }

    const campaign = await Campaign.create({ ...req.body, createdByUserId: req.auth.userId });
    await auditAdminAction(req, 'CAMPAIGN_CREATE', 'SUCCESS', campaign._id, { after: campaign });
    return res.status(201).json({ campaign });
  } catch (error) {
    return next(error);
  }
});

router.get('/:id', authorizeRoles(...viewRoles), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid campaign ID.' });
    const campaign = await Campaign.findOne({ _id: req.params.id, archivedAt: null }).lean();
    if (!campaign) return res.status(404).json({ message: 'Campaign not found.' });
    const [accounts, metrics] = await Promise.all([
      CampaignAccount.find({ campaignId: campaign._id }).populate('companyId', 'companyName industry location companySize intentScore').sort({ createdAt: -1 }).lean(),
      campaignMetrics(campaign._id),
    ]);
    return res.status(200).json({ campaign, accounts, metrics });
  } catch (error) {
    return next(error);
  }
});

router.patch('/:id', authorizeRoles(...managers), async (req, res, next) => {
  try {
    await auditAdminAction(req, 'CAMPAIGN_UPDATE', 'ATTEMPTED', req.params.id);
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid campaign ID.' });
    if (!validCampaignBody(req.body)) return res.status(400).json({ message: 'Invalid campaign fields.' });
    const campaign = await Campaign.findOne({ _id: req.params.id, archivedAt: null });
    if (!campaign) return res.status(404).json({ message: 'Campaign not found.' });
    const nextData = { ...campaign.toObject(), ...req.body };
    if (typeof nextData.campaignName !== 'string' || !nextData.campaignName.trim() ||
      typeof nextData.targetIndustry !== 'string' || !nextData.targetIndustry.trim() ||
      typeof nextData.targetLocation !== 'string' || !nextData.targetLocation.trim() ||
      (nextData.description !== undefined && typeof nextData.description !== 'string') ||
      !Number.isFinite(nextData.minimumIntentScore) || nextData.minimumIntentScore < 0 || nextData.minimumIntentScore > 100 ||
      (nextData.targetCompanySizes !== undefined && (!Array.isArray(nextData.targetCompanySizes) || nextData.targetCompanySizes.some((size) => !Campaign.companySizes.includes(size)))) ||
      (nextData.startDate && Number.isNaN(Date.parse(nextData.startDate))) ||
      (nextData.endDate && Number.isNaN(Date.parse(nextData.endDate))) ||
      (nextData.startDate && nextData.endDate && new Date(nextData.endDate) < new Date(nextData.startDate)) ||
      !Campaign.campaignStatuses.includes(nextData.status)) {
      return res.status(400).json({ message: 'Invalid campaign fields.' });
    }
    Object.assign(campaign, req.body);
    await campaign.save();
    await auditAdminAction(req, 'CAMPAIGN_UPDATE', 'SUCCESS', campaign._id, { after: campaign });
    return res.status(200).json({ campaign });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/audience', authorizeRoles(...managers), async (req, res, next) => {
  try {
    await auditAdminAction(req, 'CAMPAIGN_AUDIENCE_UPDATE', 'ATTEMPTED', req.params.id);
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid campaign ID.' });
    if (!Array.isArray(req.body?.companyIds) || req.body.companyIds.some((id) => !mongoose.isValidObjectId(id))) {
      return res.status(400).json({ message: 'companyIds must be an array of valid IDs.' });
    }
    const campaign = await Campaign.findOne({ _id: req.params.id, archivedAt: null });
    if (!campaign) return res.status(404).json({ message: 'Campaign not found.' });
    const uniqueIds = [...new Set(req.body.companyIds.map(String))];
    const companies = uniqueIds.length ? await Company.find({ _id: { $in: uniqueIds }, archivedAt: null }) : [];
    if (companies.length !== uniqueIds.length || companies.some((company) => !matchesCampaignTarget(company, campaign))) {
      return res.status(400).json({ message: 'Every selected Company must be active and match this campaign’s targeting criteria.' });
    }

    await replaceCampaignAudience(campaign._id, uniqueIds);
    const accounts = await CampaignAccount.find({ campaignId: campaign._id }).populate('companyId', 'companyName industry location companySize intentScore').lean();
    await auditAdminAction(req, 'CAMPAIGN_AUDIENCE_UPDATE', 'SUCCESS', campaign._id, { after: { selectedCompanyCount: accounts.length } });
    return res.status(200).json({ accounts });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/archive', authorizeRoles(...managers), async (req, res, next) => {
  try {
    await auditAdminAction(req, 'CAMPAIGN_ARCHIVE', 'ATTEMPTED', req.params.id);
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid campaign ID.' });
    const campaign = await Campaign.findOneAndUpdate(
      { _id: req.params.id, archivedAt: null },
      { $set: { archivedAt: new Date() } },
      { new: true },
    );
    if (!campaign) return res.status(404).json({ message: 'Campaign not found.' });
    await auditAdminAction(req, 'CAMPAIGN_ARCHIVE', 'SUCCESS', campaign._id, { after: campaign });
    return res.status(200).json({ campaign });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
