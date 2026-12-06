export const MOCK_SESSION_STORAGE_KEY = 'leaflens_mock_session_v1'
export const MOCK_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days
const FUTURE_CLOCK_SKEW_TOLERANCE_MS = 60 * 1000

/**
 * Minimum persisted mock session record for local development/demo mode only.
 * Security boundary: never stores passwords, password digests, OTPs,
 * verification tokens, roles, or unvalidated user profile objects.
 */
export interface PersistedMockSession {
  userId: string
  sessionVersion?: number
  issuedAt: string
  expiresAt: string
}

export function clearMockSession(): void {
  try {
    window.localStorage.removeItem(MOCK_SESSION_STORAGE_KEY)
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function readMockSession(nowMs = Date.now()): PersistedMockSession | null {
  try {
    const raw = window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      clearMockSession()
      return null
    }

    const record = parsed as Record<string, unknown>
    if (
      typeof record.userId !== 'string' ||
      !record.userId.trim() ||
      typeof record.issuedAt !== 'string' ||
      typeof record.expiresAt !== 'string'
    ) {
      clearMockSession()
      return null
    }

    const issuedAtMs = Date.parse(record.issuedAt)
    const expiresAtMs = Date.parse(record.expiresAt)

    if (
      Number.isNaN(issuedAtMs) ||
      Number.isNaN(expiresAtMs) ||
      issuedAtMs > nowMs + FUTURE_CLOCK_SKEW_TOLERANCE_MS ||
      expiresAtMs <= issuedAtMs ||
      expiresAtMs <= nowMs
    ) {
      clearMockSession()
      return null
    }

    const sessionVersion =
      typeof record.sessionVersion === 'number' &&
      Number.isInteger(record.sessionVersion) &&
      record.sessionVersion >= 1
        ? record.sessionVersion
        : 1

    return {
      userId: record.userId.trim(),
      sessionVersion,
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
    }
  } catch {
    clearMockSession()
    return null
  }
}

export function writeMockSession(
  userId: string,
  sessionVersion = 1,
  nowMs = Date.now(),
): PersistedMockSession {
  const session: PersistedMockSession = {
    userId,
    sessionVersion,
    issuedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + MOCK_SESSION_TTL_MS).toISOString(),
  }

  try {
    window.localStorage.setItem(MOCK_SESSION_STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage quota/privacy errors gracefully in mock mode
  }

  return session
}
