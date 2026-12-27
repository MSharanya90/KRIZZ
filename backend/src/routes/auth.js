import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authLimiter } from '../middleware/rateLimiter.js';

const signupSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters long.')
    .max(128),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters long.')
    .max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export function createAuthRouter({ authService, authMiddleware, disableRateLimit = false }) {
  const router = Router();
  const limit = disableRateLimit ? (_req, _res, next) => next() : authLimiter;

  router.post(
    '/signup',
    limit,
    validateBody(signupSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.signup(req.body);
      res.status(201).json(result);
    })
  );

  router.post(
    '/login',
    limit,
    validateBody(loginSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.login(req.body);
      res.status(200).json(result);
    })
  );

  router.get(
    '/me',
    authMiddleware.requireAuth,
    asyncHandler(async (req, res) => {
      const user = await authService.getProfile(req.user.id);
      res.json({ user });
    })
  );

  return router;
}
