
const mongoose = require('mongoose');

const contactSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.'],
    },
    phone: {
      type: String,
      trim: true,
    },
    designation: {
      type: String,
      trim: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
      validate: {
        validator: async function (companyId) {
          const Company = mongoose.model('Company');
          const company = await Company.findOne({
            _id: companyId,
            archivedAt: null,
          });
          return Boolean(company);
        },
        message: 'An active company must be selected.',
      },
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

contactSchema.index({ companyId: 1, email: 1 }, { unique: true });

module.exports = mongoose.model('Contact', contactSchema);
