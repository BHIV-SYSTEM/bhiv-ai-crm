export const USER_ROLES = {
  SUPER_ADMIN: 'super_admin',
  TENANT_OWNER: 'tenant_owner',
  CXO: 'cxo',
  ADMIN: 'admin',
  DEPT_MANAGER: 'dept_manager',
  MANAGER: 'manager',
  TEAM_LEAD: 'team_lead',
  EMPLOYEE: 'employee',
  SELLER: 'seller',
  CUSTOMER: 'customer',
  DEALER: 'dealer',
  FIELD_AGENT: 'field_agent',
  SALESMAN: 'salesman'
};

export const ROLE_HIERARCHY_RANK = {
  [USER_ROLES.SUPER_ADMIN]: 100,
  [USER_ROLES.TENANT_OWNER]: 90,
  [USER_ROLES.CXO]: 80,
  [USER_ROLES.ADMIN]: 80,
  [USER_ROLES.DEPT_MANAGER]: 60,
  [USER_ROLES.MANAGER]: 60,
  [USER_ROLES.TEAM_LEAD]: 40,
  [USER_ROLES.EMPLOYEE]: 20,
  [USER_ROLES.SALESMAN]: 20,
  [USER_ROLES.SELLER]: 20,
  [USER_ROLES.FIELD_AGENT]: 20,
  [USER_ROLES.CUSTOMER]: 10,
  [USER_ROLES.DEALER]: 10,
};

export const BUYER_ROLES = [USER_ROLES.CUSTOMER, USER_ROLES.DEALER];
export const isBuyerRole = (role) => BUYER_ROLES.includes(role);

export const TENANT_MODULE_KEYS = [
  'crm',
  'sales',
  'logistics',
  'inventory',
  'bos',
  'artha',
  'sampada',
  'niyantran',
  'parikshak',
  'marketing',
  'pmc',
  'ai_agents',
];

export const CAPABILITY_KEYS = [
  'tenants',
  'org_structure',
  'users',
  'dealers',
  'opportunities',
  'orders',
  'inventory',
  'bos',
  'geofence',
  'reports',
  'marketing',
  'pmc',
  'approvals',
  'cxo_suite',
];

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'approve', 'assign', 'export'];

export const DEFAULT_TENANT_ID = 'tenant_sampada_001';
export const DEFAULT_CHECKIN_RADIUS_METERS = 500;

export const ORDER_STATUS = {
  PLACED: 'PLACED',
  DISPATCHED: 'DISPATCHED',
  DELIVERED: 'DELIVERED',
  ON_HOLD: 'ON_HOLD',
  CANCELLED: 'CANCELLED'
};

export const ORDER_ALLOCATION_STATUS = {
  FULLY_ALLOCATED: 'FULLY_ALLOCATED',
  PARTIAL: 'PARTIAL',
  ON_HOLD: 'ON_HOLD',
  RELEASED: 'RELEASED'
};

export const ALLOCATION_MODE = {
  FCFS: 'FCFS',
  PRIORITY: 'PRIORITY'
};

export const DEALER_TIER = {
  STANDARD: 'STANDARD',
  SILVER: 'SILVER',
  GOLD: 'GOLD',
  PLATINUM: 'PLATINUM'
};

export const OPPORTUNITY_STAGE = {
  LEAD: 'LEAD',
  QUALIFIED: 'QUALIFIED',
  PROPOSAL: 'PROPOSAL',
  NEGOTIATION: 'NEGOTIATION',
  WON: 'WON',
  LOST: 'LOST'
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
