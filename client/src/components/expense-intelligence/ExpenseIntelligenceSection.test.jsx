import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExpenseTracker from '../../Pages/ExpenseTracker';
import { expenseIntelligenceApi } from '../../services/expenseIntelligenceApi';
import api from '../../Authorisation/axiosConfig';

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

jest.mock('../../components/NavBar', () => () => <div data-testid="navbar-mock" />);
jest.mock('react-markdown', () => ({ children }) => <div>{children}</div>);
jest.mock('remark-gfm', () => () => {});

jest.mock('../../Authorisation/axiosConfig', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn()
  }
}));

jest.mock('../../services/expenseIntelligenceApi', () => ({
  expenseIntelligenceApi: {
    getDashboardBundle: jest.fn(),
    updateBudgetDecision: jest.fn(),
    updateAnomalyDecision: jest.fn(),
    generateAiInsights: jest.fn(),
    chat: jest.fn()
  }
}));

const sampleBundle = {
  overview: {
    hasData: true,
    insufficientDataForScore: false,
    activeMonthLabel: 'Dec 26',
    metrics: {
      totalMonthlyIncome: 85000,
      totalMonthlyExpenses: 32500,
      monthlySavings: 52500,
      savingsRatePct: 61.8,
      essentialSpending: 19500,
      discretionarySpending: 5000,
      essentialSharePct: 60,
      discretionarySharePct: 15.4,
      averageDailyExpenditure: 1548
    },
    healthScore: {
      score: 86,
      band: 'Excellent',
      explanation: 'Strong savings cushion and stable monthly expenditure.',
      positiveFactors: ['Strong savings rate (61.8% of income saved)', 'No major unusual spending spikes'],
      negativeFactors: ['1 unusual spending observation(s) flagged'],
      breakdown: {
        savingsRatePts: 30,
        expenseToIncomePts: 20,
        consistencyPts: 13,
        budgetAdherencePts: 14,
        anomalyControlPts: 9
      },
      isDeterministic: true
    }
  },
  insights: {
    hasData: true,
    structuredInsights: [
      {
        id: 'surge-Food & Dining',
        title: 'Food & Dining Spend Increased by 24%',
        explanation: 'Food expenses increased by 24% compared with the previous month.',
        supportingMetrics: 'Current: ₹8,000 vs Prior: ₹6,450',
        severity: 'Medium',
        recommendation: 'Review dining out entries.'
      }
    ]
  },
  budgets: {
    hasData: true,
    note: 'Recommendations consider historical spend, income, and savings.',
    totalPotentialMonthlySavings: 1500,
    recommendations: [
      {
        category: 'Food & Dining',
        historicalAverage: 8000,
        currentMonthSpend: 8000,
        effectiveBudget: 6500,
        potentialMonthlySavings: 1500,
        status: 'suggested',
        isOverBudget: true,
        suggestion: 'Cook more weekday meals.'
      }
    ]
  },
  forecast: {
    hasData: true,
    isSufficientHistory: true,
    isEstimate: true,
    activeMonthLabel: 'Dec 26',
    nextMonthLabel: 'Jan 27',
    estimateDisclaimer: 'All spending predictions are statistical estimates.',
    endOfMonthPrediction: {
      activeMonthLabel: 'Dec 26',
      spentSoFar: 32500,
      predictedEndOfMonthExpense: 38500,
      estimatedEndOfMonthSavings: 46500
    },
    forecast: {
      predictedTotalExpense: 36000,
      estimatedMonthlySavings: 49000,
      confidence: 'Moderate (2–3 months history)'
    },
    categoryForecasts: [
      { category: 'Food & Dining', historicalAverage: 6500, predictedAmount: 7800 }
    ],
    atRiskCategories: [
      { category: 'Food & Dining', endOfMonthEstimate: 8200, budgetTarget: 6500 }
    ]
  },
  anomalies: {
    hasData: true,
    insufficientHistory: false,
    observationLabel: 'Unusual spending observations are not confirmed fraud.',
    summary: { activeFlagged: 1 },
    anomalies: [
      {
        transactionId: 'tx-1',
        amount: 15000,
        category: 'Shopping',
        description: 'Electronics Purchase',
        date: '2026-12-20T00:00:00.000Z',
        severity: 'High',
        confidencePct: 91,
        whyFlagged: 'Amount is 3.8x usual Shopping average.',
        status: 'flagged',
        label: 'Unusual spending observation'
      }
    ]
  }
};

