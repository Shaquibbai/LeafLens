import type { AuthUser, UserRole } from '../types/auth'

const GUEST_ONLY_PATHS = new Set([
  '/',
  '/login',
  '/admin/login',
  '/register',
  '/consultant/apply',
  '/forgot-password',
  '/reset-password',
])

const COMMUNITY_EXACT_PATHS = new Set([
  '/community',
  '/posts/create',
  '/profile',
  '/profile/settings',
  '/saved',
])

const SHARED_AUTHENTICATED_EXACT_PATHS = new Set(['/map'])

/**
 * Checks whether an authenticated user record is currently active and meets
 * role verification prerequisites for entering protected application routes.
 * Note: For CONSULTANT accounts, verifiedAt must be a valid timestamp
 * (phone verification alone does not grant consultant access).
 */
export function isEligibleAuthenticatedUser(
  user: AuthUser | null | undefined,
): user is AuthUser {
  if (!user || !user.isActive) {
    return false
  }

  if (user.role === 'CONSULTANT') {
    return Boolean(user.verifiedAt && !Number.isNaN(Date.parse(user.verifiedAt)))
  }

  return user.role === 'FARMER' || user.role === 'ADMIN'
}

export function getDefaultRouteForRole(role: UserRole): string {
  return role === 'ADMIN' ? '/admin' : '/community'
}

/**
 * Validates and normalizes an internal post-login redirect target.
 * Rejects external origins, protocol-relative URLs (//host), backslashes,
 * control characters, non-path schemes (e.g. javascript:), and guest auth routes.
 */
export function sanitizeInternalRedirectPath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') {
    return null
  }

  const trimmed = rawPath.trim()
  if (!trimmed || !trimmed.startsWith('/')) {
    return null
  }

  // Reject protocol-relative paths, backslash escapes, and ASCII control chars
  if (/^\/[/\\]/.test(trimmed) || trimmed.includes('\\')) {
    return null
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return null
    }
  }

  try {
    const baseOrigin = 'https://leaflens.local'
    const parsed = new URL(trimmed, baseOrigin)
    if (parsed.origin !== baseOrigin) {
      return null
    }

    const normalizedPath =
      parsed.pathname.length > 1 && parsed.pathname.endsWith('/')
        ? parsed.pathname.slice(0, -1)
        : parsed.pathname

    if (GUEST_ONLY_PATHS.has(normalizedPath)) {
      return null
    }

    return `${normalizedPath}${parsed.search}${parsed.hash}`
  } catch {
    return null
  }
}

export function canRoleAccessPath(role: UserRole, pathWithQuery: string): boolean {
  const sanitized = sanitizeInternalRedirectPath(pathWithQuery)
  if (!sanitized) {
    return false
  }

  const pathname = new URL(sanitized, 'https://leaflens.local').pathname

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return role === 'ADMIN'
  }

  if (
    pathname === '/consultant/workspace' ||
    pathname.startsWith('/consultant/workspace/')
  ) {
    return role === 'CONSULTANT'
  }

  if (COMMUNITY_EXACT_PATHS.has(pathname)) {
    return role === 'FARMER' || role === 'CONSULTANT'
  }

  if (
    SHARED_AUTHENTICATED_EXACT_PATHS.has(pathname) ||
    /^\/posts\/[^/]+$/.test(pathname) ||
    /^\/users\/[^/]+$/.test(pathname)
  ) {
    return role === 'FARMER' || role === 'CONSULTANT' || role === 'ADMIN'
  }

  return false
}

export function resolvePostLoginDestination(
  user: AuthUser,
  rawFrom: unknown,
): string {
  if (!isEligibleAuthenticatedUser(user)) {
    return '/login'
  }

  const sanitized = sanitizeInternalRedirectPath(rawFrom)
  if (sanitized && canRoleAccessPath(user.role, sanitized)) {
    return sanitized
  }

  return getDefaultRouteForRole(user.role)
}
