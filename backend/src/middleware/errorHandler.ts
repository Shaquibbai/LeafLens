import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import { AppError, type ApiErrorResponse } from '../errors/AppError'

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found.`))
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(err.toJSON())
    return
  }

  if (err instanceof ZodError) {
    const response: ApiErrorResponse = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: err.issues.map((issue) => ({
          field: issue.path.length > 0 ? issue.path.join('.') : undefined,
          message: issue.message,
        })),
      },
    }
    res.status(400).json(response)
    return
  }

  if (err instanceof SyntaxError && 'body' in err) {
    const response: ApiErrorResponse = {
      error: {
        code: 'BAD_REQUEST',
        message: 'Malformed JSON request body.',
      },
    }
    res.status(400).json(response)
    return
  }

  console.error('Unhandled error:', err)

  const response: ApiErrorResponse = {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    },
  }
  res.status(500).json(response)
}
