import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FinancialGoalPlanner from './FinancialGoalPlanner';
import AuthContext from '../Authorisation/AuthProvider';
import { financialGoalApi } from '../services/financialGoalApi';
import { sipApi } from '../services/sipApi';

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
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() }
}));

jest.mock('../services/financialGoalApi', () => ({
  financialGoalApi: {
    calculate: jest.fn(),
    calculateScenariosStateless: jest.fn(),
    getAiInsightsStateless: jest.fn(),
    getGoals: jest.fn(),
    createGoal: jest.fn(),
    updateGoal: jest.fn(),
    deleteGoal: jest.fn(),
    getSavedGoalScenarios: jest.fn(),
    updateProgress: jest.fn(),
    linkSipPlan: jest.fn(),
    unlinkSipPlan: jest.fn(),
    getSavedGoalAiInsights: jest.fn()
  }
}));

jest.mock('../services/sipApi', () => ({
  sipApi: {
    getPlans: jest.fn()
  }
}));

jest.mock('../services/mutualFundApi', () => ({
  mutualFundApi: {
    listFunds: jest.fn().mockResolvedValue({ success: true, data: [] })
  }
}));

const sampleGoal = {
  _id: '507f1f77bcf86cd799439099',
  goalName: 'Home Downpayment',
  category: 'Buying a House',
  description: '20% downpayment',
  currentCost: 1500000,
  currentSavings: 200000,
  existingInvestmentAmount: 0,
  targetDate: '2031-12-21T00:00:00.000Z',
  durationYears: 5,
  expectedInflation: 6,
  expectedReturn: 12,
  monthlyBudget: 15000,
  strategy: 'regular',
  stepUpPercentage: 0,
  contributionTiming: 'beginning',
  status: 'active',
  progressLogs: [
    {
      amountAdded: 200000,
      resultingCurrentSavings: 200000,
      note: 'Initial allocated savings',
      recordedAt: '2026-12-21T00:00:00.000Z'
    }
  ],
  linkedSipPlans: [],
  disconnectedSipCount: 0,
  evaluation: {
    inputs: {
      goalName: 'Home Downpayment',
      category: 'Buying a House',
      currentCost: 1500000,
      currentSavings: 200000,
      existingInvestmentAmount: 0,
      durationYears: 5,
      totalMonths: 60,
      expectedInflation: 6,
      expectedReturn: 12,
      monthlyBudget: 15000,
      strategy: 'regular',
      stepUpPercentage: 0,
      contributionTiming: 'beginning'
    },
    horizon: {
      totalMonths: 60,
      durationYears: 5,
      targetDate: '2031-12-21T00:00:00.000Z'
    },
    targets: {
      todaysCost: 1500000,
      futureTargetAmount: 2007338,
      inflationImpactAmount: 507338,
      inflationMultiplier: 1.34,
      realAnnualReturn: 5.66
    },
    existingCapital: {
      currentSavings: 200000,
      existingInvestmentAmount: 0,
      totalStartingCapital: 200000,
      futureValueOfExistingSavings: 363339,
      remainingCorpusGap: 1643999,
      isAlreadyCovered: false
    },
    requiredSipPlan: {
      strategy: 'regular',
      stepUpPercentage: 0,
      contributionTiming: 'beginning',
      requiredMonthlySip: 19928,
      requiredRegularMonthlySip: 19928,
      requiredStepUpInitialSip: 16500,
      benchmarkStepUpPct: 10,
      totalSipContributions: 1195680,
      totalCapitalInvested: 1395680,
      estimatedReturns: 611658,
      projectedMaturityAmount: 2007338,
      finalMonthlySip: 19928
    },
    budgetFeasibility: {
      monthlyBudget: 15000,
      linkedSipMonthlyContribution: 0,
      effectiveMonthlyCommitment: 15000,
      totalCapitalInvested: 1100000,
      estimatedReturns: 500000,
      projectedCorpusWithBudget: 1600000,
      shortfallWithBudget: 407338,
      surplusWithBudget: 0,
      isFeasible: false,
      alternatives: {
        requiredMonthlySipTotal: 19928,
        additionalMonthlySipNeeded: 4928,
        extendedTotalMonths: 72,
        extendedTotalYears: 6,
        extraMonthsNeeded: 12,
        requiredStepUpPctWithBudget: 18,
        maxAffordableTodayCost: 1195600,
        targetReductionToday: 304400,
        additionalInitialSavingsNeeded: 224220
      }
    },
    actualProgress: {
      totalActualSavedAndInvested: 200000,
      remainingAmountAgainstFutureTarget: 1807338,
      goalCompletionPct: 10,
      todaysGoalProgressPct: 13.3,
      separationDisclosure: 'Actual savings kept strictly separate from projected returns.'
    },
    sipPlannerTransferPayload: {
      goalId: '507f1f77bcf86cd799439099',
      goalName: 'Home Downpayment',
      category: 'Buying a House',
      targetCorpus: 2007338,
      todaysCost: 1500000,
      inflationAdjustedTarget: 2007338,
      requiredMonthlySip: 19928,
      years: 5,
      durationMonths: 60,
      annualReturn: 12,
      contributionTiming: 'beginning',
      stepUpEnabled: false,
      stepUpType: 'percentage',
      stepUpValue: 10,
      existingSavings: 200000
    },
    yearlyBreakdown: [
      {
        periodLabel: 'Yr 1',
        inflatedTargetAtPeriod: 1590000,
        requiredPlanCorpus: 480000,
        budgetPlanCorpus: 415000
      }
    ]
  }
};

