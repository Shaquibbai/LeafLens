import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../hooks/useAuth'
import { MOCK_SESSION_STORAGE_KEY } from '../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../mocks/seedUsers'
import { GuestOnlyRoute, ProtectedRoute, RoleRoute } from '../../routes/RouteGuards'
import { getStoredAccessToken, setStoredAccessToken } from '../../services/apiClient'
import { authService } from '../../services/authService'
import type { LoginPayload } from '../../types/auth'
import { AuthProvider } from '../AuthContext'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushAsync(ms = 25) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 2000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await flushAsync(20)
  }
  if (!predicate()) {
    throw new Error('Timed out waiting for async Stage 3.2 condition')
  }
}

function AuthStateProbe() {
  const {
    user,
    isLoading,
    isInitializing,
    isAuthenticated,
    isFarmer,
    isConsultant,
    isAdmin,
  } = useAuth()
  const location = useLocation()

  return (
    <div data-testid="auth-probe">
      <span data-testid="probe-loading">{String(isLoading)}</span>
      <span data-testid="probe-initializing">{String(isInitializing)}</span>
      <span data-testid="probe-authenticated">{String(isAuthenticated)}</span>
      <span data-testid="probe-user-id">{user?.id ?? 'null'}</span>
      <span data-testid="probe-role">{user?.role ?? 'null'}</span>
      <span data-testid="probe-flags">
        {`${isFarmer}:${isConsultant}:${isAdmin}`}
      </span>
      <span data-testid="probe-path">{location.pathname}</span>
    </div>
  )
}

function AuthActionHarness({
  onReady,
}: {
  onReady: (actions: {
    login: (payload: LoginPayload) => Promise<unknown>
    logout: () => Promise<void>
  }) => void
}) {
  const { login, logout } = useAuth()
  onReady({ login, logout })
  return <AuthStateProbe />
}

function getProbeText(container: HTMLElement, testId: string): string {
  return container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? ''
}

