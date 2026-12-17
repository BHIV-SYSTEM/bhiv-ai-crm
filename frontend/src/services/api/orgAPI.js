import apiClient from './baseAPI';

export const orgAPI = {
  getMyPermissions: () => apiClient.get('/api/org/permissions/me'),
  getDepartments: () => apiClient.get('/api/org/departments'),
  createDepartment: (data) => apiClient.post('/api/org/departments', data),
  updateDepartment: (id, data) => apiClient.put(`/api/org/departments/${id}`, data),
  getTeams: (params = {}) => apiClient.get('/api/org/teams', { params }),
  createTeam: (data) => apiClient.post('/api/org/teams', data),
  updateTeam: (id, data) => apiClient.put(`/api/org/teams/${id}`, data),
  getRbacMatrix: () => apiClient.get('/api/org/rbac-matrix'),
  updateRbacMatrix: (data) => apiClient.put('/api/org/rbac-matrix', data),
  updateUserAssignment: (userId, data) => apiClient.put(`/api/org/users/${userId}/assignment`, data),
  delegateAuthority: (data) => apiClient.put('/api/org/delegate-authority', data),
};

export default orgAPI;

