const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const Company = require('../src/models/Company');
const User = require('../src/models/User');

function validCompany(overrides = {}) {
  return new Company({
    companyName: '  MarketPulse Customer  ',
    industry: 'ERP',
    location: { city: 'Mumbai' },
    employeeCount: 20,
    ...overrides,
  });
}

function mockUserRole(context, role) {
  context.mock.method(User, 'findById', () => ({
    select: async (fields) => {
      assert.equal(fields, 'role');
      return { role };
    },
  }));
}

test('requires company name, industry, and a positive integer employee count', async () => {
  const missingRequiredFields = new Company();
  const error = await missingRequiredFields.validate().catch((validationError) => validationError);

  assert.ok(error instanceof mongoose.Error.ValidationError);
  assert.ok(error.errors.companyName);
  assert.ok(error.errors.industry);
  assert.ok(error.errors.employeeCount);

  for (const employeeCount of [0, -1, 1.5]) {
    const company = validCompany({ employeeCount });
    await assert.rejects(company.validate(), (validationError) => {
      assert.ok(validationError.errors.employeeCount);
      return true;
    });
  }

  const company = validCompany();
  await company.validate();
  assert.equal(company.companyName, 'MarketPulse Customer');
});

test('calculates company size at all employee-count boundaries', async () => {
  const cases = [
    [1, 'Small'],
    [50, 'Small'],
    [51, 'Medium'],
    [500, 'Medium'],
    [501, 'Large'],
  ];

  for (const [employeeCount, expectedSize] of cases) {
    const company = validCompany({ employeeCount, companySize: 'Large' });
    await company.validate();
    assert.equal(company.companySize, expectedSize);
  }
});

test('allows no assigned representative and sets a 48-hour deadline from creation', async () => {
  const company = validCompany();
  await company.validate();

  assert.equal(company.assignedSalesRepresentativeId, undefined);
  assert.equal(company.intentScore, 0);
  assert.equal(
    company.assignmentDueAt.getTime() - company.createdAt.getTime(),
    48 * 60 * 60 * 1000,
  );
});

test('accepts an optional Sales Representative assignment without an assignment deadline', async (context) => {
  mockUserRole(context, 'Sales Representative');
  const company = validCompany({
    assignedSalesRepresentativeId: new mongoose.Types.ObjectId(),
  });

  await company.validate();
  assert.equal(company.assignmentDueAt, undefined);
});

test('rejects assignment to a User who is not a Sales Representative', async (context) => {
  mockUserRole(context, 'Sales Manager');
  const company = validCompany({
    assignedSalesRepresentativeId: new mongoose.Types.ObjectId(),
  });

  await assert.rejects(company.validate(), (error) => {
    assert.ok(error.errors.assignedSalesRepresentativeId);
    return true;
  });
});

test('validates archive requests, decisions, and direct archive metadata', async (context) => {
  mockUserRole(context, 'Sales Manager');
  const requesterId = new mongoose.Types.ObjectId();

  const missingReason = validCompany({
    archiveRequests: [{ requestedByUserId: requesterId, reason: '   ' }],
  });
  await assert.rejects(missingReason.validate(), (error) => {
    assert.ok(error.errors['archiveRequests.0.reason']);
    return true;
  });

  const missingDecision = validCompany({
    archiveRequests: [{
      requestedByUserId: requesterId,
      reason: 'Duplicate account',
      status: 'Approved',
    }],
  });
  await assert.rejects(missingDecision.validate(), (error) => {
    assert.ok(error.errors['archiveRequests.0.status']);
    return true;
  });

  const incompleteDirectArchive = validCompany({ archivedAt: new Date() });
  await assert.rejects(incompleteDirectArchive.validate(), (error) => {
    assert.ok(error.errors.archivedAt);
    return true;
  });

  const invalidRequestStatus = validCompany({
    archiveRequests: [{ requestedByUserId: requesterId, reason: 'Review', status: 'Archived' }],
  });
  await assert.rejects(invalidRequestStatus.validate(), (error) => {
    assert.ok(error.errors['archiveRequests.0.status']);
    return true;
  });
});

test('requires at least a city or country when location is provided', async () => {
  const company = validCompany({ location: { state: 'Maharashtra' } });
  await assert.rejects(company.validate(), (error) => {
    assert.ok(error.errors.location);
    return true;
  });
});

test('defaults intent score to zero and rejects invalid scores', async () => {
  const company = validCompany();
  await company.validate();
  assert.equal(company.intentScore, 0);

  for (const intentScore of [-1, 101, 1.5, NaN]) {
    const invalidCompany = validCompany({ intentScore });

    await assert.rejects(invalidCompany.validate(), (error) => {
      assert.ok(error.errors.intentScore);
      return true;
    });
  }

  const maximumScore = validCompany({ intentScore: 100 });
  await maximumScore.validate();
  assert.equal(maximumScore.intentScore, 100);
});
