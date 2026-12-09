export const USER_ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  MANAGER: 'manager',
  SELLER: 'seller',
  CUSTOMER: 'customer',
  FIELD_AGENT: 'field_agent',
  SALESMAN: 'salesman'
};

export const DEFAULT_TENANT_ID = 'tenant_sampada_001';

export const ORDER_STATUS = {
  PLACED: 'PLACED',
  DISPATCHED: 'DISPATCHED',
  DELIVERED: 'DELIVERED'
};

export const INVENTORY_CHANGE_TYPE = {
  ORDER: 'ORDER',
  RESTOCK: 'RESTOCK',
  MANUAL: 'MANUAL',
  RETURN: 'RETURN'
};

export const RESTOCK_STATUS = {
  EMAIL_SENT: 'EMAIL_SENT',
  RESTOCKED: 'RESTOCKED',
  PENDING: 'PENDING'
};

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_SERVER_ERROR: 500
};
