import type { NextFunction, Request, Response } from 'express'
import type { ZodType } from 'zod'
import { AppError } from '../errors/AppError'

export interface ValidationSchemas {
  body?: ZodType
  query?: ZodType
  params?: ZodType
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const details: Array<{ field?: string; message: string }> = []

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params)
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.length > 0 ? issue.path.join('.') : 'params',
            message: issue.message,
          })
        }
      } else {
        res.locals.validatedParams = result.data
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query)
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.length > 0 ? issue.path.join('.') : 'query',
            message: issue.message,
          })
        }
      } else {
        res.locals.validatedQuery = result.data
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body)
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.length > 0 ? issue.path.join('.') : 'body',
            message: issue.message,
          })
        }
      } else {
        res.locals.validatedBody = result.data
      }
    }

    if (details.length > 0) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', details))
      return
    }

    next()
  }
}
