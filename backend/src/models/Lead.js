
const mongoose = require('mongoose');

const leadSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
      validate: {
        validator: async function (companyId) {
          const Company = mongoose.model('Company');
          return Boolean(
            await Company.findOne({
              _id: companyId,
              archivedAt: null,
            }),
          );
        },
        message: 'An active company must be selected.',
      },
    },

    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      required: true,
      validate: {
        validator: async function (contactId) {
          const Contact = mongoose.model('Contact');
          const contact = await Contact.findById(contactId);

          return Boolean(
            contact && String(contact.companyId) === String(this.companyId),
          );
        },
        message: 'The contact must belong to the selected company.',
      },
    },

    assignedSalesRepresentativeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      validate: {
        validator: async function (userId) {
          const User = mongoose.model('User');
          const user = await User.findById(userId);

          return Boolean(
            user && user.role === 'Sales Representative',
          );
        },
        message: 'A valid Sales Representative must be assigned.',
      },
    },

    estimatedValue: {
      type: Number,
      required: true,
    },

    status: {
      type: String,
      enum: [
        'New',
        'Contacted',
        'Qualified',
        'Proposal',
        'Negotiation',
        'Converted',
        'Lost',
      ],
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model('Lead', leadSchema);
