import apiClient from './baseAPI';

export const godownAPI = {
  getAll: (params = {}) => apiClient.get('/api/godowns', { params }),
  create: (data) => apiClient.post('/api/godowns', data),
  updateStock: (data) => apiClient.post('/api/godowns/stock', data),
};

export default godownAPI;

