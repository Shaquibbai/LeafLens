import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { setStoredAccessToken } from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import { LoginPage } from '../LoginPage'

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

async function flushAsync(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 2000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await flushAsync(25)
  }
  if (!predicate()) {
    throw new Error('Timed out waiting for async UI condition')
  }
}

function renderLoginPage(root: Root, initialEntry = '/login', routerKey = initialEntry) {
  return act(async () => {
    root.render(
      <MemoryRouter key={routerKey} initialEntries={[initialEntry]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/community" element={<div>COMMUNITY_DASHBOARD</div>} />
            <Route path="/admin" element={<div>ADMIN_DASHBOARD</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
  })
}

async function selectRoleTab(container: HTMLElement, label: 'Farmer' | 'Consultant' | 'Admin') {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(label),
  ) as HTMLButtonElement
  expect(btn).toBeTruthy()
  await act(async () => {
    btn.click()
  })
}

describe('Stage 3.1 — Role-Based LoginPage UI', () => {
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

  it('submits a normalized phone-based LoginPayload for farmers and navigates to community', async () => {
    const loginSpy = vi.spyOn(authService, 'login')
    await renderLoginPage(root!)

    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '01700-000101',
      )
      setReactInputValue(
        container.querySelector('#login-password') as HTMLInputElement,
        DEMO_LOGIN_HINT_PASSWORD,
      )
    })

    const form = container.querySelector('form') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitForCondition(() => Boolean(container.textContent?.includes('COMMUNITY_DASHBOARD')))

    expect(loginSpy).toHaveBeenCalledTimes(1)
    expect(loginSpy).toHaveBeenCalledWith({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
  })

  it('submits an email-based LoginPayload for approved consultants and admins', async () => {
    const loginSpy = vi.spyOn(authService, 'login')
    await renderLoginPage(root!)

    // Consultant login
    await selectRoleTab(container, 'Consultant')
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        '  nusrat@leaflens.demo  ',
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
    await waitForCondition(() => Boolean(container.textContent?.includes('COMMUNITY_DASHBOARD')))

    expect(loginSpy).toHaveBeenCalledWith({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    // Re-render fresh login page for Admin test
    await mockStore.logout()
    setStoredAccessToken(null)
    await renderLoginPage(root!, '/login', 'admin-login-test')
    await selectRoleTab(container, 'Admin')

    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'admin@leaflens.demo',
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
    await waitForCondition(() => Boolean(container.textContent?.includes('ADMIN_DASHBOARD')))

    expect(loginSpy).toHaveBeenLastCalledWith({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
  })

  it('validates empty required fields, invalid farmer phone numbers (including emails), and invalid emails', async () => {
    const loginSpy = vi.spyOn(authService, 'login')
    await renderLoginPage(root!)
    const form = container.querySelector('form') as HTMLFormElement

    // 1. Empty farmer phone
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Please enter your Bangladeshi phone number.')

    // 2. Email entered in farmer phone field -> rejected cleanly
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        'karim@leaflens.demo',
      )
      setReactInputValue(
        container.querySelector('#login-password') as HTMLInputElement,
        DEMO_LOGIN_HINT_PASSWORD,
      )
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Please enter a valid Bangladeshi phone number')

    // 3. Valid farmer phone + empty password -> rejected
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '01700000101',
      )
      setReactInputValue(container.querySelector('#login-password') as HTMLInputElement, '')
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Please enter your password.')

    // 4. Invalid email in Consultant mode
    await selectRoleTab(container, 'Consultant')
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'not-an-email',
      )
      setReactInputValue(
        container.querySelector('#login-password') as HTMLInputElement,
        DEMO_LOGIN_HINT_PASSWORD,
      )
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Please enter a valid email address.')

    // 5. Empty email in Admin mode
    await selectRoleTab(container, 'Admin')
    await act(async () => {
      setReactInputValue(container.querySelector('#login-email') as HTMLInputElement, '')
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Please enter your email address.')

    expect(loginSpy).not.toHaveBeenCalled()
  })

  it('preserves entered identifier, clears password on failed login, and blocks pending consultant applications and role mismatches', async () => {
    await renderLoginPage(root!)

    // 1. Incorrect password for farmer -> shows error, keeps phone, clears password
    const phoneInput = container.querySelector('#login-phone') as HTMLInputElement
    const passwordInput = container.querySelector('#login-password') as HTMLInputElement
    await act(async () => {
      setReactInputValue(phoneInput, '01700000101')
      setReactInputValue(passwordInput, 'WrongPassword99!')
    })
    await act(async () => {
      (container.querySelector('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await waitForCondition(() => Boolean(container.textContent?.includes('Invalid phone number or password.')))
    expect((container.querySelector('#login-phone') as HTMLInputElement).value).toBe('01700000101')
    expect((container.querySelector('#login-password') as HTMLInputElement).value).toBe('')

    // 2. Pending consultant application cannot authenticate
    await selectRoleTab(container, 'Consultant')
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'farhana.applicant@leaflens.demo',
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
      Boolean(container.textContent?.includes('currently under administrator review')),
    )
    expect((container.querySelector('#login-email') as HTMLInputElement).value).toBe(
      'farhana.applicant@leaflens.demo',
    )
    expect((container.querySelector('#login-password') as HTMLInputElement).value).toBe('')
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })

    // 3. Admin email on Consultant tab is rejected and does not remain logged in
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-email') as HTMLInputElement,
        'admin@leaflens.demo',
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
      Boolean(container.textContent?.includes('belongs to an administrator account')),
    )
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })
  })

  it('prevents duplicate submissions while a request is in progress and toggles password visibility', async () => {
    let resolveLogin!: (session: Awaited<ReturnType<typeof mockStore.login>>) => void
    const pendingPromise = new Promise<Awaited<ReturnType<typeof mockStore.login>>>((resolve) => {
      resolveLogin = resolve
    })
    const loginSpy = vi.spyOn(authService, 'login').mockReturnValue(pendingPromise)

    await renderLoginPage(root!)

    // Password visibility toggle
    const passwordInput = container.querySelector('#login-password') as HTMLInputElement
    const toggleBtn = container.querySelector(
      'button[aria-label="Show password"]',
    ) as HTMLButtonElement
    expect(passwordInput.type).toBe('password')
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false')

    await act(async () => {
      toggleBtn.click()
    })
    expect(passwordInput.type).toBe('text')
    const hideBtn = container.querySelector(
      'button[aria-label="Hide password"]',
    ) as HTMLButtonElement
    expect(hideBtn.getAttribute('aria-pressed')).toBe('true')

    await act(async () => {
      hideBtn.click()
    })
    expect(passwordInput.type).toBe('password')

    // Fill farmer credentials and submit twice rapidly
    await act(async () => {
      setReactInputValue(
        container.querySelector('#login-phone') as HTMLInputElement,
        '+8801700000101',
      )
      setReactInputValue(passwordInput, DEMO_LOGIN_HINT_PASSWORD)
    })

    const form = container.querySelector('form') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(loginSpy).toHaveBeenCalledTimes(1)
    const submitBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)
    expect(submitBtn.textContent).toContain('Logging in...')

    // Resolve login cleanly
    const realSession = await mockStore.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await act(async () => {
      resolveLogin(realSession)
    })
    await waitForCondition(() => Boolean(container.textContent?.includes('COMMUNITY_DASHBOARD')))
  })

  it('populates role-appropriate demo credentials (phone for farmers, email for consultants and admins)', async () => {
    await renderLoginPage(root!)

    // Farmer demo quick-fill uses seeded phone number
    const karimBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Abdul Karim'),
    ) as HTMLButtonElement
    expect(karimBtn.textContent).toContain('+8801700000101')
    await act(async () => {
      karimBtn.click()
    })
    expect((container.querySelector('#login-phone') as HTMLInputElement).value).toBe(
      '+8801700000101',
    )
    expect((container.querySelector('#login-password') as HTMLInputElement).value).toBe(
      DEMO_LOGIN_HINT_PASSWORD,
    )

    // Consultant demo quick-fill uses seeded email
    await selectRoleTab(container, 'Consultant')
    const nusratBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Dr. Nusrat Jahan'),
    ) as HTMLButtonElement
    expect(nusratBtn.textContent).toContain('nusrat@leaflens.demo')
    await act(async () => {
      nusratBtn.click()
    })
    expect((container.querySelector('#login-email') as HTMLInputElement).value).toBe(
      'nusrat@leaflens.demo',
    )
    expect((container.querySelector('#login-password') as HTMLInputElement).value).toBe(
      DEMO_LOGIN_HINT_PASSWORD,
    )

    // Admin demo quick-fill uses seeded email
    await selectRoleTab(container, 'Admin')
    const adminBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mahmudul Haque'),
    ) as HTMLButtonElement
    expect(adminBtn.textContent).toContain('admin@leaflens.demo')
    await act(async () => {
      adminBtn.click()
    })
    expect((container.querySelector('#login-email') as HTMLInputElement).value).toBe(
      'admin@leaflens.demo',
    )
    expect((container.querySelector('#login-password') as HTMLInputElement).value).toBe(
      DEMO_LOGIN_HINT_PASSWORD,
    )

    // Keeps only the role-selector Admin entry point and removes duplicate Administrator login link
    expect(container.querySelector('a[href="/admin/login"]')).toBeNull()
    expect(container.textContent).not.toContain('Administrator login')
  })
})
