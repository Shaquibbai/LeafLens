const SENSITIVE_KEY_TOKENS = new Set([
  'password',
  'passwordhash',
  'passworddigest',
  'pwd',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'jwt',
  'authorization',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'gpscoordinates',
])

function isSensitiveKey(key: string): boolean {
  const normalized = key.replaceAll(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
  const compact = normalized.replaceAll(/[_\-\s]+/g, '')
  if (SENSITIVE_KEY_TOKENS.has(compact)) {
    return true
  }
  const tokens = normalized.split(/[_\-\s]+/).filter(Boolean)
  return tokens.some((token) => SENSITIVE_KEY_TOKENS.has(token))
}

function redactSensitiveStringPatterns(input: string): string {
  return input
    .replaceAll(
      /(^|[^a-zA-Z0-9_])(["']?)(passwordHash|passwordDigest|password_hash|password_digest|password|secret|accessToken|access_token|refreshToken|refresh_token|token|jwt|authorization|gpsCoordinates|gps_coordinates|latitude|longitude|lat|lng)\2(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|\[[^\]]*\]|[^\s,;}"']+)/gi,
      '$1$2$3$2$4[redacted]',
    )
    .replaceAll(/pbkdf2\$[^\s,;}"']+/gi, '[redacted-credential]')
    .replaceAll(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replaceAll(/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '[redacted-jwt]')
    .replaceAll(/\bmock-jwt\.[A-Za-z0-9_.-]+\b/gi, '[redacted-token]')
}

function sanitizeAuditString(raw: string, ancestors: WeakSet<object>): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed !== null && typeof parsed === 'object') {
        const sanitizedObj = sanitizeAuditValueInternal(parsed, ancestors)
        return JSON.stringify(sanitizedObj)
      }
    } catch {
      // Not valid JSON; fall through to regex redaction across prose/mixed payloads
    }
  }
  return redactSensitiveStringPatterns(raw)
}

function sanitizeAuditValueInternal(value: unknown, ancestors: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return sanitizeAuditString(value, ancestors)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value)
  if (typeof value === 'function') return '[unserializable]'

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
  }
  if (value instanceof Error) {
    return sanitizeAuditString(value.message || value.name, ancestors)
  }

  if (typeof value === 'object') {
    if (ancestors.has(value)) {
      return '[circular-reference]'
    }
    ancestors.add(value)
    try {
      if (Array.isArray(value)) {
        return value.map((item) => sanitizeAuditValueInternal(item, ancestors))
      }

      const entries = Object.entries(value as Record<string, unknown>)
      const cloned: Record<string, unknown> = {}
      for (const [key, propVal] of entries) {
        if (isSensitiveKey(key)) {
          cloned[key] = '[redacted]'
        } else {
          cloned[key] = sanitizeAuditValueInternal(propVal, ancestors)
        }
      }
      return cloned
    } catch {
      return '[unserializable]'
    } finally {
      ancestors.delete(value)
    }
  }

  return String(value)
}

/**
 * Recursively clones and redacts sensitive credential, token, and private GPS
 * data from audit entries without mutating source objects.
 */
export function sanitizeAuditValue(value: unknown): unknown {
  try {
    return sanitizeAuditValueInternal(value, new WeakSet<object>())
  } catch {
    return '[unserializable]'
  }
}

/**
 * Converts any untrusted audit field (string, number, boolean, array, object)
 * into a safely redacted display string, returning null when empty/absent.
 */
export function sanitizeAuditText(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const sanitized = sanitizeAuditValue(value)
  if (sanitized === null || sanitized === undefined) return null
  if (typeof sanitized === 'string') {
    return sanitized.trim().length > 0 ? sanitized : null
  }
  if (typeof sanitized === 'number' || typeof sanitized === 'boolean') {
    return String(sanitized)
  }
  try {
    const serialized = JSON.stringify(sanitized)
    if (!serialized || serialized === '{}' || serialized === '[]') return null
    return serialized
  } catch {
    return '[unserializable]'
  }
}
