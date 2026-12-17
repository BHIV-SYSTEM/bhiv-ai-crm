import apiClient from './baseAPI';

export const opportunityAPI = {
  getAll: (params = {}) => apiClient.get('/api/opportunities', { params }),
  create: (data) => apiClient.post('/api/opportunities', data),
  update: (id, data) => apiClient.put(`/api/opportunities/${encodeURIComponent(id)}`, data),
  updateStage: (id, stage, lostReason = '') =>
    apiClient.patch(`/api/opportunities/${encodeURIComponent(id)}/stage`, { stage, lostReason }),
  convertToOrder: (id, items = []) =>
    apiClient.post(`/api/opportunities/${encodeURIComponent(id)}/convert-to-order`, { items }),
  remove: (id) => apiClient.delete(`/api/opportunities/${encodeURIComponent(id)}`),
};

export default opportunityAPI;

