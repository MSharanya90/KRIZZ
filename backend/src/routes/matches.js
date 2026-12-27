import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { createChatRateLimiter } from '../middleware/rateLimiter.js';

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(280, 'Message must be 280 characters or fewer.'),
});

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Please enter a question about the match.')
    .max(300, 'Question must be 300 characters or fewer.'),
});

const simulateSchema = z
  .object({
    action: z.enum(['step', 'start', 'stop', 'reset', 'status']).optional().default('step'),
    outcome: z
      .object({
        runs: z.number().int().min(0).max(6).optional().default(0),
        extras: z.number().int().min(0).max(5).optional().default(0),
        extraType: z.enum(['wide', 'no-ball', 'bye', 'leg-bye']).nullable().optional().default(null),
        wicket: z.boolean().optional().default(false),
        wicketType: z.enum(['bowled', 'caught', 'lbw', 'run out']).optional(),
      })
      .optional(),
  })
  .optional()
  .default({});

export function createMatchesRouter({
  matchService,
  predictionService,
  chatService,
  simulator,
  authMiddleware,
  chatRateLimiter,
}) {
  const router = Router();
  const limiter = chatRateLimiter || createChatRateLimiter({ maxMessages: 5, windowMs: 10_000 });

  // GET /api/matches
  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const matches = await matchService.listMatches();
      res.json({ matches });
    })
  );

  // GET /api/matches/:id (full live snapshot for scoreboard & match centre)
  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const detail = await matchService.getMatchDetail(req.params.id);
      res.json(detail);
    })
  );

  // GET /api/matches/:id/balls?since=seq
  router.get(
    '/:id/balls',
    asyncHandler(async (req, res) => {
      const since = req.query.since ?? '0';
      const balls = await matchService.getBallsSince(req.params.id, since);
      res.json({
        matchId: req.params.id,
        since: Number.isFinite(Number(since)) ? Math.max(0, Math.floor(Number(since))) : 0,
        balls,
      });
    })
  );

  // GET /api/matches/:id/predictions (authenticated user's prediction history & open over)
  router.get(
    '/:id/predictions',
    authMiddleware.requireAuth,
    asyncHandler(async (req, res) => {
      const data = await predictionService.getUserPredictions(req.user.id, req.params.id);
      res.json(data);
    })
  );

  // POST /api/matches/:id/predictions
  router.post(
    '/:id/predictions',
    authMiddleware.requireAuth,
    validateBody(predictionSchema),
    asyncHandler(async (req, res) => {
      const prediction = await predictionService.submitPrediction({
        userId: req.user.id,
        matchId: req.params.id,
        innings: req.body.innings,
        over: req.body.over,
        bucket: req.body.bucket,
      });
      res.status(201).json({ prediction });
    })
  );

  // GET /api/matches/:id/leaderboard
  router.get(
    '/:id/leaderboard',
    asyncHandler(async (req, res) => {
      const leaderboard = await predictionService.getLeaderboard(req.params.id);
      res.json({ matchId: req.params.id, leaderboard });
    })
  );

  // GET /api/matches/:id/chat
  router.get(
    '/:id/chat',
    asyncHandler(async (req, res) => {
      const messages = await chatService.listMessages(req.params.id);
      res.json({ matchId: req.params.id, messages });
    })
  );

  // POST /api/matches/:id/chat (auth + 5 msg / 10s + AI moderation -> 422)
  router.post(
    '/:id/chat',
    authMiddleware.requireAuth,
    limiter.middleware,
    validateBody(chatSchema),
    asyncHandler(async (req, res) => {
      const message = await chatService.postMessage({
        matchId: req.params.id,
        user: req.user,
        text: req.body.text,
      });
      res.status(201).json({ message });
    })
  );

  // POST /api/matches/:id/ask
  router.post(
    '/:id/ask',
    validateBody(askSchema),
    asyncHandler(async (req, res) => {
      const result = await matchService.askMatchQuestion(req.params.id, req.body.question);
      res.json(result);
    })
  );

  // POST /api/matches/:id/simulate (admin only)
  router.post(
    '/:id/simulate',
    authMiddleware.requireAuth,
    authMiddleware.requireRole('ADMIN'),
    validateBody(simulateSchema),
    asyncHandler(async (req, res) => {
      await matchService.ensureMatch(req.params.id);
      if (!simulator || req.params.id !== simulator.status().matchId) {
        throw new AppError(
          400,
          `Simulator is only configured for match "${simulator?.status().matchId || 'demo'}".`,
          'SIMULATOR_UNAVAILABLE'
        );
      }

      const action = req.body.action || 'step';
      if (action === 'start') {
        return res.json({ status: simulator.start() });
      }
      if (action === 'stop') {
        return res.json({ status: simulator.stop() });
      }
      if (action === 'status') {
        return res.json({ status: simulator.status() });
      }
      if (action === 'reset') {
        const match = await simulator.resetMatchCycle();
        return res.json({ status: simulator.status(), matchId: match?.id });
      }

      const ball = await simulator.step({
        forcedOutcome: req.body.outcome || null,
        ignorePause: true,
      });
      return res.json({ ball, status: simulator.status() });
    })
  );

  return router;
}
