import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockStore } from '../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../mocks/seedUsers'
import { sanitizeAuditText, sanitizeAuditValue } from '../sanitizeAudit'

describe('sanitizeAudit utility', () => {
  it('recursively redacts nested objects and arrays without mutating input', () => {
    const source = {
      actor: 'Mahmudul Haque',
      latestUpdate: 'Reviewed potato field post',
      updatedAt: '2026-12-06T10:00:00Z',
      credentials: {
        password: 'SecretValue123!',
        passwordHash: 'pbkdf2$10000$abcd',
        passwordDigest: 'pbkdf2$10000$xyz',
        accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signaturePart',
        refreshToken: 'mock-jwt.user-1.17000000',
        authorization: 'Bearer abc.def.ghi',
        secret: 'top-secret',
        jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiQURNSU4ifQ.sig123456',
      },
      gps: [
        { latitude: 25.0167, longitude: 89.3167, districtName: 'Bogura' },
        { lat: 24.89, lng: 89.37, gpsCoordinates: '24.89,89.37' },
      ],
    }
    const snapshot = JSON.stringify(source)

    const sanitized = sanitizeAuditValue(source) as typeof source

    // Original object untouched
    expect(JSON.stringify(source)).toBe(snapshot)

    // Non-sensitive fields preserved
    expect(sanitized.actor).toBe('Mahmudul Haque')
    expect(sanitized.latestUpdate).toBe('Reviewed potato field post')
    expect(sanitized.updatedAt).toBe('2026-12-06T10:00:00Z')
    expect(sanitized.gps[0].districtName).toBe('Bogura')

    // Sensitive keys redacted recursively
    expect(sanitized.credentials.password).toBe('[redacted]')
    expect(sanitized.credentials.passwordHash).toBe('[redacted]')
    expect(sanitized.credentials.passwordDigest).toBe('[redacted]')
    expect(sanitized.credentials.accessToken).toBe('[redacted]')
    expect(sanitized.credentials.refreshToken).toBe('[redacted]')
    expect(sanitized.credentials.authorization).toBe('[redacted]')
    expect(sanitized.credentials.secret).toBe('[redacted]')
    expect(sanitized.credentials.jwt).toBe('[redacted]')
    expect(sanitized.gps[0].latitude).toBe('[redacted]')
    expect(sanitized.gps[0].longitude).toBe('[redacted]')
    expect(sanitized.gps[1].lat).toBe('[redacted]')
    expect(sanitized.gps[1].lng).toBe('[redacted]')
    expect(sanitized.gps[1].gpsCoordinates).toBe('[redacted]')
  })

  it('redacts quoted JSON keys, standalone JWTs, mock JWT tokens, digests, and GPS inside strings', () => {
    const raw =
      'Payload {"latitude": 25.0167, "longitude": 89.31, "passwordDigest": "pbkdf2$100$salt$hash", "token": "abc123"} ' +
      'plus eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJhZG1pbiJ9.sigToken99 and mock-jwt.user-admin.9999 ' +
      'while keeping latest update on authorName intact.'

    const result = sanitizeAuditText(raw) ?? ''

    expect(result).not.toContain('25.0167')
    expect(result).not.toContain('89.31')
    expect(result).not.toContain('pbkdf2$100')
    expect(result).not.toContain('abc123')
    expect(result).not.toContain('eyJhbGciOi')
    expect(result).not.toContain('mock-jwt.user-admin.9999')
    expect(result).toContain('[redacted-jwt]')
    expect(result).toContain('[redacted-token]')
    expect(result).toContain('latest update on authorName intact')
  })

  it('handles quoted JSON object strings, circular references, and unexpected non-string primitives safely', () => {
    const jsonText = sanitizeAuditText(
      '{"note":"Reviewed report","lat":23.8,"password":"hidden","nested":{"jwt":"eyJaaa.eyJbbb.ccc123"}}',
    )
    expect(jsonText).toContain('"note":"Reviewed report"')
    expect(jsonText).toContain('"lat":"[redacted]"')
    expect(jsonText).toContain('"password":"[redacted]"')
    expect(jsonText).not.toContain('23.8')
    expect(jsonText).not.toContain('hidden')
    expect(jsonText).not.toContain('ccc123')

    const circular: Record<string, unknown> = { label: 'node', secret: 'xyz' }
    circular.self = circular
    const circularResult = sanitizeAuditValue(circular) as Record<string, unknown>
    expect(circularResult.secret).toBe('[redacted]')
    expect(circularResult.self).toBe('[circular-reference]')

    expect(sanitizeAuditText(42)).toBe('42')
    expect(sanitizeAuditText(false)).toBe('false')
    expect(sanitizeAuditText(null)).toBeNull()
    expect(sanitizeAuditText(undefined)).toBeNull()
    expect(sanitizeAuditText(() => 'fn')).toBe('[unserializable]')
    expect(sanitizeAuditText(new Date('2026-12-06T10:00:00.000Z'))).toBe(
      '2026-12-06T10:00:00.000Z',
    )
  })
})

