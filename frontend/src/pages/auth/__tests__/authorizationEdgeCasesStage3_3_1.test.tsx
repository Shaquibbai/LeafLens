import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { MOCK_SESSION_STORAGE_KEY } from '../../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { AppRoutes } from '../../../routes/AppRouter'
import { isEligibleAuthenticatedUser } from '../../../routes/routeAuthorization'
import { getStoredAccessToken, setStoredAccessToken } from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import type { AuthUser } from '../../../types/auth'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationObserver() {
  const location = useLocation()
  return <span data-testid="stage331-path">{location.pathname}</span>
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
    throw new Error('Timed out waiting for Stage 3.3.1 condition')
  }
}

async function selectRoleTab(
  container: HTMLElement,
  label: 'Farmer' | 'Consultant' | 'Admin',
) {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(label),
  ) as HTMLButtonElement
  expect(btn).toBeTruthy()
  await act(async () => {
    btn.click()
  })
}

function getPath(container: HTMLElement): string {
  return container.querySelector('[data-testid="stage331-path"]')?.textContent ?? ''
}

describe('Stage 3.3.1 — Authorization Edge Case Fixes', () => {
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
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
    setStoredAccessToken(null)
  })

  async function renderRealRoutes(initialEntry = '/login') {
    await act(async () => {
      root!.render(
        <MemoryRouter
          key={`${initialEntry}-${Math.random()}`}
          initialEntries={[initialEntry]}
        >
          <AuthProvider>
            <LocationObserver />
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(
      () =>
        !container.textContent?.includes('Restoring your session...') &&
        !container.textContent?.includes('Checking access...') &&
        !container.textContent?.includes('Loading LeafLens...'),
    )
  }

  async function remountRealRoutes(initialEntry: string) {
    await act(async () => {
      root?.unmount()
      root = createRoot(container)
    })
    await renderRealRoutes(initialEntry)
  }

  it('1. Farmer-selected login with valid consultant credentials shows inline role error without GuestOnlyRoute redirect or active session', async () => {
    await renderRealRoutes('/login')

    // Mock store directly blocks consultant phone login as FARMER
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '+8801700000201',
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
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Invalid phone number or password.')),
    )
    expect(getPath(container)).toBe('/login')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

    // Even if backend authService.login returned a CONSULTANT user for a phone login,
    // AuthContext aborts before setting user so GuestOnlyRoute never redirects.
    const consultantUser = (
      await mockStore.login({
        email: 'nusrat@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
    ).user
    await mockStore.logout()

    vi.spyOn(authService, 'login').mockResolvedValueOnce({
      user: consultantUser,
      accessToken: 'backend-token-consultant',
    })
    const logoutSpy = vi.spyOn(authService, 'logout')

    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '01700000201',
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

    await waitForCondition(() =>
      Boolean(
        container.textContent?.includes(
          'Only farmer accounts can sign in using a phone number here.',
        ),
      ),
    )
    expect(logoutSpy).toHaveBeenCalled()
    expect(getPath(container)).toBe('/login')
    expect(getStoredAccessToken()).toBeNull()
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })
  })

  it('2. Consultant-selected login with valid farmer credentials stays on /login with inline error and zero session', async () => {
    await renderRealRoutes('/login')
    await selectRoleTab(container, 'Consultant')

    // Mock store rejects farmer email on non-farmer login
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'karim@leaflens.demo',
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
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Invalid email or password.')),
    )
    expect(getPath(container)).toBe('/login')

    // Even if backend authService.login returned a FARMER account for email login,
    // AuthContext aborts before GuestOnlyRoute can redirect to /community.
    const farmerUser = (
      await mockStore.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
    ).user
    await mockStore.logout()

    vi.spyOn(authService, 'login').mockResolvedValueOnce({
      user: farmerUser,
      accessToken: 'backend-token-farmer',
    })
    const logoutSpy = vi.spyOn(authService, 'logout')

    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'karim@leaflens.demo',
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

    await waitForCondition(() =>
      Boolean(
        container.textContent?.includes(
          'Only approved consultant accounts can sign in under Consultant.',
        ),
      ),
    )
    expect(logoutSpy).toHaveBeenCalled()
    expect(getPath(container)).toBe('/login')
    expect(getStoredAccessToken()).toBeNull()
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })
  })

  it('3. Admin-selected login on /login and /admin/login with non-admin credentials shows inline error without GuestOnlyRoute race redirect', async () => {
    // A. On /login with Admin tab selected -> submit verified Consultant credentials
    await renderRealRoutes('/login')
    await selectRoleTab(container, 'Admin')

    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'nusrat@leaflens.demo',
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

    await waitForCondition(() =>
      Boolean(
        container.textContent?.includes(
          'Access denied: only administrator accounts can sign in under Admin.',
        ),
      ),
    )
    // Critical regression check: GuestOnlyRoute must NOT redirect to /community
    expect(getPath(container)).toBe('/login')
    expect((container.querySelector('#login-password') as HTMLInputElement).value).toBe('')
    expect(getStoredAccessToken()).toBeNull()
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })

    // B. On /admin/login -> submit verified Consultant credentials
    await remountRealRoutes('/admin/login')
    await act(async () => {
      setReactInputValue(
        container.querySelector('#admin-email') as HTMLInputElement,
        'tanvir@leaflens.demo',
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

    await waitForCondition(() =>
      Boolean(
        container.textContent?.includes(
          'Access denied: only administrator accounts can sign in here.',
        ),
      ),
    )
    expect(getPath(container)).toBe('/admin/login')
    expect((container.querySelector('#admin-password') as HTMLInputElement).value).toBe('')
    expect(getStoredAccessToken()).toBeNull()
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })
  })

  it('4. Correct-role login still succeeds and redirects cleanly on /login and /admin/login', async () => {
    // Farmer login
    await renderRealRoutes('/login')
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
    await waitForCondition(() => getPath(container) === '/community')
    await authService.logout()

    // Approved Consultant login
    await remountRealRoutes('/login')
    await selectRoleTab(container, 'Consultant')
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'nusrat@leaflens.demo',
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
    await waitForCondition(() => getPath(container) === '/community')
    await authService.logout()

    // Admin login on /admin/login
    await remountRealRoutes('/admin/login')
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
    await waitForCondition(() => getPath(container) === '/admin')
  })

  it('5, 6 & 7. Enforces ConsultantApplication approval source of truth across login and consultant routes (approved allowed, pending & rejected blocked)', async () => {
    // 5. Approved consultant accesses consultant workspace routes
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await renderRealRoutes('/consultant/workspace/queue')
    expect(getPath(container)).toBe('/consultant/workspace/queue')
    expect(container.textContent).toContain('Review queue')
    await authService.logout()

    // 6. Pending consultant cannot log in or access consultant routes
    await expect(
      mockStore.login({
        email: 'farhana.applicant@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_PENDING' })

    // Even if an unapproved user record shares a PENDING application email, mockStore.login & restore reject it
    const state = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    const bogusPendingUser: AuthUser = {
      id: 'user-bogus-pending',
      name: 'Farhana Akter',
      email: 'farhana.applicant@leaflens.demo',
      phoneNumber: '+8801700000301',
      role: 'CONSULTANT',
      verifiedAt: '2026-12-03T10:15:00.000Z',
      mainCropIds: ['rice'],
      isActive: true,
      createdAt: '2026-12-03T10:15:00.000Z',
    }
    state.users.push(bogusPendingUser)
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(state))
    window.localStorage.setItem(
      MOCK_SESSION_STORAGE_KEY,
      JSON.stringify({
        userId: 'user-bogus-pending',
        issuedAt: new Date(Date.now() - 1000).toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    )
    await remountRealRoutes('/consultant/workspace')
    expect(getPath(container)).toBe('/login')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

    // 7. Rejected consultant cannot log in or access consultant routes
    await expect(
      mockStore.login({
        email: 'kamrul.rejected@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_REJECTED' })

    window.localStorage.setItem(
      MOCK_SESSION_STORAGE_KEY,
      JSON.stringify({
        userId: 'app-consultant-4',
        issuedAt: new Date(Date.now() - 1000).toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    )
    await remountRealRoutes('/consultant/workspace')
    expect(getPath(container)).toBe('/login')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
  })

  it('8. Phone OTP verification alone does not grant consultant access until admin approval', async () => {
    const otpReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01855-667788',
      purpose: 'CONSULTANT_APPLICATION',
    })
    const otpVerified = await mockStore.verifyPhoneOtp({
      phoneNumber: '01855-667788',
      code: otpReq.simulatedCode!,
      purpose: 'CONSULTANT_APPLICATION',
    })
    expect(otpVerified.verified).toBe(true)

    const receipt = await mockStore.submitConsultantApplication({
      name: 'Dr. Phone Verified Only',
      email: 'phoneonly.consultant@leaflens.demo',
      phoneNumber: '01855-667788',
      password: 'ConsultantPass!2026',
      districtId: 'BD3026',
      mainCropIds: ['rice'],
      designation: 'Agronomist',
      organization: 'BARI',
      specialization: 'Rice',
      yearsExperience: 5,
      contactInfo: '01855-667788',
      verificationToken: otpVerified.verificationToken,
    })
    expect(receipt.status).toBe('PENDING')

    // Submitting a phone-verified consultant application does NOT create a session
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
    expect(getStoredAccessToken()).toBeNull()
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })

    // Login remains blocked while application is PENDING
    await expect(
      mockStore.login({
        email: 'phoneonly.consultant@leaflens.demo',
        password: 'ConsultantPass!2026',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_PENDING' })

    // Direct navigation to consultant workspace redirects to /login
    await renderRealRoutes('/consultant/workspace')
    expect(getPath(container)).toBe('/login')

    // Unverified consultant object (verifiedAt missing) fails eligibility check
    expect(
      isEligibleAuthenticatedUser({
        id: receipt.id,
        name: receipt.applicantName,
        email: receipt.applicantEmail,
        phoneNumber: '+8801855667788',
        role: 'CONSULTANT',
        verifiedAt: null,
        mainCropIds: ['rice'],
        isActive: true,
        createdAt: receipt.submittedAt,
      }),
    ).toBe(false)

    // Only after Admin approval can the consultant log in and enter /consultant/workspace
    await mockStore.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await mockStore.reviewConsultantApplication(receipt.id, { decision: 'APPROVED' })
    await mockStore.logout()

    const approvedSession = await authService.login({
      email: 'phoneonly.consultant@leaflens.demo',
      password: 'ConsultantPass!2026',
    })
    expect(approvedSession.user.role).toBe('CONSULTANT')
    expect(approvedSession.user.verifiedAt).toBeTruthy()
    expect(isEligibleAuthenticatedUser(approvedSession.user)).toBe(true)

    await remountRealRoutes('/consultant/workspace')
    expect(getPath(container)).toBe('/consultant/workspace')
  })
})
