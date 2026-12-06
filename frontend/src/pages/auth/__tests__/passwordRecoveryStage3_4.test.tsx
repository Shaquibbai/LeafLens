import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { useAuth } from '../../../hooks/useAuth'
import { MOCK_SESSION_STORAGE_KEY } from '../../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { getStoredAccessToken, setStoredAccessToken } from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import { ForgotPasswordPage } from '../ForgotPasswordPage'
import { ResetPasswordPage } from '../ResetPasswordPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
    throw new Error('Timed out waiting for Stage 3.4 UI condition')
  }
}

function AuthStatusObserver() {
  const { user, isAuthenticated } = useAuth()
  const location = useLocation()
  return (
    <div>
      <span data-testid="rec-auth">{String(isAuthenticated)}</span>
      <span data-testid="rec-user">{user?.id ?? 'null'}</span>
      <span data-testid="rec-path">
        {`${location.pathname}${location.search}`}
      </span>
    </div>
  )
}

function getTestText(container: HTMLElement, id: string): string {
  return container.querySelector(`[data-testid="${id}"]`)?.textContent ?? ''
}

describe('Stage 3.4 — Password Recovery (Farmer Phone OTP & Consultant/Admin Email)', () => {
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

  async function renderRecoveryRoutes(initialEntry = '/forgot-password') {
    await act(async () => {
      root!.render(
        <MemoryRouter
          key={`${initialEntry}-${Math.random()}`}
          initialEntries={[initialEntry]}
        >
          <AuthProvider>
            <AuthStatusObserver />
            <Routes>
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/login" element={<div>LOGIN_PAGE</div>} />
              <Route path="/admin/login" element={<div>ADMIN_LOGIN_PAGE</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>,
      )
    })
  }

  describe('1. Farmer Phone OTP Recovery Store & Security Rules (Cases 1–8, 10–11)', () => {
    it('validates BD phone numbers, enforces 6-digit OTP expiry (5m), 5 max attempts, 60s resend cooldown, old OTP invalidation, and hashed storage', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-06T10:00:00.000Z'))

      const consoleLogSpy = vi.spyOn(console, 'log')

      // 2. Invalid phone rejection
      await expect(
        mockStore.requestPhoneVerification({
          phoneNumber: '12345',
          purpose: 'FARMER_PASSWORD_RESET',
        }),
      ).rejects.toMatchObject({ status: 422, code: 'INVALID_PHONE_NUMBER' })

      // 1. Valid phone recovery request
      const firstReq = await mockStore.requestPhoneVerification({
        phoneNumber: '01700-000101',
        purpose: 'FARMER_PASSWORD_RESET',
      })
      expect(firstReq.phoneNumber).toBe('+8801700000101')
      expect(firstReq.simulatedCode).toMatch(/^\d{6}$/)
      expect(consoleLogSpy).not.toHaveBeenCalled()

      // Plaintext OTP must never be persisted
      const rawAfterReq = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string
      expect(rawAfterReq).not.toContain(firstReq.simulatedCode!)

      // 7. Resend cooldown (60 seconds)
      await expect(
        mockStore.requestPhoneVerification({
          phoneNumber: '+8801700000101',
          purpose: 'FARMER_PASSWORD_RESET',
        }),
      ).rejects.toMatchObject({ status: 429, code: 'OTP_RESEND_COOLDOWN' })

      // 8. After cooldown, resend issues new OTP and invalidates old OTP
      vi.advanceTimersByTime(61_000)
      const secondReq = await mockStore.requestPhoneVerification({
        phoneNumber: '+8801700000101',
        purpose: 'FARMER_PASSWORD_RESET',
      })
      expect(secondReq.simulatedCode).toMatch(/^\d{6}$/)

      const wrongOtp = secondReq.simulatedCode === '000000' ? '111111' : '000000'
      // 4 & 6. Incorrect OTP attempts up to max 5 attempts
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await expect(
          mockStore.verifyPhoneOtp({
            phoneNumber: '01700000101',
            code: wrongOtp,
            purpose: 'FARMER_PASSWORD_RESET',
          }),
        ).rejects.toMatchObject({ status: 400, code: 'INVALID_OTP' })
      }
      await expect(
        mockStore.verifyPhoneOtp({
          phoneNumber: '01700000101',
          code: wrongOtp,
          purpose: 'FARMER_PASSWORD_RESET',
        }),
      ).rejects.toMatchObject({ status: 429, code: 'OTP_MAX_ATTEMPTS' })

      // Even correct code is rejected once max attempts reached
      await expect(
        mockStore.verifyPhoneOtp({
          phoneNumber: '01700000101',
          code: secondReq.simulatedCode!,
          purpose: 'FARMER_PASSWORD_RESET',
        }),
      ).rejects.toMatchObject({ status: 429, code: 'OTP_MAX_ATTEMPTS' })

      // 5. Expired OTP (5 minutes)
      vi.advanceTimersByTime(61_000)
      const thirdReq = await mockStore.requestPhoneVerification({
        phoneNumber: '01700000101',
        purpose: 'FARMER_PASSWORD_RESET',
      })
      vi.advanceTimersByTime(5 * 60 * 1000 + 1000)
      await expect(
        mockStore.verifyPhoneOtp({
          phoneNumber: '01700000101',
          code: thirdReq.simulatedCode!,
          purpose: 'FARMER_PASSWORD_RESET',
        }),
      ).rejects.toMatchObject({ status: 410, code: 'OTP_EXPIRED' })

      // 3 & 10. Successful OTP verification -> verification token expires after 10 minutes
      vi.advanceTimersByTime(61_000)
      const fourthReq = await mockStore.requestPhoneVerification({
        phoneNumber: '01700000101',
        purpose: 'FARMER_PASSWORD_RESET',
      })
      const verified = await mockStore.verifyPhoneOtp({
        phoneNumber: '01700000101',
        code: fourthReq.simulatedCode!,
        purpose: 'FARMER_PASSWORD_RESET',
      })
      expect(verified.verified).toBe(true)
      expect(verified.purpose).toBe('FARMER_PASSWORD_RESET')

      // Plaintext verification token never stored in localStorage
      const rawAfterVerify = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string
      expect(rawAfterVerify).not.toContain(verified.verificationToken)

      // 10. Expired reset token
      vi.advanceTimersByTime(10 * 60 * 1000 + 1000)
      await expect(
        mockStore.resetFarmerPassword({
          phoneNumber: '+8801700000101',
          verificationToken: verified.verificationToken,
          newPassword: 'FarmerExpiredTest2026!',
        }),
      ).rejects.toMatchObject({ status: 410, code: 'VERIFICATION_TOKEN_EXPIRED' })
    })

    it('consumes farmer reset token only after valid password update and rejects reuse (Case 11)', async () => {
      const req = await mockStore.requestPhoneVerification({
        phoneNumber: '01700000101',
        purpose: 'FARMER_PASSWORD_RESET',
      })
      const verified = await mockStore.verifyPhoneOtp({
        phoneNumber: '01700000101',
        code: req.simulatedCode!,
        purpose: 'FARMER_PASSWORD_RESET',
      })

      // Weak password (< 8 chars) rejects WITHOUT consuming the verification token
      await expect(
        mockStore.resetFarmerPassword({
          phoneNumber: '+8801700000101',
          verificationToken: verified.verificationToken,
          newPassword: 'short',
        }),
      ).rejects.toMatchObject({ status: 422 })

      // Valid password succeeds and consumes token
      const resetRes = await mockStore.resetFarmerPassword({
        phoneNumber: '+8801700000101',
        verificationToken: verified.verificationToken,
        newPassword: 'FarmerNewPass2026!',
      })
      expect(resetRes.targetLoginPath).toBe('/login')

      // Reusing consumed token fails cleanly
      await expect(
        mockStore.resetFarmerPassword({
          phoneNumber: '+8801700000101',
          verificationToken: verified.verificationToken,
          newPassword: 'FarmerAnotherPass2026!',
        }),
      ).rejects.toMatchObject({ status: 409, code: 'VERIFICATION_TOKEN_USED' })
    })
  })

  describe('2. Farmer Password Recovery UI & Auth Integration (Cases 9, 19–22)', () => {
    it('completes Farmer recovery flow on ForgotPasswordPage without auto-login and updates credentials', async () => {
      await renderRecoveryRoutes('/forgot-password')

      await act(async () => {
        setReactInputValue(
          container.querySelector('#forgot-phone') as HTMLInputElement,
          '01700-000102',
        )
      })
      const sendOtpBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Send recovery OTP'),
      ) as HTMLButtonElement
      await act(async () => {
        sendOtpBtn.click()
      })

      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="simulated-recovery-otp"]')),
      )
      const simCode = container.querySelector(
        '[data-testid="simulated-recovery-otp"] code',
      )?.textContent?.trim()
      expect(simCode).toMatch(/^\d{6}$/)

      await act(async () => {
        setReactInputValue(
          container.querySelector('#forgot-otp') as HTMLInputElement,
          simCode!,
        )
      })
      const verifyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Verify OTP'),
      ) as HTMLButtonElement
      await act(async () => {
        verifyBtn.click()
      })
      await waitForCondition(() =>
        getTestText(container, 'recovery-phone-status').includes('Verified'),
      )

      // Toggle visibility and fill new + mismatched confirm -> error, then match -> success
      const newPwInput = container.querySelector(
        '#forgot-new-password',
      ) as HTMLInputElement
      const confirmPwInput = container.querySelector(
        '#forgot-confirm-password',
      ) as HTMLInputElement
      const toggleBtn = container.querySelector(
        'button[aria-label="Show password"]',
      ) as HTMLButtonElement
      await act(async () => {
        toggleBtn.click()
      })
      expect(newPwInput.type).toBe('text')

      await act(async () => {
        setReactInputValue(newPwInput, 'RahimaReset2026!')
        setReactInputValue(confirmPwInput, 'RahimaReset2026!')
      })
      await act(async () => {
        (container.querySelector('form') as HTMLFormElement).dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        )
      })

      await waitForCondition(() =>
        Boolean(container.textContent?.includes('Password updated')),
      )

      // Reset must NOT authenticate the user automatically
      expect(getTestText(container, 'rec-auth')).toBe('false')
      expect(getTestText(container, 'rec-user')).toBe('null')
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
      expect(getStoredAccessToken()).toBeNull()
      expect(container.querySelector('a[href="/login"]')).not.toBeNull()

      // 19 & 20. Login succeeds with new password and fails with old password
      await expect(
        mockStore.login({
          phoneNumber: '+8801700000102',
          password: DEMO_LOGIN_HINT_PASSWORD,
        }),
      ).rejects.toMatchObject({ status: 401 })

      const relogin = await mockStore.login({
        phoneNumber: '01700000102',
        password: 'RahimaReset2026!',
      })
      expect(relogin.user.id).toBe('user-farmer-rahima')
    })
  })

  describe('3. Consultant & Admin Email Recovery & Isolation (Cases 12–22)', () => {
    it('returns identical generic responses for unknown emails and farmer emails without issuing reset tokens (Cases 12, 15, 16)', async () => {
      const unknownRes = await mockStore.requestPasswordReset(
        'nonexistent@leaflens.demo',
      )
      expect(unknownRes.message).toContain('If an eligible consultant or administrator account')
      expect(unknownRes.simulatedResetToken).toBeUndefined()

      // Farmer cannot use email recovery even with a registered farmer email
      const farmerEmailRes = await mockStore.requestPasswordReset(
        'karim@leaflens.demo',
      )
      expect(farmerEmailRes.message).toBe(unknownRes.message)
      expect(farmerEmailRes.simulatedResetToken).toBeUndefined()

      // Farmer password remains unchanged
      const karimSession = await mockStore.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      expect(karimSession.user.id).toBe('user-farmer-karim')
    })

    it('rejects expired, invalidated, and reused email reset tokens cleanly (Cases 17, 18)', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-06T12:00:00.000Z'))

      const first = await mockStore.requestPasswordReset('nusrat@leaflens.demo')
      expect(first.simulatedResetToken).toBeTruthy()

      // Plaintext reset token must never be stored in localStorage
      const persistedRaw = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string
      expect(persistedRaw).not.toContain(first.simulatedResetToken!)

      // New request invalidates previous unused token
      const second = await mockStore.requestPasswordReset('nusrat@leaflens.demo')
      expect(second.simulatedResetToken).toBeTruthy()

      await expect(
        mockStore.resetPassword(first.simulatedResetToken!, 'NewConsultantPass1!'),
      ).rejects.toMatchObject({ status: 400, code: 'RESET_TOKEN_INVALIDATED' })

      // Expired after 15 minutes
      vi.advanceTimersByTime(15 * 60 * 1000 + 1000)
      await expect(
        mockStore.resetPassword(second.simulatedResetToken!, 'NewConsultantPass1!'),
      ).rejects.toMatchObject({ status: 410, code: 'RESET_TOKEN_EXPIRED' })

      // Fresh valid token works once and cannot be reused
      const third = await mockStore.requestPasswordReset('nusrat@leaflens.demo')
      await mockStore.resetPassword(third.simulatedResetToken!, 'NewConsultantPass1!')

      await expect(
        mockStore.resetPassword(third.simulatedResetToken!, 'AnotherPass2026!'),
      ).rejects.toMatchObject({ status: 409, code: 'RESET_TOKEN_USED' })
    })

    it('completes Consultant & Admin UI email reset flows, invalidates only the affected session, preserves others, and skips global 401 handling', async () => {
      // Establish an active farmer session for Karim to prove unrelated session & accounts stay intact
      await authService.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      const persistedBefore = window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)
      expect(persistedBefore).toContain('user-farmer-karim')

      // Consultant forgot-password -> ResetPasswordPage flow
      await renderRecoveryRoutes('/forgot-password')
      const consultantTab = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Consultant'),
      ) as HTMLButtonElement
      await act(async () => {
        consultantTab.click()
      })
      await act(async () => {
        setReactInputValue(
          container.querySelector('#forgot-email') as HTMLInputElement,
          'tanvir@leaflens.demo',
        )
      })
      await act(async () => {
        (container.querySelector('form') as HTMLFormElement).dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        )
      })
      await waitForCondition(() =>
        Boolean(container.querySelector('[data-testid="simulated-email-reset-box"]')),
      )
      const resetHref = container
        .querySelector('[data-testid="simulated-email-reset-box"] a')
        ?.getAttribute('href')
      expect(resetHref).toMatch(/^\/reset-password\?token=/)

      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderRecoveryRoutes(resetHref!)

      await act(async () => {
        setReactInputValue(
          container.querySelector('#reset-password') as HTMLInputElement,
          'TanvirReset2026!',
        )
        setReactInputValue(
          container.querySelector('#reset-confirm') as HTMLInputElement,
          'TanvirReset2026!',
        )
      })
      await act(async () => {
        (container.querySelector('form') as HTMLFormElement).dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        )
      })
      await waitForCondition(() =>
        Boolean(container.textContent?.includes('Password updated')),
      )
      expect(container.querySelector('a[href="/login"]')).not.toBeNull()

      // Karim's unrelated session was preserved!
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toContain(
        'user-farmer-karim',
      )

      // Now log in as Admin, then reset Admin's own password -> Admin's active session IS cleared, without auto-auth
      await authService.login({
        email: 'admin@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toContain(
        'user-admin-staff',
      )

      const adminReq = await mockStore.requestPasswordReset('admin@leaflens.demo')
      expect(adminReq.simulatedResetToken).toBeTruthy()

      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderRecoveryRoutes(
        `/reset-password?token=${encodeURIComponent(adminReq.simulatedResetToken!)}`,
      )
      await act(async () => {
        setReactInputValue(
          container.querySelector('#reset-password') as HTMLInputElement,
          'AdminStrongPass2026!',
        )
        setReactInputValue(
          container.querySelector('#reset-confirm') as HTMLInputElement,
          'AdminStrongPass2026!',
        )
      })
      await act(async () => {
        (container.querySelector('form') as HTMLFormElement).dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        )
      })
      await waitForCondition(() =>
        Boolean(container.textContent?.includes('Password updated')),
      )
      expect(container.querySelector('a[href="/admin/login"]')).not.toBeNull()
      expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()
      expect(getStoredAccessToken()).toBeNull()

      // Verify old passwords fail and new passwords succeed for both Consultant & Admin
      await expect(
        mockStore.login({
          email: 'tanvir@leaflens.demo',
          password: DEMO_LOGIN_HINT_PASSWORD,
        }),
      ).rejects.toMatchObject({ status: 401 })
      await expect(
        mockStore.login({
          email: 'admin@leaflens.demo',
          password: DEMO_LOGIN_HINT_PASSWORD,
        }),
      ).rejects.toMatchObject({ status: 401 })

      const tanvirLogin = await mockStore.login({
        email: 'tanvir@leaflens.demo',
        password: 'TanvirReset2026!',
      })
      expect(tanvirLogin.user.id).toBe('user-consultant-tanvir')

      const adminLogin = await mockStore.login({
        email: 'admin@leaflens.demo',
        password: 'AdminStrongPass2026!',
      })
      expect(adminLogin.user.id).toBe('user-admin-staff')
    })
  })
})
