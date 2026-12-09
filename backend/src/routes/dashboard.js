
const express = require('express');
const mongoose = require('mongoose');

const authenticate = require('../middleware/authenticate');
const Company = require('../models/Company');
const Contact = require('../models/contacts');
const Lead = require('../models/Lead');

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
    const userId = req.auth.userId;

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(403).json({
        message: 'You are not authorized to view the dashboard.',
      });
    }

    const companyFilter = { archivedAt: null };
    const leadFilter = {};

    if (role === 'Sales Representative') {
      const representativeId = new mongoose.Types.ObjectId(
        String(userId),
      );

      companyFilter.assignedSalesRepresentativeId = representativeId;
      leadFilter.assignedSalesRepresentativeId = representativeId;
    }

    // Get active companies visible to this user.
    const companies = await Company.find(companyFilter)
      .select('_id')
      .lean();

    const companyIds = companies.map((company) => company._id);

    const [
      totalCompanies,
      totalContacts,
      totalLeads,
      convertedLeads,
      highIntentCompanies,
      pipelineResult,
      statusResults,
      industryResults,
      monthlyResults,
    ] = await Promise.all([
      Company.countDocuments(companyFilter),

      Contact.countDocuments({
        companyId: { $in: companyIds },
      }),

      Lead.countDocuments(leadFilter),

      Lead.countDocuments({
        ...leadFilter,
        status: 'Converted',
      }),

      Company.countDocuments({
        ...companyFilter,
        intentScore: { $gte: 70 },
      }),

      Lead.aggregate([
        {
          $match: {
            ...leadFilter,
            status: { $in: OPEN_STATUSES },
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: '$estimatedValue' },
          },
        },
      ]),

      Lead.aggregate([
        { $match: leadFilter },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),

      Company.aggregate([
        { $match: companyFilter },
        {
          $group: {
            _id: { $ifNull: ['$industry', 'Unspecified'] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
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
    ]);

    const statusMap = {};

    statusResults.forEach((item) => {
      statusMap[item._id] = item.count;
    });

    const leadsByStatus = LEAD_STATUSES.map((status) => ({
      status,
      count: statusMap[status] || 0,
    }));

    const conversionRate =
      totalLeads === 0
        ? 0
        : Number(((convertedLeads / totalLeads) * 100).toFixed(1));

    const revenuePipeline = pipelineResult[0]?.total || 0;

    return res.status(200).json({
      summary: {
        totalCompanies,
        totalContacts,
        totalLeads,
        convertedLeads,
        highIntentCompanies,
        conversionRate,
        revenuePipeline,
      },
      charts: {
        leadsByStatus,
        companiesByIndustry: industryResults.map((item) => ({
          industry: item._id,
          count: item.count,
        })),
        monthlyLeadGeneration: monthlyResults.map((item) => ({
          month: item._id,
          count: item.count,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
