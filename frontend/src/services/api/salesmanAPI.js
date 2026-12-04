import apiClient from './baseAPI';

export const salesmanAPI = {
  // Salesman Portal endpoints
  getShops: () => apiClient.get('/api/salesman/shops'),
  checkIn: ({ shopId, salesmanLocation, accuracyMeters = 10, forceNew = false }) =>
    apiClient.post('/api/salesman/visits/check-in', {
      shopId,
      salesmanLocation,
      accuracyMeters,
      forceNew,
    }),
  getMyVisits: () => apiClient.get('/api/salesman/visits/my'),
  getVisitLedger: (visitId) =>
    apiClient.get(`/api/salesman/visits/${encodeURIComponent(visitId)}/ledger`),
  uploadShopPhoto: (visitId, file, caption = '') => {
    const formData = new FormData();
    formData.append('file', file);
    if (caption) formData.append('caption', caption);
    return apiClient.post(
      `/api/salesman/visits/${encodeURIComponent(visitId)}/photo`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
  },
  recordPayment: (visitId, payload) =>
    apiClient.post(
      `/api/salesman/visits/${encodeURIComponent(visitId)}/payment`,
      payload
    ),
  submitOrderNote: (visitId, payload) =>
    apiClient.post(
      `/api/salesman/visits/${encodeURIComponent(visitId)}/order-note`,
      payload
    ),
  completeVisit: (visitId) =>
    apiClient.patch(
      `/api/salesman/visits/${encodeURIComponent(visitId)}/complete`
    ),

  // Admin Tracking endpoints
  adminGetSummary: () => apiClient.get('/api/admin/salesman/summary'),
  adminGetVisits: (params = {}) =>
    apiClient.get('/api/admin/salesman/visits', { params }),
  adminGetShops: () => apiClient.get('/api/admin/salesman/shops'),
  adminUpdateOrderNoteStatus: (visitId, noteId, payload) =>
    apiClient.patch(
      `/api/admin/salesman/visits/${encodeURIComponent(visitId)}/order-notes/${encodeURIComponent(noteId)}`,
      payload
    ),
};

export default salesmanAPI;

