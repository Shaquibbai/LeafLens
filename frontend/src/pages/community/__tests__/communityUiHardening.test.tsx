import { act, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReportContentDialog } from '../../../components/community/ReportContentDialog'
import { AuthContext, type AuthContextValue } from '../../../context/authContextValue'
import { CommunityLayout } from '../../../layouts/CommunityLayout'
import { mockStore } from '../../../mocks/mockStore'
import type { AuthUser } from '../../../types/auth'
import { AccountSettingsPage } from '../AccountSettingsPage'
import { CommunityFeedPage } from '../CommunityFeedPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const baseFarmer: AuthUser = {
  id: 'user-farmer-rahima',
  name: 'Rahima Begum',
  email: 'rahima@leaflens.demo',
  role: 'FARMER',
  districtId: 'BD5010',
  districtName: 'Bogura',
  mainCropIds: ['potato'],
  contactInfo: '01711-000001',
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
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

function setReactTextareaValue(textarea: HTMLTextAreaElement, nextValue: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )
  descriptor?.set?.call(textarea, nextValue)
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
  textarea.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Stage 1 — UI Hardening (ReportContentDialog & AccountSettingsPage)', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
  })

  it('keeps ReportContentDialog open with visible ErrorBanner when submission rejects', async () => {
    const onClose = vi.fn()
    const onSubmit = vi
      .fn()
      .mockRejectedValue(new Error('You have already reported this observation.'))

    await act(async () => {
      root = createRoot(container)
      root.render(
        <ReportContentDialog
          open
          targetLabel="observation"
          onClose={onClose}
          onSubmit={onSubmit}
        />,
      )
    })

    const detailsField = document.getElementById('report-details') as HTMLTextAreaElement
    expect(detailsField).not.toBeNull()

    await act(async () => {
      setReactTextareaValue(detailsField, 'Duplicate post warning')
    })

    const form = detailsField.closest('form') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('You have already reported this observation.')
    expect((document.getElementById('report-details') as HTMLTextAreaElement).value).toBe(
      'Duplicate post warning',
    )
  })

  it('synchronizes AccountSettingsPage when user updates externally without overwriting active unsaved edits', async () => {
    let externalSetUser: ((next: AuthUser | null) => void) | null = null

    function TestAuthHarness({ children }: { children: ReactNode }) {
      const [user, setUser] = useState<AuthUser | null>(baseFarmer)
      externalSetUser = setUser
      const value: AuthContextValue = {
        user,
        isLoading: false,
        isAuthenticated: Boolean(user),
        isFarmer: user?.role === 'FARMER',
        isConsultant: user?.role === 'CONSULTANT',
        isAdmin: user?.role === 'ADMIN',
        login: async () => baseFarmer,
        registerFarmer: async () => baseFarmer,
        submitConsultantApplication: async () => {
          throw new Error('unused')
        },
        logout: async () => undefined,
        refreshUser: async () => undefined,
        setUser: (next) => setUser(next),
      }
      return (
        <MemoryRouter>
          <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
        </MemoryRouter>
      )
    }

    await act(async () => {
      root = createRoot(container)
      root.render(
        <TestAuthHarness>
          <AccountSettingsPage />
        </TestAuthHarness>,
      )
    })

    const nameInput = () =>
      container.querySelector('#settings-name') as HTMLInputElement
    const contactInput = () =>
      container.querySelector('#settings-contact') as HTMLInputElement

    expect(nameInput().value).toBe('Rahima Begum')
    expect(contactInput().value).toBe('01711-000001')

    // 1. External user refresh updates clean fields immediately
    await act(async () => {
      externalSetUser?.({
        ...baseFarmer,
        name: 'Rahima Akter',
        contactInfo: '01888-222333',
      })
    })
    expect(nameInput().value).toBe('Rahima Akter')
    expect(contactInput().value).toBe('01888-222333')

    // 2. User edits Full name locally; subsequent user refresh must preserve unsaved Full name
    await act(async () => {
      setReactInputValue(nameInput(), 'Rahima Unsaved Draft')
    })
    expect(nameInput().value).toBe('Rahima Unsaved Draft')

    await act(async () => {
      externalSetUser?.({
        ...baseFarmer,
        name: 'Server Overwrite Name',
        contactInfo: '01999-444555',
      })
    })

    expect(nameInput().value).toBe('Rahima Unsaved Draft')
    expect(contactInput().value).toBe('01999-444555')
  })

  it('removes redundant Share an observation header button from CommunityFeedPage while keeping Create Post navigation', async () => {
    window.localStorage.clear()
    mockStore.resetDemoData()

    const value: AuthContextValue = {
      user: baseFarmer,
      isLoading: false,
      isAuthenticated: true,
      isFarmer: true,
      isConsultant: false,
      isAdmin: false,
      login: async () => baseFarmer,
      registerFarmer: async () => baseFarmer,
      submitConsultantApplication: async () => {
        throw new Error('unused')
      },
      logout: async () => undefined,
      refreshUser: async () => undefined,
      setUser: () => undefined,
    }

    await act(async () => {
      root = createRoot(container)
      root.render(
        <MemoryRouter initialEntries={['/community']}>
          <AuthContext.Provider value={value}>
            <Routes>
              <Route element={<CommunityLayout />}>
                <Route path="/community" element={<CommunityFeedPage />} />
                <Route path="/posts/create" element={<div>CREATE_POST_PAGE</div>} />
              </Route>
            </Routes>
          </AuthContext.Provider>
        </MemoryRouter>,
      )
    })

    expect(container.textContent).not.toContain('Share an observation')
    const createPostLinks = Array.from(
      container.querySelectorAll('a[href="/posts/create"]'),
    )
    expect(createPostLinks.length).toBeGreaterThanOrEqual(1)
    expect(createPostLinks.some((a) => a.textContent?.includes('Create Post'))).toBe(true)
  })
})
