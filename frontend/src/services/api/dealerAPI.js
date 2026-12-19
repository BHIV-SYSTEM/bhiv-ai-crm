import apiClient from './baseAPI';

export const dealerAPI = {
  getMyDealer: () => apiClient.get('/api/dealers/me'),
  getAll: (params = {}) => apiClient.get('/api/dealers', { params }),
  getConflicts: () => apiClient.get('/api/dealers/conflicts'),
  sync: () => apiClient.post('/api/dealers/sync'),
  create: (data) => apiClient.post('/api/dealers', data),
  getOne: (id) => apiClient.get(`/api/dealers/${encodeURIComponent(id)}`),
  update: (id, data) => apiClient.put(`/api/dealers/${encodeURIComponent(id)}`, data),
  linkUser: (dealerId, customerUserId, note = '') =>
    apiClient.post(`/api/dealers/${encodeURIComponent(dealerId)}/link-user`, {
      customerUserId,
      note,
    }),
  approveMapping: (dealerId, approve = true, note = '') =>
    apiClient.post(`/api/dealers/${encodeURIComponent(dealerId)}/approve-mapping`, {
      approve,
      note,
    }),
  resolveConflict: (dealerId, payload) =>
    apiClient.post(`/api/dealers/${encodeURIComponent(dealerId)}/resolve-conflict`, payload),
  getAudit: (dealerId) =>
    apiClient.get(`/api/dealers/${encodeURIComponent(dealerId)}/audit`),
  updateGeofence: (dealerId, radiusMeters) =>
    apiClient.put(`/api/dealers/${encodeURIComponent(dealerId)}/geofence`, { radiusMeters }),
  getMessages: (dealerId) =>
    apiClient.get(`/api/dealers/${encodeURIComponent(dealerId)}/messages`),
  postMessage: (dealerId, payload) =>
    apiClient.post(`/api/dealers/${encodeURIComponent(dealerId)}/messages`, payload),
  createOrderFromMessage: (dealerId, msgId, payload) =>
    apiClient.post(
      `/api/dealers/${encodeURIComponent(dealerId)}/messages/${encodeURIComponent(msgId)}/create-order`,
      payload
    ),
};

export default dealerAPI;
