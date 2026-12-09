const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const Company = require('../src/models/Company');
const Lead = require('../src/models/Lead');
const Task = require('../src/models/Task');
const User = require('../src/models/User');

function mockUser(context, user = { _id: new mongoose.Types.ObjectId() }) {
  context.mock.method(User, 'findById', () => ({
    select: async (fields) => {
      assert.equal(fields, '_id');
      return user;
    },
  }));
}

function mockCompany(context, company) {
  context.mock.method(Company, 'findById', () => ({
    select: async (fields) => {
      assert.equal(fields, '_id');
      return company;
    },
  }));
}

function mockLead(context, lead) {
  context.mock.method(Lead, 'findById', () => ({
    select: async (fields) => {
      assert.equal(fields, 'companyId');
      return lead;
    },
  }));
}

function validTask(overrides = {}) {
  return new Task({
    assignedToUserId: new mongoose.Types.ObjectId(),
    companyId: new mongoose.Types.ObjectId(),
    status: 'Pending',
    ...overrides,
  });
}

test('requires exactly one existing assigned User and a supported status', async (context) => {
  mockUser(context);
  mockCompany(context, { _id: new mongoose.Types.ObjectId() });
  const missingAssignment = validTask({ assignedToUserId: undefined });
  await assert.rejects(missingAssignment.validate(), (error) => {
    assert.ok(error.errors.assignedToUserId);
    return true;
  });

  const invalidStatus = validTask({ status: 'Overdue' });
  await assert.rejects(invalidStatus.validate(), (error) => {
    assert.ok(error.errors.status);
    return true;
  });
});

test('rejects an assignment to a User that does not exist', async (context) => {
  mockUser(context, null);
  mockCompany(context, { _id: new mongoose.Types.ObjectId() });
  await assert.rejects(validTask().validate(), (error) => {
    assert.ok(error.errors.assignedToUserId);
    return true;
  });
});

test('requires at least one Company or Lead reference', async (context) => {
  mockUser(context);
  const task = validTask({ companyId: undefined, leadId: undefined });
  await assert.rejects(task.validate(), (error) => {
    assert.ok(error.errors.companyId);
    return true;
  });
});

test('accepts a Company-only Task and a Lead-only Task', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  mockUser(context);
  mockCompany(context, { _id: companyId });
  await validTask({ companyId }).validate();

  const leadId = new mongoose.Types.ObjectId();
  mockLead(context, { _id: leadId, companyId: new mongoose.Types.ObjectId() });
  await validTask({ companyId: undefined, leadId }).validate();
});

test('requires the Lead to belong to the selected Company when both are set', async (context) => {
  const companyId = new mongoose.Types.ObjectId();
  mockUser(context);
  mockCompany(context, { _id: companyId });
  mockLead(context, { _id: new mongoose.Types.ObjectId(), companyId: new mongoose.Types.ObjectId() });

  await assert.rejects(validTask({ companyId, leadId: new mongoose.Types.ObjectId() }).validate(), (error) => {
    assert.ok(error.errors.leadId);
    return true;
  });
});

test('derives overdue from dueAt and completion without storing an Overdue status', async (context) => {
  mockUser(context);
  mockCompany(context, { _id: new mongoose.Types.ObjectId() });
  const overdueTask = validTask({ dueAt: new Date(Date.now() - 60_000), status: 'In Progress' });
  await overdueTask.validate();
  assert.equal(overdueTask.isOverdue, true);
  assert.equal(Task.schema.path('status').enumValues.includes('Overdue'), false);

  overdueTask.status = 'Completed';
  assert.equal(overdueTask.isOverdue, false);
});
