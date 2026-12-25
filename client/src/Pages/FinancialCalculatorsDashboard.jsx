import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import NavBar from "../components/NavBar";
import PPFCalculator from './PpfCalculator';
import SIPCalculator from './SIPCalculator';
import EMICalculator from './EMICalculator';
import RetirementCalculator from './RetirementCalculator';
import CompoundInterestCalculator from './CompoundInterestCalculator';
import TaxCalculator from './TaxCalculator';

const icons = {
  ppf: '💰',
  sip: '📈',
  emi: '💳',
  retirement: '🏦',
  financialGoals: '🎯',
  compoundInterest: '🧮',
  tax: '📋',
  mutualFunds: '🔍'
};

const CalculatorCard = ({ icon, title, description, onClick }) => {
  return (
    <div
      onClick={onClick}
      className="bg-white hover:bg-emerald-50/70 transition-all duration-200 rounded-2xl shadow-sm p-6 sm:p-8 cursor-pointer group border border-emerald-100 hover:border-emerald-300 hover:shadow-md hover:-translate-y-0.5"
      style={{ minHeight: 220 }}
    >
      <div className="flex items-center mb-4">
        <span className="w-14 h-14 flex items-center justify-center rounded-full bg-gradient-to-br from-green-200 to-emerald-200 text-4xl mr-4 shadow-lg">
          {icon}
        </span>
        <h3 className="text-2xl font-bold text-green-800 group-hover:text-green-600 transition-colors">
          {title}
        </h3>
      </div>
      <p className="text-gray-700 mb-4 text-base leading-relaxed">
        {description}
      </p>
      <div className="flex justify-end">
        <span className="text-green-500 font-semibold group-hover:translate-x-1 transition-transform">
          Open →
        </span>
      </div>
    </div>
  );
};

const FinancialCalculatorsDashboard = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [activeCalculator, setActiveCalculator] = useState(null);
  const [sipPresetProps, setSipPresetProps] = useState({});
  const [language, setLanguage] = useState("en");

  const calculators = [
    {
      id: 'ppf',
      title: 'PPF Calculator',
      description: 'Calculate your Public Provident Fund investment growth and potential returns.',
      icon: icons.ppf,
      component: PPFCalculator
    },
    {
      id: 'sip',
      title: 'SIP Calculator & Planner',
      description: 'Estimate your Systematic Investment Plan returns, step-up growth, target goals, and mutual fund matches.',
      icon: icons.sip,
      component: SIPCalculator
    },
    {
      id: 'mutualFunds',
      title: 'Discover Mutual Funds',
      description: 'Search real Indian mutual funds, analyze historical SIP XIRR & CAGR, compare schemes, and view Gemini AI insights.',
      icon: icons.mutualFunds,
      route: '/mutual-funds'
    },
    {
      id: 'emi',
      title: 'EMI Calculator',
      description: 'Calculate your Equated Monthly Installments for loans.',
      icon: icons.emi,
      component: EMICalculator
    },
    {
      id: 'retirement',
      title: 'Retirement Planner',
      description: 'Plan your inflation-adjusted retirement corpus, required SIP, post-retirement withdrawals, and AI roadmap.',
      icon: icons.retirement,
      component: RetirementCalculator
    },
    {
      id: 'financialGoals',
      title: 'Financial Goal Planner',
      description: 'Create and track multiple inflation-adjusted life goals with feasibility alternatives, SIP linking, and Gemini AI.',
      icon: icons.financialGoals,
      route: '/goals'
    },
    {
      id: 'compoundInterest',
      title: 'Compound Interest Calculator',
      description: 'Understand the power of compounding on your investments.',
      icon: icons.compoundInterest,
      component: CompoundInterestCalculator
    },
    {
      id: 'tax',
      title: 'Tax Calculator',
      description: 'Estimate your tax liability and potential savings.',
      icon: icons.tax,
      component: TaxCalculator
    }
  ];

  useEffect(() => {
    if (location.state?.openCalculator === 'sip') {
      const sipCalc = calculators.find((c) => c.id === 'sip');
      if (sipCalc) {
        setSipPresetProps({
          initialFundContext: location.state.fundContext || null,
          initialMonthlyInvestment: location.state.monthlyInvestment ?? null,
          initialDurationYears: location.state.durationYears || null,
          initialReturnRate: location.state.annualReturn ?? null,
          initialStepUpEnabled: Boolean(location.state.stepUpEnabled),
          initialStepUpType: location.state.stepUpType || 'percentage',
          initialStepUpValue: location.state.stepUpValue ?? 10,
          initialGoalContext: location.state.goalContext || null
        });
        setActiveCalculator(sipCalc);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const handleTransferToSipPlanner = (transferPayload = {}) => {
    const sipCalc = calculators.find((c) => c.id === 'sip');
    if (!sipCalc) return;
    setSipPresetProps({
      initialFundContext: null,
      initialMonthlyInvestment: transferPayload.monthlyInvestment ?? 5000,
      initialDurationYears: transferPayload.years || 10,
      initialReturnRate: transferPayload.annualReturn ?? 12,
      initialStepUpEnabled: Boolean(transferPayload.stepUpEnabled),
      initialStepUpType: transferPayload.stepUpType || 'percentage',
      initialStepUpValue: transferPayload.stepUpValue ?? 10,
      initialGoalContext: transferPayload.goalLabel
        ? {
            goalLabel: transferPayload.goalLabel,
            targetCorpus: transferPayload.targetCorpus || 0,
            existingSavings: transferPayload.existingSavings || 0
          }
        : null
    });
    setActiveCalculator(sipCalc);
  };

  const handleCalculatorSelect = (calculator) => {
    if (calculator.route) {
      navigate(calculator.route);
      return;
    }
    setSipPresetProps({});
    setActiveCalculator(calculator);
  };

  const handleBackToDashboard = () => {
    setActiveCalculator(null);
  };

  if (activeCalculator) {
    const SelectedCalculator = activeCalculator.component;
    return (
      <div className="flex flex-col min-h-screen">
        <NavBar language={language} toggleLanguage={() => setLanguage(language === 'en' ? 'hi' : 'en')} />
        <div className="flex-grow pt-16">
          <button
            onClick={handleBackToDashboard}
            className="m-4 px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600 transition-colors"
          >
            ← Back to Calculators
          </button>
          <SelectedCalculator
            embedded={true}
            {...(activeCalculator.id === 'sip' ? sipPresetProps : {})}
            {...(activeCalculator.id === 'retirement'
              ? { onOpenSipPlanner: handleTransferToSipPlanner }
              : {})}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-gradient-to-tr from-green-50 via-white to-emerald-50 pt-20 pb-24">
      <NavBar language={language} toggleLanguage={() => setLanguage(language === 'en' ? 'hi' : 'en')} />
      <div className="flex-grow px-4 py-6 sm:p-8">
        <div className="container mx-auto max-w-7xl">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-emerald-900 mb-2 text-center">Financial Calculators</h1>
          <p className="text-base sm:text-lg text-emerald-700 mb-8 text-center">Plan, calculate, and optimize your finances with our suite of smart calculators.</p>
          <div className="w-full h-1 bg-gradient-to-r from-emerald-200 via-emerald-300 to-emerald-100 rounded-full mb-10"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {calculators.map((calculator) => (
              <CalculatorCard
                key={calculator.id}
                title={calculator.title}
                description={calculator.description}
                icon={calculator.icon}
                onClick={() => handleCalculatorSelect(calculator)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default FinancialCalculatorsDashboard;
