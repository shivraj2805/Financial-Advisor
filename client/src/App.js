import React, { Suspense, lazy } from "react";
import "./App.css";
import "react-toastify/dist/ReactToastify.css";
import { Routes, Route } from "react-router-dom";
import { ToastContainer } from "react-toastify";

import ErrorBoundary from "./components/ErrorBoundary";
import AppLayout from "./components/AppLayout";
import UnifiedAssistant from "./components/UnifiedAssistant";
import VoiceNavigator from "./components/VoiceNavigator";
import VoiceNavigatorBanner from "./components/VoiceNavigatorBanner";
import ProtectedRoute from "./components/protected-route";

import LandingPage from "./LandingPage/Landingpage";
import LoginPage from "./Pages/Login";
import RegistrationPage from "./Pages/Signup";
import SuccessLogin from "./Pages/SuccessLogin";
import ErrorPage from "./components/ErrorPage";

// Route-level code splitting for faster initial page load
const FinancialAdvisor = lazy(() => import("./Pages/Heropage"));
const Profile = lazy(() => import("./Pages/Profile"));
const NewsPage = lazy(() => import("./Pages/NewsPage"));
const LearningCenter = lazy(() => import("./Pages/Learnings"));
const VerticalRoadmap = lazy(() => import("./Pages/Roadmap"));
const YouTubeShorts = lazy(() => import("./components/Shorts"));
const GovernmentSchemes = lazy(() => import("./Pages/GovernmentScheme"));
const PPFCalculator = lazy(() => import("./Pages/FinancialCalculatorsDashboard"));
const SIPCalculator = lazy(() => import("./Pages/SIPCalculator"));
const RetirementCalculator = lazy(() => import("./Pages/RetirementCalculator"));
const FinancialGoalPlanner = lazy(() => import("./Pages/FinancialGoalPlanner"));
const MutualFundDiscovery = lazy(() => import("./Pages/MutualFundDiscovery"));
const MutualFundDetails = lazy(() => import("./Pages/MutualFundDetails"));
const MicroinvestmentPlatform = lazy(() => import("./Pages/mip"));
const PoultryFarmGuide = lazy(() => import("./Pages/poultry"));
const RuralBusinessOpportunities = lazy(() => import("./Pages/ruralbusiness"));
const BusinessGuide = lazy(() => import("./Pages/BusinessGuide"));
const Chatbot = lazy(() => import("./Pages/chatbot"));
const DiscussionForums = lazy(() => import("./Pages/community"));
const DairyForumPage = lazy(() => import("./Pages/dairyforum"));
const SuccessStories = lazy(() => import("./Pages/SuccessStoriesAvi"));
const QASessions = lazy(() => import("./Pages/qna"));
const DocOCR = lazy(() => import("./Pages/docOCR"));
const FinancialAdvisorChatbotUi = lazy(() => import("./Pages/financialAdvisiorChatBotUi"));
const ExpenseTracker = lazy(() => import("./Pages/ExpenseTracker"));
const ScamsPage = lazy(() => import("./Pages/ScamsPage"));
const Game = lazy(() => import("./Pages/Game"));

const RouteLoadingFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center bg-slate-50">
    <div className="text-center space-y-2">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600 mx-auto" />
      <p className="text-xs font-medium text-slate-500">Loading FinAdvise module...</p>
    </div>
  </div>
);


function App() {
  return (
    <div className="App">
      <VoiceNavigatorBanner />
      <ErrorBoundary>
        <UnifiedAssistant />
        <VoiceNavigator />
      </ErrorBoundary>
      <ToastContainer
        position="top-center"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="light"
        style={{
          fontSize: '14px',
          fontWeight: '500',
        }}
      />

      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/financialAdvisior" element={<ProtectedRoute><FinancialAdvisor /></ProtectedRoute>} />
          <Route path="/" element={<LandingPage />} />

          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegistrationPage />} />
          <Route path="/success-login" element={<SuccessLogin />} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/news" element={<ProtectedRoute><NewsPage /></ProtectedRoute>} />
          <Route path="/learn" element={<ProtectedRoute><LearningCenter /></ProtectedRoute>} />

          <Route path="/road" element={<ProtectedRoute><VerticalRoadmap /></ProtectedRoute>} />
          <Route path="/shorts" element={<ProtectedRoute><YouTubeShorts /></ProtectedRoute>} />
          <Route path="/scheme" element={<ProtectedRoute><GovernmentSchemes /></ProtectedRoute>} />
          <Route path="/ppf" element={<PPFCalculator />} />
          <Route path="/sip" element={<SIPCalculator />} />
          <Route path="/retirement" element={<RetirementCalculator />} />
          <Route path="/goals" element={<FinancialGoalPlanner />} />
          <Route path="/mutual-funds" element={<MutualFundDiscovery />} />
          <Route path="/mutual-funds/:schemeCode" element={<MutualFundDetails />} />
          <Route path="/mip" element={<ProtectedRoute><MicroinvestmentPlatform /></ProtectedRoute>} />
          <Route path="/poultry" element={<ProtectedRoute><PoultryFarmGuide /></ProtectedRoute>} />
          <Route path="/rural" element={<ProtectedRoute><AppLayout><RuralBusinessOpportunities /></AppLayout></ProtectedRoute>} />
          <Route path="/business-guide/:businessType" element={<ProtectedRoute><BusinessGuide /></ProtectedRoute>} />
          <Route path="/community" element={<ProtectedRoute><AppLayout><DiscussionForums /></AppLayout></ProtectedRoute>} />

          <Route path="/chatbot" element={<AppLayout><Chatbot /></AppLayout>} />
          <Route path="/dairy" element={<DairyForumPage />} />
          <Route path="/stories" element={<AppLayout><SuccessStories /></AppLayout>} />

          <Route path="/qna" element={<ProtectedRoute><AppLayout><QASessions /></AppLayout></ProtectedRoute>} />

          <Route path="/advisor" element={<ProtectedRoute><AppLayout><FinancialAdvisorChatbotUi /></AppLayout></ProtectedRoute>} />
          <Route path="/ocr" element={<ProtectedRoute><AppLayout><DocOCR /></AppLayout></ProtectedRoute>} />

          <Route path="/expenses" element={<ProtectedRoute><ExpenseTracker /></ProtectedRoute>} />

          <Route path="/scams" element={<ProtectedRoute><AppLayout><ScamsPage /></AppLayout></ProtectedRoute>} />
          <Route path="/meetings" element={<ProtectedRoute><AppLayout><div className="p-8 text-center"><h1 className="text-2xl font-bold mb-4">Schedule a Meeting</h1><p>Meeting scheduling feature coming soon!</p></div></AppLayout></ProtectedRoute>} />

          <Route path="/game" element={<ProtectedRoute><AppLayout><Game /></AppLayout></ProtectedRoute>} />

          <Route path="*" element={<ErrorPage />} />
        </Routes>
      </Suspense>
    </div>
  );
}

export default App;