import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../context/AuthContext'
import { AuthContext, type AuthContextValue } from '../../context/authContextValue'
import { MOCK_SESSION_STORAGE_KEY } from '../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../mocks/seedUsers'
import { apiClient, ApiClientError, setStoredAccessToken } from '../../services/apiClient'
import { authService } from '../../services/authService'
import type { AuthUser } from '../../types/auth'
import { AppRoutes } from '../AppRouter'
import {
  canRoleAccessPath,
  isEligibleAuthenticatedUser,
  resolvePostLoginDestination,
  sanitizeInternalRedirectPath,
} from '../routeAuthorization'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationObserver() {
  const location = useLocation()
  return (
    <div data-testid="router-location">
      <span data-testid="router-pathname">{location.pathname}</span>
      <span data-testid="router-search">{location.search}</span>
      <span data-testid="router-from">
        {String((location.state as { from?: string } | null)?.from ?? '')}
      </span>
    </div>
  )
}

function setReactInputValue(input: HTMLInputElement, nextValue: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )
  descriptor?.set?.call(input, nextValue)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

async function flushAsync(ms = 25) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 2500) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await flushAsync(20)
  }
  if (!predicate()) {
    throw new Error('Timed out waiting for Stage 3.3 route condition')
  }
}

function make401Adapter(): AxiosAdapter {
  return async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      {
        data: { error: { code: 'TOKEN_EXPIRED', message: 'Session expired' } },
        status: 401,
        statusText: '401',
        headers: {},
        config,
      },
    )
  }
}

function getText(container: HTMLElement, testId: string): string {
  return container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? ''
}

