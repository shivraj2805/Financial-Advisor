import api from '../Authorisation/axiosConfig';

export const mutualFundApi = {
  listFunds: async (params = {}) => {
    const response = await api.get('/mutual-funds', { params });
    return response.data;
  },

  searchFunds: async (params = {}) => {
    const response = await api.get('/mutual-funds/search', { params });
    return response.data;
  },

  getFundDetails: async (schemeCode) => {
    const response = await api.get(`/mutual-funds/${schemeCode}`);
    return response.data;
  },

  getNavHistory: async (schemeCode, params = {}) => {
    const response = await api.get(`/mutual-funds/${schemeCode}/nav-history`, { params });
    return response.data;
  },

  getPerformance: async (schemeCode) => {
    const response = await api.get(`/mutual-funds/${schemeCode}/performance`);
    return response.data;
  },

  getSyncStatus: async () => {
    const response = await api.get('/mutual-funds/sync-status');
    return response.data;
  },

  getCoverageReport: async () => {
    const response = await api.get('/mutual-funds/coverage');
    return response.data;
  },

  getAmcs: async () => {
    const response = await api.get('/mutual-funds/amcs');
    return response.data;
  },

  getAmcAudit: async () => {
    const response = await api.get('/mutual-funds/amc-audit');
    return response.data;
  },

  getSubCategories: async (category = '') => {
    const response = await api.get('/mutual-funds/sub-categories', {
      params: category ? { category } : {}
    });
    return response.data;
  },

  getRecommendations: async (preferences) => {
    const response = await api.post('/mutual-funds/recommendations', preferences);
    return response.data;
  },

  simulateHistoricalSip: async (payload) => {
    const response = await api.post('/mutual-funds/historical-sip', payload);
    return response.data;
  },

  compareFunds: async (schemeCodes, monthlySipAmount = 5000) => {
    const response = await api.post('/mutual-funds/compare', {
      schemeCodes,
      monthlySipAmount
    });
    return response.data;
  },

  getAiExplanation: async (payload) => {
    const response = await api.post('/mutual-funds/ai-explanation', payload);
    return response.data;
  },

  getWatchlist: async () => {
    const response = await api.get('/mutual-funds/watchlist');
    return response.data;
  },

  addToWatchlist: async (payload) => {
    const response = await api.post('/mutual-funds/watchlist', payload);
    return response.data;
  },

  removeFromWatchlist: async (schemeCode) => {
    const response = await api.delete(`/mutual-funds/watchlist/${schemeCode}`);
    return response.data;
  }
};
