import apiClient from './baseAPI';

export const bosAPI = {
  getSummary: () => apiClient.get('/api/bos/summary'),
  getCompanySettings: () => apiClient.get('/api/companies/my'),
  updateCompanySettings: (payload) => apiClient.put('/api/companies/my/settings', payload),
};

export default bosAPI;