describe('Embedded AI Financial Intelligence in Existing Expense Tracker Dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === '/transactions') {
        return Promise.resolve({
          data: [{ _id: 'tx-1', type: 'expense', amount: 15000, category: 'Shopping', text: 'Electronics Purchase', date: '2026-12-20' }]
        });
      }
      if (url === '/transactions/stats') {
        return Promise.resolve({
          data: {
            totalIncome: 85000,
            totalExpense: 32500,
            balance: 52500,
            totalTransactions: 1,
            categoryBreakdown: { Shopping: { expense: 15000, income: 0 } }
          }
        });
      }
      return Promise.resolve({ data: ['Salary', 'Food & Dining', 'Shopping'] });
    });
    expenseIntelligenceApi.getDashboardBundle.mockResolvedValue({ success: true, data: sampleBundle });
  });

  test('keeps the original 5-item sidebar unchanged and renders AI Financial Intelligence directly on Dashboard', async () => {
    render(<ExpenseTracker />);

    await waitFor(() => {
      expect(screen.getByText('Financial Dashboard')).toBeInTheDocument();
    });

    // Must NOT add a separate AI Intelligence sidebar tab
    expect(screen.queryByRole('button', { name: /^AI Intelligence$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Dashboard$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Analytics$/i })).toBeInTheDocument();

    // Embedded AI Financial Intelligence renders directly inside Dashboard
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /AI Financial Intelligence/i })).toBeInTheDocument();
    });
    expect(screen.getByTestId('expense-health-score')).toHaveTextContent('86/100');
    expect(screen.getByText('Excellent')).toBeInTheDocument();
    expect(screen.getByText(/Food & Dining Spend Increased by 24%/i)).toBeInTheDocument();
    expect(screen.getByTestId('forecast-predicted-expense')).toHaveTextContent('₹38,500');
    expect(screen.getByText(/Electronics Purchase/i)).toBeInTheDocument();

    // Budget recommendation accept action
    expenseIntelligenceApi.updateBudgetDecision.mockResolvedValueOnce({
      success: true,
      data: {
        ...sampleBundle.budgets,
        recommendations: [{ ...sampleBundle.budgets.recommendations[0], status: 'accepted' }]
      }
    });
    fireEvent.click(screen.getByRole('button', { name: /^Accept$/i }));
    await waitFor(() => {
      expect(expenseIntelligenceApi.updateBudgetDecision).toHaveBeenCalledWith('Food & Dining', {
        status: 'accepted'
      });
    });

    // Anomaly Mark Reviewed action
    expenseIntelligenceApi.updateAnomalyDecision.mockResolvedValueOnce({
      success: true,
      data: {
        ...sampleBundle.anomalies,
        anomalies: [{ ...sampleBundle.anomalies.anomalies[0], status: 'reviewed' }]
      }
    });
    fireEvent.click(screen.getByRole('button', { name: /Mark Reviewed/i }));
    await waitFor(() => {
      expect(expenseIntelligenceApi.updateAnomalyDecision).toHaveBeenCalledWith('tx-1', {
        status: 'reviewed'
      });
    });

    // Embedded Ask Your Expense Advisor chat
    expenseIntelligenceApi.chat.mockResolvedValueOnce({
      success: true,
      data: {
        insights: 'Shopping (₹15,000) and Food & Dining (₹8,000) lead your spend.',
        verifiedSummary: sampleBundle.overview
      }
    });
    fireEvent.click(screen.getByRole('button', { name: /Where am I spending the most\?/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Shopping \(₹15,000\) and Food & Dining \(₹8,000\) lead your spend\./i)
      ).toBeInTheDocument();
    });
  });

  test('renders onboarding empty state without fabricating scores when transaction history is empty', async () => {
    expenseIntelligenceApi.getDashboardBundle.mockResolvedValueOnce({
      success: true,
      data: { overview: { hasData: false }, insights: {}, budgets: {}, forecast: {}, anomalies: {} }
    });

    render(<ExpenseTracker />);

    await waitFor(() => {
      expect(screen.getByText(/Start Adding Transactions to Unlock AI Intelligence/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId('expense-health-score')).not.toBeInTheDocument();
  });

  test('keeps existing Dashboard KPIs visible even if AI Intelligence API errors', async () => {
    expenseIntelligenceApi.getDashboardBundle.mockRejectedValueOnce(new Error('Network down'));

    render(<ExpenseTracker />);

    await waitFor(() => {
      expect(screen.getByText('Total Income')).toBeInTheDocument();
    });
    expect(screen.getByText('Unable to load AI Financial Intelligence right now. Your dashboard totals above remain unaffected.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Retry$/i })).toBeInTheDocument();
  });
});
