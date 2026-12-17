import apiClient from './baseAPI';

export const cxoBiqosAPI = {
  getPersonas: () => apiClient.get('/api/cxo/personas'),
  getBriefing: (persona = 'CEO') => apiClient.get('/api/cxo/briefing', { params: { persona } }),
  dispatchAction: (data) => apiClient.post('/api/cxo/actions/dispatch', data),
  getBiqosFeed: () => apiClient.get('/api/biqos/feed'),
  pushBiqosFeed: () => apiClient.post('/api/biqos/push'),
};

export default cxoBiqosAPI;

