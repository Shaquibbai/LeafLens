import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { avatarStorage } from '../../../mocks/avatarStorage'
import { MOCK_SESSION_STORAGE_KEY } from '../../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { AppRoutes } from '../../../routes/AppRouter'
import {
  getStoredAccessToken,
  setStoredAccessToken,
} from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import { userService } from '../../../services/userService'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationObserver() {
  const location = useLocation()
  return <span data-testid="s35d-path">{location.pathname}</span>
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

function selectFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function makePngFile(name = 'admin-avatar.png'): File {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1])
  return new File([bytes], name, { type: 'image/png' })
}

function makeJpegFile(name = 'admin-avatar-2.jpg'): File {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1])
  return new File([bytes], name, { type: 'image/jpeg' })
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
    throw new Error('Timed out waiting for Stage 3.5D condition')
  }
}

function clickButtonByText(container: ParentNode, label: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find((el) =>
    el.textContent?.includes(label),
  )
  if (!btn) {
    throw new Error(`Expected button containing "${label}"`)
  }
  return btn
}

function getPath(container: HTMLElement): string {
  return container.querySelector('[data-testid="s35d-path"]')?.textContent ?? ''
}

describe('Stage 3.5D — Admin Account Settings', () => {
  let container: HTMLDivElement
  let root: Root | null = null
  let objectUrlSeq = 0

  beforeEach(async () => {
    window.localStorage.clear()
    await avatarStorage.resetAll()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
    objectUrlSeq = 0

    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: () => `blob:admin-avatar-${++objectUrlSeq}`,
      })
    } else {
      vi.spyOn(URL, 'createObjectURL').mockImplementation(
        () => `blob:admin-avatar-${++objectUrlSeq}`,
      )
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: () => undefined,
      })
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    }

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
    await avatarStorage.resetAll()
    setStoredAccessToken(null)
  })

  async function renderRoute(initialEntry = '/admin/settings') {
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
  }

  it('enforces /admin/settings and /profile/settings role authorization and preserves AdminLayout navigation', async () => {
    // 1. Unauthenticated access redirects to /admin/login
    await renderRoute('/admin/settings')
    await waitForCondition(() => getPath(container) === '/admin/login')

    // 2. Farmer cannot access /admin/settings
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await renderRoute('/admin/settings')
    await waitForCondition(() => getPath(container) === '/community')
    await authService.logout()

    // 3. Consultant cannot access /admin/settings
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await renderRoute('/admin/settings')
    await waitForCondition(() => getPath(container) === '/community')
    await authService.logout()

    // 4. Admin accesses /admin/settings, stays blocked from /profile/settings, and keeps all 6 nav items
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderRoute('/profile/settings')
    await waitForCondition(() => getPath(container) === '/admin')

    await renderRoute('/admin')
    await waitForCondition(() => Boolean(container.querySelector('nav[aria-label="Administration navigation"]')))
    const navLinks = Array.from(
      container.querySelectorAll('nav[aria-label="Administration navigation"] a'),
    ).map((a) => a.textContent?.trim())
    expect(navLinks).toEqual([
      'Overview',
      'Users',
      'Verification',
      'Moderation',
      'Reports',
      'Audit logs',
    ])

    const settingsHeaderLink = container.querySelector('header a[href="/admin/settings"]') as HTMLAnchorElement
    expect(settingsHeaderLink).toBeTruthy()

    await act(async () => {
      settingsHeaderLink.click()
    })
    await waitForCondition(() => Boolean(container.querySelector('#admin-settings-name')))
    expect(getPath(container)).toBe('/admin/settings')

    // Admin settings excludes phone change, crops, and residential location fields
    expect(container.querySelector('#settings-phone')).toBeNull()
    expect(container.querySelector('#settings-district')).toBeNull()
    expect(container.textContent).toContain('Administrator')
    expect(container.textContent).not.toContain('Main crop preferences')
    expect(container.textContent).not.toContain('Change phone')
  })

  it('allows admin to update display name and perform verified email change', async () => {
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderRoute('/admin/settings')
    await waitForCondition(() => Boolean(container.querySelector('#admin-settings-name')))

    // Update display name
    const nameInput = container.querySelector('#admin-settings-name') as HTMLInputElement
    expect(nameInput.value).toBe('Mahmudul Haque')

    await act(async () => {
      setReactInputValue(nameInput, 'Mahmudul Haque Staff')
    })
    await act(async () => {
      clickButtonByText(
        container.querySelector('[data-testid="admin-identity-section"]')!,
        'Save name',
      ).click()
    })
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Staff display name updated.')),
    )

    expect(container.querySelector('header')?.textContent).toContain('Mahmudul Haque Staff')
    const currentAfterName = await mockStore.getCurrentUser()
    expect(currentAfterName.name).toBe('Mahmudul Haque Staff')

    // Verified email change
    const identitySection = container.querySelector(
      '[data-testid="admin-identity-section"]',
    ) as HTMLElement
    await act(async () => {
      clickButtonByText(identitySection, 'Change email').click()
    })

    const emailPanel = container.querySelector(
      '[data-testid="admin-email-change-panel"]',
    ) as HTMLElement
    await act(async () => {
      setReactInputValue(
        emailPanel.querySelector('#admin-new-email-input') as HTMLInputElement,
        'staff.updated@leaflens.demo',
      )
    })
    await act(async () => {
      clickButtonByText(emailPanel, 'Request verification').click()
    })
    await waitForCondition(() =>
      Boolean(
        emailPanel.querySelector('[data-testid="admin-email-change-simulated-token"] code')
          ?.textContent,
      ),
    )

    const simToken =
      emailPanel.querySelector('[data-testid="admin-email-change-simulated-token"] code')
        ?.textContent ?? ''
    await act(async () => {
      setReactInputValue(
        emailPanel.querySelector('#admin-email-change-token') as HTMLInputElement,
        simToken,
      )
    })

    const tokenBeforeEmailConfirm = getStoredAccessToken()
    await act(async () => {
      clickButtonByText(emailPanel, 'Verify & save email').click()
    })
    await waitForCondition(() => !container.querySelector('#admin-email-change-panel'))

    expect(
      (container.querySelector('#admin-settings-email') as HTMLInputElement).value,
    ).toBe('staff.updated@leaflens.demo')
    expect(getStoredAccessToken()).not.toBe(tokenBeforeEmailConfirm)

    await authService.logout()
    await expect(
      authService.login({
        email: 'admin@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toThrow(/Invalid/i)

    const relogin = await authService.login({
      email: 'staff.updated@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(relogin.user.id).toBe('user-admin-staff')
    expect(relogin.user.name).toBe('Mahmudul Haque Staff')
  })

  it('supports admin authenticated password change with validation, duplicate-submit lock, and session rotation', async () => {
    const loginSession = await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const staleV1Token = loginSession.accessToken
    const staleV1SessionRaw = window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)

    await renderRoute('/admin/settings')
    await waitForCondition(() => Boolean(container.querySelector('#admin-current-password')))

    const currentInput = container.querySelector('#admin-current-password') as HTMLInputElement
    const newInput = container.querySelector('#admin-new-password') as HTMLInputElement
    const confirmInput = container.querySelector('#admin-confirm-new-password') as HTMLInputElement
    const passwordSection = container.querySelector(
      '[data-testid="admin-password-section"]',
    ) as HTMLElement
    const passwordForm = passwordSection.querySelector('form') as HTMLFormElement

    // Password visibility toggles
    await act(async () => {
      (passwordSection.querySelector('button[aria-label="Show current password"]') as HTMLButtonElement).click()
      ;(passwordSection.querySelector('button[aria-label="Show new password"]') as HTMLButtonElement).click()
      ;(passwordSection.querySelector('button[aria-label="Show confirmation password"]') as HTMLButtonElement).click()
    })
    expect(currentInput.type).toBe('text')
    expect(newInput.type).toBe('text')
    expect(confirmInput.type).toBe('text')

    // Mismatched confirmation fails before calling service
    const changeSpy = vi.spyOn(userService, 'changePassword')
    await act(async () => {
      setReactInputValue(currentInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(newInput, 'AdminPass2026!')
      setReactInputValue(confirmInput, 'DifferentPass2026!')
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(passwordSection.textContent).toContain('New passwords do not match.')
    expect(changeSpy).not.toHaveBeenCalled()

    // Valid submit + double-submit prevention
    await act(async () => {
      setReactInputValue(confirmInput, 'AdminPass2026!')
    })
    await act(async () => {
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitForCondition(() =>
      Boolean(passwordSection.textContent?.includes('Password updated.')),
    )

    expect(changeSpy).toHaveBeenCalledTimes(1)
    const rotatedToken = getStoredAccessToken()
    expect(rotatedToken).toBeTruthy()
    expect(rotatedToken).not.toBe(staleV1Token)

    // Current rotated session stays usable on /admin/settings
    const activeAdmin = await mockStore.getCurrentUser()
    expect(activeAdmin.id).toBe('user-admin-staff')

    // Old v1 bearer token & session rejected
    setStoredAccessToken(staleV1Token)
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_INVALIDATED',
    })
    window.localStorage.setItem(MOCK_SESSION_STORAGE_KEY, staleV1SessionRaw!)
    setStoredAccessToken(null)
    expect(await authService.restoreSession()).toBeNull()

    // New password works on login
    const relogin = await authService.login({
      email: 'admin@leaflens.demo',
      password: 'AdminPass2026!',
    })
    expect(relogin.user.role).toBe('ADMIN')
  })

  it('supports admin avatar upload, preview, replacement, header sync, and removal', async () => {
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderRoute('/admin/settings')
    await waitForCondition(() => Boolean(container.querySelector('#admin-avatar-file-input')))

    const section = container.querySelector(
      '[data-testid="admin-avatar-settings-section"]',
    ) as HTMLElement
    const fileInput = section.querySelector('#admin-avatar-file-input') as HTMLInputElement

    // Preview then save first photo
    await act(async () => {
      selectFile(fileInput, makePngFile())
    })
    await waitForCondition(() => Boolean(section.textContent?.includes('Preview ready')))
    const previewImg = section.querySelector(
      '[data-testid="admin-settings-avatar-preview"] img',
    ) as HTMLImageElement
    expect(previewImg).toBeTruthy()

    await act(async () => {
      clickButtonByText(section, 'Save photo').click()
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('Profile photo updated.')),
    )

    const headerAvatar = container.querySelector('header img[alt="Mahmudul Haque"]') as HTMLImageElement
    expect(headerAvatar).toBeTruthy()
    const firstSavedSrc = headerAvatar.src

    // Replace photo
    await act(async () => {
      selectFile(fileInput, makeJpegFile())
    })
    await waitForCondition(() => Boolean(section.textContent?.includes('Preview ready')))
    await act(async () => {
      clickButtonByText(section, 'Save photo').click()
    })
    await waitForCondition(() =>
      Boolean(
        (container.querySelector('header img[alt="Mahmudul Haque"]') as HTMLImageElement | null)
          ?.src !== firstSavedSrc,
      ),
    )

    // Remove photo restores initials fallback
    await act(async () => {
      clickButtonByText(section, 'Remove photo').click()
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('Profile photo removed. Default avatar restored.')),
    )
    expect(container.querySelector('header img[alt="Mahmudul Haque"]')).toBeNull()
    expect(section.querySelector('[data-testid="admin-settings-avatar-preview"] img')).toBeNull()
    expect(
      section.querySelector('[data-testid="admin-settings-avatar-preview"]')?.textContent,
    ).toBe('MH')
  })

  it('forbids ADMIN from initiating PHONE_CHANGE OTP verification without creating challenges while preserving farmer/consultant flows', async () => {
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await expect(
      userService.requestPhoneChangeVerification('01711000999'),
    ).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    })

    const stateAfterBlockedRequest = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(
      stateAfterBlockedRequest.phoneOtpChallenges.filter(
        (c: { purpose: string }) => c.purpose === 'PHONE_CHANGE',
      ),
    ).toHaveLength(0)

    await authService.logout()

    // Farmer and Consultant PHONE_CHANGE requests still work
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const farmerReq = await userService.requestPhoneChangeVerification('01711000998')
    expect(farmerReq.purpose).toBe('PHONE_CHANGE')
    await authService.logout()

    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const consultantReq = await userService.requestPhoneChangeVerification('01711000997')
    expect(consultantReq.purpose).toBe('PHONE_CHANGE')
  })
})
