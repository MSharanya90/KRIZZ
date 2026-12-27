import http from 'node:http';
import bcrypt from 'bcryptjs';
import { env } from './config/env.js';
import { getPrisma, disconnectPrisma } from './config/db.js';
import { setupRedisAdapter } from './config/redis.js';
import { createPrismaStore } from './repositories/prismaStore.js';
import { createMemoryStore } from './repositories/memoryStore.js';
import { createAuthService } from './services/authService.js';
import { createMatchService } from './services/matchService.js';
import { createPredictionService } from './services/predictionService.js';
import { createChatService } from './services/chatService.js';
import { createMatchSimulator } from './services/simulator.js';
import { createSocketServer } from './ws/socketServer.js';
import { createApp } from './app.js';
import { DEMO_MATCHES } from './data/demoMatches.js';

async function initStore() {
  if (env.storageMode === 'memory') {
    console.log('[store] Running in memory mode (STORAGE_MODE=memory).');
    return createMemoryStore();
  }
  const prisma = getPrisma();
  await prisma.$connect();
  console.log('[store] Connected to PostgreSQL via Prisma.');
  return createPrismaStore(prisma);
}

async function ensureDemoMatches(store) {
  for (const match of DEMO_MATCHES) {
    await store.upsertMatch(match);
  }
}

async function ensureConfiguredAdmin(store) {
  if (!env.adminEmail || !env.adminPassword) return;
  const email = env.adminEmail.trim().toLowerCase();
  const existing = await store.findUserByEmail(email);
  if (existing) return;
  const passwordHash = await bcrypt.hash(env.adminPassword, 10);
  await store.createUser({
    email,
    passwordHash,
    name: env.adminName || 'Match Admin',
    role: 'ADMIN',
  });
  console.log(`[auth] Provisioned admin account from env: ${email}`);
}

async function bootstrap() {
  const store = await initStore();
  await ensureDemoMatches(store);
  await ensureConfiguredAdmin(store);

  let appHandler = null;
  const server = http.createServer((req, res) => {
    if (appHandler) return appHandler(req, res);
    res.statusCode = 503;
    res.end('Starting');
  });
  const socketServer = createSocketServer(server, {
    store,
    corsOrigins: env.corsOrigins,
    path: '/ws',
  });

  const redisAdapter = await setupRedisAdapter(socketServer.io, env.redisUrl);

  const authService = createAuthService(store);
  const matchService = createMatchService(store);
  const predictionService = createPredictionService(store, {
    onLeaderboardUpdate: (matchId, payload) => {
      socketServer.emitLeaderboardUpdate(matchId, payload);
    },
  });
  const chatService = createChatService(store, {
    onChatMessage: (matchId, message) => {
      socketServer.emitChatMessage(matchId, message);
    },
  });

  const simulator = createMatchSimulator({
    store,
    matchId: env.simulatorMatchId,
    intervalMs: env.simulatorIntervalMs,
    inningsBreakMs: env.inningsBreakMs,
    matchResetMs: env.matchResetMs,
    predictionService,
    emitBall: socketServer.emitBall,
    emitCommentaryUpdate: socketServer.emitCommentaryUpdate,
    emitMatchStatus: socketServer.emitMatchStatus,
  });

  const app = createApp({
    store,
    authService,
    matchService,
    predictionService,
    chatService,
    simulator,
    corsOrigins: env.corsOrigins,
  });

  appHandler = app;

  server.listen(env.port, () => {
    console.log(`[server] Krikbuzz Live API listening on http://localhost:${env.port}`);
    console.log(`[ws] Socket.IO ready at ws://localhost:${env.port}/ws`);

    if (env.simulatorEnabled) {
      simulator.start();
      console.log(
        `[simulator] Running continuously for match "${env.simulatorMatchId}" every ${env.simulatorIntervalMs}ms`
      );
    }
  });

  const shutdown = async (signal) => {
    console.log(`\n[server] Received ${signal}, shutting down gracefully...`);
    simulator.stop();
    await socketServer.close();
    await redisAdapter.close();
    await disconnectPrisma();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[fatal] Failed to start Krikbuzz Live backend:', err);
  process.exit(1);
});
