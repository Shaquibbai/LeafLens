import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dialog } from '../../../components/ui/dialog'
import { AuthProvider } from '../../../context/AuthContext'
import { mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { AppRoutes } from '../../../routes/AppRouter'
import { setStoredAccessToken } from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import { postService } from '../../../services/postService'
import { userService } from '../../../services/userService'
import type { PublicUserProfile } from '../../../types/auth'
import { CommunityFeedPage } from '../CommunityFeedPage'
import { PublicProfilePage } from '../PublicProfilePage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
    throw new Error('Timed out waiting for Stage 3.6 condition')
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

function DialogHarness() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} id="open-dialog-btn">
        Open dialog
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Accessible dialog"
        description="Test keyboard trap"
      >
        <input id="dialog-first-input" placeholder="Inside dialog" />
        <button type="button" id="dialog-confirm-btn" onClick={() => setOpen(false)}>
          Confirm
        </button>
      </Dialog>
    </div>
  )
}

describe('Stage 3.6 — Final Frontend Polish', () => {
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

  it('supports CommunityFeedPage Load more pagination, prevents duplicate requests/posts, handles errors, and resets cleanly on filter change', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    const realGetPosts = postService.getPosts.bind(postService)
    const getPostsSpy = vi.spyOn(postService, 'getPosts')

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/community']}>
          <AuthProvider>
            <CommunityFeedPage pageSize={2} />
          </AuthProvider>
        </MemoryRouter>,
      )
    })

    await waitForCondition(() => container.querySelectorAll('article').length === 2)
    expect(container.textContent).toContain('Showing 2 of 5 observations')

    // Rapid double-click triggers only 1 request for page 2
    const loadMoreBtn1 = clickButtonByText(container, 'Load more observations')
    await act(async () => {
      loadMoreBtn1.click()
      loadMoreBtn1.click()
    })
    await waitForCondition(() => container.querySelectorAll('article').length === 4)
    expect(getPostsSpy).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('Showing 4 of 5 observations')

    // Load page 3 -> reaches end of results without duplicates
    await act(async () => {
      clickButtonByText(container, 'Load more observations').click()
    })
    await waitForCondition(() => container.querySelectorAll('article').length === 5)
    expect(
      container.querySelector('[data-testid="feed-end-of-results"]')?.textContent,
    ).toContain('Showing all 5 matching observations.')

    // Verify all 5 loaded articles are unique post links
    const renderedPostHrefs = Array.from(
      container.querySelectorAll('article h2 a'),
    ).map((a) => a.getAttribute('href'))
    expect(new Set(renderedPostHrefs).size).toBe(5)

    // Search change resets pagination to page 1 cleanly
    const searchInput = container.querySelector('#community-search') as HTMLInputElement
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set
    await act(async () => {
      valueSetter?.call(searchInput, 'Potato')
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await waitForCondition(() =>
      Boolean(
        container
          .querySelector('[data-testid="feed-end-of-results"]')
          ?.textContent?.includes('Showing all 2 matching observations.'),
      ),
    )
    expect(getPostsSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, search: 'Potato' }),
    )
    expect(container.querySelectorAll('article')).toHaveLength(2)

    await act(async () => {
      valueSetter?.call(searchInput, '')
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Showing 2 of 5 observations')),
    )

    // Overlapping page items are deduplicated by post.id when appending page 2
    const page1Snapshot = await realGetPosts({ page: 1, limit: 2, status: 'ALL' })
    const page2Snapshot = await realGetPosts({ page: 2, limit: 2, status: 'ALL' })
    getPostsSpy.mockResolvedValueOnce({
      ...page2Snapshot,
      items: [page1Snapshot.items[0], ...page2Snapshot.items],
    })
    await act(async () => {
      clickButtonByText(container, 'Load more observations').click()
    })
    await waitForCondition(() => container.querySelectorAll('article').length === 4)
    const afterOverlapHrefs = Array.from(
      container.querySelectorAll('article h2 a'),
    ).map((a) => a.getAttribute('href'))
    expect(new Set(afterOverlapHrefs).size).toBe(4)

    // Filter change resets pagination to page 1 and does not keep previous filter results
    await act(async () => {
      clickButtonByText(container, 'Confirmed').click()
    })
    await waitForCondition(() =>
      Boolean(
        container
          .querySelector('[data-testid="feed-end-of-results"]')
          ?.textContent?.includes('Showing all 1 matching observation.'),
      ),
    )
    expect(container.querySelectorAll('article')).toHaveLength(1)

    // Error when loading page 2 preserves already-loaded page 1 posts and supports retry
    await act(async () => {
      clickButtonByText(container, 'All').click()
    })
    await waitForCondition(() => container.querySelectorAll('article').length === 2)

    getPostsSpy.mockImplementationOnce(async () => {
      throw new Error('Temporary feed pagination error')
    })

    await act(async () => {
      clickButtonByText(container, 'Load more observations').click()
    })
    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Temporary feed pagination error')),
    )
    expect(container.querySelectorAll('article')).toHaveLength(2)

    getPostsSpy.mockImplementation(realGetPosts)
    await act(async () => {
      clickButtonByText(container, 'Load more observations').click()
    })
    await waitForCondition(() => container.querySelectorAll('article').length === 4)
  })

  it('ignores late responses from superseded filter/page requests so stale results never append', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    const realGetPosts = postService.getPosts.bind(postService)
    let resolveSlowPage2!: (value: Awaited<ReturnType<typeof realGetPosts>>) => void
    const slowPage2Promise = new Promise<Awaited<ReturnType<typeof realGetPosts>>>(
      (resolve) => {
        resolveSlowPage2 = resolve
      },
    )

    const spy = vi.spyOn(postService, 'getPosts')

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/community']}>
          <AuthProvider>
            <CommunityFeedPage pageSize={2} />
          </AuthProvider>
        </MemoryRouter>,
      )
    })
    await waitForCondition(() => container.querySelectorAll('article').length === 2)

    // Trigger page 2 load that stays in flight
    spy.mockImplementationOnce(async () => slowPage2Promise)
    await act(async () => {
      clickButtonByText(container, 'Load more observations').click()
    })

    // While page 2 is still pending, switch status filter to Confirmed
    spy.mockImplementation(realGetPosts)
    await act(async () => {
      clickButtonByText(container, 'Confirmed').click()
    })
    await waitForCondition(() =>
      Boolean(
        container
          .querySelector('[data-testid="feed-end-of-results"]')
          ?.textContent?.includes('Showing all 1 matching observation.'),
      ),
    )

    // Now resolve the old page 2 promise — must NOT append stale items
    const stalePage2 = await realGetPosts({ page: 2, limit: 2, status: 'ALL' })
    await act(async () => {
      resolveSlowPage2(stalePage2)
      await Promise.resolve()
    })
    await flushAsync(40)

    expect(container.querySelectorAll('article')).toHaveLength(1)
  })

  it('displays accurate role badges on PublicProfilePage for ADMIN, CONSULTANT, FARMER, and unknown roles without leaking private info', async () => {
    await authService.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    const renderPublicProfile = async (userId: string) => {
      await act(async () => {
        root!.render(
          <MemoryRouter key={userId} initialEntries={[`/users/${userId}`]}>
            <AuthProvider>
              <Routes>
                <Route path="/users/:userId" element={<PublicProfilePage />} />
              </Routes>
            </AuthProvider>
          </MemoryRouter>,
        )
      })
    }

    // 1. Admin profile -> Administrator (NOT Farmer), no staff email leaked
    await renderPublicProfile('user-admin-staff')
    await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Mahmudul Haque')))
    expect(container.textContent).toContain('Administrator')
    expect(container.textContent).not.toContain('Farmer')
    expect(container.textContent).not.toContain('admin@leaflens.demo')

    // 2. Consultant profile -> Verified Consultant
    await renderPublicProfile('user-consultant-nusrat')
    await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Dr. Nusrat Jahan')))
    expect(container.textContent).toContain('Verified consultant')
    expect(container.textContent).not.toContain('nusrat@leaflens.demo')

    // 3. Farmer profile -> Farmer
    await renderPublicProfile('user-farmer-karim')
    await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Abdul Karim')))
    expect(container.textContent).toContain('Farmer')
    expect(container.textContent).not.toContain('+8801700000101')

    // 4. Unknown/unsupported role -> safe fallback without crashing
    vi.spyOn(userService, 'getPublicProfile').mockResolvedValueOnce({
      id: 'user-unknown-role',
      name: 'Guest Reviewer',
      role: 'AUDITOR' as unknown as PublicUserProfile['role'],
      mainCropIds: [],
      createdAt: '2025-01-01T00:00:00.000Z',
    })
    await renderPublicProfile('user-unknown-role')
    await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Guest Reviewer')))
    expect(container.textContent).toContain('Community member')
  })

  it('keeps /map placeholder clearly marked as planned for Phase 4', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/map']}>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>,
      )
    })

    await waitForCondition(() =>
      Boolean(container.textContent?.includes('Planned for Phase 4')),
    )
    expect(container.textContent).toContain('not yet available in this release')
    expect(container.querySelector('main a[href="/community"]')?.textContent).toContain(
      'Back to community',
    )
  })

  it('traps Tab/Shift+Tab keyboard focus inside Dialog and restores focus on Escape close', async () => {
    await act(async () => {
      root!.render(<DialogHarness />)
    })

    const openBtn = container.querySelector('#open-dialog-btn') as HTMLButtonElement
    await act(async () => {
      openBtn.focus()
      openBtn.click()
    })

    await waitForCondition(() => Boolean(container.querySelector('[role="dialog"]')))
    const dialogEl = container.querySelector('[role="dialog"]') as HTMLElement
    expect(dialogEl.getAttribute('aria-modal')).toBe('true')
    const labelledById = dialogEl.getAttribute('aria-labelledby')
    const describedById = dialogEl.getAttribute('aria-describedby')
    expect(labelledById).toBeTruthy()
    expect(describedById).toBeTruthy()
    expect(document.getElementById(labelledById!)?.textContent).toBe('Accessible dialog')
    expect(document.getElementById(describedById!)?.textContent).toBe('Test keyboard trap')

    const closeBtn = container.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement
    const confirmBtn = container.querySelector('#dialog-confirm-btn') as HTMLButtonElement
    expect(document.activeElement).toBe(closeBtn)

    // Shift+Tab from first focusable element wraps to last focusable element
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(confirmBtn)

    // Tab from last focusable element wraps back to first focusable element
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(document.activeElement).toBe(closeBtn)

    // Escape closes dialog and restores focus to the trigger button
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await waitForCondition(() => container.querySelector('[role="dialog"]') === null)
    expect(document.activeElement).toBe(openBtn)

    // Reopen and close via close button also restores focus
    await act(async () => {
      openBtn.click()
    })
    await waitForCondition(() => Boolean(container.querySelector('[role="dialog"]')))
    await act(async () => {
      ;(container.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement).click()
    })
    await waitForCondition(() => container.querySelector('[role="dialog"]') === null)
    expect(document.activeElement).toBe(openBtn)
  })
})