describe('Stage 3.2 — Authentication Session Management', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.resetModules()
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
    setStoredAccessToken(null)
  })

  async function renderProbeApp(initialEntry = '/') {
    await act(async () => {
      root!.render(
        <MemoryRouter key={`${initialEntry}-${Math.random()}`} initialEntries={[initialEntry]}>
          <AuthProvider>
            <AuthStateProbe />
            <Routes>
              <Route path="/" element={<div data-testid="home-screen">HOME_SCREEN</div>} />
              <Route element={<GuestOnlyRoute />}>
                <Route path="/login" element={<div data-testid="login-screen">LOGIN_SCREEN</div>} />
                <Route
                  path="/admin/login"
                  element={<div data-testid="admin-login-screen">ADMIN_LOGIN_SCREEN</div>}
                />
              </Route>
              <Route element={<ProtectedRoute />}>
                <Route path="/map" element={<div data-testid="map-screen">MAP_SCREEN</div>} />
              </Route>
              <Route element={<RoleRoute allowedRoles={['FARMER', 'CONSULTANT']} />}>
                <Route
                  path="/community"
                  element={<div data-testid="community-screen">COMMUNITY_SCREEN</div>}
                />
              </Route>
              <Route element={<RoleRoute allowedRoles={['CONSULTANT']} />}>
                <Route
                  path="/consultant/workspace"
                  element={<div data-testid="consultant-screen">CONSULTANT_SCREEN</div>}
                />
              </Route>
              <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
                <Route path="/admin" element={<div data-testid="admin-screen">ADMIN_SCREEN</div>} />
                <Route
                  path="/admin/users"
                  element={<div data-testid="admin-users-screen">ADMIN_USERS_SCREEN</div>}
                />
              </Route>
            </Routes>
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getProbeText(container, 'probe-loading') === 'false')
  }

  describe('1. Initialization & Mock Session Restoration', () => {
    it('initializes as unauthenticated when no persisted mock session exists', async () => {
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-loading')).toBe('false')
      expect(getProbeText(container, 'probe-initializing')).toBe('false')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(getProbeText(container, 'probe-user-id')).toBe('null')
      expect(getProbeText(container, 'probe-role')).toBe('null')
    })

    it('restores valid FARMER, CONSULTANT, and ADMIN sessions after simulated refresh and ignores tampered role fields', async () => {
      const accounts: Array<{
        payload: LoginPayload
        expectedId: string
        expectedRole: 'FARMER' | 'CONSULTANT' | 'ADMIN'
      }> = [
        {
          payload: { phoneNumber: '01700000101', password: DEMO_LOGIN_HINT_PASSWORD },
          expectedId: 'user-farmer-karim',
          expectedRole: 'FARMER',
        },
        {
          payload: { email: 'nusrat@leaflens.demo', password: DEMO_LOGIN_HINT_PASSWORD },
          expectedId: 'user-consultant-nusrat',
          expectedRole: 'CONSULTANT',
        },
        {
          payload: { email: 'admin@leaflens.demo', password: DEMO_LOGIN_HINT_PASSWORD },
          expectedId: 'user-admin-staff',
          expectedRole: 'ADMIN',
        },
      ]

      for (const account of accounts) {
        await authService.login(account.payload)

        // Inject a tampered `role` into stored session JSON to prove restoration resolves role from mockStore
        const rawSession = JSON.parse(
          window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY) as string,
        )
        rawSession.role = account.expectedRole === 'ADMIN' ? 'FARMER' : 'ADMIN'
        window.localStorage.setItem(MOCK_SESSION_STORAGE_KEY, JSON.stringify(rawSession))

        // Simulate browser refresh: clear in-memory token and remount AuthProvider cleanly
        setStoredAccessToken(null)
        await act(async () => {
          root?.unmount()
          root = createRoot(container)
        })

        await renderProbeApp('/')
        expect(getProbeText(container, 'probe-authenticated')).toBe('true')
        expect(getProbeText(container, 'probe-user-id')).toBe(account.expectedId)
        expect(getProbeText(container, 'probe-role')).toBe(account.expectedRole)
        expect(getStoredAccessToken()).toContain(`mock-jwt.${account.expectedId}.`)

        await authService.logout()
      }
    })

    it('clears session and settles unauthenticated for invalid userId, deleted user, or suspended user', async () => {
      // Invalid user ID
      window.localStorage.setItem(
        MOCK_SESSION_STORAGE_KEY,
        JSON.stringify({
          userId: 'non-existent-user',
          issuedAt: new Date(Date.now() - 1000).toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }),
      )
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      // Deleted user
      await authService.login({
        phoneNumber: '+8801700000102',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      const stateAfterLogin = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      stateAfterLogin.users = stateAfterLogin.users.filter(
        (u: { id: string }) => u.id !== 'user-farmer-rahima',
      )
      window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(stateAfterLogin))
      setStoredAccessToken(null)
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      // Suspended user
      mockStore.resetDemoData()
      await authService.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      const stateForSuspend = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      stateForSuspend.users = stateForSuspend.users.map((u: { id: string; isActive: boolean }) =>
        u.id === 'user-farmer-karim' ? { ...u, isActive: false } : u,
      )
      window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(stateForSuspend))
      setStoredAccessToken(null)
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
      expect(getStoredAccessToken()).toBeNull()
    })

    it('refuses session restoration for pending/rejected consultant applications or unverified consultants', async () => {
      // Pending or rejected application ID stored directly as userId
      for (const appId of ['app-consultant-1', 'app-consultant-4']) {
        window.localStorage.setItem(
          MOCK_SESSION_STORAGE_KEY,
          JSON.stringify({
            userId: appId,
            issuedAt: new Date(Date.now() - 1000).toISOString(),
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          }),
        )
        await act(async () => {
          root?.unmount()
          root = createRoot(container)
        })
        await renderProbeApp('/')
        expect(getProbeText(container, 'probe-authenticated')).toBe('false')
        expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
      }

      // Unverified user record with CONSULTANT role while application is PENDING
      const state = JSON.parse(window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string)
      state.users.push({
        id: 'user-pending-fake',
        name: 'Farhana Akter',
        email: 'farhana.applicant@leaflens.demo',
        phoneNumber: '+8801700000301',
        role: 'CONSULTANT',
        verifiedAt: null,
        mainCropIds: ['rice'],
        isActive: true,
        createdAt: new Date().toISOString(),
      })
      window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(state))
      window.localStorage.setItem(
        MOCK_SESSION_STORAGE_KEY,
        JSON.stringify({
          userId: 'user-pending-fake',
          issuedAt: new Date(Date.now() - 1000).toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }),
      )

      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
    })

    it('handles corrupted or expired persisted session data safely and always terminates initialization', async () => {
      // Corrupted JSON
      window.localStorage.setItem(MOCK_SESSION_STORAGE_KEY, '{not-valid-json')
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-loading')).toBe('false')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      // Expired session
      window.localStorage.setItem(
        MOCK_SESSION_STORAGE_KEY,
        JSON.stringify({
          userId: 'user-farmer-karim',
          issuedAt: new Date(Date.now() - 100_000).toISOString(),
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
        }),
      )
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-loading')).toBe('false')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      // Unexpected error thrown by restoreSession still completes initialization
      vi.spyOn(authService, 'restoreSession').mockRejectedValueOnce(new Error('Storage failure'))
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-loading')).toBe('false')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
    })
  })

  describe('2. Login & Logout Session Lifecycle', () => {
    it('updates AuthContext on login, stores minimal secret-free mock session, and leaves no session on failed login', async () => {
      let actions: {
        login: (payload: LoginPayload) => Promise<unknown>
        logout: () => Promise<void>
      } | null = null

      await act(async () => {
        root!.render(
          <MemoryRouter initialEntries={['/']}>
            <AuthProvider>
              <AuthActionHarness
                onReady={(next) => {
                  actions = next
                }}
              />
            </AuthProvider>
          </MemoryRouter>,
        )
      })
      await waitForCondition(() => getProbeText(container, 'probe-loading') === 'false')

      // Failed login must not establish a session
      await act(async () => {
        await expect(
          actions!.login({ phoneNumber: '01700000101', password: 'WrongPassword!' }),
        ).rejects.toMatchObject({ status: 401 })
      })
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      // Pending consultant login remains blocked
      await act(async () => {
        await expect(
          actions!.login({
            email: 'farhana.applicant@leaflens.demo',
            password: DEMO_LOGIN_HINT_PASSWORD,
          }),
        ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_PENDING' })
      })
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')

      // Successful login updates AuthContext and persists minimal mock session
      await act(async () => {
        await actions!.login({
          email: 'nusrat@leaflens.demo',
          password: DEMO_LOGIN_HINT_PASSWORD,
        })
      })
      expect(getProbeText(container, 'probe-authenticated')).toBe('true')
      expect(getProbeText(container, 'probe-user-id')).toBe('user-consultant-nusrat')
      expect(getProbeText(container, 'probe-role')).toBe('CONSULTANT')
      expect(getProbeText(container, 'probe-flags')).toBe('false:true:false')

      const persistedSessionRaw = window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)
      expect(persistedSessionRaw).not.toBeNull()
      const persistedSession = JSON.parse(persistedSessionRaw as string)
      expect(Object.keys(persistedSession).sort()).toEqual([
        'expiresAt',
        'issuedAt',
        'sessionVersion',
        'userId',
      ])
      expect(persistedSession.userId).toBe('user-consultant-nusrat')
      expect(persistedSession.sessionVersion).toBe(1)
      expect(window.localStorage.getItem('leaflens_access_token')).toBeNull()
    })

    it('clears session on logout without erasing unrelated mock data and does not restore after refresh', async () => {
      // Seed an OTP challenge before logging in and logging out
      await authService.requestPhoneVerification({
        phoneNumber: '01811223344',
        purpose: 'FARMER_REGISTRATION',
      })
      const beforeState = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      const initialPostCount = beforeState.posts.length
      const initialUserCount = beforeState.users.length
      const initialAppCount = beforeState.consultantApplications.length
      const initialOtpCount = beforeState.phoneOtpChallenges.length

      let actions: {
        login: (payload: LoginPayload) => Promise<unknown>
        logout: () => Promise<void>
      } | null = null

      await act(async () => {
        root!.render(
          <MemoryRouter initialEntries={['/']}>
            <AuthProvider>
              <AuthActionHarness
                onReady={(next) => {
                  actions = next
                }}
              />
            </AuthProvider>
          </MemoryRouter>,
        )
      })
      await waitForCondition(() => getProbeText(container, 'probe-loading') === 'false')

      await act(async () => {
        await actions!.login({
          phoneNumber: '01700000101',
          password: DEMO_LOGIN_HINT_PASSWORD,
        })
      })
      expect(getProbeText(container, 'probe-authenticated')).toBe('true')

      await act(async () => {
        await actions!.logout()
      })
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
      expect(getProbeText(container, 'probe-user-id')).toBe('null')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
      expect(getStoredAccessToken()).toBeNull()

      // Unrelated mock data preserved
      const afterLogoutState = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      expect(afterLogoutState.activeUserId).toBeNull()
      expect(afterLogoutState.posts.length).toBe(initialPostCount)
      expect(afterLogoutState.users.length).toBe(initialUserCount)
      expect(afterLogoutState.consultantApplications.length).toBe(initialAppCount)
      expect(afterLogoutState.phoneOtpChallenges.length).toBe(initialOtpCount)

      // Simulated refresh does not restore logged-out session
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/')
      expect(getProbeText(container, 'probe-authenticated')).toBe('false')
    })
  })

  describe('3. Route Guard Integration & Production Boundary', () => {
    it('holds protected routes in loading state while initialization is pending, then allows valid roles or redirects', async () => {
      let resolveRestore!: (value: Awaited<ReturnType<typeof authService.restoreSession>>) => void
      const restorePromise = new Promise<Awaited<ReturnType<typeof authService.restoreSession>>>(
        (resolve) => {
          resolveRestore = resolve
        },
      )
      vi.spyOn(authService, 'restoreSession').mockReturnValueOnce(restorePromise)

      await act(async () => {
        root!.render(
          <MemoryRouter initialEntries={['/admin/users']}>
            <AuthProvider>
              <Routes>
                <Route
                  path="/admin/login"
                  element={<div data-testid="admin-login-screen">ADMIN_LOGIN_SCREEN</div>}
                />
                <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
                  <Route
                    path="/admin/users"
                    element={<div data-testid="admin-users-screen">ADMIN_USERS_SCREEN</div>}
                  />
                </Route>
              </Routes>
            </AuthProvider>
          </MemoryRouter>,
        )
      })

      // During initialization, protected route shows loading and neither renders target nor redirects
      expect(container.textContent).toContain('Checking access...')
      expect(container.querySelector('[data-testid="admin-users-screen"]')).toBeNull()
      expect(container.querySelector('[data-testid="admin-login-screen"]')).toBeNull()

      const adminSession = await mockStore.login({
        email: 'admin@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })

      await act(async () => {
        resolveRestore(adminSession.user)
      })
      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="admin-users-screen"]')),
      )
    })

    it('redirects unauthenticated users and enforces role boundaries across community, consultant, and admin routes', async () => {
      // Unauthenticated protected /admin/users redirects to /admin/login
      await renderProbeApp('/admin/users')
      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="admin-login-screen"]')),
      )

      // Unauthenticated /map redirects to /login
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/map')
      await waitForCondition(() => Boolean(container.querySelector('[data-testid="login-screen"]')))

      // Logged-in FARMER redirected away from /admin -> /community, and allowed on /community
      await authService.login({
        phoneNumber: '01700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/admin')
      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="community-screen"]')),
      )

      // Logged-in verified CONSULTANT allowed on /consultant/workspace and redirected from /admin
      await authService.logout()
      await authService.login({
        email: 'nusrat@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/consultant/workspace')
      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="consultant-screen"]')),
      )
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/admin')
      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="community-screen"]')),
      )

      // Logged-in ADMIN redirected away from /community -> /admin
      await authService.logout()
      await authService.login({
        email: 'admin@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderProbeApp('/community')
      await waitForCondition(() => Boolean(container.querySelector('[data-testid="admin-screen"]')))
    })

    it('keeps production mode separated from localStorage mock sessions and handles 401 restoration safely', async () => {
      vi.resetModules()
      vi.doMock('../../services/apiClient', async () => {
        const actual =
          await vi.importActual<typeof import('../../services/apiClient')>(
            '../../services/apiClient',
          )
        return {
          ...actual,
          IS_MOCK_API_ENABLED: false,
        }
      })

      const apiClientModule = await import('../../services/apiClient')
      const prodAuthModule = await import('../../services/authService')

      const getSpy = vi
        .spyOn(apiClientModule.apiClient, 'get')
        .mockRejectedValueOnce(
          new apiClientModule.ApiClientError({
            status: 401,
            code: 'UNAUTHENTICATED',
            message: 'Session missing',
          }),
        )

      const restoredUnauth = await prodAuthModule.authService.restoreSession()
      expect(restoredUnauth).toBeNull()
      expect(getSpy).toHaveBeenCalledWith('/auth/me', {
        skipAuthFailureHandler: true,
      })
      expect(window.localStorage.getItem('leaflens_access_token')).toBeNull()
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      const postSpy = vi
        .spyOn(apiClientModule.apiClient, 'post')
        .mockResolvedValueOnce({
          data: {
            accessToken: 'server-short-lived-token',
            user: {
              id: 'prod-farmer-1',
              name: 'Prod Farmer',
              phoneNumber: '+8801700000199',
              email: null,
              role: 'FARMER',
              mainCropIds: ['rice'],
              isActive: true,
              createdAt: new Date().toISOString(),
            },
          },
        })

      await prodAuthModule.authService.login({
        phoneNumber: '01700000199',
        password: 'ValidPassword123!',
      })
      expect(postSpy).toHaveBeenCalledWith(
        '/auth/login',
        {
          phoneNumber: '+8801700000199',
          password: 'ValidPassword123!',
        },
        { skipAuthFailureHandler: true },
      )
      // Token stays in memory only — never written to localStorage in production
      expect(apiClientModule.getStoredAccessToken()).toBe('server-short-lived-token')
      expect(window.localStorage.getItem('leaflens_access_token')).toBeNull()
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

      vi.doUnmock('../../services/apiClient')
      vi.resetModules()
    })
  })
})
