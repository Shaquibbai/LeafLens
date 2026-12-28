export interface ApiErrorDetail {
  field?: string
  message: string
}

export interface ApiErrorResponse {
  error: {
    code: string
    message: string
    details?: ApiErrorDetail[]
  }
}

export class AppError extends Error {
  public readonly statusCode: number
  public readonly code: string
  public readonly details?: ApiErrorDetail[]
  public readonly isOperational: boolean

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: ApiErrorDetail[],
    isOperational = true,
  ) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
    this.isOperational = isOperational

    Object.setPrototypeOf(this, new.target.prototype)
    Error.captureStackTrace(this, this.constructor)
  }

  toJSON(): ApiErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details && this.details.length > 0 ? { details: this.details } : {}),
      },
    }
  }
}
