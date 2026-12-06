import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../hooks/useAuth'
import { mockStore } from '../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../mocks/seedUsers'
import { RoleRoute } from '../../routes/RouteGuards'
import {
  apiClient,
  getStoredAccessToken,
  setStoredAccessToken,
} from '../../services/apiClient'
import {
  getAuthFailureListenerCount,
  subscribeToAuthFailure,
} from '../../services/authEvents'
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
    throw new Error('Timed out waiting for Stage 3.2.1 async condition')
  }
}

function makeHttpAdapter(
  resolver: (config: InternalAxiosRequestConfig) => {
    status: number
    data?: unknown
    networkError?: boolean
  },
): AxiosAdapter {
  return async (config) => {
    const res = resolver(config)
    if (res.networkError) {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config)
    }
    const response = {
      data: res.data ?? {},
      status: res.status,
      statusText: String(res.status),
      headers: {},
      config,
    }
    if (res.status >= 400) {
      throw new AxiosError(
        `Request failed with status code ${res.status}`,
        res.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
        config,
        undefined,
        response,
      )
    }
    return response
  }
}

interface ProbeHandles {
  login: (payload: LoginPayload) => Promise<unknown>
  refreshUser: () => Promise<void>
}

function ProbeConsumer({
  onHandles,
  onUserChange,
}: {
  onHandles?: (handles: ProbeHandles) => void
  onUserChange?: (userId: string | null) => void
}) {
  const { user, isLoading, isAuthenticated, sessionError, login, refreshUser } =
    useAuth()

  useEffect(() => {
    onHandles?.({ login, refreshUser })
  }, [login, refreshUser, onHandles])

  useEffect(() => {
    onUserChange?.(user?.id ?? null)
  }, [user?.id, onUserChange])

  return (
    <div>
      <span data-testid="stage321-loading">{String(isLoading)}</span>
      <span data-testid="stage321-auth">{String(isAuthenticated)}</span>
      <span data-testid="stage321-user">{user?.id ?? 'null'}</span>
      <span data-testid="stage321-error">{sessionError ?? ''}</span>
    </div>
  )
}

function getTestText(container: HTMLElement, id: string): string {
  return container.querySelector(`[data-testid="${id}"]`)?.textContent ?? ''
}

