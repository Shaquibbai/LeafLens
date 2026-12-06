import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../context/AuthContext'
import { mockStore } from '../../../mocks/mockStore'
import { setStoredAccessToken } from '../../../services/apiClient'
import { RegisterPage } from '../RegisterPage'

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

function setReactSelectValue(select: HTMLSelectElement, nextValue: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  )
  descriptor?.set?.call(select, nextValue)
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

async function flushAsync(ms = 120) {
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
    throw new Error('Timed out waiting for async UI state update')
  }
}

function renderRegisterPage(root: Root, initialMode: 'FARMER' | 'CONSULTANT' = 'FARMER') {
  return act(async () => {
    root.render(
      <MemoryRouter initialEntries={[initialMode === 'CONSULTANT' ? '/apply-consultant' : '/register']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/register"
              element={<RegisterPage initialMode={initialMode} />}
            />
            <Route
              path="/apply-consultant"
              element={<RegisterPage initialMode="CONSULTANT" />}
            />
            <Route path="/community" element={<div>COMMUNITY_LANDING</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
  })
}

describe('Stage 2 — RegisterPage UI (Farmer OTP Flow & Consultant Preservation)', () => {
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

  it('blocks submission before OTP verification, invalidates verification on phone change, enforces Division -> District -> Upazila cascading, and completes farmer registration without console OTP logging', async () => {
    const consoleLogSpy = vi.spyOn(console, 'log')
    await renderRegisterPage(root!, 'FARMER')

    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Create farmer account'),
    ) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)
    expect(
      container.querySelector('[data-testid="phone-verification-status"]')?.textContent,
    ).toContain('Not verified')

    // Fill personal info (without optional email)
    const nameInput = container.querySelector('#register-name') as HTMLInputElement
    const phoneInput = container.querySelector('#register-phone') as HTMLInputElement
    await act(async () => {
      setReactInputValue(nameInput, 'Hashem Ali')
      setReactInputValue(phoneInput, '01766-112233')
    })

    // Request simulated OTP and verify via UI without logging OTP to console
    const sendOtpBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Send OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      sendOtpBtn.click()
    })
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="simulated-otp-code"]')?.textContent),
    )

    const simulatedCodeEl = container.querySelector('[data-testid="simulated-otp-code"]')
    expect(simulatedCodeEl?.textContent).toMatch(/^\d{6}$/)
    const simulatedCode = simulatedCodeEl!.textContent!
    expect(consoleLogSpy).not.toHaveBeenCalled()

    const otpInput = container.querySelector('#register-otp') as HTMLInputElement
    await act(async () => {
      setReactInputValue(otpInput, simulatedCode)
    })
    const verifyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verify OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      verifyBtn.click()
    })
    await waitForCondition(() =>
      Boolean(
        container
          .querySelector('[data-testid="phone-verification-status"]')
          ?.textContent?.includes('Verified:'),
      ),
    )

    expect(
      container.querySelector('[data-testid="phone-verification-status"]')?.textContent,
    ).toContain('Verified: +8801766112233')
    expect(submitBtn.disabled).toBe(false)

    // Changing the phone number after verification invalidates verification & disables submit
    await act(async () => {
      setReactInputValue(phoneInput, '01766-112244')
    })
    expect(
      container.querySelector('[data-testid="phone-verification-status"]')?.textContent,
    ).toContain('Not verified')
    expect(submitBtn.disabled).toBe(true)

    // Re-verify the new number
    const sendOtpAgainBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Send OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      sendOtpAgainBtn.click()
    })
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="simulated-otp-code"]')?.textContent),
    )
    const secondCodeEl = container.querySelector('[data-testid="simulated-otp-code"]')
    expect(secondCodeEl?.textContent).toMatch(/^\d{6}$/)
    const secondCode = secondCodeEl!.textContent!
    const otpInput2 = container.querySelector('#register-otp') as HTMLInputElement
    await act(async () => {
      setReactInputValue(otpInput2, secondCode)
    })
    const verifyBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verify OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      verifyBtn2.click()
    })
    await waitForCondition(() => !submitBtn.disabled)
    expect(submitBtn.disabled).toBe(false)

    // Division -> District -> Upazila cascading & clearing behavior
    const divSelect = container.querySelector('#register-division') as HTMLSelectElement
    const distSelect = container.querySelector('#register-district') as HTMLSelectElement
    const upzSelect = container.querySelector('#register-upazila') as HTMLSelectElement
    expect(distSelect.disabled).toBe(true)

    await act(async () => {
      setReactSelectValue(divSelect, 'BD50') // Rajshahi
    })
    expect(distSelect.disabled).toBe(false)
    await act(async () => {
      setReactSelectValue(distSelect, 'BD5010') // Bogura
    })
    await flushAsync(60)
    await act(async () => {
      setReactSelectValue(upzSelect, 'BD50100094') // Shibganj
    })

    // Changing division clears district and upazila
    await act(async () => {
      setReactSelectValue(divSelect, 'BD30') // Dhaka
    })
    expect(distSelect.value).toBe('')
    expect(upzSelect.value).toBe('')

    // Re-select Rajshahi -> Bogura -> Shibganj (preserving leading zero P-codes)
    await act(async () => {
      setReactSelectValue(divSelect, 'BD50')
    })
    await act(async () => {
      setReactSelectValue(distSelect, 'BD5010')
    })
    await flushAsync(60)
    await act(async () => {
      setReactSelectValue(upzSelect, 'BD50100094')
    })

    // Fill passwords & select a crop
    const passInput = container.querySelector('#register-password') as HTMLInputElement
    const confirmInput = container.querySelector(
      '#register-confirm-password',
    ) as HTMLInputElement
    const potatoBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Potato',
    ) as HTMLButtonElement

    await act(async () => {
      setReactInputValue(passInput, 'HashemPass2026!')
      setReactInputValue(confirmInput, 'HashemPass2026!')
      potatoBtn.click()
    })

    // Submit form -> completes registration and redirects to /community
    const form = container.querySelector('form') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await flushAsync(160)

    expect(container.textContent).toContain('COMMUNITY_LANDING')

    // Registered farmer can immediately log in via phone number
    await mockStore.logout()
    const session = await mockStore.login({
      phoneNumber: '01766112244',
      password: 'HashemPass2026!',
    })
    expect(session.user.name).toBe('Hashem Ali')
    expect(session.user.phoneNumber).toBe('+8801766112244')
    expect(session.user.email).toBeNull()
    expect(session.user.upazilaId).toBe('BD50100094')
  })

  it('requires consultant phone OTP verification, invalidates on phone change, and preserves pending application submission without creating an active session', async () => {
    await renderRegisterPage(root!, 'CONSULTANT')

    // Consultant mode keeps its own form without farmer-only upazila or confirm-password
    expect(container.querySelector('#register-upazila')).toBeNull()
    expect(container.querySelector('#register-confirm-password')).toBeNull()

    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Submit consultant application'),
    ) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)

    const phoneInput = container.querySelector('#register-phone') as HTMLInputElement
    await act(async () => {
      setReactInputValue(
        container.querySelector('#register-name') as HTMLInputElement,
        'Dr. Shireen Akter',
      )
      setReactInputValue(phoneInput, '01788-556677')
    })

    // Request and verify OTP for consultant phone
    const sendOtpBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Send OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      sendOtpBtn.click()
    })
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="simulated-otp-code"]')?.textContent),
    )

    const simEl1 = container.querySelector('[data-testid="simulated-otp-code"]')
    expect(simEl1?.textContent).toMatch(/^\d{6}$/)
    const code1 = simEl1!.textContent!

    await act(async () => {
      setReactInputValue(
        container.querySelector('#register-otp') as HTMLInputElement,
        code1,
      )
    })
    const verifyBtn1 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verify OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      verifyBtn1.click()
    })
    await waitForCondition(() =>
      Boolean(
        container
          .querySelector('[data-testid="phone-verification-status"]')
          ?.textContent?.includes('Verified:'),
      ),
    )

    expect(
      container.querySelector('[data-testid="phone-verification-status"]')?.textContent,
    ).toContain('Verified: +8801788556677')
    expect(submitBtn.disabled).toBe(false)

    // Changing consultant phone after verification invalidates verified state
    await act(async () => {
      setReactInputValue(phoneInput, '01788-556688')
    })
    expect(
      container.querySelector('[data-testid="phone-verification-status"]')?.textContent,
    ).toContain('Not verified')
    expect(submitBtn.disabled).toBe(true)

    // Re-verify new consultant phone number
    const sendOtpBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Send OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      sendOtpBtn2.click()
    })
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="simulated-otp-code"]')?.textContent),
    )

    const simEl2 = container.querySelector('[data-testid="simulated-otp-code"]')
    expect(simEl2?.textContent).toMatch(/^\d{6}$/)
    const code2 = simEl2!.textContent!

    await act(async () => {
      setReactInputValue(
        container.querySelector('#register-otp') as HTMLInputElement,
        code2,
      )
    })
    const verifyBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verify OTP'),
    ) as HTMLButtonElement
    await act(async () => {
      verifyBtn2.click()
    })
    await waitForCondition(() => !submitBtn.disabled)
    expect(submitBtn.disabled).toBe(false)

    await act(async () => {
      setReactInputValue(
        container.querySelector('#register-email') as HTMLInputElement,
        'shireen.consultant@leaflens.demo',
      )
      setReactInputValue(
        container.querySelector('#register-password') as HTMLInputElement,
        'ShireenPass2026!',
      )
      setReactSelectValue(
        container.querySelector('#register-district') as HTMLSelectElement,
        'BD5081',
      )
      setReactInputValue(
        container.querySelector('#consultant-designation') as HTMLInputElement,
        'Plant Pathologist',
      )
      setReactInputValue(
        container.querySelector('#consultant-organization') as HTMLInputElement,
        'BARI Rajshahi',
      )
      setReactInputValue(
        container.querySelector('#consultant-specialization') as HTMLInputElement,
        'Solanaceous crops',
      )
      setReactInputValue(
        container.querySelector('#consultant-experience') as HTMLInputElement,
        '7',
      )
      setReactInputValue(
        container.querySelector('#consultant-contact') as HTMLInputElement,
        'BARI Desk #12',
      )
    })

    // Attach supporting credential document via React onChange
    const fileInput = container.querySelector('#consultant-document') as HTMLInputElement
    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'shireen.pdf', {
      type: 'application/pdf',
    })
    Object.defineProperty(fileInput, 'files', { value: [pdfFile], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const form = container.querySelector('form') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitForCondition(() => Boolean(container.textContent?.includes('Application submitted')))

    // Consultant receives pending review receipt and NOT an active session
    expect(container.textContent).toContain('Application submitted')
    expect(container.textContent).toContain('shireen.consultant@leaflens.demo')
    expect(container.textContent).toContain('+8801788556688')
    await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })
  })
})
