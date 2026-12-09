const mongoose = require('mongoose');

const campaignStatuses = ['Draft', 'Active', 'Completed'];
const companySizes = ['Small', 'Medium', 'Large'];

const campaignSchema = new mongoose.Schema({
  campaignName: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  targetIndustry: { type: String, required: true, trim: true },
  targetLocation: { type: String, required: true, trim: true },
  minimumIntentScore: { type: Number, required: true, min: 0, max: 100 },
  targetCompanySizes: { type: [{ type: String, enum: companySizes }], default: [] },
  startDate: Date,
  endDate: Date,
  status: { type: String, enum: campaignStatuses, required: true, default: 'Draft' },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  archivedAt: { type: Date, default: null },
}, { timestamps: true });

campaignSchema.index({ status: 1, archivedAt: 1 });
campaignSchema.index({ createdByUserId: 1, createdAt: -1 });

module.exports = mongoose.model('Campaign', campaignSchema);
module.exports.campaignStatuses = campaignStatuses;
module.exports.companySizes = companySizes;
