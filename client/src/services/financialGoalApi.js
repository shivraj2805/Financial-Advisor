import api from '../Authorisation/axiosConfig';

export const financialGoalApi = {
  // Stateless backend calculations (for pre-save simulation / guest planning)
  calculate: async (payload) => {
    const response = await api.post('/financial-goals/calculate', payload);
    return response.data;
  },

  calculateScenariosStateless: async (goalInputs, scenarios) => {
    const response = await api.post('/financial-goals/scenarios', { goalInputs, scenarios });
    return response.data;
  },

  getAiInsightsStateless: async (goalInputs, question = '') => {
    const response = await api.post('/financial-goals/ai-insights', { goalInputs, question });
    return response.data;
  },

  // Authenticated CRUD & tracking
  getGoals: async ({ status = 'all', category = '' } = {}) => {
    const response = await api.get('/financial-goals', { params: { status, category } });
    return response.data;
  },

  getGoalById: async (goalId) => {
    const response = await api.get(`/financial-goals/${goalId}`);
    return response.data;
  },

  createGoal: async (payload) => {
    const response = await api.post('/financial-goals', payload);
    return response.data;
  },

  updateGoal: async (goalId, payload) => {
    const response = await api.put(`/financial-goals/${goalId}`, payload);
    return response.data;
  },

  deleteGoal: async (goalId) => {
    const response = await api.delete(`/financial-goals/${goalId}`);
    return response.data;
  },

  calculateSavedGoal: async (goalId, overrideInputs = {}) => {
    const response = await api.post(`/financial-goals/${goalId}/calculate`, overrideInputs);
    return response.data;
  },

  getSavedGoalScenarios: async (goalId, scenarios) => {
    const response = await api.post(`/financial-goals/${goalId}/scenarios`, { scenarios });
    return response.data;
  },

  updateProgress: async (goalId, progressPayload) => {
    const response = await api.patch(`/financial-goals/${goalId}/progress`, progressPayload);
    return response.data;
  },

  linkSipPlan: async (goalId, sipPlanId) => {
    const response = await api.patch(`/financial-goals/${goalId}/link-sip`, { sipPlanId });
    return response.data;
  },

  unlinkSipPlan: async (goalId, sipPlanId) => {
    const response = await api.delete(`/financial-goals/${goalId}/link-sip/${sipPlanId}`);
    return response.data;
  },

  getSavedGoalAiInsights: async (goalId, question = '') => {
    const response = await api.post(`/financial-goals/${goalId}/ai-insights`, { question });
    return response.data;
  }
};
