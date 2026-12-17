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
  updateLiveLocation: ({ location, accuracyMeters = 10 }) =>
    apiClient.post('/api/salesman/location', { location, accuracyMeters }),
  updateDutyStatus: ({ onDuty, location, accuracyMeters = 10 }) =>
    apiClient.patch('/api/salesman/duty', { onDuty, location, accuracyMeters }),

  // Admin Tracking endpoints
  adminGetSummary: () => apiClient.get('/api/admin/salesman/summary'),
  adminGetVisits: (params = {}) =>
    apiClient.get('/api/admin/salesman/visits', { params }),
  adminGetShops: () => apiClient.get('/api/admin/salesman/shops'),
  adminSeedNearbyShops: (payload) =>
    apiClient.post('/api/admin/salesman/shops/seed-nearby', payload),
  adminClearTestShops: () =>
    apiClient.delete('/api/admin/salesman/shops/test-shops'),
  adminUpdateSalesmanArea: (salesmanId, payload) =>
    apiClient.put(`/api/admin/salesman/${encodeURIComponent(salesmanId)}/area`, payload),
  adminUpdateOrderNoteStatus: (visitId, noteId, payload) =>
    apiClient.patch(
      `/api/admin/salesman/visits/${encodeURIComponent(visitId)}/order-notes/${encodeURIComponent(noteId)}`,
      payload
    ),
  adminGetGeofenceSettings: () => apiClient.get('/api/admin/salesman/settings/geofence'),
  adminUpdateCompanyGeofence: (payload) =>
    apiClient.put(
      '/api/admin/salesman/settings/geofence',
      typeof payload === 'number' ? { defaultCheckInRadiusMeters: payload } : payload
    ),
  adminGetGeofenceAudit: (params = {}) =>
    apiClient.get('/api/admin/salesman/geofence/audit', { params }),
  adminUpdateSalesmanGeofence: (salesmanId, checkInRadiusMeters) =>
    apiClient.put(`/api/admin/salesman/${encodeURIComponent(salesmanId)}/geofence`, {
      checkInRadiusMeters,
    }),
  getMyDailyReport: (date) =>
    apiClient.get('/api/salesman/reports/daily', { params: date ? { date } : {} }),
  adminGetDailyReports: (date) =>
    apiClient.get('/api/admin/salesman/reports/daily', { params: date ? { date } : {} }),
  adminGetMonthlySummary: (month) =>
    apiClient.get('/api/admin/salesman/reports/monthly', { params: month ? { month } : {} }),
};

export default salesmanAPI;

