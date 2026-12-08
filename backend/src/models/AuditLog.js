const mongoose = require('mongoose');
const { roles } = require('./User');

const outcomes = ['SUCCESS', 'FAILURE', 'DENIED', 'ATTEMPTED'];

const auditLogSchema = new mongoose.Schema(
  {
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: function requireUserForNonSystemActor() {
        return this.actorRole !== 'System';
      },
    },
    actorRole: {
      type: String,
      enum: [...roles, 'System'],
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 100,
    },
    resourceType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    resourceId: {
      type: String,
      trim: true,
      maxlength: 128,
    },
    outcome: {
      type: String,
      enum: outcomes,
      required: true,
    },
    before: mongoose.Schema.Types.Mixed,
    after: mongoose.Schema.Types.Mixed,
    reason: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    request: {
      requestId: { type: String, trim: true, maxlength: 128 },
      ipAddress: { type: String, trim: true, maxlength: 64 },
      userAgent: { type: String, trim: true, maxlength: 512 },
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
  },
  {
    timestamps: true,
    strict: 'throw',
  },
);

auditLogSchema.index({ occurredAt: -1 });
auditLogSchema.index({ actorUserId: 1, occurredAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1, occurredAt: -1 });

const immutableError =
  'Audit records are append-only and cannot be modified or deleted.';

// Prevent document.save() from changing an existing record.
auditLogSchema.pre('save', function preventExistingRecordChanges() {
  if (!this.isNew) {
    throw new Error(immutableError);
  }
});

// Prevent document.deleteOne().
auditLogSchema.pre(
  'deleteOne',
  { document: true, query: false },
  function preventDocumentDelete() {
    throw new Error(immutableError);
  },
);

// Prevent query-based updates and deletions.
const immutableOperations = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
  'bulkWrite',
];

for (const operation of immutableOperations) {
  auditLogSchema.pre(operation, function preventAuditMutation() {
    throw new Error(immutableError);
  });
}

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;
module.exports.outcomes = outcomes;
