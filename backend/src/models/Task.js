const mongoose = require('mongoose');
const Company = require('./Company');
const Lead = require('./Lead');
const User = require('./User');

const taskStatuses = ['Pending', 'In Progress', 'Completed'];

const taskSchema = new mongoose.Schema(
  {
    assignedToUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      validate: {
        validator: async function (userId) {
          return Boolean(await User.findById(userId).select('_id'));
        },
        message: 'A valid assigned User is required.',
      },
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
    },
    dueAt: Date,
    status: {
      type: String,
      enum: taskStatuses,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

taskSchema.virtual('isOverdue').get(function isOverdue() {
  return Boolean(
    this.dueAt &&
    this.status !== 'Completed' &&
    this.dueAt.getTime() < Date.now(),
  );
});

taskSchema.pre('validate', async function validateTaskReferences() {
  if (!this.companyId && !this.leadId) {
    this.invalidate('companyId', 'A Task must reference a Company, a Lead, or both.');
    return;
  }

  const [company, lead] = await Promise.all([
    this.companyId ? Company.findById(this.companyId).select('_id') : null,
    this.leadId ? Lead.findById(this.leadId).select('companyId') : null,
  ]);

  if (this.companyId && !company) {
    this.invalidate('companyId', 'The referenced Company does not exist.');
  }

  if (this.leadId && !lead) {
    this.invalidate('leadId', 'The referenced Lead does not exist.');
  }

  if (
    company &&
    lead &&
    String(lead.companyId) !== String(this.companyId)
  ) {
    this.invalidate('leadId', 'The Lead must belong to the selected Company.');
  }
});

taskSchema.index({ assignedToUserId: 1, status: 1, dueAt: 1 });
taskSchema.index({ companyId: 1 });
taskSchema.index({ leadId: 1 });

module.exports = mongoose.model('Task', taskSchema);
