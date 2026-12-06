import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../../context/authContextValue'
import { mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { RoleRoute } from '../../../routes/RouteGuards'
import { adminService } from '../../../services/adminService'
import { setStoredAccessToken } from '../../../services/apiClient'
import type { AdminAuditLogEntry, FlaggedContentItem } from '../../../types/admin'
import type { AuthUser } from '../../../types/auth'
import { AdminAuditLogsPage } from '../AdminAuditLogsPage'
import { AdminModerationPage } from '../AdminModerationPage'
import { AdminOverviewPage } from '../AdminOverviewPage'
import { AdminReportsPage } from '../AdminReportsPage'

function LocationSearchObserver() {
  const location = useLocation()
  return <div data-testid="location-search">{location.search}</div>
}

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function setReactInputValue(
  element: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
) {
  const proto =
    element instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value')
  descriptor?.set?.call(element, nextValue)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

function setReactSelectValue(element: HTMLSelectElement, nextValue: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  )
  descriptor?.set?.call(element, nextValue)
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

async function flushAsync(ms = 340) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function loginAs(identifier: string, password = DEMO_LOGIN_HINT_PASSWORD) {
  const session = identifier.includes('@')
    ? await mockStore.login({ email: identifier, password })
    : await mockStore.login({ phoneNumber: identifier, password })
  setStoredAccessToken(session.accessToken)
  return session.user
}

function makeAuthValue(user: AuthUser | null): AuthContextValue {
  return {
    user,
    isLoading: false,
    isAuthenticated: Boolean(user),
    isFarmer: user?.role === 'FARMER',
    isConsultant: user?.role === 'CONSULTANT',
    isAdmin: user?.role === 'ADMIN',
    login: async () => {
      throw new Error('unused')
    },
    registerFarmer: async () => {
      throw new Error('unused')
    },
    submitConsultantApplication: async () => {
      throw new Error('unused')
    },
    logout: async () => undefined,
    refreshUser: async () => undefined,
    setUser: () => undefined,
  }
}

function renderWithAuth(
  root: Root,
  user: AuthUser | null,
  node: ReactNode,
  initialEntries: string[] = ['/admin/moderation'],
  routerKey?: string,
) {
  return act(async () => {
    root.render(
      <MemoryRouter key={routerKey ?? initialEntries.join(',')} initialEntries={initialEntries}>
        <AuthContext.Provider value={makeAuthValue(user)}>{node}</AuthContext.Provider>
      </MemoryRouter>,
    )
  })
}

describe('Stage 3C — Moderation, Agricultural Reports Oversight, and Audit Logs', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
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

  it('redirects non-admin users away from Stage 3C admin routes', async () => {
    const farmer = await loginAs('+8801700000101')
    const stage3cRoutes = ['/admin/moderation', '/admin/reports', '/admin/audit-logs']

    for (const path of stage3cRoutes) {
      await renderWithAuth(
        root!,
        farmer,
        <Routes>
          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route path="/admin/moderation" element={<AdminModerationPage />} />
            <Route path="/admin/reports" element={<AdminReportsPage />} />
            <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
          </Route>
          <Route path="/community" element={<div>FARMER_FEED_REDIRECTED</div>} />
        </Routes>,
        [path],
        `farmer-block-${path}`,
      )
      await flushAsync(80)
      expect(container.textContent).toContain('FARMER_FEED_REDIRECTED')
    }
  })

  it('supports independent moderation flag dismissal, hide with sibling resolution, moderation restore, and deleted-parent safety', async () => {
    // Rahima reports LL-2469 (adding a sibling PENDING flag alongside Salma's rep-seed-1)
    await loginAs('+8801700000102')
    await mockStore.reportPost('LL-2469', {
      reason: 'Wrong crop label',
      details: 'Sibling report verifying independent dismissal.',
    })
    await mockStore.reportComment('LL-2481', 'comm-2481-1', {
      reason: 'Check parent deletion guard',
    })

    // Author Karim soft-deletes LL-2481
    await loginAs('+8801700000101')
    await mockStore.deletePost('LL-2481')

    const admin = await loginAs('admin@leaflens.demo')

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/moderation" element={<AdminModerationPage />} />
      </Routes>,
      ['/admin/moderation'],
    )
    await flushAsync()

    // Initial view shows LL-2469 post snippet & sibling flag
    expect(container.textContent).toContain('Aman harvest is nearly done on our side')
    expect(container.textContent).toContain('Wrong crop label')

    // Click sibling flag to dismiss it independently
    const siblingItemBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) =>
        btn.textContent?.includes('Wrong crop label') &&
        !btn.hasAttribute('role'),
    )
    expect(siblingItemBtn).toBeTruthy()
    await act(async () => {
      siblingItemBtn!.click()
    })
    await flushAsync(100)
    expect(container.textContent).toContain('LL-2469')

    const dismissBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Dismiss flag'),
    )
    expect(dismissBtn).toBeTruthy()
    await act(async () => {
      dismissBtn!.click()
    })
    await flushAsync(100)

    const reasonInput = document.body.querySelector('textarea') as HTMLTextAreaElement
    expect(reasonInput).toBeTruthy()
    await act(async () => {
      setReactInputValue(reasonInput, 'Crop label verified accurate by moderator.')
    })

    const confirmDismissBtn = Array.from(document.body.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Confirm dismiss',
    )
    expect(confirmDismissBtn).toBeTruthy()
    await act(async () => {
      confirmDismissBtn!.click()
    })
    await flushAsync(200)

    // Sibling rep-seed-1 on LL-2469 must remain PENDING while the dismissed one is DISMISSED
    const allFlagsAfterDismiss = await adminService.getModerationQueue({ status: 'ALL' })
    const seedPostFlag = allFlagsAfterDismiss.find((f) => f.id === 'rep-seed-1')
    expect(seedPostFlag?.status).toBe('PENDING')

    // Now select remaining PENDING flag rep-seed-1 and HIDE the observation
    const repSeedItem = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Other moderation issue'),
    )
    expect(repSeedItem).toBeTruthy()
    await act(async () => {
      repSeedItem!.click()
    })
    await flushAsync(100)

    const hideBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Hide post'),
    )
    expect(hideBtn).toBeTruthy()
    await act(async () => {
      hideBtn!.click()
    })
    await flushAsync(100)

    const hideReason = document.body.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => {
      setReactInputValue(hideReason, 'Off-topic harvest post rather than disease observation.')
    })

    const confirmHideBtn = Array.from(document.body.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Confirm hide'),
    )
    await act(async () => {
      confirmHideBtn!.click()
    })
    await flushAsync(200)

    // rep-seed-1 is now REMOVED, while previously DISMISSED sibling stayed DISMISSED
    const flagsAfterHide = await adminService.getModerationQueue({ status: 'ALL' })
    const dismissedSibling = flagsAfterHide.find(
      (f) => f.targetId === 'LL-2469' && f.reason === 'Wrong crop label',
    )
    expect(dismissedSibling?.status).toBe('DISMISSED')
    expect(flagsAfterHide.find((f) => f.id === 'rep-seed-1')?.status).toBe('REMOVED')

    // Switch filter tab to REMOVED and restore the MODERATION-deleted observation
    const removedTab = Array.from(container.querySelectorAll('[role="tab"]')).find(
      (tab) => tab.textContent?.includes('Removed'),
    ) as HTMLButtonElement
    expect(removedTab).toBeTruthy()
    await act(async () => {
      removedTab.click()
    })
    await flushAsync(150)

    const restoreBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Restore content'),
    )
    expect(restoreBtn).toBeTruthy()
    await act(async () => {
      restoreBtn!.click()
    })
    await flushAsync(100)

    const restoreReason = document.body.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => {
      setReactInputValue(restoreReason, 'Restored after clarifying community notice.')
    })

    const confirmRestoreBtn = Array.from(document.body.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('Confirm restore'),
    )
    await act(async () => {
      confirmRestoreBtn!.click()
    })
    await flushAsync(200)

    // Resolved flags must stay resolved (not reopened to PENDING)
    const flagsAfterRestore = await adminService.getModerationQueue({ status: 'ALL' })
    expect(flagsAfterRestore.find((f) => f.id === 'rep-seed-1')?.status).toBe('REMOVED')

    // Switch tab to ALL and inspect comment whose parent post was author-deleted:
    // must NOT expose broken link to /posts/LL-2481
    const allTab = Array.from(container.querySelectorAll('[role="tab"]')).find((tab) =>
      tab.textContent?.includes('All'),
    ) as HTMLButtonElement
    expect(allTab).toBeTruthy()
    await act(async () => {
      allTab.click()
    })
    await flushAsync(150)

    const commentFlagBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) =>
        btn.textContent?.includes('Check parent deletion guard') &&
        !btn.hasAttribute('role'),
    )
    expect(commentFlagBtn).toBeTruthy()
    await act(async () => {
      commentFlagBtn!.click()
    })
    await flushAsync(150)

    expect(container.textContent).toContain('Parent post unavailable')
    const parentLink = container.querySelector('a[href="/posts/LL-2481"]')
    expect(parentLink).toBeNull()

    // Author-deleted restore must be rejected cleanly by backend/mockStore rules
    await expect(
      adminService.moderateTarget('POST', 'LL-2481', {
        action: 'RESTORE',
        reason: 'Attempt invalid restore',
      }),
    ).rejects.toThrow(/deleted by its author/i)
  })

  it('prevents double submit during moderation action and recovers cleanly on retry', async () => {
    const admin = await loginAs('admin@leaflens.demo')

    const queueSpy = vi
      .spyOn(adminService, 'getModerationQueue')
      .mockRejectedValueOnce(new Error('Moderation queue temporarily unreachable'))

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/moderation" element={<AdminModerationPage />} />
      </Routes>,
      ['/admin/moderation'],
    )
    await flushAsync()

    expect(container.textContent).toContain('Moderation queue temporarily unreachable')
    queueSpy.mockRestore()

    const retryBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Retry',
    )
    expect(retryBtn).toBeTruthy()
    await act(async () => {
      retryBtn!.click()
    })
    await flushAsync()

    // Select pending flag rep-seed-1 on LL-2469
    const pendingPostBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) =>
        btn.textContent?.includes('Other moderation issue') &&
        !btn.hasAttribute('role'),
    )
    expect(pendingPostBtn).toBeTruthy()
    await act(async () => {
      pendingPostBtn!.click()
    })
    await flushAsync(120)

    expect(container.textContent).toContain('LL-2469')

    // Test double-submit guard on Dismiss flag
    let resolveSlowDismiss: ((value: FlaggedContentItem) => void) | null = null
    const dismissSpy = vi.spyOn(adminService, 'dismissFlag').mockImplementation(
      () =>
        new Promise<FlaggedContentItem>((resolve) => {
          resolveSlowDismiss = resolve
        }),
    )

    const dismissBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Dismiss flag'),
    )
    await act(async () => {
      dismissBtn!.click()
    })
    await flushAsync(80)

    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Confirm dismiss',
    ) as HTMLButtonElement
    await act(async () => {
      confirmBtn.click()
      confirmBtn.click()
    })
    expect(dismissSpy).toHaveBeenCalledTimes(1)

    const existingFlags = await mockStore.getModerationQueue({ status: 'ALL' })
    await act(async () => {
      resolveSlowDismiss?.(existingFlags[0])
    })
  })

  it('provides strictly read-only agricultural report oversight with cascading location filters and zero assessment controls', async () => {
    const admin = await loginAs('admin@leaflens.demo')

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/reports" element={<AdminReportsPage />} />
      </Routes>,
      ['/admin/reports'],
    )
    await flushAsync()

    // Active report totals from seed posts
    expect(container.textContent).toContain('Read-only oversight')
    expect(container.textContent).toContain('LL-2481')

    // Strictly zero assess/confirm/moderate/edit/delete buttons
    const allButtonsText = Array.from(container.querySelectorAll('button')).map(
      (b) => b.textContent?.trim() ?? '',
    )
    const forbiddenActions = [
      'Confirm disease',
      'Submit assessment',
      'Hide observation',
      'Dismiss flag',
      'Edit report',
      'Delete report',
    ]
    for (const label of forbiddenActions) {
      expect(allButtonsText.some((txt) => txt.includes(label))).toBe(false)
    }

    // Soft-deleted posts must be excluded from active agricultural reports (Sujon soft-deletes LL-2469)
    await loginAs('+8801700000103')
    await mockStore.deletePost('LL-2469')
    await loginAs('admin@leaflens.demo')

    const refreshBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Refresh'),
    )
    await act(async () => {
      refreshBtn!.click()
    })
    await flushAsync(150)

    const reportCardsText =
      container.querySelector('[aria-label="Agricultural reports list"]')?.textContent ?? ''
    expect(reportCardsText).not.toContain('LL-2469')

    // Filter by status tab = Confirmed (LL-2476 Mustard)
    const confirmedTab = Array.from(container.querySelectorAll('[role="tab"]')).find((tab) =>
      tab.textContent?.includes('Confirmed'),
    ) as HTMLButtonElement
    expect(confirmedTab).toBeTruthy()
    await act(async () => {
      confirmedTab.click()
    })
    await flushAsync(150)
    expect(
      container.querySelector('[aria-label="Agricultural reports list"]')?.textContent,
    ).toContain('LL-2476')

    // Reset and filter by cascading Bangladesh Division -> District -> Upazila (Rajshahi -> Bogura -> Shibganj)
    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reset filters'),
    )
    await act(async () => {
      resetBtn!.click()
    })
    await flushAsync(120)

    const divisionSelect = container.querySelector(
      '#admin-reports-loc-division',
    ) as HTMLSelectElement
    expect(divisionSelect).toBeTruthy()
    await act(async () => {
      setReactSelectValue(divisionSelect, 'BD50')
    })
    await flushAsync(100)

    const districtSelect = container.querySelector(
      '#admin-reports-loc-district',
    ) as HTMLSelectElement
    await act(async () => {
      setReactSelectValue(districtSelect, 'BD5010')
    })
    await flushAsync(180)

    const upazilaSelect = container.querySelector(
      '#admin-reports-loc-upazila',
    ) as HTMLSelectElement
    await act(async () => {
      setReactSelectValue(upazilaSelect, 'BD50100094')
    })
    await flushAsync(150)

    expect(
      container.querySelector('[aria-label="Agricultural reports list"]')?.textContent,
    ).toContain('LL-2481')

    // Verify inspection detail shows metadata, confirmation history, consultant assessments & status lifecycle read-only
    const detailPanelText = container.textContent ?? ''
    expect(detailPanelText).toContain('Consultant confirmations')
    expect(detailPanelText).toContain('Consultant assessment notes')
    expect(detailPanelText).toContain('Status lifecycle')
  })

  it('renders read-only audit logs with filters, before/after state transitions, safe fallbacks, and zero edit/delete actions', async () => {
    const admin = await loginAs('admin@leaflens.demo')

    // Add a custom audit record simulating sparse metadata + credential/GPS redaction
    const sparseEntry: AdminAuditLogEntry = {
      id: 'audit-sparse-1',
      actorUserId: '',
      actorName: '',
      actorRole: '',
      action: 'MODERATION_POST_HIDDEN',
      entityType: 'POST',
      entityId: 'LL-9999',
      targetLabel: '',
      beforeValue: 'Active post',
      afterValue: 'Hidden (MODERATION)',
      reason: 'Automated moderation check pbkdf2$secret$hash latitude: 24.8949',
      outcome: 'Succeeded',
      details: 'Bearer fake.jwt.token redacted from summary view.',
      createdAt: new Date().toISOString(),
    }

    const baseLogs = await mockStore.getAdminAuditLogs()
    const logSpy = vi
      .spyOn(adminService, 'getAuditLogs')
      .mockImplementation(async (filters = {}) => {
        const current = await mockStore.getAdminAuditLogs(filters)
        if (!filters.search && (!filters.action || filters.action === 'ALL')) {
          return [sparseEntry, ...current]
        }
        return current
      })

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
      </Routes>,
      ['/admin/audit-logs'],
    )
    await flushAsync()

    expect(container.textContent).toContain('Read-only ledger')
    expect(container.textContent).toContain('System / Unknown actor')
    expect(container.textContent).toContain('Role unavailable')
    expect(container.textContent).toContain('Before')
    expect(container.textContent).toContain('After')
    expect(container.textContent).toContain('Hidden (MODERATION)')

    // Sensitive fragments must never appear raw in the DOM
    expect(container.textContent).not.toContain('pbkdf2$secret$hash')
    expect(container.textContent).not.toContain('24.8949')
    expect(container.textContent).not.toContain('fake.jwt.token')
    expect(container.textContent).toContain('[redacted-credential]')

    // Confirm zero edit or delete controls anywhere outside ledger row buttons
    const detailAndToolbarButtons = Array.from(
      container.querySelectorAll('button:not([aria-pressed])'),
    ).map((b) => b.textContent?.trim() ?? '')
    for (const bad of [/\bedit\b/i, /\bdelete\b/i, /\bpurge\b/i, /\bremove record\b/i]) {
      expect(detailAndToolbarButtons.some((t) => bad.test(t))).toBe(false)
    }

    logSpy.mockRestore()
    expect(baseLogs.length).toBeGreaterThanOrEqual(3)

    // Filter by action + search
    const actionSelect = container.querySelector('#audit-action-filter') as HTMLSelectElement
    await act(async () => {
      setReactSelectValue(actionSelect, 'CONSULTANT_APPLICATION_REJECTED')
    })
    await flushAsync(150)

    expect(container.textContent).toContain('Kamrul Hasan')
    expect(container.textContent).toContain('REJECTED')

    const searchInput = container.querySelector('#audit-search') as HTMLInputElement
    await act(async () => {
      setReactInputValue(searchInput, 'non-matching-audit-query-xyz')
    })
    await flushAsync(340)

    expect(container.textContent).toContain('No matching audit records')
  })

  it('rejects HIDE calls on author-deleted posts and comments with 409 TARGET_ALREADY_DELETED without mutating flags or logs', async () => {
    // Flag a comment on LL-2476 and post LL-2481, then have their authors delete them
    await loginAs('+8801700000101')
    await mockStore.reportComment('LL-2476', 'comm-2476-1', {
      reason: 'Test comment flag before author delete',
    })
    await mockStore.deleteComment('comm-2476-1')

    await loginAs('+8801700000102')
    await mockStore.reportPost('LL-2481', { reason: 'Test post flag before author delete' })

    await loginAs('+8801700000101')
    await mockStore.deletePost('LL-2481')

    await loginAs('admin@leaflens.demo')
    const logsBefore = await adminService.getAuditLogs()
    const flagsBefore = await adminService.getModerationQueue({ status: 'ALL' })
    const postBefore = await adminService.getModerationTarget('POST', 'LL-2481')
    const commentBefore = await adminService.getModerationTarget('COMMENT', 'comm-2476-1')

    expect(postBefore.deletedBy).toBe('AUTHOR')
    expect(commentBefore.deletedBy).toBe('AUTHOR')

    // Reject POST HIDE on author-deleted target
    await expect(
      adminService.moderateTarget('POST', 'LL-2481', {
        action: 'HIDE',
        reason: 'Should fail cleanly',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'TARGET_ALREADY_DELETED',
    })

    // Reject COMMENT HIDE on author-deleted target
    await expect(
      adminService.moderateTarget('COMMENT', 'comm-2476-1', {
        action: 'HIDE',
        reason: 'Should fail cleanly',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'TARGET_ALREADY_DELETED',
    })

    const logsAfter = await adminService.getAuditLogs()
    const flagsAfter = await adminService.getModerationQueue({ status: 'ALL' })
    const postAfter = await adminService.getModerationTarget('POST', 'LL-2481')
    const commentAfter = await adminService.getModerationTarget('COMMENT', 'comm-2476-1')

    expect(logsAfter.length).toBe(logsBefore.length)
    expect(flagsAfter).toEqual(flagsBefore)
    expect(postAfter.moderationHistory.length).toBe(postBefore.moderationHistory.length)
    expect(commentAfter.moderationHistory.length).toBe(commentBefore.moderationHistory.length)
    expect(postAfter.deletedBy).toBe('AUTHOR')
    expect(commentAfter.deletedBy).toBe('AUTHOR')
  })

  it('redacts sensitive fields in nested audit metadata, before/after transitions, and AdminOverviewPage recent activity', async () => {
    const admin = await loginAs('admin@leaflens.demo')

    const sensitiveEntry: AdminAuditLogEntry = {
      id: 'audit-sensitive-1',
      actorUserId: 'user-admin-staff',
      actorName: 'Mahmudul Haque',
      actorRole: 'ADMIN',
      action: 'MODERATION_POST_HIDDEN',
      entityType: 'POST',
      entityId: 'LL-2481',
      targetLabel: 'Post {"latitude": 25.0167, "longitude": 89.3167}',
      beforeValue: { status: 'Active', jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig123456' } as unknown as string,
      afterValue: 409 as unknown as string,
      reason: 'Detected mock-jwt.user-1.99999 and pbkdf2$5000$abcd',
      outcome: 'Succeeded',
      details: 'Authorization header eyJhbGciOiJIUzI1NiJ9.eyJhIjoiYiJ9.secretSig1 redacted cleanly.',
      metadata: {
        nested: {
          passwordDigest: 'pbkdf2$999$secret',
          gpsCoordinates: [25.01, 89.31],
        },
        note: 'Ordinary farmer note kept readable',
      },
      createdAt: new Date().toISOString(),
    }

    vi.spyOn(adminService, 'getAuditLogs').mockResolvedValueOnce([sensitiveEntry])

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
      </Routes>,
      ['/admin/audit-logs'],
      'audit-sensitive-view',
    )
    await flushAsync()

    const auditDom = container.textContent ?? ''
    expect(auditDom).toContain('Ordinary farmer note kept readable')
    expect(auditDom).toContain('409')
    expect(auditDom).not.toContain('25.0167')
    expect(auditDom).not.toContain('89.3167')
    expect(auditDom).not.toContain('25.01')
    expect(auditDom).not.toContain('sig123456')
    expect(auditDom).not.toContain('secretSig1')
    expect(auditDom).not.toContain('mock-jwt.user-1.99999')
    expect(auditDom).not.toContain('pbkdf2$999$secret')

    // Also verify Stage 3B overview recent activity renders safely sanitized values
    const baseOverview = await mockStore.getAdminOverview()
    vi.spyOn(adminService, 'getOverview').mockResolvedValueOnce({
      ...baseOverview,
      recentActivity: [sensitiveEntry],
    })

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin" element={<AdminOverviewPage />} />
      </Routes>,
      ['/admin'],
      'overview-sanitized-view',
    )
    await flushAsync()

    const overviewDom = container.textContent ?? ''
    expect(overviewDom).toContain('Observation hidden')
    expect(overviewDom).not.toContain('25.0167')
    expect(overviewDom).not.toContain('secretSig1')
    expect(overviewDom).toContain('[redacted-jwt]')
  })

  it('synchronizes AdminAuditLogsPage filters bidirectionally with URL query parameters', async () => {
    const admin = await loginAs('admin@leaflens.demo')

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route
          path="/admin/audit-logs"
          element={
            <>
              <LocationSearchObserver />
              <AdminAuditLogsPage />
            </>
          }
        />
      </Routes>,
      [
        '/admin/audit-logs?actorRole=ADMIN&action=CONSULTANT_APPLICATION_REJECTED&dateRange=30d&search=Kamrul',
      ],
      'audit-url-sync',
    )
    await flushAsync(320)

    // Initial URL query parameters hydrate exact inputs/selects
    const roleSelect = container.querySelector('#audit-actor-role') as HTMLSelectElement
    const actionSelect = container.querySelector('#audit-action-filter') as HTMLSelectElement
    const dateSelect = container.querySelector('#audit-date-range') as HTMLSelectElement
    const searchInput = container.querySelector('#audit-search') as HTMLInputElement

    expect(roleSelect.value).toBe('ADMIN')
    expect(actionSelect.value).toBe('CONSULTANT_APPLICATION_REJECTED')
    expect(dateSelect.value).toBe('30d')
    expect(searchInput.value).toBe('Kamrul')
    expect(container.textContent).toContain('Kamrul Hasan')

    // Update filter -> URL reflects non-default values, omits defaults
    const entitySelect = container.querySelector('#audit-entity-filter') as HTMLSelectElement
    await act(async () => {
      setReactSelectValue(entitySelect, 'CONSULTANT_APPLICATION')
      setReactInputValue(searchInput, 'Hasan')
    })
    await flushAsync(350)

    const locationSearch = container.querySelector('[data-testid="location-search"]')?.textContent ?? ''
    expect(locationSearch).toContain('actorRole=ADMIN')
    expect(locationSearch).toContain('action=CONSULTANT_APPLICATION_REJECTED')
    expect(locationSearch).toContain('entityType=CONSULTANT_APPLICATION')
    expect(locationSearch).toContain('dateRange=30d')
    expect(locationSearch).toContain('search=Hasan')

    // Reset clears both UI state and URL search parameters
    const resetBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reset filters',
    )
    expect(resetBtn).toBeTruthy()
    await act(async () => {
      resetBtn!.click()
    })
    await flushAsync(320)

    expect(roleSelect.value).toBe('ALL')
    expect(actionSelect.value).toBe('ALL')
    expect(entitySelect.value).toBe('ALL')
    expect(dateSelect.value).toBe('all')
    expect(searchInput.value).toBe('')
    expect(container.querySelector('[data-testid="location-search"]')?.textContent).toBe('')
  })

  it('clears stale overview counts on overview failure while keeping report inspection functional and supporting metrics retry', async () => {
    const admin = await loginAs('admin@leaflens.demo')
    const realOverview = await mockStore.getAdminOverview()

    // 1. Initial overview failure: metrics error shown, no fake zero metrics, reports still usable
    const overviewSpy = vi
      .spyOn(adminService, 'getOverview')
      .mockRejectedValueOnce(new Error('Metrics service offline'))

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/reports" element={<AdminReportsPage />} />
      </Routes>,
      ['/admin/reports'],
      'reports-overview-fail',
    )
    await flushAsync()

    expect(container.textContent).toContain('Metrics service offline')
    expect(container.textContent).not.toContain('Active non-deleted reports:')
    expect(
      container.querySelector('[aria-label="Agricultural reports list"]')?.textContent,
    ).toContain('LL-2481')

    // 2. Retry metrics -> overview succeeds and counts render
    overviewSpy.mockResolvedValueOnce(realOverview)
    const retryMetricsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry metrics'),
    )
    expect(retryMetricsBtn).toBeTruthy()
    await act(async () => {
      retryMetricsBtn!.click()
    })
    await flushAsync(150)

    expect(container.textContent).toContain(`Active non-deleted reports: ${realOverview.totalPosts}`)

    // 3. Subsequent refresh overview failure clears stale counts instead of leaving old metrics on screen
    overviewSpy.mockRejectedValueOnce(new Error('Overview refresh timed out'))
    const refreshBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Refresh reports'),
    )
    await act(async () => {
      refreshBtn!.click()
    })
    await flushAsync(150)

    expect(container.textContent).toContain('Overview refresh timed out')
    expect(container.textContent).not.toContain(`Active non-deleted reports: ${realOverview.totalPosts}`)
    expect(
      container.querySelector('[aria-label="Agricultural reports list"]')?.textContent,
    ).toContain('LL-2481')
  })

  it('shows immediate inspector loading state without blank flash when switching moderation targets', async () => {
    const admin = await loginAs('admin@leaflens.demo')
    const realGetTarget = mockStore.getModerationTargetDetail.bind(mockStore)
    const targetSpy = vi
      .spyOn(adminService, 'getModerationTarget')
      .mockImplementation((targetType, targetId) => realGetTarget(targetType, targetId))

    await renderWithAuth(
      root!,
      admin,
      <Routes>
        <Route path="/admin/moderation" element={<AdminModerationPage />} />
      </Routes>,
      ['/admin/moderation'],
      'moderation-loading-transition',
    )
    await flushAsync()

    // Show All tab: defaults to first item (COMMENT comm-2481-2)
    const allTab = Array.from(container.querySelectorAll('[role="tab"]')).find((tab) =>
      tab.textContent?.includes('All'),
    ) as HTMLButtonElement
    let holdPostDetail = false
    let releasePostTarget: ((val: Awaited<ReturnType<typeof realGetTarget>>) => void) | null =
      null

    targetSpy.mockImplementation(async (targetType, targetId) => {
      if (holdPostDetail && targetType === 'POST' && targetId === 'LL-2469') {
        return new Promise((resolve) => {
          releasePostTarget = resolve
        })
      }
      return realGetTarget(targetType, targetId)
    })

    await act(async () => {
      allTab.click()
    })
    await flushAsync(150)

    expect(container.textContent).toContain('Flagged comment comm-2481-2')

    // Now switch to POST LL-2469 while holding its detail request pending
    holdPostDetail = true
    const postCard = Array.from(container.querySelectorAll('button')).find(
      (btn) =>
        btn.textContent?.includes('Other moderation issue') &&
        !btn.hasAttribute('role'),
    )
    expect(postCard).toBeTruthy()
    await act(async () => {
      postCard!.click()
    })

    // Inspector immediately displays loading spinner and hides stale COMMENT detail
    expect(container.textContent).toContain('Inspecting flagged content...')
    expect(container.textContent).not.toContain('Flagged comment comm-2481-2')

    // Resolve pending request -> inspector displays the new POST target detail
    const resolvedPost = await realGetTarget('POST', 'LL-2469')
    await act(async () => {
      releasePostTarget?.(resolvedPost)
    })
    await flushAsync(80)

    expect(container.textContent).toContain('Flagged observation LL-2469')
    targetSpy.mockRestore()
  })
})
