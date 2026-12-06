import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { CITY_CORPORATIONS } from '../../../constants/locations'
import { MOCK_SESSION_STORAGE_KEY } from '../../../mocks/mockSession'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { AppRoutes } from '../../../routes/AppRouter'
import { getStoredAccessToken, setStoredAccessToken } from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import { userService } from '../../../services/userService'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationObserver() {
  const location = useLocation()
  return <span data-testid="s35a-path">{location.pathname}</span>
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

function setReactSelectValue(select: HTMLSelectElement, nextValue: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  )
  descriptor?.set?.call(select, nextValue)
  select.dispatchEvent(new Event('change', { bubbles: true }))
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
    throw new Error('Timed out waiting for Stage 3.5A condition')
  }
}

function getPath(container: HTMLElement): string {
  return container.querySelector('[data-testid="s35a-path"]')?.textContent ?? ''
}

describe('Stage 3.5A — Account Settings Foundation', () => {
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
    await waitForCondition(
      () =>
        !container.textContent?.includes('Restoring your session...') &&
        !container.textContent?.includes('Checking access...') &&
        !container.textContent?.includes('Loading LeafLens...'),
    )
  }

  async function remountSettingsRoute(initialEntry = '/profile/settings') {
    await act(async () => {
      root?.unmount()
      root = createRoot(container)
    })
    await renderSettingsRoute(initialEntry)
  }

  it('1, 2 & 3. displays registered phone and email read-only for farmers, consultants, and farmers without optional email', async () => {
    // 1. Farmer with phone & email
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await renderSettingsRoute()
    expect(getPath(container)).toBe('/profile/settings')
    const phoneInput = container.querySelector('#settings-phone') as HTMLInputElement
    const emailInput = container.querySelector('#settings-email') as HTMLInputElement
    expect(phoneInput.value).toBe('+8801700000101')
    expect(phoneInput.disabled).toBe(true)
    expect(emailInput.value).toBe('karim@leaflens.demo')
    expect(emailInput.disabled).toBe(true)
    expect(container.textContent).toContain(
      'Changing your registered phone number or email requires verification.',
    )
    await authService.logout()

    // 3. Farmer without optional email (Jahid Islam, email: null)
    await authService.login({
      phoneNumber: '+8801700000105',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await remountSettingsRoute()
    expect((container.querySelector('#settings-phone') as HTMLInputElement).value).toBe(
      '+8801700000105',
    )
    expect((container.querySelector('#settings-email') as HTMLInputElement).value).toBe('')
    await authService.logout()

    // 2. Consultant displays phone, email, and immutable verified credentials
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await remountSettingsRoute()
    expect((container.querySelector('#settings-phone') as HTMLInputElement).value).toBe(
      '+8801700000201',
    )
    expect((container.querySelector('#settings-email') as HTMLInputElement).value).toBe(
      'nusrat@leaflens.demo',
    )
    expect(container.textContent).toContain('Verified consultant credentials')
  })

  it('4 & 5. updates full Division -> District -> Upazila location, rejects invalid/mismatched/CityCorp locations, and keeps consultant service district immutable', async () => {
    // Store-level validation of invalid division/district/upazila/city-corp combinations
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    // Invalid division
    await expect(
      mockStore.updateMe({ divisionId: 'BD99', districtId: 'BD5010' }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_DIVISION' })

    // District does not belong to division (Bogura BD5010 is in Rajshahi BD50, not Dhaka BD30)
    await expect(
      mockStore.updateMe({ divisionId: 'BD30', districtId: 'BD5010' }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_DISTRICT' })

    // Upazila does not belong to district (Sherpur Sadar / or Bogura upazila under Natore BD5069)
    await expect(
      mockStore.updateMe({
        divisionId: 'BD50',
        districtId: 'BD5069',
        upazilaId: 'BD50100094',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_UPAZILA' })

    // City Corporation ID rejected as upazila
    expect(CITY_CORPORATIONS.length).toBeGreaterThan(0)
    await expect(
      mockStore.updateMe({
        divisionId: 'BD30',
        districtId: 'BD3026',
        upazilaId: CITY_CORPORATIONS[0].id,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_UPAZILA' })

    // UI cascading full location update (Dhaka BD30 -> Dhaka BD3026 -> Savar BD30260072)
    await renderSettingsRoute()
    const divisionSelect = container.querySelector('#settings-division') as HTMLSelectElement
    const districtSelect = container.querySelector('#settings-district') as HTMLSelectElement
    const upazilaSelect = container.querySelector('#settings-upazila') as HTMLSelectElement

    // Derived division for Bogura BD5010 starts at BD50
    expect(divisionSelect.value).toBe('BD50')
    expect(districtSelect.value).toBe('BD5010')

    await act(async () => {
      setReactSelectValue(divisionSelect, 'BD30')
    })
    expect(districtSelect.value).toBe('')
    await act(async () => {
      setReactSelectValue(districtSelect, 'BD3026')
    })
    await waitForCondition(() => upazilaSelect.options.length > 1)
    const savarOption = Array.from(upazilaSelect.options).find((opt) =>
      opt.textContent?.toLowerCase().includes('savar'),
    )
    expect(savarOption).toBeTruthy()
    await act(async () => {
      setReactSelectValue(upazilaSelect, savarOption!.value)
    })

    const profileForm = container.querySelectorAll('form')[0] as HTMLFormElement
    await act(async () => {
      profileForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Profile settings updated.')),
    )

    const updatedKarim = await mockStore.getCurrentUser()
    expect(updatedKarim.divisionId).toBe('BD30')
    expect(updatedKarim.districtId).toBe('BD3026')
    expect(updatedKarim.upazilaId).toBe(savarOption!.value)
    expect(updatedKarim.upazilaName).toBe(savarOption!.textContent)
    await authService.logout()

    // Consultant updating personal district/upazila preserves immutable serviceDistrictId/Name
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const updatedConsultant = await mockStore.updateMe({
      divisionId: 'BD30',
      districtId: 'BD3026',
      upazilaId: savarOption!.value,
    })
    expect(updatedConsultant.districtId).toBe('BD3026')
    expect(updatedConsultant.upazilaId).toBe(savarOption!.value)
    expect(updatedConsultant.serviceDistrictId).toBe('BD5081')
    expect(updatedConsultant.serviceDistrictName).toBe('Rajshahi')
  })

  it('6–11. validates password toggles, empty/short/same/mismatched passwords, wrong current password, and double-submit lock without invalidating session on failure', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await renderSettingsRoute()

    const currentInput = container.querySelector('#current-password') as HTMLInputElement
    const newInput = container.querySelector('#new-password') as HTMLInputElement
    const confirmInput = container.querySelector('#confirm-new-password') as HTMLInputElement
    const passwordForm = container.querySelectorAll('form')[1] as HTMLFormElement

    // 6. Password visibility toggles
    const toggleCurrent = container.querySelector(
      'button[aria-label="Show current password"]',
    ) as HTMLButtonElement
    const toggleNew = container.querySelector(
      'button[aria-label="Show new password"]',
    ) as HTMLButtonElement
    const toggleConfirm = container.querySelector(
      'button[aria-label="Show confirmation password"]',
    ) as HTMLButtonElement

    expect(currentInput.type).toBe('password')
    expect(newInput.type).toBe('password')
    expect(confirmInput.type).toBe('password')
    await act(async () => {
      toggleCurrent.click()
      toggleNew.click()
      toggleConfirm.click()
    })
    expect(currentInput.type).toBe('text')
    expect(newInput.type).toBe('text')
    expect(confirmInput.type).toBe('text')

    const changeSpy = vi.spyOn(userService, 'changePassword')

    // 7. Empty current password
    await act(async () => {
      setReactInputValue(currentInput, '')
      setReactInputValue(newInput, 'ValidPass2026!')
      setReactInputValue(confirmInput, 'ValidPass2026!')
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Please enter your current password.')
    expect(changeSpy).not.toHaveBeenCalled()

    // 8. Invalid new password (< 8 chars)
    await act(async () => {
      setReactInputValue(currentInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(newInput, 'short')
      setReactInputValue(confirmInput, 'short')
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Password must be at least 8 characters long.')
    expect(changeSpy).not.toHaveBeenCalled()

    // 9. New password matching current password
    await act(async () => {
      setReactInputValue(currentInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(newInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(confirmInput, DEMO_LOGIN_HINT_PASSWORD)
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain(
      'New password must be different from your current password.',
    )
    expect(changeSpy).not.toHaveBeenCalled()

    // 10. Password confirmation mismatch
    await act(async () => {
      setReactInputValue(currentInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(newInput, 'NewFarmerPass2026!')
      setReactInputValue(confirmInput, 'DifferentPass2026!')
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('New passwords do not match.')
    expect(changeSpy).not.toHaveBeenCalled()

    // 13. Incorrect current password does NOT invalidate session
    await act(async () => {
      setReactInputValue(currentInput, 'WrongCurrentPassword!')
      setReactInputValue(newInput, 'NewFarmerPass2026!')
      setReactInputValue(confirmInput, 'NewFarmerPass2026!')
    })
    await act(async () => {
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Current password is incorrect.')),
    )
    expect(getPath(container)).toBe('/profile/settings')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toContain(
      'user-farmer-karim',
    )
    expect(getStoredAccessToken()).not.toBeNull()

    // 11. Duplicate submission prevention while in flight
    let resolvePending!: () => void
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve
    })
    changeSpy.mockReturnValueOnce(pendingPromise)

    await act(async () => {
      setReactInputValue(currentInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(newInput, 'NewFarmerPass2026!')
      setReactInputValue(confirmInput, 'NewFarmerPass2026!')
    })
    await act(async () => {
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(changeSpy).toHaveBeenCalledTimes(2) // 1 earlier wrong-pw + 1 current attempt (not 2)
    const submitBtn = passwordForm.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)
    expect(submitBtn.textContent).toContain('Updating...')

    await act(async () => {
      resolvePending()
    })
    await waitForCondition(() => !submitBtn.disabled)
  })

  it('12, 14 & 15. rotates current session, invalidates all previous session versions/tokens without stale UI, supports consultant email password changes, preserves unrelated accounts/data, and keeps Admin out of /profile/settings', async () => {
    const initialState = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    const initialPostsCount = initialState.posts.length
    const initialUsersCount = initialState.users.length

    // 1. Farmer logs in -> captures pre-change session & token (v1)
    await authService.login({
      phoneNumber: '+8801700000102',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const preChangeSessionRaw = window.localStorage.getItem(
      MOCK_SESSION_STORAGE_KEY,
    ) as string
    const preChangeToken = getStoredAccessToken()
    expect(JSON.parse(preChangeSessionRaw).sessionVersion).toBe(1)
    expect(preChangeToken).toContain('.v1.')

    await renderSettingsRoute()

    const currentInput = container.querySelector('#current-password') as HTMLInputElement
    const newInput = container.querySelector('#new-password') as HTMLInputElement
    const confirmInput = container.querySelector(
      '#confirm-new-password',
    ) as HTMLInputElement
    const passwordForm = container.querySelectorAll('form')[1] as HTMLFormElement

    await act(async () => {
      setReactInputValue(currentInput, DEMO_LOGIN_HINT_PASSWORD)
      setReactInputValue(newInput, 'RahimaStrong2026!')
      setReactInputValue(confirmInput, 'RahimaStrong2026!')
    })
    await act(async () => {
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Password updated.')),
    )

    // Sensitive password inputs cleared and rotated to sessionVersion 2
    expect(currentInput.value).toBe('')
    expect(newInput.value).toBe('')
    expect(confirmInput.value).toBe('')
    const rotatedSession = JSON.parse(
      window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY) as string,
    )
    expect(rotatedSession.sessionVersion).toBe(2)
    expect(getStoredAccessToken()).toContain('.v2.')

    // Pre-change stale token (v1) is rejected and clears session immediately
    setStoredAccessToken(preChangeToken)
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_INVALIDATED',
    })
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

    // Pre-change stale persisted session (v1) is rejected on restore -> UI does not show authenticated content
    window.localStorage.setItem(MOCK_SESSION_STORAGE_KEY, preChangeSessionRaw)
    await remountSettingsRoute('/profile/settings')
    expect(getPath(container)).toBe('/login')
    expect(container.textContent).not.toContain('Save profile changes')
    expect(window.localStorage.getItem(MOCK_SESSION_STORAGE_KEY)).toBeNull()

    // Old password fails; new password succeeds
    await expect(
      mockStore.login({
        phoneNumber: '+8801700000102',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401 })
    const relogin = await mockStore.login({
      phoneNumber: '01700000102',
      password: 'RahimaStrong2026!',
    })
    expect(relogin.user.id).toBe('user-farmer-rahima')
    await mockStore.logout()

    // 2. Consultant email-based password change rotates session and invalidates old token
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const oldConsultantToken = getStoredAccessToken()
    await userService.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'NusratStrong2026!',
    })
    expect(getStoredAccessToken()).toContain('.v2.')
    setStoredAccessToken(oldConsultantToken)
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_INVALIDATED',
    })
    const consultantRelogin = await mockStore.login({
      email: 'nusrat@leaflens.demo',
      password: 'NusratStrong2026!',
    })
    expect(consultantRelogin.user.id).toBe('user-consultant-nusrat')
    await mockStore.logout()

    // 3. Unrelated user & platform data remain intact
    const stateAfter = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(stateAfter.posts.length).toBe(initialPostsCount)
    expect(stateAfter.users.length).toBe(initialUsersCount)
    const karimStillWorks = await mockStore.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(karimStillWorks.user.id).toBe('user-farmer-karim')
    await mockStore.logout()

    // 4. Admin still has no /profile/settings access in Stage 3.5A (redirects to /admin)
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await remountSettingsRoute('/profile/settings')
    expect(getPath(container)).toBe('/admin')
  })
})
