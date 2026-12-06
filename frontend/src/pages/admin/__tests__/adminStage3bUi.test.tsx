import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../../context/authContextValue'
import { mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { RoleRoute } from '../../../routes/RouteGuards'
import { adminService } from '../../../services/adminService'
import { setStoredAccessToken } from '../../../services/apiClient'
import type { AuthUser } from '../../../types/auth'
import { AdminOverviewPage } from '../AdminOverviewPage'
import { AdminUsersPage } from '../AdminUsersPage'
import { AdminVerificationsPage } from '../AdminVerificationsPage'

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

async function flushAsync(ms = 320) {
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
  initialEntries: string[] = ['/admin'],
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

describe('Stage 3B — Admin Overview, Consultant Applications, User Management, & Permissions', () => {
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
  })

  describe('Permissions & route protection', () => {
    it('redirects non-admin roles (FARMER and CONSULTANT) away from admin routes and guests to /admin/login', async () => {
      const farmer = await loginAs('+8801700000102')
      await renderWithAuth(
        root!,
        farmer,
        <Routes>
          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route path="/admin" element={<AdminOverviewPage />} />
          </Route>
          <Route path="/community" element={<p data-testid="community-land">Community</p>} />
          <Route path="/admin/login" element={<p data-testid="admin-login-land">Admin Login</p>} />
        </Routes>,
        ['/admin'],
      )
      expect(container.querySelector('[data-testid="community-land"]')).not.toBeNull()
      expect(container.textContent).not.toContain('Platform users')

      const consultant = await loginAs('nusrat@leaflens.demo')
      await renderWithAuth(
        root!,
        consultant,
        <Routes>
          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route path="/admin/users" element={<AdminUsersPage />} />
          </Route>
          <Route path="/community" element={<p data-testid="community-land">Community</p>} />
        </Routes>,
        ['/admin/users'],
      )
      expect(container.querySelector('[data-testid="community-land"]')).not.toBeNull()

      await renderWithAuth(
        root!,
        null,
        <Routes>
          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route path="/admin/verifications" element={<AdminVerificationsPage />} />
          </Route>
          <Route path="/admin/login" element={<p data-testid="admin-login-land">Admin Login</p>} />
        </Routes>,
        ['/admin/verifications'],
      )
      expect(container.querySelector('[data-testid="admin-login-land"]')).not.toBeNull()
    })
  })

  describe('1. AdminOverviewPage', () => {
    it('renders user breakdowns, separate moderation vs crop report statuses, weekly bars, activity links, and error/empty states', async () => {
      const admin = await loginAs('admin@leaflens.demo')

      await renderWithAuth(root!, admin, <AdminOverviewPage />, ['/admin'])
      await flushAsync(40)

      const text = container.textContent ?? ''
      expect(text).toContain('Platform overview')
      expect(text).toContain('Platform users')
      expect(text).toContain('Farmers')
      expect(text).toContain('Consultants')
      expect(text).toContain('Consultant applications')
      expect(text).toContain('Moderation flags')
      expect(text).toContain('Active crop reports')
      expect(text).toContain('Suspected')
      expect(text).toContain('Review required')
      expect(text).toContain('Confirmed')
      expect(text).toContain('Reports by crop this week')
      expect(text).toContain('Recent platform activity')

      // Links point to valid admin routes
      const links = Array.from(container.querySelectorAll('a')).map((a) =>
        a.getAttribute('href'),
      )
      expect(links).toContain('/admin/users')
      expect(links).toContain('/admin/verifications?status=PENDING')
      expect(links).toContain('/admin/moderation?status=PENDING')
      expect(links).toContain('/admin/reports')
      expect(links).toContain('/admin/audit-logs')

      // Proportional progress bars render
      expect(container.querySelectorAll('[role="progressbar"]').length).toBeGreaterThanOrEqual(1)

      // Error + empty state handling via adminService mock
      vi.spyOn(adminService, 'getOverview').mockRejectedValueOnce(
        new Error('Overview service unavailable.'),
      )
      const refreshBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Refresh metrics'),
      )!
      await act(async () => {
        refreshBtn.click()
      })
      await flushAsync(30)
      expect(container.textContent).toContain('Overview service unavailable.')

      // Retry with empty weekly breakdown and activity
      vi.spyOn(adminService, 'getOverview').mockResolvedValueOnce({
        totalUsers: 1,
        farmersCount: 0,
        consultantsCount: 0,
        adminsCount: 1,
        suspendedUsersCount: 0,
        pendingVerifications: 0,
        totalPosts: 0,
        suspectedReports: 0,
        reviewRequiredReports: 0,
        confirmedReports: 0,
        unresolvedFlags: 0,
        reportsByCropThisWeek: [],
        recentActivity: [],
      })
      const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retry'),
      )!
      await act(async () => {
        retryBtn.click()
      })
      await flushAsync(30)
      expect(container.textContent).toContain('No reports recorded this week')
      expect(container.textContent).toContain('No administrative actions recorded yet')
    })
  })

  describe('2. AdminVerificationsPage', () => {
    it('supports filters, search, seeded mock document badge, same-email history, rejection failure retention, and approval with original password login', async () => {
      // Submit a new application from a previously rejected email + custom password
      const appPassword = 'ApplicantOriginalPass!88'
      const consultantOtp = await mockStore.requestPhoneVerification({
        phoneNumber: '+8801711000881',
        purpose: 'CONSULTANT_APPLICATION',
      })
      const consultantVerified = await mockStore.verifyPhoneOtp({
        phoneNumber: '+8801711000881',
        code: consultantOtp.simulatedCode!,
        purpose: 'CONSULTANT_APPLICATION',
      })
      await mockStore.submitConsultantApplication({
        name: 'Kamrul Hasan',
        email: 'kamrul.rejected@leaflens.demo',
        phoneNumber: '+8801711000881',
        password: appPassword,
        districtId: 'BD3026',
        mainCropIds: ['rice'],
        designation: 'Senior Extension Specialist',
        organization: 'DAE Gazipur Station',
        specialization: 'Rice pest management',
        yearsExperience: 6,
        contactInfo: '+880 1711-000881',
        document: new File([new Uint8Array(2048)], 'kamrul-new-cert.pdf', {
          type: 'application/pdf',
        }),
        verificationToken: consultantVerified.verificationToken,
      })

      const admin = await loginAs('admin@leaflens.demo')
      await renderWithAuth(root!, admin, <AdminVerificationsPage />, [
        '/admin/verifications?status=PENDING',
      ])
      await flushAsync(40)

      // Seeded pending application displays Demo Mock Document badge
      const farhanaBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Farhana Akter'),
      )!
      await act(async () => {
        farhanaBtn.click()
      })
      expect(container.textContent).toContain('Demo Mock Document')
      expect(container.textContent).toContain('dae-service-id-farhana.pdf')

      // Search for Kamrul and verify same-email rejected history appears alongside selected pending submission
      const searchInput = container.querySelector(
        'input[aria-label="Search applications"]',
      ) as HTMLInputElement
      await act(async () => {
        setReactInputValue(searchInput, 'kamrul.rejected@leaflens.demo')
      })
      await flushAsync(320)

      expect(container.textContent).toContain('Senior Extension Specialist')
      expect(container.textContent).toContain('Selected application')
      expect(container.textContent).toContain('Previous submission')
      expect(container.textContent).toContain('kamrul-new-cert.pdf')

      // Failed rejection preserves dialog & entered remarks cleanly
      const reviewSpy = vi
        .spyOn(adminService, 'reviewApplication')
        .mockRejectedValueOnce(new Error('Network timeout saving review decision.'))

      const rejectBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.getAttribute('role') !== 'tab' && b.textContent?.trim() === 'Reject',
      )!
      await act(async () => {
        rejectBtn.click()
      })
      const remarksInput = document.getElementById(
        'verification-review-remarks',
      ) as HTMLTextAreaElement
      await act(async () => {
        setReactInputValue(remarksInput, 'Needs clearer stamp')
      })
      const dialogForm = remarksInput.closest('form') as HTMLFormElement
      await act(async () => {
        dialogForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      await flushAsync(40)
      expect(document.body.textContent).toContain('Network timeout saving review decision.')
      expect(
        (document.getElementById('verification-review-remarks') as HTMLTextAreaElement).value,
      ).toBe('Needs clearer stamp')

      reviewSpy.mockRestore()
      const cancelBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Cancel'),
      )!
      await act(async () => {
        cancelBtn.click()
      })

      // Approve Kamrul via dialog -> creates CONSULTANT and refreshes list without page reload
      const approveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Approve & activate'),
      )!
      await act(async () => {
        approveBtn.click()
      })
      const confirmApprove = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Confirm approval'),
      )!
      await act(async () => {
        confirmApprove.click()
      })
      await flushAsync(120)

      expect(container.textContent).toContain('Verified consultant account activated')
      expect(JSON.stringify(container.textContent)).not.toContain('pbkdf2$')

      // Switch to Approved tab -> verify no Approve/Reject buttons are shown on approved records
      const approvedTab = Array.from(container.querySelectorAll('[role="tab"]')).find((t) =>
        t.textContent?.includes('Approved'),
      ) as HTMLButtonElement
      await act(async () => {
        approvedTab.click()
      })
      await flushAsync(40)
      const approveActionButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
        b.textContent?.includes('Approve & activate'),
      )
      expect(approveActionButtons).toHaveLength(0)

      // Approved applicant can log in using original submitted password
      await mockStore.logout()
      const approvedSession = await mockStore.login({
        email: 'kamrul.rejected@leaflens.demo',
        password: appPassword,
      })
      expect(approvedSession.user.role).toBe('CONSULTANT')
      expect(approvedSession.user.serviceDistrictId).toBe('BD3026')
    })
  })

  describe('3. AdminUsersPage', () => {
    it('supports role/status filters, search, read-only consultant credentials, self-suspension guard, suspend/reactivate, and history preservation', async () => {
      const admin = await loginAs('admin@leaflens.demo')
      await renderWithAuth(root!, admin, <AdminUsersPage />, ['/admin/users'])
      await flushAsync(40)

      // Filter by CONSULTANT and inspect Dr. Nusrat -> read-only credentials with zero inputs inside
      const roleSelect = container.querySelector(
        '#admin-users-role-filter',
      ) as HTMLSelectElement
      await act(async () => {
        roleSelect.value = 'CONSULTANT'
        roleSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await flushAsync(40)

      const nusratRow = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Dr. Nusrat Jahan'),
      )!
      await act(async () => {
        nusratRow.click()
      })
      await flushAsync(40)

      const credsSection = container.querySelector(
        'section[aria-label="Verified consultant credentials"]',
      ) as HTMLElement
      expect(credsSection).not.toBeNull()
      expect(credsSection.textContent).toContain('Senior Plant Pathologist')
      expect(credsSection.textContent).toContain('Rajshahi')
      expect(credsSection.querySelectorAll('input, select, textarea')).toHaveLength(0)

      // Filter by ADMIN and verify self-suspension is blocked
      await act(async () => {
        roleSelect.value = 'ADMIN'
        roleSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await flushAsync(40)
      expect(container.textContent).toContain('Self-suspension is disabled')
      const selfSuspendBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Suspend account'),
      )
      expect(selfSuspendBtn).toBeUndefined()

      // Search for Abdul Karim, suspend with reason, verify Suspended badge & preserved reports, then reactivate
      await act(async () => {
        roleSelect.value = 'ALL'
        roleSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const searchInput = container.querySelector(
        'input[aria-label="Search users"]',
      ) as HTMLInputElement
      await act(async () => {
        setReactInputValue(searchInput, 'karim@leaflens.demo')
      })
      await flushAsync(320)

      const suspendBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Suspend account'),
      )!
      await act(async () => {
        suspendBtn.click()
      })

      const reasonField = document.getElementById('user-status-reason') as HTMLTextAreaElement
      await act(async () => {
        setReactInputValue(reasonField, 'Temporary policy hold')
      })
      const confirmSuspend = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Confirm suspension'),
      )!
      await act(async () => {
        confirmSuspend.click()
      })
      await flushAsync(50)

      expect(container.textContent).toContain('Account currently suspended')
      expect(container.textContent).toContain('Suspended')

      // Historical posts remain intact after suspension
      const reportsAfterSuspend = await adminService.getReports({ status: 'ALL' })
      expect(reportsAfterSuspend.some((p) => p.author.id === 'user-farmer-karim')).toBe(true)

      // Filter by SUSPENDED status -> Karim stays visible -> reactivate
      const statusSelect = container.querySelector(
        '#admin-users-status-filter',
      ) as HTMLSelectElement
      await act(async () => {
        statusSelect.value = 'SUSPENDED'
        statusSelect.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await flushAsync(40)
      expect(container.textContent).toContain('Abdul Karim')

      const reactivateBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Reactivate account'),
      )!
      await act(async () => {
        reactivateBtn.click()
      })
      const confirmReactivate = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Confirm reactivation'),
      )!
      await act(async () => {
        confirmReactivate.click()
      })
      await flushAsync(50)
      expect(container.textContent).toContain("Reactivated Abdul Karim's account.")
    })
  })
})
