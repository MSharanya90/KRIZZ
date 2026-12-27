import http from 'node:http';
import bcrypt from 'bcryptjs';
import { createMemoryStore } from '../src/repositories/memoryStore.js';
import { createAuthService } from '../src/services/authService.js';
import { createMatchService } from '../src/services/matchService.js';
import { createPredictionService } from '../src/services/predictionService.js';
import { createChatService } from '../src/services/chatService.js';
import { createMatchSimulator } from '../src/services/simulator.js';
import { createSocketServer } from '../src/ws/socketServer.js';
import { createApp } from '../src/app.js';
import { DEMO_MATCHES } from '../src/data/demoMatches.js';
import { createChatRateLimiter } from '../src/middleware/rateLimiter.js';

export async function createTestHarness({
  maxOvers = 2,
  withSocket = false,
  chatRateLimiter = null,
} = {}) {
  const store = createMemoryStore();
  for (const match of DEMO_MATCHES) {
    await store.upsertMatch(
      match.id === 'demo' ? { ...match, maxOvers } : match
    );
  }

  // Provision a test admin account in memory store
  const adminPasswordHash = await bcrypt.hash('adminpass123', 6);
  const adminUser = await store.createUser({
    email: 'admin@test.local',
    passwordHash: adminPasswordHash,
    name: 'Test Admin',
    role: 'ADMIN',
  });

  let socketServer = null;
  let server = null;
  let appHandler = null;

  if (withSocket) {
    server = http.createServer((req, res) => {
      if (appHandler) return appHandler(req, res);
      res.statusCode = 503;
      res.end();
    });
    socketServer = createSocketServer(server, { store, corsOrigins: ['*'], path: '/ws' });
  }

  const authService = createAuthService(store);
  const matchService = createMatchService(store);
  const predictionService = createPredictionService(store, {
    onLeaderboardUpdate: (matchId, payload) => {
      socketServer?.emitLeaderboardUpdate(matchId, payload);
    },
  });
  const chatService = createChatService(store, {
    onChatMessage: (matchId, message) => {
      socketServer?.emitChatMessage(matchId, message);
    },
  });

  const simulator = createMatchSimulator({
    store,
    matchId: 'demo',
    intervalMs: 10000,
    inningsBreakMs: 0,
    matchResetMs: 0,
    predictionService,
    enableAI: false,
    emitBall: (matchId, event) => socketServer?.emitBall(matchId, event),
    emitCommentaryUpdate: (matchId, payload) => socketServer?.emitCommentaryUpdate(matchId, payload),
    emitMatchStatus: (matchId, payload) => socketServer?.emitMatchStatus(matchId, payload),
  });

  const app = createApp({
    store,
    authService,
    matchService,
    predictionService,
    chatService,
    simulator,
    chatRateLimiter: chatRateLimiter || createChatRateLimiter({ maxMessages: 5, windowMs: 10_000 }),
    corsOrigins: ['*'],
    disableRateLimit: true,
  });

  appHandler = app;

  return {
    store,
    app,
    server,
    socketServer,
    simulator,
    authService,
    matchService,
    predictionService,
    chatService,
    adminUser,
    async listen() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      return `http://127.0.0.1:${port}`;
    },
    async close() {
      simulator.stop();
      if (socketServer) await socketServer.close();
      if (server) await new Promise((resolve) => server.close(resolve));
    },
  };
}
