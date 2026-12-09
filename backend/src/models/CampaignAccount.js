const mongoose = require('mongoose');

const campaignAccountSchema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
}, { timestamps: true });

campaignAccountSchema.index({ campaignId: 1, companyId: 1 }, { unique: true });
campaignAccountSchema.index({ companyId: 1, campaignId: 1 });

module.exports = mongoose.model('CampaignAccount', campaignAccountSchema);
