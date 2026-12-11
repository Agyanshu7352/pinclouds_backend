import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

/**
 * Structured application error. Thrown from services/controllers and caught
 * by the global error handler.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    message: string,
    code: string = 'APP_ERROR',
    details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Global Express error handler — must be registered last via app.use().
 * NEVER leaks internal details to the client in production.
 */
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // ---- Known application error ----
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        message: err.message,
        code: err.code,
        ...(err.details && process.env.NODE_ENV === 'development' && process.env.DEBUG_MODE === 'true'
          ? { details: err.details }
          : {}),
      },
    });
    return;
  }

  // ---- Zod validation error ----
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: err.flatten().fieldErrors,
      },
    });
    return;
  }

  // ---- Unknown / unexpected error ----
  console.error('Unhandled request error', req.method, err.name);
  if (process.env.NODE_ENV === 'development' && process.env.DEBUG_MODE === 'true') {
    // Stack locations only. Error messages may contain credentials or request data.
    console.debug(err.stack?.split('\n').filter(line => /^\s+at /.test(line)).join('\n'));
  }
  res.status(500).json({
    error: {
      message: 'Internal server error',
      code: 'INTERNAL_ERROR',
    },
  });
}
