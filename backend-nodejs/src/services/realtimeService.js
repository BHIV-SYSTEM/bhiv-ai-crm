import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Company from '../models/Company.js';
import Dealer from '../models/Dealer.js';
import { USER_ROLES, isBuyerRole } from '../config/constants.js';

let ioInstance = null;

export function getRealtimeIO() {
  return ioInstance;
}

const isAllowedSocketOrigin = (origin) => {
  if (!origin) return true;
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  if (
    origin === 'https://ai-crm-sigma-five.vercel.app' ||
    origin === 'https://setu.blackholeinfiverse.com' ||
    origin === 'https://niyantrankendra.blackholeinfiverse.com'
  ) {
    return true;
  }
  if (process.env.NODE_ENV !== 'production') {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  }
  return false;
};

export function initRealtime(httpServer) {
  if (!httpServer) return null;

  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedSocketOrigin(origin)) return callback(null, true);
        return callback(new Error('Origin not allowed by Socket.IO CORS policy'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance.use(async (socket, next) => {
    try {
      const rawToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.split(' ')[1]
          : null);

      if (!rawToken) {
        return next(new Error('Unauthorized: missing token'));
      }
      if (!process.env.JWT_SECRET) {
        return next(new Error('Unauthorized: auth service not configured'));
      }
      if (mongoose.connection.readyState !== 1) {
        return next(new Error('Unauthorized: database unavailable'));
      }

      const decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
      if (!decoded?.id || !mongoose.isValidObjectId(decoded.id)) {
        return next(new Error('Unauthorized: invalid token'));
      }

      const user = await User.findById(decoded.id).select('-password').lean();
      if (!user || user.isDeleted === true || Boolean(user.deletedAt) || !user.isActive) {
        return next(new Error('Unauthorized: invalid or inactive user'));
      }

      if (user.role !== USER_ROLES.SUPER_ADMIN) {
        const tenantId = typeof user.tenant_id === 'string' ? user.tenant_id.trim() : '';
        if (!tenantId) {
          return next(new Error('Unauthorized: missing tenant assignment'));
        }
        const company = await Company.findOne({ tenant_id: tenantId }).select('isActive').lean();
        if (!company || !company.isActive) {
          return next(new Error('Unauthorized: inactive or unknown tenant workspace'));
        }
      }

      socket.user = user;
      return next();
    } catch {
      return next(new Error('Unauthorized: invalid token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const user = socket.user;
    const tenantId = typeof user.tenant_id === 'string' ? user.tenant_id.trim() : '';
    const userId = String(user._id);

    if (!tenantId && user.role !== USER_ROLES.SUPER_ADMIN) {
      socket.disconnect(true);
      return;
    }

    if (tenantId) {
      socket.join(`tenant:${tenantId}`);
      socket.join(`tenant:${tenantId}:user:${userId}`);
    }

    if (user.role === USER_ROLES.SUPER_ADMIN) {
      socket.join('platform:superadmin');
    } else if ([USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.TENANT_OWNER, USER_ROLES.CXO, USER_ROLES.DEPT_MANAGER].includes(user.role)) {
      socket.join(`tenant:${tenantId}:staff`);
    }
    if (user.role === USER_ROLES.SALESMAN) {
      socket.join(`tenant:${tenantId}:salesman:${userId}`);
    }
    if (user.role === USER_ROLES.SELLER) {
      socket.join(`tenant:${tenantId}:seller:${userId}`);
    }
    if (isBuyerRole(user.role)) {
      socket.join(`tenant:${tenantId}:customer:${userId}`);
    }

    socket.on('dealer:subscribe', async (dealerId, ack) => {
      try {
        if (!dealerId || !mongoose.isValidObjectId(dealerId)) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Invalid dealer ID' });
          return;
        }
        const query = user.role === USER_ROLES.SUPER_ADMIN
          ? { _id: dealerId }
          : { _id: dealerId, tenant_id: tenantId };
        const dealer = await Dealer.findOne(query).select('_id tenant_id customerUserId').lean();
        if (!dealer) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden: dealer not accessible' });
          return;
        }
        if (isBuyerRole(user.role) && String(dealer.customerUserId) !== userId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden: dealer does not belong to user' });
          return;
        }
        const targetTenant = dealer.tenant_id || tenantId;
        socket.join(`tenant:${targetTenant}:dealer:${String(dealer._id)}`);
        if (typeof ack === 'function') ack({ ok: true });
      } catch {
        if (typeof ack === 'function') ack({ ok: false, error: 'Subscription failed' });
      }
    });

    socket.on('dealer:unsubscribe', (dealerId) => {
      if (dealerId && tenantId) {
        socket.leave(`tenant:${tenantId}:dealer:${String(dealerId)}`);
      }
    });
  });

  return ioInstance;
}

export function emitOrderEvent(tenantId, eventName, orderPayload, extraUserIds = []) {
  if (!ioInstance || !tenantId) return;
  const payload = {
    event: eventName,
    tenantId,
    timestamp: new Date().toISOString(),
    ...orderPayload,
  };

  ioInstance.to(`tenant:${tenantId}:staff`).emit(eventName, payload);
  ioInstance.to('platform:superadmin').emit(eventName, payload);

  const customerId = orderPayload?.order?.customerId?._id || orderPayload?.order?.customerId;
  if (customerId) {
    ioInstance.to(`tenant:${tenantId}:customer:${String(customerId)}`).emit(eventName, payload);
  }
  const assignedSeller = orderPayload?.order?.assignedSeller?._id || orderPayload?.order?.assignedSeller;
  if (assignedSeller) {
    ioInstance.to(`tenant:${tenantId}:seller:${String(assignedSeller)}`).emit(eventName, payload);
  }
  const salesmanId = orderPayload?.order?.salesmanId?._id || orderPayload?.order?.salesmanId;
  if (salesmanId) {
    ioInstance.to(`tenant:${tenantId}:salesman:${String(salesmanId)}`).emit(eventName, payload);
  }

  for (const uid of extraUserIds) {
    if (uid) {
      ioInstance.to(`tenant:${tenantId}:user:${String(uid)}`).emit(eventName, payload);
    }
  }
}

export function emitStockEvent(tenantId, payload) {
  if (!ioInstance || !tenantId) return;
  ioInstance.to(`tenant:${tenantId}`).emit('stock:updated', {
    tenantId,
    timestamp: new Date().toISOString(),
    ...payload,
  });
}

export function emitConversationMessage(tenantId, dealerId, messagePayload) {
  if (!ioInstance || !tenantId || !dealerId) return;
  const envelope = {
    tenantId,
    dealerId: String(dealerId),
    timestamp: new Date().toISOString(),
    message: messagePayload,
  };
  ioInstance.to(`tenant:${tenantId}:dealer:${String(dealerId)}`).emit('conversation:message', envelope);
  ioInstance.to(`tenant:${tenantId}:staff`).emit('conversation:message', envelope);
}

export function emitDailyReportUpdate(tenantId, salesmanId, reportPayload) {
  if (!ioInstance || !tenantId) return;
  const envelope = {
    tenantId,
    salesmanId: salesmanId ? String(salesmanId) : null,
    timestamp: new Date().toISOString(),
    report: reportPayload,
  };
  ioInstance.to(`tenant:${tenantId}:staff`).emit('daily_report:updated', envelope);
  if (salesmanId) {
    ioInstance.to(`tenant:${tenantId}:salesman:${String(salesmanId)}`).emit('daily_report:updated', envelope);
  }
}

export function emitBosUpdate(tenantId, details = {}) {
  if (!ioInstance || !tenantId) return;
  ioInstance.to(`tenant:${tenantId}:staff`).emit('bos:updated', {
    tenantId,
    timestamp: new Date().toISOString(),
    ...details,
  });
}

