const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRecommendationPreferences } = require('../services/fundMatchingService');
const { createMutualFundController } = require('../controllers/mutualFundController');

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

test('validateRecommendationPreferences accepts valid boundary & decimal values without mutation', () => {
  const minBoundary = validateRecommendationPreferences({
    monthlyInvestment: 500,
    expectedReturnMin: 1,
    expectedReturnMax: 100,
    horizonYears: 5,
    riskAppetite: 'moderate'
  });

  assert.equal(minBoundary.monthlyInvestment, 500);
  assert.equal(minBoundary.expectedReturnMin, 1);
  assert.equal(minBoundary.expectedReturnMax, 100);

  const decimals = validateRecommendationPreferences({
    monthlyInvestment: 1234.5,
    expectedReturnMin: 10.25,
    expectedReturnMax: 18.75,
    horizonYears: 10,
    riskAppetite: 'moderate'
  });

  assert.equal(decimals.monthlyInvestment, 1234.5);
  assert.equal(decimals.expectedReturnMin, 10.25);
  assert.equal(decimals.expectedReturnMax, 18.75);
});

test('validateRecommendationPreferences rejects Monthly SIP budget < 500, empty, negative, or non-numeric', () => {
  for (const invalidSip of [499.99, 100, 0, -500, '', '   ', null, 'abc']) {
    assert.throws(
      () =>
        validateRecommendationPreferences({
          monthlyInvestment: invalidSip,
          expectedReturnMin: 10,
          expectedReturnMax: 15
        }),
      (err) => err.statusCode === 400 && err.message === 'Monthly SIP budget must be at least ₹500.'
    );
  }
});

test('validateRecommendationPreferences rejects expectedReturnMin/Max outside 1-100, empty, non-numeric, or min > max', () => {
  for (const invalidVal of [0, 0.99, -5, 100.01, 150, '', '   ', null, 'xyz']) {
    assert.throws(
      () =>
        validateRecommendationPreferences({
          monthlyInvestment: 5000,
          expectedReturnMin: invalidVal,
          expectedReturnMax: 15
        }),
      (err) =>
        err.statusCode === 400 &&
        /Minimum expected return must be between 1% and 100%/i.test(err.message)
    );

    assert.throws(
      () =>
        validateRecommendationPreferences({
          monthlyInvestment: 5000,
          expectedReturnMin: 10,
          expectedReturnMax: invalidVal
        }),
      (err) =>
        err.statusCode === 400 &&
        /Maximum expected return must be between 1% and 100%/i.test(err.message)
    );
  }

  assert.throws(
    () =>
      validateRecommendationPreferences({
        monthlyInvestment: 5000,
        expectedReturnMin: 22,
        expectedReturnMax: 12
      }),
    (err) =>
      err.statusCode === 400 &&
      /Minimum expected return cannot exceed maximum expected return/i.test(err.message)
  );
});

test('getRecommendations controller returns HTTP 400 with field errors for invalid payload', async () => {
  const controller = createMutualFundController();
  const res = createMockRes();

  await controller.getRecommendations(
    {
      body: {
        monthlyInvestment: 400,
        expectedReturnMin: 25,
        expectedReturnMax: 10
      }
    },
    res
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error, 'Monthly SIP budget must be at least ₹500.');
  assert.ok(res.body.errors.monthlyInvestment);
  assert.ok(res.body.errors.expectedReturnRange);
});
