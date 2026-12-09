
const express = require('express');
const Activity = require('../models/Activity');
const Company = require('../models/Company');
const authenticate = require('../middleware/authenticate');

const router = express.Router();

const INTENT_POINTS = {
  HomepageView: 5,
  ProductView: 10,
  PricingView: 20,
  BrochureDownload: 15,
  ContactFormSubmission: 30,
};

router.use(authenticate);

router.post('/', async (req, res, next) => {
  try {
    const {
      eventId,
      companyId,
      visitorId,
      sessionId,
      eventType,
      occurredAt,
    } = req.body;

    if (
      !eventId ||
      !companyId ||
      !visitorId ||
      !sessionId ||
      !INTENT_POINTS[eventType]
    ) {
      return res.status(400).json({
        message: 'All event fields are required and eventType must be valid.',
      });
    }

    if (occurredAt && Number.isNaN(Date.parse(occurredAt))) {
      return res.status(400).json({
        message: 'Invalid occurredAt date.',
      });
    }

    const company = await Company.findOne({
      _id: companyId,
      archivedAt: null,
    });

    if (!company) {
      return res.status(404).json({
        message: 'Active company not found.',
      });
    }

    const activity = new Activity({
      eventId,
      companyId,
      visitorId,
      sessionId,
      eventType,
      ...(occurredAt ? { occurredAt: new Date(occurredAt) } : {}),
    });

    try {
      await activity.save();
    } catch (error) {
      if (error.code === 11000) {
        return res.status(200).json({
          message: 'Duplicate event ignored.',
          duplicate: true,
        });
      }
      throw error;
    }

    const points = INTENT_POINTS[eventType];

    const updatedCompany = await Company.findOneAndUpdate(
      { _id: companyId, archivedAt: null },
      [
        {
          $set: {
            intentScore: {
              $min: [
                100,
                {
                  $add: [
                    { $ifNull: ['$intentScore', 0] },
                    points,
                  ],
                },
              ],
            },
          },
        },
      ],
      { new: true },
    );

    if (!updatedCompany) {
      return res.status(404).json({
        message: 'Company is no longer active.',
      });
    }

    return res.status(201).json({
      message: 'Activity recorded.',
      activity,
      intentScore: updatedCompany.intentScore,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
