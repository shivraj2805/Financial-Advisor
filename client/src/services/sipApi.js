import api from '../Authorisation/axiosConfig';

export const sipApi = {
  calculate: async (payload) => {
    const response = await api.post('/sip/calculate', payload);
    return response.data;
  },

  getInsights: async (payload) => {
    const response = await api.post('/sip/insights', payload);
    return response.data;
  },

  getPlans: async () => {
    const response = await api.get('/sip/plans');
    return response.data;
  },

  createPlan: async (planPayload) => {
    const response = await api.post('/sip/plans', planPayload);
    return response.data;
  },

  updatePlan: async (planId, planPayload) => {
    const response = await api.put(`/sip/plans/${planId}`, planPayload);
    return response.data;
  },

  deletePlan: async (planId) => {
    const response = await api.delete(`/sip/plans/${planId}`);
    return response.data;
  },

  comparePlans: async (planIds) => {
    const response = await api.post('/sip/plans/compare', { planIds });
    return response.data;
  }
};
