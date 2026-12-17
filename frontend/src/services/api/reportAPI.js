import apiClient from './baseAPI';

export const reportAPI = {
  getRepeatOrders: (params = {}) => apiClient.get('/api/reports/repeat-orders', { params }),
};

export default reportAPI;

