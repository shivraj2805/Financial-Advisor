import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MutualFundDiscovery from './MutualFundDiscovery';
import { mutualFundApi } from '../services/mutualFundApi';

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
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() }
}));
jest.mock('react-markdown', () => ({ children }) => <div>{children}</div>);
jest.mock('remark-gfm', () => () => {});
jest.mock('../services/mutualFundApi', () => ({
  mutualFundApi: {
    listFunds: jest.fn(),
    getRecommendations: jest.fn(),
    getWatchlist: jest.fn(),
    compareFunds: jest.fn()
  }
}));

describe('MutualFundDiscovery UI', () => {
  beforeEach(() => {
    mutualFundApi.getSubCategories = jest.fn().mockResolvedValue({
      success: true,
      data: [
        { name: 'Flexi Cap Fund', count: 40 },
        { name: 'Arbitrage Fund', count: 25 }
      ]
    });
    mutualFundApi.getCoverageReport = jest.fn().mockResolvedValue({
      success: true,
      data: {
        schemesWithMultiDayHistory: 1,
        coverageCounts: { with1YHistory: 1, with3YHistory: 1, with5YHistory: 0 }
      }
    });
    mutualFundApi.getAmcs = jest.fn().mockResolvedValue({
      success: true,
      data: [
        { name: 'PPFAS Mutual Fund', count: 12 },
        { name: 'HDFC Mutual Fund', count: 240 },
        { name: 'Bandhan Mutual Fund', count: 110 }
      ]
    });
    mutualFundApi.listFunds.mockResolvedValue({
      success: true,
      pagination: { page: 1, totalPages: 1, total: 1 },
      dataFreshness: {
        latestNavDate: '2026-12-01',
        lastSuccessfulSynchronization: '2026-12-01T18:00:00.000Z'
      },
      data: [
        {
          schemeCode: '119551',
          schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
          fundHouse: 'PPFAS Mutual Fund',
          category: 'Equity',
          planType: 'Direct',
          optionType: 'Growth',
          latestNAV: 86.45,
          latestNAVDate: '2026-12-01T00:00:00.000Z',
          expenseRatio: null,
          aumCrores: null,
          riskometer: null,
          benchmark: null,
          minimumSip: null,
          observationsCount: 800,
          riskProfile: {
            level: 5,
            label: 'Estimated Risk: High (Equity / Index / ELSS)',
            verified: false,
            riskBadgeLabel: 'Estimated Risk'
          },
          returns: { oneYearCAGR: 18.4, threeYearsCAGR: 21.2, fiveYearsCAGR: null },
          riskMetrics: { annualizedVolatilityPct: 12.5, maxDrawdownPct: -14.2 },
          historicalSip: { period: '3Y', xirrPct: 19.8 }
        }
      ]
    });
  });

  test('renders real scheme cards with CAGR, SIP XIRR, Volatility, Drawdown, and unavailable disclosures', async () => {
    render(<MutualFundDiscovery />);

    await waitFor(() => {
      expect(
        screen.getByText(/Parag Parikh Flexi Cap Fund - Direct Plan - Growth/i)
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/₹86.45/)).toBeInTheDocument();
    expect(screen.getByText(/19.8% \(3Y\)/)).toBeInTheDocument();
    expect(screen.getByText(/12.5%/)).toBeInTheDocument();
    expect(screen.getByText(/-14.2%/)).toBeInTheDocument();
    expect(screen.getAllByText(/N\/A|Insufficient Data/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Estimated Risk/i).length).toBeGreaterThan(0);
  });

  test('supports subcategory filtering and shows Verified Riskometer + factorsReducingScore in personalized results', async () => {
    mutualFundApi.getRecommendations.mockResolvedValue({
      success: true,
      data: {
        totalEvaluated: 1,
        diversification: {
          uniqueAmcsEvaluated: 1,
          uniqueAmcsInResults: 1
        },
        methodologyNotice: 'Transparent score test',
        buckets: {
          strongMatches: [
            {
              scheme: {
                schemeCode: '122639',
                schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
                fundHouse: 'PPFAS Mutual Fund',
                canonicalFundHouse: 'PPFAS Mutual Fund',
                category: 'Equity',
                subCategory: 'Flexi Cap Fund',
                planType: 'Direct',
                optionType: 'Growth',
                latestNAV: 86.45,
                latestNAVDate: '2026-12-01T00:00:00.000Z',
                riskometer: 'Very High',
                disclosureSource: 'amfi_disclosures',
                disclosureUpdatedAt: '2026-12-01T12:00:00.000Z'
              },
              matchingScore: 88,
              riskProfile: {
                level: 6,
                label: 'Very High',
                verified: true,
                riskBadgeLabel: 'Verified Riskometer'
              },
              performanceSummary: {
                oneYearCAGR: 18.4,
                threeYearsCAGR: 21.2,
                fiveYearsCAGR: null,
                annualizedVolatilityPct: 12.5,
                maxDrawdownPct: -14.2,
                observationsCount: 900
              },
              matchReasons: ['Verified Riskometer (Very High) matches risk profile'],
              factorsReducingScore: ['Missing verified disclosures (Expense Ratio)']
            }
          ],
          otherCompatible: [],
          higherRiskAlternatives: [],
          lowerRiskAlternatives: []
        }
      }
    });

    render(<MutualFundDiscovery />);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Flexi Cap Fund/i })).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Filter by subcategory/i), {
      target: { value: 'Flexi Cap Fund' }
    });
    await waitFor(() => {
      expect(mutualFundApi.listFunds).toHaveBeenCalledWith(
        expect.objectContaining({ subCategory: 'Flexi Cap Fund' })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Personalized Matches/i }));
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));

    await waitFor(() => {
      expect(screen.getByText(/Factors reducing score:/i)).toBeInTheDocument();
    });
    expect(screen.getAllByText(/Verified Riskometer/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Missing verified disclosures \(Expense Ratio\)/i)).toBeInTheDocument();
  });

  test('switches to Personalized Matches and Watchlist auth prompt cleanly', async () => {
    render(<MutualFundDiscovery />);

    fireEvent.click(screen.getByRole('button', { name: /Personalized Matches/i }));
    expect(screen.getByText(/Personalized Mutual Fund Finder/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Watchlist/i }));
    expect(screen.getByText(/Sign in to Manage Your Mutual Fund Watchlist/i)).toBeInTheDocument();
  });

  test('renders explicit empty database state and partial sync indicator accurately', async () => {
    mutualFundApi.listFunds.mockResolvedValueOnce({
      success: true,
      pagination: { page: 1, totalPages: 1, total: 0 },
      catalogSummary: { totalSchemesInDb: 0, syncStatus: 'idle', incompletePagination: false },
      dataFreshness: {
        latestNavDate: null,
        syncStatus: 'not_synced_yet',
        incompletePagination: false
      },
      data: []
    });

    render(<MutualFundDiscovery />);

    await waitFor(() => {
      expect(screen.getByText(/Mutual fund database is currently empty/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Not synced yet/i)).toBeInTheDocument();
  });

  test('accepts arbitrary Monthly SIP Budget values >= 500 (e.g. 10000 and 750) without step mismatch and rejects < 500', async () => {
    mutualFundApi.getRecommendations.mockResolvedValue({
      success: true,
      data: {
        recommendations: [],
        portfolioAllocation: [],
        summary: {}
      }
    });

    render(<MutualFundDiscovery />);

    fireEvent.click(screen.getByRole('button', { name: /Personalized Matches/i }));

    const sipInput = screen.getByLabelText(/Monthly SIP Budget/i);
    expect(sipInput).toHaveAttribute('min', '500');
    expect(sipInput).toHaveAttribute('step', 'any');

    fireEvent.change(sipInput, { target: { value: '10000' } });
    expect(sipInput.checkValidity()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));

    await waitFor(() => {
      expect(mutualFundApi.getRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ monthlyInvestment: 10000 })
      );
      expect(screen.getByRole('button', { name: /Find Matching Funds/i })).toBeEnabled();
    });

    mutualFundApi.getRecommendations.mockClear();
    fireEvent.change(sipInput, { target: { value: '750' } });
    expect(sipInput.checkValidity()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));

    await waitFor(() => {
      expect(mutualFundApi.getRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ monthlyInvestment: 750 })
      );
      expect(screen.getByRole('button', { name: /Find Matching Funds/i })).toBeEnabled();
    });

    mutualFundApi.getRecommendations.mockClear();
    fireEvent.change(sipInput, { target: { value: '500' } });
    expect(sipInput.checkValidity()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));

    await waitFor(() => {
      expect(mutualFundApi.getRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ monthlyInvestment: 500 })
      );
      expect(screen.getByRole('button', { name: /Find Matching Funds/i })).toBeEnabled();
    });

    mutualFundApi.getRecommendations.mockClear();
    fireEvent.change(sipInput, { target: { value: '400' } });
    expect(sipInput.checkValidity()).toBe(false);
    expect(sipInput.value).toBe('400');
    fireEvent.submit(sipInput.closest('form'));
    expect(screen.getByRole('alert')).toHaveTextContent('Monthly SIP budget must be at least ₹500.');
    expect(mutualFundApi.getRecommendations).not.toHaveBeenCalled();

    // Restore valid monthly SIP budget and test Expected Return % (1-100, min <= max)
    fireEvent.change(sipInput, { target: { value: '5000' } });
    const minReturnInput = screen.getByLabelText(/Minimum expected return %/i);
    const maxReturnInput = screen.getByLabelText(/Maximum expected return %/i);

    fireEvent.change(minReturnInput, { target: { value: '0.5' } });
    expect(minReturnInput.value).toBe('0.5');
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));
    expect(
      screen.getByText(/Minimum expected return must be between 1% and 100%\./i)
    ).toBeInTheDocument();
    expect(mutualFundApi.getRecommendations).not.toHaveBeenCalled();

    fireEvent.change(minReturnInput, { target: { value: '12.5' } });
    fireEvent.change(maxReturnInput, { target: { value: '105' } });
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));
    expect(
      screen.getByText(/Maximum expected return must be between 1% and 100%\./i)
    ).toBeInTheDocument();
    expect(mutualFundApi.getRecommendations).not.toHaveBeenCalled();

    fireEvent.change(minReturnInput, { target: { value: '20' } });
    fireEvent.change(maxReturnInput, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));
    expect(
      screen.getByText(/Minimum expected return cannot exceed maximum expected return\./i)
    ).toBeInTheDocument();
    expect(mutualFundApi.getRecommendations).not.toHaveBeenCalled();

    // Valid decimals & boundary 100
    fireEvent.change(minReturnInput, { target: { value: '1' } });
    fireEvent.change(maxReturnInput, { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: /Find Matching Funds/i }));
    await waitFor(() => {
      expect(mutualFundApi.getRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({
          monthlyInvestment: 5000,
          expectedReturnMin: 1,
          expectedReturnMax: 100
        })
      );
      expect(screen.getByRole('button', { name: /Find Matching Funds/i })).toBeEnabled();
    });
  });
});
