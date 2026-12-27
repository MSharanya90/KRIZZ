import rateLimit from 'express-rate-limit';
import { AppError } from './errorHandler.js';

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again shortly.', code: 'RATE_LIMITED' },
});

/**
 * Sliding-window rate limiter enforcing max 5 chat messages per 10 seconds per user/match.
 * Keeps state in memory with automatic pruning; injectable clock for deterministic tests.
 */
export function createChatRateLimiter({ maxMessages = 5, windowMs = 10_000, now = () => Date.now() } = {}) {
  const buckets = new Map();

  function prune(timestamps, currentTime) {
    const cutoff = currentTime - windowMs;
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }
  }

  function checkAndConsume(key) {
    const currentTime = now();
    let timestamps = buckets.get(key);
    if (!timestamps) {
      timestamps = [];
      buckets.set(key, timestamps);
    }

    prune(timestamps, currentTime);

    if (timestamps.length >= maxMessages) {
      const retryAfterMs = Math.max(250, timestamps[0] + windowMs - currentTime);
      return {
        allowed: false,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    timestamps.push(currentTime);
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: maxMessages - timestamps.length,
    };
  }

  function middleware(req, res, next) {
    const userId = req.user?.id || req.ip;
    const matchId = req.params.id || 'global';
    const result = checkAndConsume(`${userId}:${matchId}`);

    res.setHeader('X-RateLimit-Limit', String(maxMessages));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      return next(
        new AppError(
          429,
          `Slow down — maximum ${maxMessages} messages every ${Math.round(windowMs / 1000)} seconds. Try again in ${result.retryAfterSec}s.`,
          'CHAT_RATE_LIMITED'
        )
      );
    }
    next();
  }

  return { checkAndConsume, middleware, reset: () => buckets.clear() };
}
