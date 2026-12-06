import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { MOCK_SESSION_STORAGE_KEY } from '../../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { AppRoutes } from '../../../routes/AppRouter'
import {
  ApiClientError,
  getStoredAccessToken,
  setStoredAccessToken,
} from '../../../services/apiClient'
import { subscribeToAuthFailure } from '../../../services/authEvents'
import { authService } from '../../../services/authService'
import { userService } from '../../../services/userService'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationObserver() {
  const location = useLocation()
  return <span data-testid="s35b-path">{location.pathname}</span>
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

async function waitForCondition(predicate: () => boolean, timeoutMs = 3000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await flushAsync(20)
  }
  if (!predicate()) {
    throw new Error('Timed out waiting for Stage 3.5B condition')
  }
}

function readStoredMockState(): {
  users: Array<{ id: string; email: string | null; phoneNumber: string | null }>
  credentialDigestsByPhone: Record<string, string>
  credentialDigestsByEmail: Record<string, string>
  sessionVersionByUser: Record<string, number>
  emailPasswordResetTokens: Array<{
    userId: string
    email: string
    consumedAt: string | null
    invalidatedAt: string | null
  }>
  emailVerificationTokens: Array<{
    userId: string
    newEmail: string
    consumedAt: string | null
    invalidatedAt: string | null
  }>
  phoneOtpChallenges: Array<{
    purpose: string
    phoneNumber: string
    userId: string | null
    consumedAt: string | null
    invalidatedAt: string | null
  }>
  phoneVerificationTokens: Array<{
    purpose: string
    phoneNumber: string
    userId: string | null
    consumedAt: string | null
    invalidatedAt: string | null
  }>
} {
  const raw = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY)
  if (!raw) throw new Error('Expected persisted mock state in localStorage')
  return JSON.parse(raw)
}

function readStoredMockSession(): {
  userId: string
  sessionVersion?: number
  issuedAt: string
  expiresAt: string
} {
  const raw = window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)
  if (!raw) throw new Error('Expected persisted mock session in localStorage')
  return JSON.parse(raw)
}

function clickButtonByText(
  container: ParentNode,
  label: string,
): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll('button')).find((el) =>
    el.textContent?.includes(label),
  )
  if (!button) {
    throw new Error(`Expected button containing text "${label}"`)
  }
  return button
}

