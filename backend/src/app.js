import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { generalApiLimiter } from './middleware/rateLimiter.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';

export function createApp({
  store,
  authService,
  matchService,
  predictionService,
  chatService,
  simulator,
  chatRateLimiter,
  corsOrigins = env.corsOrigins,
  disableRateLimit = false,
}) {
  const app = express();
  const authMiddleware = createAuthMiddleware(store);

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || corsOrigins.includes('*') || corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '100kb' }));

  if (!disableRateLimit) {
    app.use('/api', generalApiLimiter);
  }

  app.use('/api/health', createHealthRouter());
  app.use('/api/auth', createAuthRouter({ authService, authMiddleware, disableRateLimit }));
  app.use(
    '/api/matches',
    createMatchesRouter({
      matchService,
      predictionService,
      chatService,
      simulator,
      authMiddleware,
      chatRateLimiter,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
