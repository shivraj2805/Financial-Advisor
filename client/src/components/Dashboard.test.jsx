import React from 'react';
import { render, screen } from '@testing-library/react';
import Dashboard from './Dashboard';

jest.mock('./expense-intelligence/ExpenseIntelligenceSection', () => {
  return function MockExpenseIntelligenceSection() {
    return <div data-testid="mock-expense-intelligence" />;
  };
});

describe('Dashboard production telemetry accuracy', () => {
  test('never displays hardcoded fake percentages when transactionTrends is unavailable and guards zero expense divide', () => {
    render(
      <Dashboard
        stats={{
          totalIncome: 75000,
          totalExpense: 0,
          balance: 75000,
          categoryBreakdown: {},
          totalTransactions: 1
        }}
        transactions={[]}
      />
    );

    expect(screen.getByText('Financial Dashboard')).toBeInTheDocument();
    expect(screen.queryByText('12.5%')).not.toBeInTheDocument();
    expect(screen.queryByText('8.3%')).not.toBeInTheDocument();
    expect(screen.queryByText('15.2%')).not.toBeInTheDocument();
    expect(screen.getByText('Surplus')).toBeInTheDocument();
  });

  test('renders real backend-derived income and expense trends when present', () => {
    render(
      <Dashboard
        stats={{
          totalIncome: 100000,
          totalExpense: 30000,
          balance: 70000,
          transactionTrends: {
            incomeChange: 24.5,
            expenseChange: -9.2
          },
          categoryBreakdown: {
            Food: { expense: 15000 }
          },
          totalTransactions: 3
        }}
        transactions={[]}
      />
    );

    expect(screen.getByText('24.5%')).toBeInTheDocument();
    expect(screen.getByText('9.2%')).toBeInTheDocument();
    expect(screen.getByText('50.0% of total')).toBeInTheDocument();
  });
});
