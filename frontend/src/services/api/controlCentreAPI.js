import apiClient from './baseAPI';

export const controlCentreAPI = {
  getOverview: (params = {}) => apiClient.get('/api/control-centre/overview', { params }),
  createTask: (data) => apiClient.post('/api/control-centre/tasks', data),
  updateTask: (id, data) => apiClient.put(`/api/control-centre/tasks/${id}`, data),
  decideRestock: (id, data) => apiClient.post(`/api/control-centre/approvals/restock/${id}/decision`, data),
  decideDealerMapping: (id, data) => apiClient.post(`/api/control-centre/approvals/dealer/${id}/decision`, data),
  startWorkSession: (data = {}) => apiClient.post('/api/control-centre/work-session/start', data),
  endWorkSession: (data = {}) => apiClient.post('/api/control-centre/work-session/end', data),
};

export default controlCentreAPI;