const sampleScenarios = {
  baseGoalName: 'Home Downpayment',
  assumptionDisclaimer: 'Illustrative assumptions, not guaranteed returns.',
  scenarios: [
    {
      id: 'conservative',
      label: 'Conservative (8% p.a.)',
      expectedReturn: 8,
      futureGoalAmount: 2007338,
      requiredMonthlySip: 22995,
      totalInvestment: 1579700,
      estimatedInvestmentReturns: 427638,
      projectedCorpusWithBudget: 1410000,
      shortfallWithBudget: 597338,
      isFeasible: false
    },
    {
      id: 'moderate',
      label: 'Moderate (10% p.a.)',
      expectedReturn: 10,
      futureGoalAmount: 2007338,
      requiredMonthlySip: 21400,
      totalInvestment: 1484000,
      estimatedInvestmentReturns: 523338,
      projectedCorpusWithBudget: 1505000,
      shortfallWithBudget: 502338,
      isFeasible: false
    },
    {
      id: 'aggressive',
      label: 'Aggressive (12% p.a.)',
      expectedReturn: 12,
      futureGoalAmount: 2007338,
      requiredMonthlySip: 19928,
      totalInvestment: 1395680,
      estimatedInvestmentReturns: 611658,
      projectedCorpusWithBudget: 1600000,
      shortfallWithBudget: 407338,
      isFeasible: false
    }
  ]
};