describe('Stage 3.2.1 — Global Authentication Failure Handling', () => {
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
    vi.doUnmock('../../services/apiClient')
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

  it('1. clears AuthContext, clears access token, and redirects via RouteGuards when an authenticated API request returns 401', async () => {
    await mockStore.login({
      phoneNumber: '01700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/community']}>
          <AuthProvider>
            <ProbeConsumer />
            <Routes>
              <Route
                path="/login"
                element={<div data-testid="redirected-login">LOGIN_PAGE</div>}
              />
              <Route element={<RoleRoute allowedRoles={['FARMER', 'CONSULTANT']} />}>
                <Route
                  path="/community"
                  element={<div data-testid="protected-community">COMMUNITY_PAGE</div>}
                />
              </Route>
            </Routes>
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getTestText(container, 'stage321-loading') === 'false')
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="protected-community"]')),
    )
    expect(getTestText(container, 'stage321-auth')).toBe('true')
    expect(getStoredAccessToken()).not.toBeNull()

    apiClient.defaults.adapter = makeHttpAdapter(() => ({
      status: 401,
      data: { error: { code: 'TOKEN_EXPIRED', message: 'JWT expired' } },
    }))

    await act(async () => {
      await expect(apiClient.get('/posts')).rejects.toMatchObject({
        response: { status: 401 },
      })
    })

    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="redirected-login"]')),
    )
    expect(getTestText(container, 'stage321-auth')).toBe('false')
    expect(getTestText(container, 'stage321-user')).toBe('null')
    expect(getStoredAccessToken()).toBeNull()
  })

  it('2. does NOT emit global logout event when public auth endpoints return 401', async () => {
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
    const eventsModule = await import('../../services/authEvents')

    const failureSpy = vi.fn()
    const unsubscribe = eventsModule.subscribeToAuthFailure(failureSpy)

    apiClientModule.apiClient.defaults.adapter = makeHttpAdapter(() => ({
      status: 401,
      data: {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid phone number or password.',
        },
      },
    }))

    await expect(
      prodAuthModule.authService.login({
        phoneNumber: '01700000101',
        password: 'WrongPassword!',
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid phone number or password.',
    })

    await expect(
      prodAuthModule.authService.verifyPhoneOtp({
        phoneNumber: '01700000101',
        code: '000000',
        purpose: 'FARMER_REGISTRATION',
      }),
    ).rejects.toMatchObject({ status: 401 })

    await expect(
      prodAuthModule.authService.resetPassword({
        token: 'bad-token',
        newPassword: 'NewPassword123!',
      }),
    ).rejects.toMatchObject({ status: 401 })

    expect(failureSpy).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('3. preserves authenticated session and existing error handling on 403, 400, 404, and 500 responses', async () => {
    const failureSpy = vi.fn()
    const unsubscribe = subscribeToAuthFailure(failureSpy)

    await mockStore.login({
      phoneNumber: '01700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/community']}>
          <AuthProvider>
            <ProbeConsumer />
            <Routes>
              <Route
                path="/login"
                element={<div data-testid="redirected-login">LOGIN_PAGE</div>}
              />
              <Route element={<RoleRoute allowedRoles={['FARMER', 'CONSULTANT']} />}>
                <Route
                  path="/community"
                  element={<div data-testid="protected-community">COMMUNITY_PAGE</div>}
                />
              </Route>
            </Routes>
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getTestText(container, 'stage321-loading') === 'false')
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="protected-community"]')),
    )
    const activeToken = getStoredAccessToken()
    expect(activeToken).not.toBeNull()

    try {
      for (const status of [403, 400, 404, 500]) {
        apiClient.defaults.adapter = makeHttpAdapter(() => ({
          status,
          data: { error: { code: `ERR_${status}`, message: `Status ${status}` } },
        }))

        await expect(apiClient.get('/admin/overview')).rejects.toMatchObject({
          response: { status },
        })
      }

      expect(failureSpy).not.toHaveBeenCalled()
      expect(getTestText(container, 'stage321-auth')).toBe('true')
      expect(getTestText(container, 'stage321-user')).toBe('user-farmer-karim')
      expect(getStoredAccessToken()).toBe(activeToken)
      expect(container.querySelector('[data-testid="protected-community"]')).not.toBeNull()
      expect(container.querySelector('[data-testid="redirected-login"]')).toBeNull()
    } finally {
      unsubscribe()
    }
  })

  it('4. prevents repeated concurrent 401 responses from triggering duplicate AuthContext transitions', async () => {
    let handles: ProbeHandles | null = null
    const observedUserTransitions: Array<string | null> = []

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/']}>
          <AuthProvider>
            <ProbeConsumer
              onHandles={(h) => {
                handles = h
              }}
              onUserChange={(userId) => {
                observedUserTransitions.push(userId)
              }}
            />
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getTestText(container, 'stage321-loading') === 'false')

    await act(async () => {
      await handles!.login({
        phoneNumber: '01700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
    })

    const countBeforeBurst = observedUserTransitions.length
    expect(observedUserTransitions[countBeforeBurst - 1]).toBe('user-farmer-karim')

    apiClient.defaults.adapter = makeHttpAdapter(() => ({
      status: 401,
      data: { error: { code: 'UNAUTHENTICATED', message: 'Expired' } },
    }))

    await act(async () => {
      await Promise.allSettled([
        apiClient.get('/posts'),
        apiClient.get('/saved-posts'),
        apiClient.get('/users/me'),
      ])
    })

    // Exactly one transition back to null despite three concurrent 401 responses
    const postBurstTransitions = observedUserTransitions.slice(countBeforeBurst)
    expect(postBurstTransitions).toEqual([null])
    expect(getTestText(container, 'stage321-auth')).toBe('false')
  })

  it('5. cleans up auth failure event listeners when AuthProvider unmounts', async () => {
    expect(getAuthFailureListenerCount()).toBe(0)

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/']}>
          <AuthProvider>
            <ProbeConsumer />
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getTestText(container, 'stage321-loading') === 'false')
    expect(getAuthFailureListenerCount()).toBe(1)

    await act(async () => {
      root!.unmount()
      root = null
    })
    expect(getAuthFailureListenerCount()).toBe(0)

    apiClient.defaults.adapter = makeHttpAdapter(() => ({
      status: 401,
      data: { error: { code: 'UNAUTHENTICATED', message: 'Expired' } },
    }))
    await expect(apiClient.get('/posts')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(getAuthFailureListenerCount()).toBe(0)
  })

  it('6. distinguishes transient network/server errors from definitive 401/403 session invalidation in production restoreSession', async () => {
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
    const prodAuthServiceModule = await import('../../services/authService')
    const { AuthProvider: ProdAuthProvider } = await import('../AuthContext')
    const { useAuth: useProdAuth } = await import('../../hooks/useAuth')

    const activeUser = {
      id: 'prod-farmer-1',
      name: 'Prod Farmer',
      phoneNumber: '+8801700000199',
      email: null,
      role: 'FARMER' as const,
      mainCropIds: ['rice'],
      isActive: true,
      createdAt: new Date().toISOString(),
    }

    // Mode A: Cold start encounters transient network error — does NOT wipe pre-existing token & finishes loading
    apiClientModule.setStoredAccessToken('existing-tab-token')
    apiClientModule.apiClient.defaults.adapter = makeHttpAdapter(() => ({
      status: 0,
      networkError: true,
    }))

    await expect(prodAuthServiceModule.authService.restoreSession()).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    })
    expect(apiClientModule.getStoredAccessToken()).toBe('existing-tab-token')

    // Mode B: Logged-in session calling refreshUser() during transient 503 preserves user & masks raw error
    let mode: 'healthy' | '503' | '401' = 'healthy'
    apiClientModule.apiClient.defaults.adapter = makeHttpAdapter(() => {
      if (mode === 'healthy') {
        return { status: 200, data: { user: activeUser } }
      }
      if (mode === '503') {
        return {
          status: 503,
          data: {
            error: {
              code: 'DB_ERROR',
              message: 'postgres primary node 10.0.0.5 connection timeout',
            },
          },
        }
      }
      return {
        status: 401,
        data: { error: { code: 'SESSION_EXPIRED', message: 'Expired' } },
      }
    })

    let prodRefresh!: () => Promise<void>
    function ProdProbe() {
      const ctx = useProdAuth()
      useEffect(() => {
        prodRefresh = ctx.refreshUser
      }, [ctx.refreshUser])
      return (
        <div>
          <span data-testid="prod-loading">{String(ctx.isLoading)}</span>
          <span data-testid="prod-auth">{String(ctx.isAuthenticated)}</span>
          <span data-testid="prod-user">{ctx.user?.id ?? 'null'}</span>
          <span data-testid="prod-error">{ctx.sessionError ?? ''}</span>
        </div>
      )
    }

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/']}>
          <ProdAuthProvider>
            <ProdProbe />
          </ProdAuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => getTestText(container, 'prod-loading') === 'false')
    expect(getTestText(container, 'prod-auth')).toBe('true')
    expect(getTestText(container, 'prod-user')).toBe('prod-farmer-1')

    // Transient 503 during refreshUser preserves active user & token, exposes safe message only
    mode = '503'
    await act(async () => {
      await prodRefresh()
    })
    expect(getTestText(container, 'prod-auth')).toBe('true')
    expect(getTestText(container, 'prod-user')).toBe('prod-farmer-1')
    expect(apiClientModule.getStoredAccessToken()).toBe('existing-tab-token')
    expect(getTestText(container, 'prod-error')).toBe(
      'Unable to verify your session right now. Please try again.',
    )
    expect(getTestText(container, 'prod-error')).not.toContain('postgres')

    // Definitive 401 clears token, clears user, and settles unauthenticated
    mode = '401'
    await act(async () => {
      await prodRefresh()
    })
    expect(getTestText(container, 'prod-auth')).toBe('false')
    expect(getTestText(container, 'prod-user')).toBe('null')
    expect(apiClientModule.getStoredAccessToken()).toBeNull()
    expect(getTestText(container, 'prod-error')).toBe('')
  })
})
