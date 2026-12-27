import { io } from 'socket.io-client';
import { getStoredToken } from './api.js';

const WS_BASE = (import.meta.env.VITE_WS_URL || '').replace(/\/+$/, '');

/**
 * Opens a Socket.IO connection to /ws with matchId and since query parameters.
 * On reconnect, the client sends the latest processed sequence number so the
 * server replays only missed deliveries in ascending order.
 */
export function createMatchSocket({ matchId = 'demo', getSince = () => 0 }) {
  const token = getStoredToken();

  const socket = io(WS_BASE || undefined, {
    path: '/ws',
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    auth: token ? { token } : undefined,
    query: {
      matchId,
      since: String(getSince()),
    },
  });

  // Update handshake query dynamically before each reconnect attempt
  socket.io.on('reconnect_attempt', () => {
    const latestToken = getStoredToken();
    socket.io.opts.query = {
      matchId,
      since: String(getSince()),
    };
    socket.auth = latestToken ? { token: latestToken } : undefined;
  });

  return socket;
}