describe('FinancialGoalPlanner UI', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    financialGoalApi.getGoals.mockResolvedValue({
      success: true,
      data: {
        goals: [sampleGoal],
        dashboardSummary: {
          totalGoals: 1,
          activeGoalsCount: 1,
          completedGoalsCount: 0,
          archivedGoalsCount: 0,
          totalTodaysCost: 1500000,
          totalTargetAmount: 2007338,
          totalCurrentSavings: 200000,
          totalRemainingAmount: 1807338,
          overallCompletionPct: 10
        }
      }
    });
    financialGoalApi.getSavedGoalScenarios.mockResolvedValue({
      success: true,
      data: sampleScenarios
    });
    sipApi.getPlans.mockResolvedValue({
      success: true,
      plans: [
        {
          _id: '507f1f77bcf86cd799439022',
          name: 'House Core SIP',
          planType: 'regular',
          inputs: { monthlyInvestment: 15000, years: 5, annualReturn: 12 },
          calculatedSummary: { requiredMonthlySip: 15000, maturityValue: 1237295 }
        }
      ]
    });
  });

  test('renders authenticated dashboard KPIs, goal card, details, shortfall alternatives, and SIP transfer', async () => {
    render(
      <AuthContext.Provider value={{ isAuthenticated: true }}>
        <FinancialGoalPlanner />
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('kpi-active-goals')).toHaveTextContent('1');
    });
    expect(screen.getByText('Home Downpayment')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-overall-completion')).toHaveTextContent('10%');

    // Open Goal Details & verify backend numbers + alternatives + SIP transfer
    fireEvent.click(screen.getByRole('button', { name: /^Details$/i }));
    expect(screen.getByTestId('goal-future-target')).toHaveTextContent('₹20,07,338');
    expect(screen.getByTestId('goal-required-sip')).toHaveTextContent('₹19,928');
    expect(screen.getByTestId('goal-actual-saved')).toHaveTextContent('₹2,00,000');
    expect(screen.getByText(/Ways to Bridge the/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create SIP Plan for This Goal/i }));
    expect(mockNavigate).toHaveBeenCalledWith(
      '/ppf',
      expect.objectContaining({
        state: expect.objectContaining({
          openCalculator: 'sip',
          monthlyInvestment: 19928,
          durationYears: 5,
          goalContext: expect.objectContaining({
            goalId: '507f1f77bcf86cd799439099',
            goalLabel: 'Home Downpayment',
            targetCorpus: 2007338
          })
        })
      })
    );
  });

  test('validates goal creation inputs before submitting and creates valid goal via backend', async () => {
    financialGoalApi.createGoal.mockResolvedValueOnce({
      success: true,
      data: { ...sampleGoal, _id: '507f1f77bcf86cd799439100', goalName: 'Higher Studies' }
    });

    render(
      <AuthContext.Provider value={{ isAuthenticated: true }}>
        <FinancialGoalPlanner />
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('Home Downpayment')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /New Financial Goal/i }));
    // Submit empty form -> blocked cleanly with inline validation message
    fireEvent.click(screen.getByRole('button', { name: /Save & Calculate Goal/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Goal name must be between/i);
    expect(financialGoalApi.createGoal).not.toHaveBeenCalled();

    // Fill valid fields
    fireEvent.change(screen.getByLabelText(/Goal Name \*/i), {
      target: { value: 'Higher Studies' }
    });
    fireEvent.change(screen.getByLabelText(/Current Estimated Cost/i), {
      target: { value: '1000000' }
    });
    fireEvent.change(screen.getByLabelText(/Monthly Budget/i), {
      target: { value: '12000' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Save & Calculate Goal/i }));

    await waitFor(() => {
      expect(financialGoalApi.createGoal).toHaveBeenCalledWith(
        expect.objectContaining({
          goalName: 'Higher Studies',
          currentCost: 1000000,
          monthlyBudget: 12000
        })
      );
    });
  });

  test('supports progress logging, Scenario Simulator, Linked SIPs, Gemini AI insights, and delete confirmation', async () => {
    financialGoalApi.updateProgress.mockResolvedValueOnce({
      success: true,
      data: {
        ...sampleGoal,
        currentSavings: 250000,
        evaluation: {
          ...sampleGoal.evaluation,
          actualProgress: {
            ...sampleGoal.evaluation.actualProgress,
            totalActualSavedAndInvested: 250000,
            goalCompletionPct: 12.5
          }
        }
      }
    });
    financialGoalApi.getSavedGoalAiInsights.mockResolvedValueOnce({
      success: true,
      data: {
        insights: 'Based on ₹20,07,338 future target, adding ₹4,928/mo eliminates the shortfall.',
        verifiedContext: {
          targets: sampleGoal.evaluation.targets,
          requiredSipPlan: sampleGoal.evaluation.requiredSipPlan,
          actualProgress: sampleGoal.evaluation.actualProgress,
          budgetFeasibility: sampleGoal.evaluation.budgetFeasibility
        }
      }
    });
    financialGoalApi.deleteGoal.mockResolvedValueOnce({ success: true, data: { deletedId: sampleGoal._id } });

    render(
      <AuthContext.Provider value={{ isAuthenticated: true }}>
        <FinancialGoalPlanner />
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('Home Downpayment')).toBeInTheDocument();
    });

    // Log Savings contribution on Details tab
    fireEvent.click(screen.getByRole('button', { name: /^Details$/i }));
    fireEvent.change(screen.getByLabelText(/Add savings amount/i), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: /Log Savings/i }));
    await waitFor(() => {
      expect(financialGoalApi.updateProgress).toHaveBeenCalledWith(
        '507f1f77bcf86cd799439099',
        expect.objectContaining({ addedContribution: 50000 })
      );
    });

    // Scenario Simulator tab
    fireEvent.click(screen.getByRole('tab', { name: /Scenario Simulator/i }));
    await waitFor(() => {
      expect(screen.getByText('Conservative (8% p.a.)')).toBeInTheDocument();
    });
    expect(screen.getByText('Aggressive (12% p.a.)')).toBeInTheDocument();

    // Linked SIP Plans tab
    fireEvent.click(screen.getByRole('tab', { name: /Linked SIP Plans/i }));
    expect(screen.getByText(/Connected SIP Plans for/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Select saved SIP plan to link/i), {
      target: { value: '507f1f77bcf86cd799439022' }
    });
    fireEvent.click(screen.getByRole('button', { name: /^Link SIP Plan$/i }));
    await waitFor(() => {
      expect(financialGoalApi.linkSipPlan).toHaveBeenCalledWith(
        '507f1f77bcf86cd799439099',
        '507f1f77bcf86cd799439022'
      );
    });

    // Gemini AI Advisor tab
    fireEvent.click(screen.getByRole('tab', { name: /Gemini AI Advisor/i }));
    fireEvent.click(screen.getByRole('button', { name: /Analyze This Goal/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Based on ₹20,07,338 future target, adding ₹4,928\/mo eliminates the shortfall/i)
      ).toBeInTheDocument();
    });

    // Dashboard delete confirmation modal
    fireEvent.click(screen.getByRole('tab', { name: /Goals Dashboard/i }));
    fireEvent.click(screen.getByLabelText(/Delete Home Downpayment/i));
    expect(screen.getByText(/Delete Financial Goal\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Delete/i }));
    await waitFor(() => {
      expect(financialGoalApi.deleteGoal).toHaveBeenCalledWith('507f1f77bcf86cd799439099');
    });
  });

  test('displays guest planning prompt cleanly when unauthenticated', () => {
    render(
      <AuthContext.Provider value={{ isAuthenticated: false }}>
        <FinancialGoalPlanner />
      </AuthContext.Provider>
    );
    expect(screen.getByText(/Sign in to Save & Track Persistent Financial Goals/i)).toBeInTheDocument();
    expect(financialGoalApi.getGoals).not.toHaveBeenCalled();
  });

  test('renders expired matured goals cleanly, displays linked SIP breakdown, and forwards sub-year durationWarning on SIP transfer', async () => {
    const maturedWithLinkedGoal = {
      ...sampleGoal,
      evaluation: {
        ...sampleGoal.evaluation,
        horizon: {
          ...sampleGoal.evaluation.horizon,
          totalMonths: 0,
          isExpired: true,
          maturityStatus: 'matured_shortfall'
        },
        budgetFeasibility: {
          ...sampleGoal.evaluation.budgetFeasibility,
          linkedSipMonthlyContribution: 20000,
          unallocatedMonthlyBudget: 5000,
          effectiveMonthlyCommitment: 25000,
          linkedSipProjectedCorpus: 4646781,
          unallocatedBudgetProjectedCorpus: 1692948
        },
        sipPlannerTransferPayload: {
          ...sampleGoal.evaluation.sipPlannerTransferPayload,
          requiredMonthlySip: 0,
          years: 1,
          durationMonths: 6,
          exactDurationYears: 0.5,
          isDurationAdjustedForSip: true,
          durationWarning: 'Original goal horizon is 6 months (0.5 yrs).',
          isAlreadyCovered: true
        }
      }
    };

    financialGoalApi.getGoals.mockResolvedValueOnce({
      success: true,
      data: {
        goals: [maturedWithLinkedGoal],
        dashboardSummary: {
          totalGoals: 1,
          activeGoalsCount: 1,
          completedGoalsCount: 0,
          archivedGoalsCount: 0,
          totalTodaysCost: 1500000,
          totalTargetAmount: 2007338,
          totalCurrentSavings: 200000,
          totalRemainingAmount: 1807338,
          overallCompletionPct: 10
        }
      }
    });

    render(
      <AuthContext.Provider value={{ isAuthenticated: true }}>
        <FinancialGoalPlanner />
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('Home Downpayment')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Details$/i }));
    expect(screen.getByText(/Matured \(0 months remaining\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Linked SIP Corpus/i)).toBeInTheDocument();
    expect(screen.getByText(/Additional Unallocated Budget/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create SIP Plan for This Goal/i }));
    expect(mockNavigate).toHaveBeenCalledWith(
      '/ppf',
      expect.objectContaining({
        state: expect.objectContaining({
          monthlyInvestment: 0,
          goalContext: expect.objectContaining({
            isDurationAdjustedForSip: true,
            durationWarning: 'Original goal horizon is 6 months (0.5 yrs).',
            isAlreadyCovered: true
          })
        })
      })
    );
  });
});
