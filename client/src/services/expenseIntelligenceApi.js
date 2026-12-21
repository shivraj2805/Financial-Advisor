import api from '../Authorisation/axiosConfig';

export const expenseIntelligenceApi = {
  getDashboardBundle: async () => {
    const res = await api.get('/expenses/intelligence/dashboard');
    return res.data;
  },

  getOverview: async () => {
    const res = await api.get('/expenses/intelligence/overview');
    return res.data;
  },

  getInsights: async () => {
    const res = await api.get('/expenses/intelligence/insights');
    return res.data;
  },

  getSpendingAnalysis: async () => {
    const res = await api.get('/expenses/intelligence/spending-analysis');
    return res.data;
  },

  getAnomalies: async () => {
    const res = await api.get('/expenses/intelligence/anomalies');
    return res.data;
  },

  updateAnomalyDecision: async (transactionId, payload) => {
    const encoded = encodeURIComponent(transactionId);
    const res = await api.put(`/expenses/intelligence/anomalies/${encoded}`, payload);
    return res.data;
  },

  getForecast: async () => {
    const res = await api.get('/expenses/intelligence/forecast');
    return res.data;
  },

  getBudgets: async () => {
    const res = await api.get('/expenses/intelligence/budgets');
    return res.data;
  },

  getBudgetRecommendations: async () => {
    const res = await api.get('/expenses/intelligence/budget-recommendations');
    return res.data;
  },

  updateBudgetDecision: async (category, payload) => {
    const encoded = encodeURIComponent(category);
    const res = await api.put(`/expenses/intelligence/budgets/${encoded}`, payload);
    return res.data;
  },

  getRecurringExpenses: async () => {
    const res = await api.get('/expenses/intelligence/recurring-expenses');
    return res.data;
  },

  updateRecurringDecision: async (signatureKey, payload) => {
    const encoded = encodeURIComponent(signatureKey);
    const res = await api.put(`/expenses/intelligence/recurring-expenses/${encoded}`, payload);
    return res.data;
  },

  generateAiInsights: async () => {
    const res = await api.post('/expenses/intelligence/ai-insights', {});
    return res.data;
  },

  chat: async (question, conversationHistory = []) => {
    const res = await api.post('/expenses/intelligence/chat', {
      question,
      conversationHistory
    });
    return res.data;
  },

  askAiQuestion: async (question, conversationHistory = []) => {
    const res = await api.post('/expenses/intelligence/chat', {
      question,
      conversationHistory
    });
    return res.data;
  }
};
