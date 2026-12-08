const mongoose = require('mongoose');
const User = require('./User');

const companyStatuses = ['Prospect', 'Customer', 'Inactive'];
const companySizes = ['Small', 'Medium', 'Large'];
const archiveRequestStatuses = ['Pending', 'Approved', 'Rejected'];
const hours48InMilliseconds = 48 * 60 * 60 * 1000;

async function userHasRole(userId, role) {
  const user = await User.findById(userId).select('role');
  return Boolean(user && user.role === role);
}

const archiveRequestSchema = new mongoose.Schema(
  {
    requestedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      validate: {
        validator: (userId) => userHasRole(userId, 'Sales Manager'),
        message: 'Archive requests must be submitted by a Sales Manager.',
      },
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: (reason) => Boolean(reason),
        message: 'An archive request reason is required.',
      },
    },
    requestedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    status: {
      type: String,
      enum: archiveRequestStatuses,
      required: true,
      default: 'Pending',
    },
    decidedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      validate: {
        validator: (userId) => userHasRole(userId, 'Admin'),
        message: 'Archive requests must be decided by an Admin.',
      },
    },
    decidedAt: Date,
  },
  { _id: true },
);

archiveRequestSchema.pre('validate', function validateDecisionFields() {
  const hasDecider = this.decidedByUserId != null;
  const hasDecisionTime = this.decidedAt != null;

  if (this.status === 'Pending' && (hasDecider || hasDecisionTime)) {
    this.invalidate('status', 'Pending requests cannot include decision details.');
  }

  if (this.status !== 'Pending' && (!hasDecider || !hasDecisionTime)) {
    this.invalidate(
      'status',
      'Approved or rejected requests require an Admin and decision time.',
    );
  }
});

const companySchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: (value) => Boolean(value),
        message: 'Company name is required.',
      },
    },
    website: {
      type: String,
      trim: true,
    },
    industry: {
      type: String,
      required: true,
    },
    location: {
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      country: { type: String, trim: true },
    },
    employeeCount: {
      type: Number,
      required: true,
      min: [1, 'Employee count must be a positive integer.'],
      validate: {
        validator: Number.isInteger,
        message: 'Employee count must be a positive integer.',
      },
    },
    annualRevenue: Number,
    companySize: {
      type: String,
      enum: companySizes,
    },
    status: {
      type: String,
      enum: companyStatuses,
    },
    intentScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
      validate: {
        validator: Number.isInteger,
        message: 'Intent score must be an integer between 0 and 100.',
      },
    },
    assignedSalesRepresentativeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      validate: {
        validator: (userId) => userHasRole(userId, 'Sales Representative'),
        message: 'Assigned user must have the Sales Representative role.',
      },
    },
    assignmentDueAt: Date,
    archivedAt: Date,
    archivedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      validate: {
        validator: (userId) => userHasRole(userId, 'Admin'),
        message: 'Only an Admin can archive a Company directly.',
      },
    },
    archiveRequests: {
      type: [archiveRequestSchema],
      default: [],
    },
  },
  { timestamps: true },
);

companySchema.pre('validate', function prepareCompany() {
  const employeeCount = this.employeeCount;

  if (Number.isInteger(employeeCount) && employeeCount > 0) {
    this.companySize = employeeCount <= 50
      ? 'Small'
      : employeeCount <= 500
        ? 'Medium'
        : 'Large';
  }

  if (this.location) {
    for (const field of ['city', 'state', 'country']) {
      if (typeof this.location[field] === 'string' && !this.location[field].trim()) {
        this.location[field] = undefined;
      }
    }

    if (!this.location.city && !this.location.country) {
      this.invalidate('location', 'Location must include a city or country.');
    }
  }

  if ((this.archivedAt == null) !== (this.archivedByUserId == null)) {
    this.invalidate(
      'archivedAt',
      'Archived Companies require both an archive time and Admin reference.',
    );
  }

  if (this.isNew) {
    if (!this.createdAt) this.createdAt = new Date();

    if (this.assignedSalesRepresentativeId) {
      this.assignmentDueAt = undefined;
    } else {
      this.assignmentDueAt = new Date(
        this.createdAt.getTime() + hours48InMilliseconds,
      );
    }
  }
});

companySchema.pre('deleteOne', { document: true, query: false }, function preventDocumentDelete() {
  throw new Error('Companies must be archived and cannot be permanently deleted.');
});

companySchema.pre('deleteOne', { document: false, query: true }, function preventQueryDelete() {
  throw new Error('Companies must be archived and cannot be permanently deleted.');
});

companySchema.pre('deleteMany', function preventManyDelete() {
  throw new Error('Companies must be archived and cannot be permanently deleted.');
});

companySchema.pre('findOneAndDelete', function preventFindAndDelete() {
  throw new Error('Companies must be archived and cannot be permanently deleted.');
});

module.exports = mongoose.model('Company', companySchema);
