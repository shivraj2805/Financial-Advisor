import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SIPCalculator from './SIPCalculator';
import { formatINR, formatINRCompact } from '../utils/sipCalculations';

// Polyfill ResizeObserver for Recharts in JSDOM
beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
  useParams: () => ({}),
  useLocation: () => ({ state: null })
}));
jest.mock('../components/NavBar', () => () => <div data-testid="navbar-mock" />);
jest.mock('../Authorisation/axiosConfig', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn()
  }
}));
jest.mock('react-markdown', () => ({ children }) => <div>{children}</div>);
jest.mock('remark-gfm', () => () => {});

describe('SIPCalculator Upgraded Planner', () => {
  test('preserves default SIP calculation showing ₹11,61,695 for ₹5,000 at 12% for 10 years', () => {
    render(<SIPCalculator />);
    expect(screen.getByTestId('projected-maturity-value')).toHaveTextContent('₹11,61,695');
    expect(screen.getByTestId('total-investment-value')).toHaveTextContent('₹6,00,000');
    expect(screen.getByTestId('total-interest-value')).toHaveTextContent('₹5,61,695');
    expect(screen.getByTestId('returns-multiple-value')).toHaveTextContent('1.94x');
  });

  test('verifies Step-Up SIP regression case: ₹10,000/mo, 12%, 20 yrs, 10% step-up', () => {
    render(<SIPCalculator />);
    fireEvent.click(screen.getByRole('tab', { name: /Step-Up SIP/i }));

    fireEvent.change(document.getElementById('sip-monthly-input'), { target: { value: '10000' } });
    fireEvent.change(document.getElementById('sip-period-input'), { target: { value: '20' } });
    fireEvent.change(document.getElementById('sip-return-input'), { target: { value: '12' } });
    fireEvent.change(document.getElementById('stepup-value-input'), { target: { value: '10' } });

    expect(screen.getByTestId('projected-maturity-value')).toHaveTextContent('₹1,98,88,715');
    expect(screen.getByTestId('total-investment-value')).toHaveTextContent('₹68,73,000');
    expect(screen.getByText(/₹68,72,999.94/)).toBeInTheDocument();
  });

  test('rejects 101% and 1000% step-up before calculations and hides invalid results', () => {
    render(<SIPCalculator />);
    fireEvent.click(screen.getByRole('tab', { name: /Step-Up SIP/i }));

    const stepUpInput = document.getElementById('stepup-value-input');

    fireEvent.change(stepUpInput, { target: { value: '101' } });
    expect(screen.getByTestId('sip-validation-error')).toHaveTextContent(
      /Annual step-up \(%\) must be between 0 and 100/i
    );
    expect(screen.queryByTestId('projected-maturity-value')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Generate AI Insights/i })).toBeDisabled();

    fireEvent.change(stepUpInput, { target: { value: '1000' } });
    expect(screen.getByTestId('sip-validation-error')).toHaveTextContent(
      /Annual step-up \(%\) must be between 0 and 100/i
    );
    expect(screen.queryByTestId('projected-maturity-value')).not.toBeInTheDocument();
  });

  test('handles 0% expected return without producing NaN', () => {
    render(<SIPCalculator />);
    const returnInput = screen.getByLabelText(/Expected Return/i, {
      selector: 'input[type="number"]'
    });
    fireEvent.change(returnInput, { target: { value: '0' } });

    expect(screen.getByTestId('projected-maturity-value')).toHaveTextContent('₹6,00,000');
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  test('supports beginning vs end of month timing switch', () => {
    render(<SIPCalculator />);
    fireEvent.click(screen.getByRole('button', { name: /End of Month/i }));
    expect(screen.getByTestId('projected-maturity-value')).toHaveTextContent('₹11,50,193');
  });

  test('formats large Indian numbers into Crores/Lakhs without scientific notation', () => {
    expect(formatINRCompact(19888715)).toBe('₹1.99 Cr');
    expect(formatINRCompact(6873000)).toBe('₹68.7 L');
    expect(formatINR(1161695)).toBe('₹11,61,695');
    expect(formatINRCompact(1e15)).not.toMatch(/e\+/i);
  });

  test('navigates across Target SIP, Inflation Goal, and Saved Plans tabs', () => {
    render(<SIPCalculator />);

    fireEvent.click(screen.getByRole('tab', { name: /Target SIP/i }));
    expect(screen.getByText(/Required Monthly SIP/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Inflation Goal/i }));
    expect(screen.getByText(/Today's Purchasing Power \(Real Cost\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Saved Plans/i }));
    expect(screen.getByText(/Sign in to Save/i)).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: /Discover Funds/i })).toBeInTheDocument();
  });

  test('preserves ₹0 monthly SIP for already-covered goals and renders fractional duration warning', () => {
    render(
      <SIPCalculator
        initialMonthlyInvestment={0}
        initialDurationYears={1}
        initialGoalContext={{
          goalLabel: '6M Trip Fund',
          targetCorpus: 120000,
          existingSavings: 130000,
          isAlreadyCovered: true,
          durationWarning:
            'Original goal horizon is 6 months (0.5 yrs), whereas SIP Planner calculates in whole-year periods (1 yr pre-filled).'
        }}
      />
    );

    expect(document.getElementById('sip-monthly-input').value).toBe('0');
    expect(screen.getByText(/Existing savings already cover/i)).toBeInTheDocument();
    expect(screen.getByTestId('sip-duration-warning')).toHaveTextContent(/6 months/i);
  });
});
