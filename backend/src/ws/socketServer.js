import { Server } from 'socket.io';
import { verifyToken } from '../middleware/auth.js';
import { formatBallEvent } from '../services/matchService.js';

function parseSince(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

/**
 * Creates the Socket.IO server mounted at /ws.
 *
 * Reconnection & Replay Guarantee (race-condition safe):
 * 1. Client connects with ?matchId=demo&since=<lastSeq>.
 * 2. Socket enters `syncing` mode and joins room `match:<matchId>`.
 * 3. Any live ball events emitted while the DB replay query is in flight are
 *    buffered inside `socket.data.sync.buffer` rather than pushed out of order.
 * 4. Missed deliveries (seq > since) are fetched in ascending order and emitted.
 * 5. Buffered live events with seq > lastSentSeq are sorted ascending and flushed.
 * 6. Socket exits `syncing` mode; subsequent live events emit directly with
 *    monotonic seq deduplication.
 */
export function createSocketServer(httpServer, { store, corsOrigins = ['*'], path = '/ws' }) {
  const io = new Server(httpServer, {
    path,
    cors: {
      origin: corsOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Optional JWT authentication: validates token when supplied, while allowing
  // unauthenticated spectators to watch live scores cleanly.
  io.use(async (socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      (typeof socket.handshake.headers?.authorization === 'string'
        ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '').trim()
        : null);

    if (!token) {
      socket.data.user = null;
      return next();
    }

    try {
      const payload = verifyToken(token);
      const user = await store.findUserById(payload.sub);
      socket.data.user = user
        ? { id: user.id, name: user.name, email: user.email, role: user.role }
        : null;
      return next();
    } catch {
      // Allow reconnect as guest if token expired; client will refresh auth on HTTP calls
      socket.data.user = null;
      return next();
    }
  });

  function roomName(matchId) {
    return `match:${matchId}`;
  }

  async function syncSocketToMatch(socket, matchId, sinceSeq) {
    const room = roomName(matchId);

    // Leave any previously joined match room
    for (const joined of socket.rooms) {
      if (joined !== socket.id && joined.startsWith('match:')) {
        socket.leave(joined);
      }
    }

    socket.data.sync = {
      matchId,
      syncing: true,
      lastSeq: sinceSeq,
      buffer: [],
    };
    await socket.join(room);

    try {
      const missedBalls = await store.getBalls(matchId, sinceSeq);
      for (const ball of missedBalls) {
        if (ball.seq > socket.data.sync.lastSeq) {
          socket.emit('ball', formatBallEvent(ball));
          socket.data.sync.lastSeq = ball.seq;
        }
      }

      // Flush any live events that arrived while fetching missed deliveries
      const buffered = socket.data.sync.buffer.sort((a, b) => a.seq - b.seq);
      for (const event of buffered) {
        if (event.seq > socket.data.sync.lastSeq) {
          socket.emit('ball', event);
          socket.data.sync.lastSeq = event.seq;
        }
      }

      socket.emit('sync_complete', {
        matchId,
        lastSeq: socket.data.sync.lastSeq,
        replayedCount: missedBalls.length,
      });
    } catch (err) {
      socket.emit('sync_error', {
        matchId,
        error: 'Failed to replay missed deliveries.',
      });
      console.error('[ws] replay failed:', err.message);
    } finally {
      if (socket.data.sync && socket.data.sync.matchId === matchId) {
        socket.data.sync.syncing = false;
        socket.data.sync.buffer = [];
      }
    }
  }

  io.on('connection', (socket) => {
    const matchId =
      typeof socket.handshake.query?.matchId === 'string' && socket.handshake.query.matchId.trim()
        ? socket.handshake.query.matchId.trim()
        : 'demo';
    const since = parseSince(socket.handshake.query?.since);

    void syncSocketToMatch(socket, matchId, since);

    socket.on('subscribe', (payload = {}) => {
      const nextMatchId =
        typeof payload.matchId === 'string' && payload.matchId.trim()
          ? payload.matchId.trim()
          : 'demo';
      const nextSince = parseSince(payload.since);
      void syncSocketToMatch(socket, nextMatchId, nextSince);
    });
  });

  function emitBall(matchId, ballEvent) {
    const room = io.sockets.adapter.rooms.get(roomName(matchId));
    if (!room) return;

    for (const socketId of room) {
      const sock = io.sockets.sockets.get(socketId);
      if (!sock) continue;
      const sync = sock.data.sync;

      if (!sync || sync.matchId !== matchId) continue;

      if (sync.syncing) {
        // Hold live event in buffer until DB replay finishes
        sync.buffer.push(ballEvent);
      } else if (ballEvent.seq > sync.lastSeq) {
        sock.emit('ball', ballEvent);
        sync.lastSeq = ballEvent.seq;
      }
    }
  }

  function emitCommentaryUpdate(matchId, payload) {
    io.to(roomName(matchId)).emit('commentary_update', payload);
  }

  function emitLeaderboardUpdate(matchId, payload) {
    io.to(roomName(matchId)).emit('leaderboard_update', payload);
  }

  function emitChatMessage(matchId, message) {
    io.to(roomName(matchId)).emit('chat_message', message);
  }

  function emitMatchStatus(matchId, payload) {
    if (payload?.type === 'match_reset') {
      // Reset per-socket sequence cursor so clients replay from seq 1 of the new demo match
      const room = io.sockets.adapter.rooms.get(roomName(matchId));
      if (room) {
        for (const socketId of room) {
          const sock = io.sockets.sockets.get(socketId);
          if (sock?.data.sync) {
            sock.data.sync.lastSeq = 0;
            sock.data.sync.buffer = [];
          }
        }
      }
    }
    io.to(roomName(matchId)).emit('match_status', payload);
  }

  return {
    io,
    emitBall,
    emitCommentaryUpdate,
    emitLeaderboardUpdate,
    emitChatMessage,
    emitMatchStatus,
    close: () =>
      new Promise((resolve) => {
        io.close(() => resolve());
      }),
  };
}
