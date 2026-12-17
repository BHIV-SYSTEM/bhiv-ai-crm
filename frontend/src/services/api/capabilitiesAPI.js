import apiClient from './baseAPI';

export const capabilitiesAPI = {
  getRegistry: (params = {}) => apiClient.get('/api/capabilities/registry', { params }),
  getCampaigns: () => apiClient.get('/api/capabilities/marketing/campaigns'),
  createCampaign: (data) => apiClient.post('/api/capabilities/marketing/campaigns', data),
  updateCampaign: (id, data) => apiClient.put(`/api/capabilities/marketing/campaigns/${id}`, data),
  getProjects: () => apiClient.get('/api/capabilities/pmc/projects'),
  createProject: (data) => apiClient.post('/api/capabilities/pmc/projects', data),
  addMilestone: (projectId, data) => apiClient.post(`/api/capabilities/pmc/projects/${projectId}/milestones`, data),
  updateMilestone: (milestoneId, data) => apiClient.put(`/api/capabilities/pmc/milestones/${milestoneId}`, data),
  getAiAgents: () => apiClient.get('/api/capabilities/ai-agents'),
  createAiAgent: (data) => apiClient.post('/api/capabilities/ai-agents', data),
  runAiAgentAnalysis: (id) => apiClient.post(`/api/capabilities/ai-agents/${id}/analyze`),
  getParikshakQueue: () => apiClient.get('/api/capabilities/parikshak/queue'),
  verifyParikshakTask: (taskId, data) => apiClient.post(`/api/capabilities/parikshak/verify/${taskId}`, data),
};

export default capabilitiesAPI;