describe('adminService & mockStore Stage 3C filter parity', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
    vi.restoreAllMocks()
  })

  it('excludes audit entries with missing actorRole when filtering mockStore by ADMIN', async () => {
    await mockStore.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    // Seed an entry with missing actorRole directly in persisted mock state
    const rawState = JSON.parse(window.localStorage.getItem('leaflens_mock_state_v6') ?? '{}')
    rawState.auditLogs.push({
      id: 'audit-missing-role',
      actorUserId: 'system',
      actorName: 'Automated task',
      actorRole: null,
      action: 'MODERATION_POST_HIDDEN',
      entityType: 'POST',
      entityId: 'LL-2481',
      details: 'System event without explicit role.',
      createdAt: new Date().toISOString(),
    })
    window.localStorage.setItem('leaflens_mock_state_v6', JSON.stringify(rawState))

    const adminFiltered = await mockStore.getAdminAuditLogs({ actorRole: 'ADMIN' })
    expect(adminFiltered.some((entry) => entry.id === 'audit-missing-role')).toBe(false)
    expect(adminFiltered.every((entry) => entry.actorRole === 'ADMIN')).toBe(true)
  })

  it('strips sentinel ALL/all values while preserving active filters in live HTTP mode', async () => {
    vi.resetModules()
    const getSpy = vi.fn().mockResolvedValue({ data: [] })
    vi.doMock('../../services/apiClient', () => ({
      IS_MOCK_API_ENABLED: false,
      normalizeApiError: (err: unknown) => err,
      apiClient: {
        get: getSpy,
        patch: vi.fn(),
      },
    }))

    const { adminService } = await import('../../services/adminService')

    await adminService.getAuditLogs({
      actorRole: 'ALL',
      action: 'ALL',
      entityType: 'ALL',
      dateRange: 'all',
      search: '',
    })
    expect(getSpy).toHaveBeenLastCalledWith('/admin/audit-logs', { params: {} })

    await adminService.getAuditLogs({
      actorRole: 'ADMIN',
      action: 'USER_SUSPENDED',
      entityType: 'USER',
      dateRange: '30d',
      search: 'Rahima',
    })
    expect(getSpy).toHaveBeenLastCalledWith('/admin/audit-logs', {
      params: {
        actorRole: 'ADMIN',
        action: 'USER_SUSPENDED',
        entityType: 'USER',
        dateRange: '30d',
        search: 'Rahima',
      },
    })

    await adminService.getModerationQueue({
      status: 'ALL',
      targetType: 'ALL',
      search: '   ',
    })
    expect(getSpy).toHaveBeenLastCalledWith('/admin/moderation', { params: {} })

    await adminService.getReports({
      status: 'ALL',
      dateRange: 'all',
      cropId: '',
      divisionId: 'BD50',
    })
    expect(getSpy).toHaveBeenLastCalledWith('/admin/reports', {
      params: { divisionId: 'BD50' },
    })
  })
})
