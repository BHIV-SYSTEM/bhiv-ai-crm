import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { API_BASE_URL } from '../utils/constants';

let socketInstance = null;
let currentToken = null;

function resolveStoredToken() {
  return localStorage.getItem('token') || sessionStorage.getItem('token') || null;
}

export function getRealtimeSocket() {
  const token = resolveStoredToken();
  if (!token) return null;

  if (socketInstance && currentToken === token) {
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  currentToken = token;
  socketInstance = io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionAttempts: Infinity,
  });

  return socketInstance;
}

export function disconnectRealtimeSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    currentToken = null;
  }
}

export function useRealtimeEvent(eventNames, handler) {
  useEffect(() => {
    const socket = getRealtimeSocket();
    if (!socket || !handler) return undefined;

    const names = Array.isArray(eventNames) ? eventNames : [eventNames];
    for (const name of names) {
      socket.on(name, handler);
    }

    return () => {
      for (const name of names) {
        socket.off(name, handler);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Array.isArray(eventNames) ? eventNames.join('|') : eventNames, handler]);
}

export function useDealerRealtimeRoom(dealerId) {
  useEffect(() => {
    if (!dealerId) return undefined;
    const socket = getRealtimeSocket();
    if (!socket) return undefined;

    socket.emit('dealer:subscribe', dealerId);
    return () => {
      socket.emit('dealer:unsubscribe', dealerId);
    };
  }, [dealerId]);
}

