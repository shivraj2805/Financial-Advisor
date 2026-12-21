import api from '../Authorisation/axiosConfig';

export const retirementApi = {
  calculate: async (payload) => {
    const response = await api.post('/retirement/calculate', payload);
    return response.data;
  },

  calculateCorpus: async (payload) => {
    const response = await api.post('/retirement/corpus', payload);
    return response.data;
  },

  requiredSip: async (payload) => {
    const response = await api.post('/retirement/required-sip', payload);
    return response.data;
  },

  ageComparison: async (payload) => {
    const response = await api.post('/retirement/age-comparison', payload);
    return response.data;
  },

  compareScenarios: async (payload) => {
    const response = await api.post('/retirement/compare-scenarios', payload);
    return response.data;
  },

  withdrawalPlan: async (payload) => {
    const response = await api.post('/retirement/withdrawal-plan', payload);
    return response.data;
  },

  getAiInsights: async (payload) => {
    const response = await api.post('/retirement/ai-insights', payload);
    return response.data;
  },

  getPlans: async () => {
    const response = await api.get('/retirement/plans');
    return response.data;
  },

  getPlanById: async (id) => {
    const response = await api.get(`/retirement/plans/${id}`);
    return response.data;
  },

  createPlan: async (payload) => {
    const response = await api.post('/retirement/plans', payload);
    return response.data;
  },

  updatePlan: async (id, payload) => {
    const response = await api.put(`/retirement/plans/${id}`, payload);
    return response.data;
  },

  deletePlan: async (id) => {
    const response = await api.delete(`/retirement/plans/${id}`);
    return response.data;
  },

  savePlanScenario: async (planId, payload) => {
    const response = await api.post(`/retirement/plans/${planId}/scenarios`, payload);
    return response.data;
  },

  deleteScenario: async (scenarioId) => {
    const response = await api.delete(`/retirement/scenarios/${scenarioId}`);
    return response.data;
  },

  saveWithdrawalPlan: async (planId, payload) => {
    const response = await api.post(`/retirement/plans/${planId}/withdrawal-plan`, payload);
    return response.data;
  }
};
