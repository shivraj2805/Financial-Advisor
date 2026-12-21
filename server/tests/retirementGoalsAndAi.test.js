const test = require('node:test');
const assert = require('node:assert/strict');
const { createRetirementGoalService } = require('../services/retirementGoalService');
const { createRetirementController } = require('../controllers/retirementController');
const { createRetirementAIService } = require('../services/retirementAIService');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function createInMemoryGoalStore() {
  const plans = [];
  const scenarios = [];
  const withdrawals = [];
  const sipPlans = [
    {
      _id: '507f1f77bcf86cd799439011',
      userId: '507f1f77bcf86cd799439099',
      name: 'Nifty 50 SIP',
      inputs: { monthlyInvestment: 10000 },
      calculatedSummary: { requiredMonthlySip: 10000 }
    }
  ];

  let idSeq = 1;
  const genId = () => `507f1f77bcf86cd79943900${idSeq++}`;

  const PlanModel = {
    async create(doc) {
      const saved = { ...doc, _id: genId() };
      plans.push(saved);
      return saved;
    },
    find(filter = {}) {
      const rows = plans.filter((p) => String(p.userId) === String(filter.userId));
      return {
        sort() {
          return this;
        },
        async lean() {
          return rows.map((r) => ({ ...r }));
        }
      };
    },
    findOne(filter = {}) {
      const found = plans.find(
        (p) =>
          String(p._id) === String(filter._id) &&
          String(p.userId) === String(filter.userId)
      );
      if (!found) {
        return {
          lean: async () => null,
          then: (resolve, reject) => Promise.resolve(null).then(resolve, reject)
        };
      }
      found.save = async () => found;
      found.lean = async () => ({ ...found });
      return {
        ...found,
        save: async () => found,
        lean: async () => ({ ...found }),
        then: (resolve, reject) => Promise.resolve(found).then(resolve, reject)
      };
    },
    async findOneAndDelete(filter = {}) {
      const idx = plans.findIndex(
        (p) =>
          String(p._id) === String(filter._id) &&
          String(p.userId) === String(filter.userId)
      );
      if (idx === -1) return null;
      return plans.splice(idx, 1)[0];
    }
  };

  const ScenarioModel = {
    async create(doc) {
      const saved = { ...doc, _id: genId() };
      scenarios.push(saved);
      return saved;
    },
    find() {
      return {
        sort() {
          return this;
        },
        async lean() {
          return [];
        }
      };
    },
    async deleteMany() {
      return { deletedCount: 0 };
    },
    async findOneAndDelete() {
      return null;
    }
  };

  const WithdrawalModel = {
    async create(doc) {
      const saved = { ...doc, _id: genId() };
      withdrawals.push(saved);
      return saved;
    },
    findOne() {
      return {
        sort() {
          return this;
        },
        async lean() {
          return null;
        }
      };
    },
    async deleteMany() {
      return { deletedCount: 0 };
    }
  };

  const SipPlanModel = {
    find(filter = {}) {
      const ids = (filter._id?.$in || []).map(String);
      const rows = sipPlans.filter(
        (s) => ids.includes(String(s._id)) && String(s.userId) === String(filter.userId)
      );
      return {
        async lean() {
          return rows;
        }
      };
    }
  };

  return { PlanModel, ScenarioModel, WithdrawalModel, SipPlanModel };
}

test('14 & 15. Retirement plans enforce ownership isolation, save, update, link SIP plans, and block unauthorized access', async () => {
  const userA = '507f1f77bcf86cd799439099';
  const userB = '507f1f77bcf86cd799439088';
  const goalService = createRetirementGoalService(createInMemoryGoalStore());
  const controller = createRetirementController({ goalService });

  // Unauthenticated request -> HTTP 401
  const unauthRes = createMockRes();
  await controller.getPlans({ user: null }, unauthRes);
  assert.equal(unauthRes.statusCode, 401);

  // User A saves retirement plan linked to SipPlan
  const createRes = createMockRes();
  await controller.createPlan(
    {
      user: { _id: userA },
      body: {
        planName: 'Retire at 55 Goal',
        currentAge: 30,
        retirementAge: 55,
        lifeExpectancy: 85,
        currentMonthlyExpenses: 40000,
        inflationRate: 6,
        preRetirementReturn: 12,
        postRetirementReturn: 8,
        currentMonthlySIPContribution: 5000,
        linkedSipPlanIds: ['507f1f77bcf86cd799439011']
      }
    },
    createRes
  );

  assert.equal(createRes.statusCode, 201);
  assert.equal(createRes.body.success, true);
  assert.equal(createRes.body.data.goalProgress.linkedSipMonthlyContribution, 10000);
  assert.equal(createRes.body.data.goalProgress.combinedMonthlySip, 15000);

  const planId = createRes.body.data.plan._id;

  // User B trying to update or delete User A's plan -> 404 Not Found
  const forbiddenUpdateRes = createMockRes();
  await controller.updatePlan(
    {
      user: { _id: userB },
      params: { id: planId },
      body: { retirementAge: 60 }
    },
    forbiddenUpdateRes
  );
  assert.equal(forbiddenUpdateRes.statusCode, 404);

  // User A updates plan successfully
  const validUpdateRes = createMockRes();
  await controller.updatePlan(
    {
      user: { _id: userA },
      params: { id: planId },
      body: { retirementAge: 60 }
    },
    validUpdateRes
  );
  assert.equal(validUpdateRes.statusCode, 200);
  assert.equal(validUpdateRes.body.data.plan.retirementAge, 60);

  // Empty planName on update rejected with HTTP 400
  const emptyNameRes = createMockRes();
  await controller.updatePlan(
    {
      user: { _id: userA },
      params: { id: planId },
      body: { planName: '   ' }
    },
    emptyNameRes
  );
  assert.equal(emptyNameRes.statusCode, 400);
});

test('16. Gemini AI Retirement Advisor receives strictly backend-verified numbers and handles empty responses safely', async () => {
  let capturedPrompt = '';
  const aiService = createRetirementAIService({
    async gemini(prompt) {
      capturedPrompt = prompt;
      return 'Verified educational retirement summary.';
    }
  });

  const result = await aiService.generateRetirementInsights({
    profileInputs: {
      currentAge: 25,
      retirementAge: 60,
      lifeExpectancy: 85,
      currentMonthlyExpenses: 40000,
      inflationRate: 6,
      preRetirementReturn: 12,
      postRetirementReturn: 8
    },
    question: 'Can I retire at 50?'
  });

  assert.equal(result.insights, 'Verified educational retirement summary.');
  assert.ok(result.verifiedContext.corpusSummary.requiredCorpus > 0);
  assert.ok(result.verifiedContext.corpusSummary.requiredRegularMonthlySIP > 0);
  assert.ok(capturedPrompt.includes('NEVER recalculate, alter, estimate, or invent'));
  assert.ok(capturedPrompt.includes('Can I retire at 50?'));
  assert.ok(
    capturedPrompt.includes(
      result.verifiedContext.corpusSummary.requiredCorpus.toLocaleString('en-IN')
    )
  );

  // Incomplete/empty Gemini response yields 502 instead of corrupting UI
  const emptyAiService = createRetirementAIService({
    async gemini() {
      return '   ';
    }
  });
  await assert.rejects(
    () =>
      emptyAiService.generateRetirementInsights({
        profileInputs: {
          currentAge: 25,
          retirementAge: 60,
          lifeExpectancy: 85,
          currentMonthlyExpenses: 40000
        }
      }),
    (err) => err.statusCode === 502
  );
});
