import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { ApiErrorResponse } from '../types/common'
import { emitAuthFailure } from './authEvents'

declare module 'axios' {
  export interface AxiosRequestConfig {
    /**
     * Marks public authentication or startup restoration requests where HTTP 401
     * must not trigger the global authenticated-session expiration logout flow.
     */
    skipAuthFailureHandler?: boolean
  }
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.toString().trim() || 'http://localhost:5000/api'

/**
 * Explicit opt-in flag for isolated demo/mock mode.
 * Real API failures must NEVER silently fall back to mock data.
 */
export const IS_MOCK_API_ENABLED =
  import.meta.env.VITE_USE_MOCK_API?.toString().toLowerCase() === 'true'

const LEGACY_TOKEN_STORAGE_KEY = 'leaflens_access_token'

/**
 * Runtime-only in-memory access token (never persisted to localStorage).
 * In production mode, cross-reload session persistence must rely on
 * server-managed HttpOnly authentication cookies (`withCredentials: true`).
 */
let inMemoryAccessToken: string | null = null

export function getStoredAccessToken(): string | null {
  return inMemoryAccessToken
}

export function setStoredAccessToken(token: string | null): void {
  inMemoryAccessToken = token || null
  try {
    window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY)
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: { field?: string; message: string }[]

  constructor(params: {
    message: string
    status: number
    code: string
    details?: { field?: string; message: string }[]
  }) {
    super(params.message)
    this.name = 'ApiClientError'
    this.status = params.status
    this.code = params.code
    this.details = params.details
  }
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
})

const PUBLIC_AUTH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/phone-verification/request',
  '/auth/phone-verification/verify',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/password-recovery/farmer/reset',
  '/auth/logout',
  '/consultant-applications',
])

export function isPublicAuthRequestUrl(url?: string): boolean {
  if (!url) return false
  try {
    const pathname = new URL(url, 'http://localhost').pathname
    const withoutApiPrefix = pathname.startsWith('/api/')
      ? pathname.slice(4)
      : pathname === '/api'
        ? '/'
        : pathname
    const normalized =
      withoutApiPrefix.length > 1 && withoutApiPrefix.endsWith('/')
        ? withoutApiPrefix.slice(0, -1)
        : withoutApiPrefix
    return PUBLIC_AUTH_PATHS.has(normalized)
  } catch {
    return false
  }
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getStoredAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const config = error.config
      if (
        status === 401 &&
        !config?.skipAuthFailureHandler &&
        !isPublicAuthRequestUrl(config?.url)
      ) {
        setStoredAccessToken(null)
        const responseData = error.response?.data as
          | { error?: { code?: string } }
          | undefined
        emitAuthFailure({
          status: 401,
          code: responseData?.error?.code,
          url: config?.url,
        })
      }
    }
    return Promise.reject(error)
  },
)

export function normalizeApiError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error
  }

  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<ApiErrorResponse>
    const status = axiosErr.response?.status ?? 0
    const apiErr = axiosErr.response?.data?.error

    if (apiErr) {
      return new ApiClientError({
        message: apiErr.message || 'Request failed.',
        status,
        code: apiErr.code || 'API_ERROR',
        details: apiErr.details,
      })
    }

    if (axiosErr.code === 'ECONNABORTED') {
      return new ApiClientError({
        message: 'The request timed out. Please check your connection and try again.',
        status: 0,
        code: 'TIMEOUT',
      })
    }

    return new ApiClientError({
      message: 'Unable to reach the LeafLens server. Please verify the API is running.',
      status,
      code: 'NETWORK_ERROR',
    })
  }

  return new ApiClientError({
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    status: 0,
    code: 'UNKNOWN_ERROR',
  })
}
