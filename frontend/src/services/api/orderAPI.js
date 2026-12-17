import apiClient from './baseAPI';

// MongoDB Backend Orders API
export const orderAPI = {
  // Get all orders
  getOrders: (params = {}) => {
    const { page = 1, limit = 50, status, customerId, dealerId, salesmanId, allocationStatus } = params;
    return apiClient.get('/api/orders', {
      params: {
        page,
        limit,
        ...(status && { status }),
        ...(customerId && { customerId }),
        ...(dealerId && { dealerId }),
        ...(salesmanId && { salesmanId }),
        ...(allocationStatus && { allocationStatus }),
      }
    });
  },
  
  // Get single order
  getOrder: (id) => apiClient.get(`/api/orders/${id}`),

  // Check inventory availability before booking (on-hand minus reserved)
  checkAvailability: (itemsOrPayload, godownId = null) => {
    const body = Array.isArray(itemsOrPayload)
      ? { items: itemsOrPayload, godownId }
      : { items: itemsOrPayload?.items || [], godownId: itemsOrPayload?.godownId ?? godownId };
    return apiClient.post('/api/orders/check-availability', body);
  },

  // Arbitrate simultaneous competing dealer bookings
  batchAllocate: (bookings) =>
    apiClient.post('/api/orders/batch-allocate', { bookings }),
  
  // Create order (customer or staff/salesman on behalf of dealer)
  createOrder: (orderData) => apiClient.post('/api/orders', orderData),
  
  // Dispatch order (admin/manager/seller)
  dispatchOrder: (id) => apiClient.put(`/api/orders/${id}/dispatch`),
  
  // Confirm delivery (customer)
  confirmDelivery: (id) => apiClient.put(`/api/orders/${id}/deliver`),

  // Cancel order and release reserved stock
  cancelOrder: (id) => apiClient.put(`/api/orders/${id}/cancel`),
  
  // Get order statistics
  getStats: () => apiClient.get('/api/orders/stats/summary'),

  // Billing status for one order (invoice emitted by ARTHA after delivery)
  getOrderFinance: (id) => apiClient.get(`/api/order-finance/${id}`),

  // Live tracking timeline + linked shipment (customer portal)
  getOrderTracking: (id) => apiClient.get(`/api/orders/${id}/tracking`),

  // Admin/manager assigns a parcel to a seller; sellerId=null unassigns
  assignOrder: (id, sellerId) =>
    apiClient.put(`/api/orders/${id}/assign`, { sellerId })
};

export default orderAPI;
