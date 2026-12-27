export class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR', details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route ${req.method} ${req.originalUrl} not found`,
    code: 'NOT_FOUND',
  });
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    const body = { error: err.message, code: err.code };
    if (err.details) body.details = err.details;
    return res.status(err.statusCode).json(body);
  }

  // Prisma known request errors
  if (err?.code === 'P2002') {
    return res.status(409).json({
      error: 'A record with those unique values already exists.',
      code: 'CONFLICT',
    });
  }
  if (err?.code === 'P2025') {
    return res.status(404).json({
      error: 'Requested resource was not found.',
      code: 'NOT_FOUND',
    });
  }

  // Invalid JSON body
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Malformed JSON request body.',
      code: 'INVALID_JSON',
    });
  }

  console.error('[error]', err);
  return res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
