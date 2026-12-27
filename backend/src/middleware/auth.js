import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

function extractBearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

/**
 * Requires a valid JWT and loads the authoritative user record (including role)
 * from persistent storage — never trusting client-supplied role claims.
 */
export function createAuthMiddleware(store) {
  async function requireAuth(req, _res, next) {
    try {
      const token = extractBearer(req);
      if (!token) {
        throw new AppError(401, 'Authentication required.', 'AUTH_REQUIRED');
      }

      let payload;
      try {
        payload = verifyToken(token);
      } catch {
        throw new AppError(401, 'Invalid or expired token.', 'INVALID_TOKEN');
      }

      const user = await store.findUserById(payload.sub);
      if (!user) {
        throw new AppError(401, 'Account not found for token.', 'INVALID_TOKEN');
      }

      req.user = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  }

  function requireRole(...allowedRoles) {
    const normalized = allowedRoles.map((r) => r.toUpperCase());
    return (req, _res, next) => {
      if (!req.user) {
        return next(new AppError(401, 'Authentication required.', 'AUTH_REQUIRED'));
      }
      if (!normalized.includes(req.user.role.toUpperCase())) {
        return next(new AppError(403, 'Insufficient permissions for this action.', 'FORBIDDEN'));
      }
      next();
    };
  }

  return { requireAuth, requireRole };
}