describe('Stage 3.5B — Verified Contact Changes', () => {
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
    vi.useRealTimers()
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

  async function renderSettingsRoute(initialEntry = '/profile/settings') {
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

    await waitForCondition(() =>
      Boolean(container.querySelector('#settings-name')),
    )
  }

  it('completes farmer phone change via UI, migrates credentials cleanly, and updates AuthContext', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderSettingsRoute('/profile/settings')

    expect(
      (container.querySelector('#settings-phone') as HTMLInputElement).value,
    ).toBe('+8801700000101')

    await act(async () => {
      clickButtonByText(container, 'Change phone').click()
    })

    const panel = container.querySelector(
      '[data-testid="phone-change-panel"]',
    ) as HTMLElement
    expect(panel).toBeTruthy()
    expect(
      panel.querySelector('[data-testid="phone-change-status"]')?.textContent,
    ).toContain('Not verified')

    const newPhoneInput = panel.querySelector(
      '#new-phone-input',
    ) as HTMLInputElement
    await act(async () => {
      setReactInputValue(newPhoneInput, '01711-000901')
    })

    await act(async () => {
      clickButtonByText(panel, 'Send OTP').click()
    })

    await waitForCondition(() =>
      Boolean(
        panel.querySelector('[data-testid="phone-change-simulated-otp"] code')
          ?.textContent,
      ),
    )

    const simOtp =
      panel.querySelector('[data-testid="phone-change-simulated-otp"] code')
        ?.textContent ?? ''
    expect(simOtp).toMatch(/^\d{6}$/)

    const otpInput = panel.querySelector('#phone-change-otp') as HTMLInputElement
    await act(async () => {
      setReactInputValue(otpInput, simOtp)
    })

    await act(async () => {
      clickButtonByText(panel, 'Verify OTP').click()
    })

    await waitForCondition(() =>
      Boolean(
        panel
          .querySelector('[data-testid="phone-change-status"]')
          ?.textContent?.includes('Verified'),
      ),
    )

    const tokenBeforeConfirm = getStoredAccessToken()

    await act(async () => {
      clickButtonByText(panel, 'Confirm phone change').click()
    })

    await waitForCondition(() => !container.querySelector('#phone-change-panel'))

    expect(
      (container.querySelector('#settings-phone') as HTMLInputElement).value,
    ).toBe('+8801711000901')
    expect(container.textContent).toContain(
      'Your phone number has been verified and updated.',
    )

    const tokenAfterConfirm = getStoredAccessToken()
    expect(tokenAfterConfirm).toBeTruthy()
    expect(tokenAfterConfirm).not.toBe(tokenBeforeConfirm)

    const state = readStoredMockState()
    const karim = state.users.find((u) => u.id === 'user-farmer-karim')
    expect(karim?.phoneNumber).toBe('+8801711000901')
    expect(state.credentialDigestsByPhone['+8801700000101']).toBeUndefined()
    expect(state.credentialDigestsByPhone['+8801711000901']).toBeTruthy()
    expect(state.sessionVersionByUser['user-farmer-karim']).toBe(2)

    await authService.logout()
    await expect(
      authService.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toThrow(/Invalid/i)

    const relogin = await authService.login({
      phoneNumber: '+8801711000901',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(relogin.user.id).toBe('user-farmer-karim')
    expect(relogin.user.phoneNumber).toBe('+8801711000901')
  })

  it('preserves a farmer custom password digest across phone change', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await userService.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'CustomFarmerPassword!99',
    })

    const req = await userService.requestPhoneChangeVerification('01811000902')
    const verified = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01811000902',
      code: req.simulatedCode ?? '',
    })
    const result = await userService.confirmPhoneChange({
      newPhoneNumber: '01811000902',
      verificationToken: verified.verificationToken,
    })
    expect(result.user.phoneNumber).toBe('+8801811000902')

    await authService.logout()
    await expect(
      authService.login({
        phoneNumber: '+8801811000902',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toThrow(/Invalid/i)

    const loginWithCustom = await authService.login({
      phoneNumber: '+8801811000902',
      password: 'CustomFarmerPassword!99',
    })
    expect(loginWithCustom.user.phoneNumber).toBe('+8801811000902')
  })

  it('completes consultant phone change in UI while preserving email login and immutable credentials', async () => {
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderSettingsRoute('/profile/settings')

    await act(async () => {
      clickButtonByText(container, 'Change phone').click()
    })

    const panel = container.querySelector(
      '[data-testid="phone-change-panel"]',
    ) as HTMLElement
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#new-phone-input') as HTMLInputElement,
        '+8801911000903',
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Send OTP').click()
    })
    await waitForCondition(() =>
      Boolean(
        panel.querySelector('[data-testid="phone-change-simulated-otp"] code')
          ?.textContent,
      ),
    )

    const code =
      panel.querySelector('[data-testid="phone-change-simulated-otp"] code')
        ?.textContent ?? ''
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#phone-change-otp') as HTMLInputElement,
        code,
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Verify OTP').click()
    })
    await waitForCondition(() =>
      Boolean(
        panel
          .querySelector('[data-testid="phone-change-status"]')
          ?.textContent?.includes('Verified'),
      ),
    )
    await act(async () => {
      clickButtonByText(panel, 'Confirm phone change').click()
    })
    await waitForCondition(() => !container.querySelector('#phone-change-panel'))

    expect(
      (container.querySelector('#settings-phone') as HTMLInputElement).value,
    ).toBe('+8801911000903')
    expect(container.textContent).toContain('Senior Plant Pathologist')
    expect(container.textContent).toContain(
      'Rajshahi Regional Agricultural Research Station',
    )

    await authService.logout()
    const relogin = await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(relogin.user.phoneNumber).toBe('+8801911000903')
  })

  it('lets a farmer without an email add and later change optional email without enabling email login', async () => {
    await authService.login({
      phoneNumber: '+8801700000105',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderSettingsRoute('/profile/settings')

    expect(
      (container.querySelector('#settings-email') as HTMLInputElement).value,
    ).toBe('')
    expect(container.textContent).toContain(
      'email is optional and is not used for login',
    )

    await act(async () => {
      clickButtonByText(container, 'Add email').click()
    })

    const panel = container.querySelector(
      '[data-testid="email-change-panel"]',
    ) as HTMLElement
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#new-email-input') as HTMLInputElement,
        'jahid.new@example.com',
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Request verification').click()
    })
    await waitForCondition(() =>
      Boolean(
        panel.querySelector('[data-testid="email-change-simulated-token"] code')
          ?.textContent,
      ),
    )

    const token1 =
      panel.querySelector('[data-testid="email-change-simulated-token"] code')
        ?.textContent ?? ''
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#email-change-token') as HTMLInputElement,
        token1,
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Verify & save email').click()
    })
    await waitForCondition(() => !container.querySelector('#email-change-panel'))

    expect(
      (container.querySelector('#settings-email') as HTMLInputElement).value,
    ).toBe('jahid.new@example.com')

    const stateAfterAdd = readStoredMockState()
    expect(
      stateAfterAdd.credentialDigestsByEmail['jahid.new@example.com'],
    ).toBeUndefined()

    // Farmer can now change the added email again
    await act(async () => {
      clickButtonByText(container, 'Change email').click()
    })
    const panel2 = container.querySelector(
      '[data-testid="email-change-panel"]',
    ) as HTMLElement
    await act(async () => {
      setReactInputValue(
        panel2.querySelector('#new-email-input') as HTMLInputElement,
        'jahid.updated@example.com',
      )
    })
    await act(async () => {
      clickButtonByText(panel2, 'Request verification').click()
    })
    await waitForCondition(() =>
      Boolean(
        panel2.querySelector('[data-testid="email-change-simulated-token"] code')
          ?.textContent,
      ),
    )
    const token2 =
      panel2.querySelector('[data-testid="email-change-simulated-token"] code')
        ?.textContent ?? ''
    await act(async () => {
      setReactInputValue(
        panel2.querySelector('#email-change-token') as HTMLInputElement,
        token2,
      )
    })
    await act(async () => {
      clickButtonByText(panel2, 'Verify & save email').click()
    })
    await waitForCondition(() => !container.querySelector('#email-change-panel'))

    expect(
      (container.querySelector('#settings-email') as HTMLInputElement).value,
    ).toBe('jahid.updated@example.com')

    await authService.logout()
    await expect(
      authService.login({
        email: 'jahid.updated@example.com',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toThrow(/Invalid/i)

    const phoneLogin = await authService.login({
      phoneNumber: '+8801700000105',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(phoneLogin.user.email).toBe('jahid.updated@example.com')
  })

  it('migrates consultant and admin login emails, preserves custom passwords, and invalidates prior reset tokens', async () => {
    // Prepare a farmer reset challenge first so we also test phone reset invalidation on phone change
    const farmerResetOtp = await authService.requestPhoneVerification({
      phoneNumber: '+8801700000101',
      purpose: 'FARMER_PASSWORD_RESET',
    })
    const farmerResetVerified = await authService.verifyPhoneOtp({
      phoneNumber: '+8801700000101',
      code: farmerResetOtp.simulatedCode ?? '',
      purpose: 'FARMER_PASSWORD_RESET',
    })

    // Seeded consultant prepares a password-reset token for current email before changing email
    const resetReq = await authService.forgotPassword({
      email: 'tanvir@leaflens.demo',
    })

    await authService.login({
      email: 'tanvir@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderSettingsRoute('/profile/settings')

    await act(async () => {
      clickButtonByText(container, 'Change email').click()
    })
    const panel = container.querySelector(
      '[data-testid="email-change-panel"]',
    ) as HTMLElement
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#new-email-input') as HTMLInputElement,
        'Tanvir.New@Example.COM',
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Request verification').click()
    })
    await waitForCondition(() =>
      Boolean(
        panel.querySelector('[data-testid="email-change-simulated-token"] code')
          ?.textContent,
      ),
    )

    const simToken =
      panel.querySelector('[data-testid="email-change-simulated-token"] code')
        ?.textContent ?? ''
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#email-change-token') as HTMLInputElement,
        simToken,
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Verify & save email').click()
    })
    await waitForCondition(() => !container.querySelector('#email-change-panel'))

    expect(
      (container.querySelector('#settings-email') as HTMLInputElement).value,
    ).toBe('tanvir.new@example.com')

    const state = readStoredMockState()
    expect(state.credentialDigestsByEmail['tanvir@leaflens.demo']).toBeUndefined()
    expect(state.credentialDigestsByEmail['tanvir.new@example.com']).toBeTruthy()
    expect(state.sessionVersionByUser['user-consultant-tanvir']).toBe(2)

    await authService.logout()
    // Old password reset token issued for tanvir@leaflens.demo must no longer work
    await expect(
      authService.resetPassword({
        token: resetReq.simulatedResetToken ?? '',
        newPassword: 'ResetAttemptPassword!1',
      }),
    ).rejects.toThrow(/superseded/i)

    await expect(
      authService.login({
        email: 'tanvir@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toThrow(/Invalid/i)

    const relogin = await authService.login({
      email: 'tanvir.new@example.com',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(relogin.user.id).toBe('user-consultant-tanvir')

    // Admin with custom password changes email via userService and keeps custom password
    await authService.logout()
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await userService.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'AdminCustomPassword!77',
    })

    const adminEmailReq = await userService.requestEmailChange({
      newEmail: 'admin.new@leaflens.demo',
    })
    expect(adminEmailReq.simulatedVerificationToken).toBeTruthy()
    const adminConfirm = await userService.confirmEmailChange({
      token: adminEmailReq.simulatedVerificationToken ?? '',
    })
    expect(adminConfirm.user.email).toBe('admin.new@leaflens.demo')

    await authService.logout()
    await expect(
      authService.login({
        email: 'admin.new@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toThrow(/Invalid/i)

    const adminRelogin = await authService.login({
      email: 'admin.new@leaflens.demo',
      password: 'AdminCustomPassword!77',
    })
    expect(adminRelogin.user.id).toBe('user-admin-staff')

    // Also verify farmer phone change invalidates prior FARMER_PASSWORD_RESET token on old phone
    await authService.logout()
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const farmerPhoneReq =
      await userService.requestPhoneChangeVerification('01711000904')
    const farmerPhoneVerified = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000904',
      code: farmerPhoneReq.simulatedCode ?? '',
    })
    await userService.confirmPhoneChange({
      newPhoneNumber: '01711000904',
      verificationToken: farmerPhoneVerified.verificationToken,
    })

    await authService.logout()
    await expect(
      authService.resetFarmerPassword({
        phoneNumber: '+8801700000101',
        verificationToken: farmerResetVerified.verificationToken,
        newPassword: 'OldResetPassword!12',
      }),
    ).rejects.toThrow()
  })

  it('rejects duplicate, pending-application, and same-contact phone/email requests and conceals email enumeration', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    // Same phone rejected
    await expect(
      userService.requestPhoneChangeVerification('01700-000101'),
    ).rejects.toMatchObject({ status: 422, code: 'SAME_PHONE_NUMBER' })

    // Existing user's phone rejected
    await expect(
      userService.requestPhoneChangeVerification('+8801700000102'),
    ).rejects.toMatchObject({ status: 409, code: 'PHONE_EXISTS' })

    // Pending consultant application's phone rejected
    await expect(
      userService.requestPhoneChangeVerification('+8801700000301'),
    ).rejects.toMatchObject({ status: 409, code: 'PHONE_EXISTS' })

    // Same email rejected
    await expect(
      userService.requestEmailChange({ newEmail: 'karim@leaflens.demo' }),
    ).rejects.toMatchObject({ status: 422, code: 'SAME_EMAIL' })

    // Conflicting email returns generic success WITHOUT simulatedVerificationToken
    const conflictUserEmail = await userService.requestEmailChange({
      newEmail: 'rahima@leaflens.demo',
    })
    expect(conflictUserEmail.simulatedVerificationToken).toBeUndefined()
    expect(conflictUserEmail.message).toContain(
      'rahima@leaflens.demo is eligible and available',
    )

    const conflictPendingEmail = await userService.requestEmailChange({
      newEmail: 'farhana.applicant@leaflens.demo',
    })
    expect(conflictPendingEmail.simulatedVerificationToken).toBeUndefined()

    // UI hides simulated token preview for conflicting emails
    await renderSettingsRoute('/profile/settings')
    await act(async () => {
      clickButtonByText(container, 'Change email').click()
    })
    const panel = container.querySelector(
      '[data-testid="email-change-panel"]',
    ) as HTMLElement
    await act(async () => {
      setReactInputValue(
        panel.querySelector('#new-email-input') as HTMLInputElement,
        'rahima@leaflens.demo',
      )
    })
    await act(async () => {
      clickButtonByText(panel, 'Request verification').click()
    })
    await waitForCondition(() =>
      Boolean(panel.textContent?.includes('is eligible and available')),
    )
    expect(
      panel.querySelector('[data-testid="email-change-simulated-token"]'),
    ).toBeNull()

    // Race check during confirmPhoneChange & confirmEmailChange: prepare tokens, then claim target with another user
    const tokenEmailRes = await userService.requestEmailChange({
      newEmail: 'race.target@example.com',
    })
    const karimPhoneOtp =
      await userService.requestPhoneChangeVerification('01711000906')
    const karimPhoneVerified = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000906',
      code: karimPhoneOtp.simulatedCode ?? '',
    })

    // Have Rahima claim both targets while Karim holds unconfirmed tokens
    await authService.logout()
    await authService.login({
      phoneNumber: '+8801700000102',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const rahimaPhoneOtp =
      await userService.requestPhoneChangeVerification('01711000906')
    const rahimaPhoneVerified = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000906',
      code: rahimaPhoneOtp.simulatedCode ?? '',
    })
    await userService.confirmPhoneChange({
      newPhoneNumber: '01711000906',
      verificationToken: rahimaPhoneVerified.verificationToken,
    })
    const rahimaEmailReq = await userService.requestEmailChange({
      newEmail: 'race.target@example.com',
    })
    await userService.confirmEmailChange({
      token: rahimaEmailReq.simulatedVerificationToken ?? '',
    })

    // Karim attempts raced confirms -> rejected cleanly with 409 conflict
    await authService.logout()
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000906',
        verificationToken: karimPhoneVerified.verificationToken,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'PHONE_EXISTS' })
    await expect(
      userService.confirmEmailChange({
        token: tokenEmailRes.simulatedVerificationToken ?? '',
      }),
    ).rejects.toMatchObject({ status: 409, code: 'EMAIL_EXISTS' })
  })

  it('enforces OTP and token expiry, cooldown, max attempts, invalidation, reuse, cross-user, and cross-purpose checks without 401 logout', async () => {
    const authFailures: Array<{ status?: number }> = []
    const unsubscribe = subscribeToAuthFailure((detail) => {
      authFailures.push(detail)
    })

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-01T10:00:00.000Z'))

    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    const originalToken = getStoredAccessToken()

    // 1. Cooldown enforced (60s)
    const req1 = await userService.requestPhoneChangeVerification('01711000910')
    await expect(
      userService.requestPhoneChangeVerification('01711000910'),
    ).rejects.toMatchObject({ status: 429, code: 'OTP_RESEND_COOLDOWN' })

    // 2. Wrong OTP fails with 400 (not 401), then 5th attempt triggers 429 max attempts
    for (let i = 0; i < 4; i++) {
      await expect(
        userService.verifyPhoneChangeOtp({
          newPhoneNumber: '01711000910',
          code: '000000',
        }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_OTP' })
    }
    await expect(
      userService.verifyPhoneChangeOtp({
        newPhoneNumber: '01711000910',
        code: '000000',
      }),
    ).rejects.toMatchObject({ status: 429, code: 'OTP_MAX_ATTEMPTS' })

    // Original user data & session remain untouched
    expect(getStoredAccessToken()).toBe(originalToken)
    expect(authFailures).toHaveLength(0)

    // 3. New request after cooldown invalidates older challenge & verification token
    vi.advanceTimersByTime(61 * 1000)
    const req2 = await userService.requestPhoneChangeVerification('01711000911')
    const verified2 = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000911',
      code: req2.simulatedCode ?? '',
    })

    vi.advanceTimersByTime(61 * 1000)
    const req3 = await userService.requestPhoneChangeVerification('01711000912')

    // verified2 is invalidated when req3 is requested
    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000911',
        verificationToken: verified2.verificationToken,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VERIFICATION_TOKEN_INVALIDATED',
    })

    // req1 old code cannot verify
    await expect(
      userService.verifyPhoneChangeOtp({
        newPhoneNumber: '01711000910',
        code: req1.simulatedCode ?? '',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'OTP_INVALIDATED' })

    // 4. OTP expiry (>5 minutes)
    vi.advanceTimersByTime(5 * 60 * 1000 + 1000)
    await expect(
      userService.verifyPhoneChangeOtp({
        newPhoneNumber: '01711000912',
        code: req3.simulatedCode ?? '',
      }),
    ).rejects.toMatchObject({ status: 410, code: 'OTP_EXPIRED' })

    // 5. Phone verification token expiry (>10 minutes)
    const req4 = await userService.requestPhoneChangeVerification('01711000913')
    const verified4 = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000913',
      code: req4.simulatedCode ?? '',
    })
    vi.advanceTimersByTime(10 * 60 * 1000 + 1000)
    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000913',
        verificationToken: verified4.verificationToken,
      }),
    ).rejects.toMatchObject({
      status: 410,
      code: 'VERIFICATION_TOKEN_EXPIRED',
    })

    // 6. Malformed/bad phone token returns 400 (never 401)
    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000913',
        verificationToken: 'pvtok.bogus.token',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_VERIFICATION_TOKEN' })

    // 7. Cross-purpose phone token rejected (registration / password reset)
    const regOtp = await authService.requestPhoneVerification({
      phoneNumber: '01711000950',
      purpose: 'FARMER_REGISTRATION',
    })
    const regVerified = await authService.verifyPhoneOtp({
      phoneNumber: '01711000950',
      code: regOtp.simulatedCode ?? '',
      purpose: 'FARMER_REGISTRATION',
    })
    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000950',
        verificationToken: regVerified.verificationToken,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'VERIFICATION_TOKEN_MISMATCH',
    })

    // 8. Email token expiry (>15m), invalidation, bad format (400), and cross-purpose (reset token)
    const eReq1 = await userService.requestEmailChange({
      newEmail: 'karim.alt1@example.com',
    })
    const eReq2 = await userService.requestEmailChange({
      newEmail: 'karim.alt2@example.com',
    })

    await expect(
      userService.confirmEmailChange({
        token: eReq1.simulatedVerificationToken ?? '',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'EMAIL_VERIFICATION_TOKEN_INVALIDATED',
    })

    await expect(
      userService.confirmEmailChange({
        token: 'evtok.not-a-real-token',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
    })

    const consultantResetReq = await authService.forgotPassword({
      email: 'nusrat@leaflens.demo',
    })
    await expect(
      userService.confirmEmailChange({
        token: consultantResetReq.simulatedResetToken ?? '',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
    })

    vi.advanceTimersByTime(15 * 60 * 1000 + 1000)
    await expect(
      userService.confirmEmailChange({
        token: eReq2.simulatedVerificationToken ?? '',
      }),
    ).rejects.toMatchObject({
      status: 410,
      code: 'EMAIL_VERIFICATION_TOKEN_EXPIRED',
    })

    // 9. Cross-user replay blocked for both phone and email tokens
    const validPhoneReq =
      await userService.requestPhoneChangeVerification('01711000914')
    const validPhoneToken = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000914',
      code: validPhoneReq.simulatedCode ?? '',
    })
    const validEmailReq = await userService.requestEmailChange({
      newEmail: 'karim.alt3@example.com',
    })

    await authService.logout()
    await authService.login({
      phoneNumber: '+8801700000102',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000914',
        verificationToken: validPhoneToken.verificationToken,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'VERIFICATION_TOKEN_MISMATCH',
    })

    await expect(
      userService.confirmEmailChange({
        token: validEmailReq.simulatedVerificationToken ?? '',
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'EMAIL_VERIFICATION_TOKEN_MISMATCH',
    })

    // 10. Single-use token reuse rejected after confirmation
    await authService.logout()
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await userService.confirmPhoneChange({
      newPhoneNumber: '01711000914',
      verificationToken: validPhoneToken.verificationToken,
    })
    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000914',
        verificationToken: validPhoneToken.verificationToken,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'VERIFICATION_TOKEN_USED' })

    await userService.confirmEmailChange({
      token: validEmailReq.simulatedVerificationToken ?? '',
    })
    await expect(
      userService.confirmEmailChange({
        token: validEmailReq.simulatedVerificationToken ?? '',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'EMAIL_VERIFICATION_TOKEN_USED',
    })

    expect(authFailures).toHaveLength(0)
    unsubscribe()
  })

  it('rotates sessionVersion and invalidates stale v1 sessions/tokens while leaving state unchanged on failed verification', async () => {
    const login = await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const staleToken = login.accessToken
    const staleSessionRaw = window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)
    expect(staleSessionRaw).toBeTruthy()
    expect(readStoredMockSession().sessionVersion).toBe(1)

    // Failed verification preserves phone, digest, and sessionVersion
    await expect(
      userService.confirmEmailChange({ token: 'evtok.invalid' }),
    ).rejects.toBeInstanceOf(ApiClientError)
    const stateAfterFail = readStoredMockState()
    expect(stateAfterFail.sessionVersionByUser['user-farmer-karim'] ?? 1).toBe(1)
    expect(
      stateAfterFail.users.find((u) => u.id === 'user-farmer-karim')?.email,
    ).toBe('karim@leaflens.demo')

    // Confirmed phone change rotates sessionVersion 1 -> 2
    const otpReq =
      await userService.requestPhoneChangeVerification('01711000920')
    const verified = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000920',
      code: otpReq.simulatedCode ?? '',
    })
    const confirmResult = await userService.confirmPhoneChange({
      newPhoneNumber: '01711000920',
      verificationToken: verified.verificationToken,
    })

    expect(confirmResult.accessToken).not.toBe(staleToken)
    expect(getStoredAccessToken()).toBe(confirmResult.accessToken)
    expect(readStoredMockSession().sessionVersion).toBe(2)

    // Stale v1 bearer token rejected
    setStoredAccessToken(staleToken)
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_INVALIDATED',
    })

    // Stale v1 persisted session rejected on restoreSession
    window.localStorage.setItem(MOCK_SESSION_STORAGE_KEY, staleSessionRaw!)
    setStoredAccessToken(null)
    const restoredFromStale = await authService.restoreSession()
    expect(restoredFromStale).toBeNull()
  })

  it('prevents duplicate UI submissions and serializes concurrent phone/email change confirmation calls cleanly', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    // Store-level concurrent confirmations: exactly one succeeds and one is rejected
    const pReq = await userService.requestPhoneChangeVerification('01711000930')
    const pVer = await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000930',
      code: pReq.simulatedCode ?? '',
    })

    const [p1, p2] = await Promise.allSettled([
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000930',
        verificationToken: pVer.verificationToken,
      }),
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000930',
        verificationToken: pVer.verificationToken,
      }),
    ])
    expect([p1.status, p2.status].sort()).toEqual(['fulfilled', 'rejected'])

    // UI double-click lock check on Send OTP & Request verification
    const reqPhoneSpy = vi.spyOn(userService, 'requestPhoneChangeVerification')
    const reqEmailSpy = vi.spyOn(userService, 'requestEmailChange')

    await renderSettingsRoute('/profile/settings')

    await act(async () => {
      clickButtonByText(container, 'Change phone').click()
      clickButtonByText(container, 'Change email').click()
    })

    const phonePanel = container.querySelector(
      '[data-testid="phone-change-panel"]',
    ) as HTMLElement
    const emailPanel = container.querySelector(
      '[data-testid="email-change-panel"]',
    ) as HTMLElement

    await act(async () => {
      setReactInputValue(
        phonePanel.querySelector('#new-phone-input') as HTMLInputElement,
        '01711000931',
      )
      setReactInputValue(
        emailPanel.querySelector('#new-email-input') as HTMLInputElement,
        'karim.double@example.com',
      )
    })

    const sendOtpBtn = clickButtonByText(phonePanel, 'Send OTP')
    const reqEmailBtn = clickButtonByText(emailPanel, 'Request verification')
    await act(async () => {
      sendOtpBtn.click()
      sendOtpBtn.click()
      reqEmailBtn.click()
      reqEmailBtn.click()
    })
    await waitForCondition(() =>
      Boolean(
        phonePanel.querySelector(
          '[data-testid="phone-change-simulated-otp"]',
        ) &&
          emailPanel.querySelector(
            '[data-testid="email-change-simulated-token"]',
          ),
      ),
    )

    expect(reqPhoneSpy).toHaveBeenCalledTimes(1)
    expect(reqEmailSpy).toHaveBeenCalledTimes(1)
  })
})
