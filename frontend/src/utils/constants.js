export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
export const WS_BASE_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8000';

export const resolveApiAssetUrl = (pathOrUrl) => {
  if (!pathOrUrl) return '';
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://') || pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  const base = API_BASE_URL.replace(/\/$/, '');
  const rel = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${rel}`;
};

export const ROUTES = {
  DASHBOARD: '/',
  UNIFIED: '/unified',
  LOGISTICS: '/logistics',
  CRM: '/crm',
  INFIVERSE: '/infiverse',
  SAMPADA: '/sampada',
  AI_ARTHA: '/ai-artha',
  INVENTORY: '/inventory',
  SUPPLIERS: '/suppliers',
  PRODUCTS: '/products',
  AGENTS: '/agents',
  WORKFLOWS: '/workflows',
  DECISIONS: '/decisions',
  LEARNING: '/learning',
  NOTIFICATIONS: '/notifications',
  EMAILS: '/emails',
  REPORTS: '/reports',
  SETTINGS: '/settings',
  USERS: '/users',
  COMPANIES: '/companies',
  SHOWCASE: '/showcase',
  AI_QUERY: '/ai-query',
  BRIGHT_CONNECTION: '/bright-connection',
  CUSTOMER_PORTAL: '/customer-portal',
  CUSTOMER_ORDERS: '/customer-portal/orders',
  CUSTOMER_ACCOUNT: '/customer-portal/account',
  CUSTOMER_NOTIFICATIONS: '/customer-portal/notifications',
  CUSTOMER_PAY: '/customer-portal/pay/:orderId',
  SELLER_PORTAL: '/seller-portal',
  SHIPPING_PORTAL: '/shipping-portal', // legacy URL — redirects to SELLER_PORTAL
  FIELD_REVIEWS: '/field-reviews',
  FIELD_AGENT: '/field-agent',
  SALESMAN: '/salesman',
  SALESMAN_TRACKING: '/salesman-tracking',
  BOS: '/bos',
  ORG_GOVERNANCE: '/org-governance',
  CONTROL_CENTRE: '/control-centre',
  CAPABILITIES: '/capabilities',
  CXO_SUITE: '/cxo-suite',
};

export const STATUS_COLORS = {
  pending: 'warning',
  processing: 'info',
  completed: 'success',
  cancelled: 'destructive',
  active: 'success',
  inactive: 'muted',
  approved: 'success',
  rejected: 'destructive',
};

export const PRIORITY_COLORS = {
  low: 'muted',
  medium: 'info',
  high: 'warning',
  urgent: 'destructive',
};

