/**
 * Retirement Multi-Scenario Simulator Service.
 * Evaluates multiple retirement age, inflation, return, asset, and SIP combinations deterministically.
 */

const { calculateRequiredRetirementSIP } = require('./retirementCalculationService');
const { createValidationError } = require('./retirementValidationService');

function compareRetirementScenarios({ baseProfile = {}, scenarios = [] } = {}) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    throw createValidationError('At least one retirement scenario is required for comparison');
  }
  if (scenarios.length > 10) {
    throw createValidationError('You can compare at most 10 retirement scenarios at once');
  }

  const evaluated = scenarios.map((sc, idx) => {
    if (!sc || typeof sc !== 'object' || Array.isArray(sc)) {
      throw createValidationError(`Scenario #${idx + 1} must be a valid object`);
    }
    const label =
      typeof sc.scenarioName === 'string' && sc.scenarioName.trim()
        ? sc.scenarioName.trim().slice(0, 80)
        : typeof sc.label === 'string' && sc.label.trim()
          ? sc.label.trim().slice(0, 80)
          : `Scenario ${idx + 1}`;

    const merged = {
      ...baseProfile,
      currentAge: sc.currentAge ?? baseProfile.currentAge ?? 25,
      retirementAge: sc.retirementAge ?? baseProfile.retirementAge ?? 60,
      lifeExpectancy: sc.lifeExpectancy ?? baseProfile.lifeExpectancy ?? 85,
      currentMonthlyExpenses:
        sc.currentMonthlyExpenses ?? baseProfile.currentMonthlyExpenses ?? 40000,
      inflationRate: sc.inflationRate ?? sc.expectedInflation ?? baseProfile.inflationRate ?? 6,
      healthcareInflationRate:
        sc.healthcareInflationRate ??
        sc.inflationRate ??
        baseProfile.healthcareInflationRate ??
        8,
      preRetirementReturn:
        sc.preRetirementReturn ?? sc.expectedReturn ?? baseProfile.preRetirementReturn ?? 10,
      postRetirementReturn:
        sc.postRetirementReturn ?? baseProfile.postRetirementReturn ?? 8,
      currentMonthlySIPContribution:
        sc.currentMonthlySIPContribution ??
        sc.monthlyInvestment ??
        baseProfile.currentMonthlySIPContribution ??
        0,
      ...(sc.existingSavings !== undefined
        ? { existingAssets: [], existingSavings: sc.existingSavings }
        : {})
    };

    const res = calculateRequiredRetirementSIP(merged);
    const projectedCorpus =
      res.currentMonthlySIPContribution > 0
        ? res.currentProjectedCorpus
        : res.futureValueOfExistingAssets;
    const corpusGap = projectedCorpus - res.requiredCorpus;

    return {
      id: sc.id || `ret-sc-${idx + 1}`,
      scenarioName: label,
      currentAge: res.inputs.currentAge,
      retirementAge: res.inputs.retirementAge,
      lifeExpectancy: res.inputs.lifeExpectancy,
      yearsToRetirement: res.yearsToRetirement,
      inflationRate: res.inputs.inflationRate,
      preRetirementReturn: res.inputs.preRetirementReturn,
      postRetirementReturn: res.inputs.postRetirementReturn,
      existingSavings: res.totalExistingAssets,
      monthlyInvestment: res.currentMonthlySIPContribution,
      futureMonthlyExpense: res.futureMonthlyExpense,
      requiredCorpus: res.requiredCorpus,
      projectedCorpus,
      corpusGap,
      requiredMonthlySIP: res.requiredMonthlySIP,
      isGoalMet: corpusGap >= 0,
      accumulationSchedule: res.accumulationSchedule
    };
  });

  const bestScenario = evaluated.reduce((best, cur) =>
    cur.corpusGap > best.corpusGap ? cur : best
  );

  // Build unified comparison chart dataset by scenario
  const chartData = evaluated.map((s) => ({
    scenarioName: s.scenarioName,
    retirementAge: s.retirementAge,
    requiredCorpus: s.requiredCorpus,
    projectedCorpus: s.projectedCorpus,
    requiredMonthlySIP: s.requiredMonthlySIP,
    corpusGap: s.corpusGap
  }));

  return {
    scenarios: evaluated,
    chartData,
    summary: {
      count: evaluated.length,
      strongestScenarioName: bestScenario.scenarioName,
      strongestCorpusGap: bestScenario.corpusGap
    }
  };
}

module.exports = {
  compareRetirementScenarios
};