describe('Stage 3.3 — Route Protection and Authorization Hardening', () => {
  let container: HTMLDivElement
  let root: Root | null = null
  const originalAdapter = apiClient.defaults.adapter

  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
    apiClient.defaults.adapter = originalAdapter
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    apiClient.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
    setStoredAccessToken(null)
  })

  async function renderAppAt(
    initialEntry: string | { pathname: string; search?: string; state?: unknown },
    waitSettled = true,
  ) {
    await act(async () => {
      root!.render(
        <MemoryRouter
          key={`${typeof initialEntry === 'string' ? initialEntry : initialEntry.pathname}-${Math.random()}`}
          initialEntries={[initialEntry]}
        >
          <AuthProvider>
            <LocationObserver />
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    if (waitSettled) {
      await waitForCondition(
        () =>
          !container.textContent?.includes('Restoring your session...') &&
          !container.textContent?.includes('Checking access...') &&
          !container.textContent?.includes('Loading LeafLens...'),
      )
    }
  }

  async function remountAt(
    initialEntry: string | { pathname: string; search?: string; state?: unknown },
  ) {
    await act(async () => {
      root?.unmount()
      root = createRoot(container)
    })
    await renderAppAt(initialEntry)
  }

  it('1. redirects unauthenticated direct access to protected routes and preserves intended destination', async () => {
    await renderAppAt('/community')
    expect(getText(container, 'router-pathname')).toBe('/login')
    expect(getText(container, 'router-from')).toBe('/community')

    await remountAt('/posts/create')
    expect(getText(container, 'router-pathname')).toBe('/login')
    expect(getText(container, 'router-from')).toBe('/posts/create')

    await remountAt('/consultant/workspace/queue')
    expect(getText(container, 'router-pathname')).toBe('/login')
    expect(getText(container, 'router-from')).toBe('/consultant/workspace/queue')

    await remountAt('/map?region=bogura')
    expect(getText(container, 'router-pathname')).toBe('/login')
    expect(getText(container, 'router-from')).toBe('/map?region=bogura')

    await remountAt('/admin/users')
    expect(getText(container, 'router-pathname')).toBe('/admin/login')
    expect(getText(container, 'router-from')).toBe('/admin/users')
  })

  it('2 & 3. prevents farmers from entering consultant-only or admin-only routes', async () => {
    await authService.login({
      phoneNumber: '01700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    for (const restrictedPath of [
      '/consultant/workspace',
      '/consultant/workspace/queue',
      '/consultant/workspace/history',
      '/consultant/workspace/profile',
      '/admin',
      '/admin/users',
      '/admin/verifications',
      '/admin/moderation',
      '/admin/reports',
      '/admin/audit-logs',
    ]) {
      await remountAt(restrictedPath)
      expect(getText(container, 'router-pathname')).toBe('/community')
    }

    // Community and shared read routes remain accessible to farmers
    await remountAt('/posts/create')
    expect(getText(container, 'router-pathname')).toBe('/posts/create')
    await remountAt('/map')
    expect(getText(container, 'router-pathname')).toBe('/map')
  })

  it('4 & 8. enforces consultant boundaries: approved consultants access workspace & community, blocked from admin', async () => {
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    for (const workspacePath of [
      '/consultant/workspace',
      '/consultant/workspace/queue',
      '/consultant/workspace/history',
      '/consultant/workspace/profile',
    ]) {
      await remountAt(workspacePath)
      expect(getText(container, 'router-pathname')).toBe(workspacePath)
    }

    await remountAt('/community')
    expect(getText(container, 'router-pathname')).toBe('/community')

    // Consultants cannot enter admin routes
    for (const adminPath of ['/admin', '/admin/verifications', '/admin/audit-logs']) {
      await remountAt(adminPath)
      expect(getText(container, 'router-pathname')).toBe('/community')
    }
  })

  it('5. blocks admins from farmer/consultant community & consultant workspaces while keeping admin and shared read routes accessible', async () => {
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    for (const nonAdminPath of [
      '/community',
      '/posts/create',
      '/profile',
      '/profile/settings',
      '/saved',
      '/consultant/workspace',
      '/consultant/workspace/queue',
    ]) {
      await remountAt(nonAdminPath)
      expect(getText(container, 'router-pathname')).toBe('/admin')
    }

    // Admin routes and shared read routes (/map, /posts/:id, /users/:id) work in AdminLayout
    await remountAt('/admin/verifications')
    expect(getText(container, 'router-pathname')).toBe('/admin/verifications')
    await remountAt('/map')
    expect(getText(container, 'router-pathname')).toBe('/map')
    expect(
      container.querySelector('nav[aria-label="Administration navigation"]'),
    ).not.toBeNull()
  })

  it('6 & 7. blocks pending and rejected consultants (including unverified consultant records) from consultant workspace and community routes', async () => {
    // Pending & rejected consultant application IDs cannot restore session or enter workspace
    for (const appId of ['app-consultant-1', 'app-consultant-4']) {
      window.localStorage.setItem(
        MOCK_SESSION_STORAGE_KEY,
        JSON.stringify({
          userId: appId,
          issuedAt: new Date(Date.now() - 1000).toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }),
      )
      await remountAt('/consultant/workspace')
      expect(getText(container, 'router-pathname')).toBe('/login')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
    }

    // Even if AuthContext directly holds an unverified CONSULTANT object (phone-verified only, verifiedAt: null),
    // RouteGuards must block workspace/community and GuestOnlyRoute must NOT loop.
    const unverifiedConsultant: AuthUser = {
      id: 'unverified-consultant-1',
      name: 'Pending Applicant',
      email: 'farhana.applicant@leaflens.demo',
      phoneNumber: '+8801700000301',
      role: 'CONSULTANT',
      verifiedAt: null,
      mainCropIds: ['rice'],
      isActive: true,
      createdAt: new Date().toISOString(),
    }
    expect(isEligibleAuthenticatedUser(unverifiedConsultant)).toBe(false)

    const authValue: AuthContextValue = {
      user: unverifiedConsultant,
      isLoading: false,
      isInitializing: false,
      isAuthenticated: true,
      isFarmer: false,
      isConsultant: true,
      isAdmin: false,
      login: async () => unverifiedConsultant,
      registerFarmer: async () => unverifiedConsultant,
      submitConsultantApplication: async () => {
        throw new Error('unused')
      },
      logout: async () => undefined,
      refreshUser: async () => undefined,
      setUser: () => undefined,
    }

    await act(async () => {
      root?.unmount()
      root = createRoot(container)
      root.render(
        <MemoryRouter initialEntries={['/consultant/workspace']}>
          <AuthContext.Provider value={authValue}>
            <LocationObserver />
            <AppRoutes />
          </AuthContext.Provider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getText(container, 'router-pathname') === '/login')
    // Must render LoginPage cleanly at /login instead of looping back to /community
    expect(container.textContent).toContain('Welcome back, neighbour')
  })

  it('9. blocks suspended and deleted accounts from protected routes and clears invalid sessions', async () => {
    // Suspended account session
    await authService.login({
      phoneNumber: '01700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const state = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    state.users = state.users.map((u: { id: string; isActive: boolean }) =>
      u.id === 'user-farmer-karim' ? { ...u, isActive: false } : u,
    )
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(state))
    setStoredAccessToken(null)

    await remountAt('/community')
    expect(getText(container, 'router-pathname')).toBe('/login')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

    // Deleted account session trying to access /admin
    mockStore.resetDemoData()
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const stateForDelete = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    stateForDelete.users = stateForDelete.users.filter(
      (u: { id: string }) => u.id !== 'user-admin-staff',
    )
    window.localStorage.setItem(
      MOCK_STATE_STORAGE_KEY,
      JSON.stringify(stateForDelete),
    )
    setStoredAccessToken(null)

    await remountAt('/admin/users')
    expect(getText(container, 'router-pathname')).toBe('/admin/login')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
  })

  it('10. renders loading indicator while authentication initializes without prematurely rendering protected content or redirecting', async () => {
    let resolveRestore!: (user: AuthUser | null) => void
    const pendingRestore = new Promise<AuthUser | null>((resolve) => {
      resolveRestore = resolve
    })
    vi.spyOn(authService, 'restoreSession').mockReturnValueOnce(pendingRestore)

    await renderAppAt('/consultant/workspace', false)

    expect(container.textContent).toContain('Checking access...')
    expect(getText(container, 'router-pathname')).toBe('/consultant/workspace')
    expect(container.textContent).not.toContain('Review queue')

    const consultant = (
      await mockStore.login({
        email: 'nusrat@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
    ).user

    await act(async () => {
      resolveRestore(consultant)
    })
    await waitForCondition(() => container.textContent?.includes('Review queue') ?? false)
    expect(getText(container, 'router-pathname')).toBe('/consultant/workspace')
  })

  it('11 & 12. honors safe role-permitted post-login redirects and rejects unsafe or unauthorized redirect targets', async () => {
    // Unit-level verification of redirect sanitization and role checks
    expect(sanitizeInternalRedirectPath('https://evil.com/phish')).toBeNull()
    expect(sanitizeInternalRedirectPath('//evil.com/phish')).toBeNull()
    expect(sanitizeInternalRedirectPath('///evil.com')).toBeNull()
    expect(sanitizeInternalRedirectPath('/\\evil.com')).toBeNull()
    expect(sanitizeInternalRedirectPath('javascript:alert(1)')).toBeNull()
    expect(sanitizeInternalRedirectPath('/login')).toBeNull()
    expect(sanitizeInternalRedirectPath('/admin/login')).toBeNull()
    expect(sanitizeInternalRedirectPath('/posts/LL-2476?view=full')).toBe(
      '/posts/LL-2476?view=full',
    )

    const farmerSession = await mockStore.login({
      phoneNumber: '01700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(
      resolvePostLoginDestination(farmerSession.user, 'https://evil.com'),
    ).toBe('/community')
    expect(
      resolvePostLoginDestination(farmerSession.user, '/consultant/workspace'),
    ).toBe('/community')
    expect(
      resolvePostLoginDestination(farmerSession.user, '/admin/users'),
    ).toBe('/community')
    expect(
      resolvePostLoginDestination(farmerSession.user, '/posts/LL-2476?view=full'),
    ).toBe('/posts/LL-2476?view=full')
    expect(canRoleAccessPath('FARMER', '/posts/create')).toBe(true)
    expect(canRoleAccessPath('ADMIN', '/posts/create')).toBe(false)
    await mockStore.logout()

    // UI flow 1: Unauthenticated user visits /posts/LL-2476?view=full -> /login -> logs in -> returns cleanly
    await renderAppAt('/posts/LL-2476?view=full')
    expect(getText(container, 'router-pathname')).toBe('/login')
    expect(getText(container, 'router-from')).toBe('/posts/LL-2476?view=full')

    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '01700000101',
      )
      setReactInputValue(
        container.querySelector('#login-password') as HTMLInputElement,
        DEMO_LOGIN_HINT_PASSWORD,
      )
    })
    await act(async () => {
      (container.querySelector('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await waitForCondition(
      () => getText(container, 'router-pathname') === '/posts/LL-2476',
    )
    expect(getText(container, 'router-search')).toBe('?view=full')
    await authService.logout()

    // UI flow 2: Unsafe external URL in login state.from is rejected -> lands safely at /community
    await remountAt({ pathname: '/login', state: { from: 'https://evil.com/steal' } })
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '01700000101',
      )
      setReactInputValue(
        container.querySelector('#login-password') as HTMLInputElement,
        DEMO_LOGIN_HINT_PASSWORD,
      )
    })
    await act(async () => {
      (container.querySelector('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await waitForCondition(
      () => getText(container, 'router-pathname') === '/community',
    )
    await authService.logout()

    // UI flow 3: Admin visiting /admin/audit-logs?action=APPROVE -> /admin/login -> returns to /admin/audit-logs?action=APPROVE
    await remountAt('/admin/audit-logs?action=APPROVE')
    expect(getText(container, 'router-pathname')).toBe('/admin/login')
    expect(getText(container, 'router-from')).toBe('/admin/audit-logs?action=APPROVE')
    await act(async () => {
      setReactInputValue(
        container.querySelector('#admin-email') as HTMLInputElement,
        'admin@leaflens.demo',
      )
      setReactInputValue(
        container.querySelector('#admin-password') as HTMLInputElement,
        DEMO_LOGIN_HINT_PASSWORD,
      )
    })
    await act(async () => {
      (container.querySelector('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await waitForCondition(
      () => getText(container, 'router-pathname') === '/admin/audit-logs',
    )
    expect(getText(container, 'router-search')).toBe('?action=APPROVE')
  })

  it('13 & 14. handles root redirect per role, unknown routes (NotFound), guest-route redirection, and transient restore errors without authenticating', async () => {
    // Root `/` unauthenticated -> /login
    await renderAppAt('/')
    expect(getText(container, 'router-pathname')).toBe('/login')

    // Root `/` transient restoration error -> still unauthenticated -> /login
    vi.spyOn(authService, 'restoreSession').mockRejectedValueOnce(
      new ApiClientError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Network error',
      }),
    )
    await remountAt('/')
    expect(getText(container, 'router-pathname')).toBe('/login')

    // Root `/` FARMER -> /community, and authenticated `/login` / `/register` -> /community
    await authService.login({
      phoneNumber: '01700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await remountAt('/')
    expect(getText(container, 'router-pathname')).toBe('/community')
    await remountAt('/login')
    expect(getText(container, 'router-pathname')).toBe('/community')
    await remountAt('/register')
    expect(getText(container, 'router-pathname')).toBe('/community')

    // Unknown route renders NotFoundPage with role home link
    await remountAt('/definitely-unknown-route')
    expect(container.textContent).toContain('Page not found')
    expect(
      container.querySelector('a[href="/community"]')?.textContent,
    ).toContain('Return home')
    await authService.logout()

    // Root `/` CONSULTANT -> /community
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await remountAt('/')
    expect(getText(container, 'router-pathname')).toBe('/community')
    await authService.logout()

    // Root `/` ADMIN -> /admin, and authenticated `/login` / `/register` -> /admin
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await remountAt('/')
    expect(getText(container, 'router-pathname')).toBe('/admin')
    await remountAt('/login')
    expect(getText(container, 'router-pathname')).toBe('/admin')
    await remountAt('/register')
    expect(getText(container, 'router-pathname')).toBe('/admin')

    await remountAt('/another-missing-route')
    expect(container.textContent).toContain('Page not found')
    expect(container.querySelector('a[href="/admin"]')?.textContent).toContain(
      'Return home',
    )
  })

  it('15. redirects away from protected routes immediately when a global 401 auth failure occurs', async () => {
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderAppAt('/consultant/workspace/queue')
    expect(getText(container, 'router-pathname')).toBe('/consultant/workspace/queue')

    apiClient.defaults.adapter = make401Adapter()
    await act(async () => {
      await expect(apiClient.get('/consultant/queue')).rejects.toMatchObject({
        response: { status: 401 },
      })
    })

    await waitForCondition(() => getText(container, 'router-pathname') === '/login')
    expect(container.textContent).not.toContain('Consultant workspace')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
  })
})
