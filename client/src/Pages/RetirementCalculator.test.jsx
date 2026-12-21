import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RetirementCalculator from './RetirementCalculator';
import { retirementApi } from '../services/retirementApi';

const mockNavigate = jest.fn();

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

jest.mock('../components/NavBar', () => () => <div data-testid="navbar-mock" />);
jest.mock('react-markdown', () => ({ children }) => <div>{children}</div>);
jest.mock('remark-gfm', () => () => {});
jest.mock('../Authorisation/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() }
}));

jest.mock('../services/retirementApi', () => ({
  retirementApi: {
    calculate: jest.fn(),
    ageComparison: jest.fn(),
    withdrawalPlan: jest.fn(),
    compareScenarios: jest.fn(),
    getAiInsights: jest.fn(),
    getPlans: jest.fn(),
    createPlan: jest.fn(),
    deletePlan: jest.fn()
  }
}));

jest.mock('../services/sipApi', () => ({
  sipApi: {
    getPlans: jest.fn().mockResolvedValue({ success: true, plans: [] })
  }
}));

jest.mock('../services/mutualFundApi', () => ({
  mutualFundApi: {
    listFunds: jest.fn().mockResolvedValue({ success: true, data: [] })
  }
}));

const sampleCalculation = {
  yearsToRetirement: 35,
  retirementDuration: 25,
  effectiveExpensesToday: { totalMonthly: 40000, totalAnnual: 480000 },
  futureMonthlyExpense: 307443,
  futureAnnualExpense: 3689322,
  requiredCorpus: 71500000,
  totalExistingAssets: 200000,
  futureValueOfExistingAssets: 13096550,
  remainingCorpusGap: 58403450,
  isAlreadyCoveredByExistingAssets: false,
  requiredMonthlySIP: 11200,
  requiredRegularMonthlySIP: 11200,
  requiredStepUpInitialSIP: 4800,
  stepUpBenchmarkRate: 10,
  stepUpBenchmarkType: 'percentage',
  totalSipInvestmentRequired: 4704000,
  estimatedInvestmentGrowth: 53699450,
  projectedCorpusAtRequiredSip: 71500000,
  currentMonthlySIPContribution: 10000,
  currentProjectedCorpus: 65000000,
  corpusSurplusOrShortfall: -6500000,
  realPostRetirementReturn: 1.89,
  inputs: {
    currentAge: 25,
    retirementAge: 60,
    lifeExpectancy: 85,
    inflationRate: 6,
    healthcareInflationRate: 8,
    preRetirementReturn: 12,
    postRetirementReturn: 8,
    contributionTiming: 'beginning',
    withdrawalTiming: 'beginning',
    stepUpEnabled: false
  },
  accumulationSchedule: [
    {
      year: 1,
      age: 26,
      ageLabel: 'Age 26',
      existingAssetsValue: 225365,
      projectedCorpusOnRequiredPlan: 368000,
      realPurchasingPowerOnRequiredPlan: 347170,
      totalInvestedOnRequiredPlan: 334400
    }
  ],
  expenseProjectionSeries: [
    { year: 0, age: 25, ageLabel: 'Age 25', monthlyExpense: 40000 },
    { year: 35, age: 60, ageLabel: 'Age 60', monthlyExpense: 307443 }
  ],
  sipPlannerTransferPayload: {
    monthlyInvestment: 11200,
    years: 35,
    annualReturn: 12,
    stepUpEnabled: false,
    stepUpType: 'percentage',
    stepUpValue: 10,
    targetCorpus: 58403450,
    existingSavings: 200000,
    goalLabel: 'Retirement Goal (Age 60)'
  }
};

