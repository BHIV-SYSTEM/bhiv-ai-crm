const DEFAULT_ALLOWED_ORIGINS = [
  'https://ai-crm-sigma-five.vercel.app',
  'https://setu.blackholeinfiverse.com',
  'https://niyantrankendra.blackholeinfiverse.com',
];

const BLACKHOLE_SUBDOMAIN_RE = /^https:\/\/([a-z0-9-]+\.)?blackholeinfiverse\.com$/i;
const VERCEL_PROJECT_RE = /^https:\/\/ai-crm(-[a-z0-9-]+)?\.vercel\.app$/i;
const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

export function isOriginAllowed(origin, env = process.env) {
  if (!origin) return true;
  const clean = String(origin).trim();
  const extra = (env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (DEFAULT_ALLOWED_ORIGINS.includes(clean) || extra.includes(clean)) {
    return true;
  }
  if (BLACKHOLE_SUBDOMAIN_RE.test(clean) || VERCEL_PROJECT_RE.test(clean)) {
    return true;
  }
  const isDev = (env.NODE_ENV || 'development') !== 'production';
  if (isDev && LOCALHOST_ORIGIN_RE.test(clean)) {
    return true;
  }
  return false;
}

export function createCorsOptions(env = process.env) {
  return {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, env)) return callback(null, true);
      const err = new Error('Origin not allowed by CORS policy');
      err.statusCode = 403;
      return callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'Cache-Control',
      'Pragma',
      'Expires',
      'ngrok-skip-browser-warning',
      'X-Tenant-Id',
    ],
    exposedHeaders: ['Content-Range', 'X-Content-Range'],
    optionsSuccessStatus: 204,
  };
}

export function strictCorsPreflightMiddleware(env = process.env) {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      if (!isOriginAllowed(origin, env)) {
        return res.status(403).json({
          success: false,
          message: 'Origin not allowed by CORS policy',
        });
      }
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
      const reqHeaders = req.headers['access-control-request-headers'];
      res.setHeader(
        'Access-Control-Allow-Headers',
        reqHeaders ||
          'Content-Type, Authorization, X-Requested-With, Accept, Origin, Cache-Control, Pragma, Expires, ngrok-skip-browser-warning, X-Tenant-Id'
      );
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  };
}

export default {
  isOriginAllowed,
  createCorsOptions,
  strictCorsPreflightMiddleware,
};

