import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { USER_ROLES, isBuyerRole } from '../config/constants.js';

let ioInstance = null;

export function getRealtimeIO() {
  return ioInstance;
}

export function initRealtime(httpServer) {
  if (!httpServer) return null;

  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, true),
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

      const decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
      let user = null;
      if (mongoose.connection.readyState === 1) {
        user = await User.findById(decoded.id).select('-password').lean();
      }
      if (!user || !user.isActive) {
        return next(new Error('Unauthorized: invalid or inactive user'));
      }

      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Unauthorized: invalid token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const user = socket.user;
    const tenantId = user.tenant_id || 'tenant_sampada_001';
    const userId = String(user._id);

    socket.join(`tenant:${tenantId}`);
    socket.join(`tenant:${tenantId}:user:${userId}`);

    if ([USER_ROLES.SUPER_ADMIN, USER_ROLES.ADMIN, USER_ROLES.MANAGER].includes(user.role)) {
      socket.join(`tenant:${tenantId}:staff`);
    }
    if (user.role === USER_ROLES.SUPER_ADMIN) {
      socket.join('platform:superadmin');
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

    socket.on('dealer:subscribe', (dealerId) => {
      if (dealerId) {
        socket.join(`tenant:${tenantId}:dealer:${String(dealerId)}`);
      }
    });

    socket.on('dealer:unsubscribe', (dealerId) => {
      if (dealerId) {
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

