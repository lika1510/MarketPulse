const express = require('express');
const mongoose = require('mongoose');

const authenticate = require('../middleware/authenticate');
const Company = require('../models/Company');
const Contact = require('../models/contacts');
const Lead = require('../models/Lead');
const User = require('../models/User');
const Campaign = require('../models/Campaign');

const router = express.Router();

const ALLOWED_ROLES = [
  'Admin',
  'Sales Manager',
  'Sales Representative',
  'Marketing Manager',
];

const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Converted',
  'Lost',
];

const OPEN_STATUSES = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
];

router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const role = req.auth.role;

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(403).json({
        message: 'You are not authorized to view the dashboard.',
      });
    }

    const companyFilter = { archivedAt: null };
    const leadFilter = {};

    if (role === 'Sales Representative') {
      const representativeId = new mongoose.Types.ObjectId(String(req.auth.userId));
      companyFilter.assignedSalesRepresentativeId = representativeId;
      leadFilter.assignedSalesRepresentativeId = representativeId;
    }

    const companies = await Company.find(companyFilter)
      .select('_id')
      .lean();
    const companyIds = companies.map((company) => company._id);

    const [
      totalCompanies,
      totalContacts,
      activeCampaigns,
      totalLeads,
      convertedLeads,
      highIntentCompanyCount,
      highIntentCompanies,
      pipelineResult,
      statusResults,
      industryResults,
      monthlyResults,
      representativeResults,
      representatives,
    ] = await Promise.all([
      Company.countDocuments(companyFilter),
      Contact.countDocuments({ companyId: { $in: companyIds } }),
      Campaign.countDocuments({ status: 'Active', archivedAt: null }),
      Lead.countDocuments(leadFilter),
      Lead.countDocuments({ ...leadFilter, status: 'Converted' }),
      Company.countDocuments({ ...companyFilter, intentScore: { $gte: 70 } }),
      Company.find({ ...companyFilter, intentScore: { $gte: 70 } })
        .select('_id companyName intentScore')
        .sort({ intentScore: -1, companyName: 1 })
        .limit(10)
        .lean(),
      Lead.aggregate([
        { $match: { ...leadFilter, status: { $in: OPEN_STATUSES } } },
        { $group: { _id: null, total: { $sum: '$estimatedValue' } } },
      ]),
      Lead.aggregate([
        { $match: leadFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Company.aggregate([
        { $match: companyFilter },
        {
          $group: {
            _id: { $ifNull: ['$industry', 'Unspecified'] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Lead.aggregate([
        { $match: leadFilter },
        {
          $group: {
            _id: {
              $dateToString: {
                format: '%Y-%m',
                date: '$createdAt',
              },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Lead.aggregate([
        { $match: leadFilter },
        {
          $group: {
            _id: '$assignedSalesRepresentativeId',
            leads: { $sum: 1 },
            convertedLeads: {
              $sum: { $cond: [{ $eq: ['$status', 'Converted'] }, 1, 0] },
            },
            revenuePipeline: {
              $sum: {
                $cond: [
                  { $in: ['$status', OPEN_STATUSES] },
                  '$estimatedValue',
                  0,
                ],
              },
            },
          },
        },
      ]),
      User.find(
        role === 'Sales Representative'
          ? { _id: req.auth.userId, role: 'Sales Representative' }
          : { role: 'Sales Representative' },
      )
        .select('_id email')
        .sort({ email: 1 })
        .lean(),
    ]);

    const statusMap = Object.fromEntries(
      statusResults.map((item) => [item._id, item.count]),
    );
    const performanceMap = new Map(
      representativeResults.map((item) => [String(item._id), item]),
    );

    const salesRepresentativePerformance = representatives.map((user) => {
      const metrics = performanceMap.get(String(user._id));
      return {
        salesRepresentativeId: String(user._id),
        salesRepresentative: user.email,
        leads: metrics?.leads || 0,
        convertedLeads: metrics?.convertedLeads || 0,
        revenuePipeline: metrics?.revenuePipeline || 0,
      };
    });

    const conversionRate = totalLeads === 0
      ? 0
      : Number(((convertedLeads / totalLeads) * 100).toFixed(1));

    return res.status(200).json({
      summary: {
        totalCompanies,
        totalContacts,
        totalLeads,
        highIntentCompanies: highIntentCompanyCount,
        activeCampaigns,
        convertedLeads,
        conversionRate,
        revenuePipeline: pipelineResult[0]?.total || 0,
      },
      charts: {
        leadsByStatus: LEAD_STATUSES.map((status) => ({
          status,
          count: statusMap[status] || 0,
        })),
        companiesByIndustry: industryResults.map((item) => ({
          industry: item._id,
          count: item.count,
        })),
        monthlyLeadGeneration: monthlyResults.map((item) => ({
          month: item._id,
          count: item.count,
        })),
        highIntentCompanies: highIntentCompanies.map((company) => ({
          companyId: String(company._id),
          companyName: company.companyName,
          intentScore: company.intentScore,
        })),
        salesRepresentativePerformance,
        // Campaign performance is omitted until supported attribution data exists.
      },
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
