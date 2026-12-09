import apiClient from './baseAPI';

export const companyAPI = {
  getMyCompany: () => apiClient.get('/api/companies/my'),
  getCompanies: (params = {}) => apiClient.get('/api/companies', { params }),
  createCompany: (data) => apiClient.post('/api/companies', data),
  updateCompany: (id, data) => apiClient.put(`/api/companies/${id}`, data),
  deleteCompany: (id) => apiClient.delete(`/api/companies/${id}`),
};

export default companyAPI;