describe('RetirementCalculator Upgraded Planner', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    retirementApi.calculate.mockResolvedValue({ success: true, data: sampleCalculation });
    retirementApi.ageComparison.mockResolvedValue({
      success: true,
      data: {
        comparisons: [
          {
            retirementAge: 55,
            isSelectedTargetAge: false,
            yearsAvailableToInvest: 30,
            futureMonthlyExpense: 229740,
            requiredCorpus: 55000000,
            estimatedCorpusWithCurrentPlan: 42000000,
            corpusSurplusOrShortfall: -13000000,
            requiredMonthlySIP: 15800
          },
          {
            retirementAge: 60,
            isSelectedTargetAge: true,
            yearsAvailableToInvest: 35,
            futureMonthlyExpense: 307443,
            requiredCorpus: 71500000,
            estimatedCorpusWithCurrentPlan: 65000000,
            corpusSurplusOrShortfall: -6500000,
            requiredMonthlySIP: 11200
          }
        ]
      }
    });
    retirementApi.withdrawalPlan.mockResolvedValue({
      success: true,
      data: {
        startingCorpus: 71500000,
        initialMonthlyWithdrawal: 307443,
        initialAnnualWithdrawal: 3689316,
        initialAnnualWithdrawalRatePct: 5.16,
        nominalReturnPct: 8,
        inflationPct: 6,
        realReturnPct: 1.89,
        endingCorpusBalance: 250000,
        totalWithdrawn: 185000000,
        lastsThroughDuration: true,
        estimatedExhaustionAge: null,
        lifeExpectancyAge: 85,
        complianceDisclaimer: 'Not guaranteed safe withdrawal rate.',
        yearlyDepletion: [
          {
            ageLabel: 'Age 61',
            endingBalance: 71000000,
            realEndingBalance: 66981132
          }
        ]
      }
    });
    retirementApi.compareScenarios.mockResolvedValue({
      success: true,
      data: { scenarios: [], chartData: [] }
    });
  });

  test('starts with blank personal inputs and zero hardcoded KPIs, then shows backend results after user enters values and clicks Calculate', async () => {
    const onOpenSip = jest.fn();
    render(<RetirementCalculator embedded={true} onOpenSipPlanner={onOpenSip} />);

    // Initially no hardcoded corpus or required SIP KPIs should be shown
    expect(screen.queryByTestId('retirement-target-corpus')).not.toBeInTheDocument();
    expect(screen.queryByTestId('retirement-required-sip')).not.toBeInTheDocument();

    // User enters their own values
    fireEvent.change(screen.getByLabelText(/Current Age/i), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText(/Retirement Age/i), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText(/Life Expectancy/i), { target: { value: '85' } });
    fireEvent.change(screen.getByLabelText(/Current Monthly Expenses/i), {
      target: { value: '40000' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Calculate Retirement Plan/i }));

    await waitFor(() => {
      expect(screen.getByTestId('retirement-target-corpus')).toBeInTheDocument();
    });

    expect(screen.getByTestId('retirement-required-sip')).toHaveTextContent('₹11,200');

    // Transfer to SIP Planner
    fireEvent.click(screen.getByRole('button', { name: /Create Retirement SIP Plan/i }));
    expect(onOpenSip).toHaveBeenCalledWith(
      expect.objectContaining({
        monthlyInvestment: 11200,
        years: 35,
        goalLabel: 'Retirement Goal (Age 60)'
      })
    );

    // Switch to Age Comparison
    fireEvent.click(screen.getByRole('tab', { name: /Age Comparison/i }));
    expect(screen.getByText(/How Retiring Earlier vs Delaying Changes Your Plan/i)).toBeInTheDocument();

    // Switch to Post-Retirement Income and simulate
    fireEvent.click(screen.getByRole('tab', { name: /Retirement Income/i }));
    fireEvent.click(screen.getByRole('button', { name: /Simulate Withdrawals/i }));
    await waitFor(() => {
      expect(screen.getByText(/Post-Retirement Monthly Income/i)).toBeInTheDocument();
    });

    // Switch to Gemini AI Advisor & test prompt
    retirementApi.getAiInsights.mockResolvedValueOnce({
      success: true,
      data: {
        insights: 'AI Explanation grounded in backend numbers.',
        verifiedContext: {
          corpusSummary: sampleCalculation
        }
      }
    });
    fireEvent.click(screen.getByRole('tab', { name: /Gemini AI Advisor/i }));
    fireEvent.click(screen.getByRole('button', { name: /Can I retire at 50\?/i }));

    await waitFor(() => {
      expect(screen.getByText(/AI Explanation grounded in backend numbers\./i)).toBeInTheDocument();
    });
  });
});
