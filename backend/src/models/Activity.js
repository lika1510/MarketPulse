
const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    visitorId: {
      type: String,
      required: true,
      trim: true,
    },
    sessionId: {
      type: String,
      required: true,
      trim: true,
    },
    eventType: {
      type: String,
      required: true,
      enum: [
        'HomepageView',
        'ProductView',
        'PricingView',
        'BrochureDownload',
        'ContactFormSubmission',
        'RepeatedVisit',
      ],
    },
    occurredAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Activity', activitySchema);
