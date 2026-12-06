import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  History,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { UserAvatar } from '../../components/common/UserAvatar'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader } from '../../components/ui/card'
import { Dialog } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Select } from '../../components/ui/select'
import { Textarea } from '../../components/ui/textarea'
import { getCropById } from '../../constants/crops'
import { useAuth } from '../../hooks/useAuth'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { cn } from '../../lib/utils'
import { adminService } from '../../services/adminService'
import type { AdminManagedUser, AdminUserDetail } from '../../types/admin'
import type { UserRole } from '../../types/auth'

type RoleFilter = UserRole | 'ALL'
type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED'

function parseInitialStatusFilter(raw: string | null): StatusFilter {
  if (raw === 'ACTIVE' || raw === 'SUSPENDED' || raw === 'ALL') {
    return raw
  }
  return 'ALL'
}

function formatDate(isoDate?: string | null): string {
  if (!isoDate) return '—'
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function UserRolePill({ role }: { role: UserRole }) {
  if (role === 'CONSULTANT') {
    return <ConsultantBadge compact />
  }
  if (role === 'ADMIN') {
    return (
      <Badge variant="neutral">
        <ShieldCheck className="h-3 w-3 text-forest" />
        <span>Admin</span>
      </Badge>
    )
  }
  return <Badge variant="softGreen">Farmer</Badge>
}

export function AdminUsersPage() {
  useDocumentTitle('User management')
  const { user: currentAdmin } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() =>
    parseInitialStatusFilter(searchParams.get('isActive')),
  )

  const [users, setUsers] = useState<AdminManagedUser[]>([])
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [userDetail, setUserDetail] = useState<AdminUserDetail | null>(null)
  const [loadingList, setLoadingList] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  // Suspend / reactivate dialog state
  const [statusDialogOpen, setStatusDialogOpen] = useState(false)
  const [statusReason, setStatusReason] = useState('')
  const [statusDialogError, setStatusDialogError] = useState<string | null>(null)
  const [updatingStatus, setUpdatingStatus] = useState(false)

  const fetchUsers = useCallback(async () => {
    return adminService.getUsers({
      search: debouncedSearch || undefined,
      role: roleFilter,
      isActive: statusFilter,
    })
  }, [debouncedSearch, roleFilter, statusFilter])

  useEffect(() => {
    let cancelled = false
    fetchUsers()
      .then((list) => {
        if (!cancelled) {
          setUsers(list)
          setSelectedUserId((prev) => {
            if (prev && list.some((u) => u.id === prev)) return prev
            return list[0]?.id ?? null
          })
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load member directory.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingList(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [fetchUsers, refreshTick])

  useEffect(() => {
    if (!selectedUserId) return
    let cancelled = false
    adminService
      .getUserDetail(selectedUserId)
      .then((detail) => {
        if (!cancelled) {
          setUserDetail(detail)
          setDetailError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setUserDetail(null)
          setDetailError(err instanceof Error ? err.message : 'Unable to load user details.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDetail(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [selectedUserId, refreshTick])

  function handleSelectUser(userId: string) {
    setNotice(null)
    if (userId !== selectedUserId) {
      setLoadingDetail(true)
      setDetailError(null)
      setSelectedUserId(userId)
    }
  }

  function handleStatusFilterChange(nextStatus: StatusFilter) {
    setStatusFilter(nextStatus)
    setNotice(null)
    const nextParams = new URLSearchParams(searchParams)
    if (nextStatus === 'ALL') {
      nextParams.delete('isActive')
    } else {
      nextParams.set('isActive', nextStatus)
    }
    setSearchParams(nextParams, { replace: true })
  }

  function handleRetry() {
    setLoadingList(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }

  function openStatusDialog() {
    setStatusReason('')
    setStatusDialogError(null)
    setStatusDialogOpen(true)
  }

  function closeStatusDialog() {
    setStatusDialogOpen(false)
    setStatusDialogError(null)
  }

  async function handleConfirmStatusChange(event: FormEvent) {
    event.preventDefault()
    if (!userDetail) return
    setStatusDialogError(null)
    setNotice(null)
    setUpdatingStatus(true)

    const targetActive = !userDetail.isActive
    try {
      await adminService.updateUserStatus(userDetail.id, {
        isActive: targetActive,
        reason: statusReason.trim() || undefined,
      })

      const [refreshedList, refreshedDetail] = await Promise.all([
        fetchUsers(),
        adminService.getUserDetail(userDetail.id),
      ])
      setUsers(refreshedList)
      setUserDetail(refreshedDetail)
      setSelectedUserId((prev) => {
        if (prev && refreshedList.some((u) => u.id === prev)) return prev
        return refreshedList[0]?.id ?? null
      })

      setNotice(
        targetActive
          ? `Reactivated ${refreshedDetail.name}'s account.`
          : `Suspended ${refreshedDetail.name}'s account. Historical content and assessments remain preserved.`,
      )
      setStatusReason('')
      setStatusDialogOpen(false)
    } catch (err) {
      setStatusDialogError(
        err instanceof Error ? err.message : 'Unable to update user account status.',
      )
    } finally {
      setUpdatingStatus(false)
    }
  }

  const activeDetail =
    selectedUserId && userDetail?.id === selectedUserId ? userDetail : null
  const isSelfAccount = Boolean(activeDetail && currentAdmin?.id === activeDetail.id)

  const cropNames = (activeDetail?.mainCropIds ?? [])
    .map((id) => getCropById(id)?.name ?? id)
    .filter(Boolean)

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
            User management
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Search members, inspect read-only consultant credentials and activity, and suspend or reactivate accounts cleanly.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRetry}
          className="self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh directory</span>
        </Button>
      </div>

      {/* Filters */}
      <section className="rounded-xl border border-border-subtle bg-surface p-4 shadow-(--ll-shadow-card)">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
            <Input
              aria-label="Search users"
              placeholder="Search by name, email, or district..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-10"
            />
          </div>

          <div>
            <Label htmlFor="admin-users-role-filter" className="sr-only">
              Filter by role
            </Label>
            <Select
              id="admin-users-role-filter"
              aria-label="Filter users by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as RoleFilter)
                setNotice(null)
              }}
            >
              <option value="ALL">All roles</option>
              <option value="FARMER">Farmer</option>
              <option value="CONSULTANT">Consultant</option>
              <option value="ADMIN">Admin</option>
            </Select>
          </div>

          <div>
            <Label htmlFor="admin-users-status-filter" className="sr-only">
              Filter by account status
            </Label>
            <Select
              id="admin-users-status-filter"
              aria-label="Filter users by account status"
              value={statusFilter}
              onChange={(e) => handleStatusFilterChange(e.target.value as StatusFilter)}
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
          </div>
        </div>
      </section>

      <ErrorBanner message={error} />
      {notice && <Alert variant="success">{notice}</Alert>}

      {loadingList ? (
        <LoadingState label="Loading member directory..." />
      ) : users.length === 0 ? (
        <EmptyState
          title="No matching member accounts"
          description="Try broadening your search query or resetting the role and account status filters."
          action={
            (searchInput || roleFilter !== 'ALL' || statusFilter !== 'ALL') && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearchInput('')
                  setRoleFilter('ALL')
                  handleStatusFilterChange('ALL')
                }}
              >
                Reset filters
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          {/* Directory list */}
          <div className="space-y-3" aria-label="Member directory">
            {users.map((member) => {
              const isSelected = member.id === selectedUserId
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => handleSelectUser(member.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    'w-full rounded-xl border p-4 text-left transition-colors cursor-pointer space-y-2.5',
                    isSelected
                      ? 'border-forest bg-forest-soft/65 shadow-xs'
                      : 'border-border-subtle bg-surface hover:border-border-strong hover:bg-surface-muted/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={member.name}
                        avatarUrl={member.avatarUrl}
                        size="md"
                        tone={member.role === 'CONSULTANT' ? 'solid' : 'soft'}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-charcoal">
                          {member.name}
                        </p>
                        <p className="truncate text-xs text-charcoal-muted">
                          {member.email ?? member.phoneNumber ?? 'No email or phone'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <UserRolePill role={member.role} />
                      {!member.isActive && (
                        <Badge className="border border-danger/40 bg-danger-soft text-danger">
                          Suspended
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-charcoal-muted">
                    <span>{member.districtName ?? 'Bangladesh'}</span>
                    <span>Joined {formatDate(member.createdAt)}</span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* User details panel */}
          <div className="h-fit">
            {loadingDetail ? (
              <LoadingState label="Loading member details..." />
            ) : detailError ? (
              <ErrorBanner message={detailError} />
            ) : activeDetail ? (
              <Card>
                <CardHeader className="border-b border-border-subtle pb-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <UserAvatar
                        name={activeDetail.name}
                        avatarUrl={activeDetail.avatarUrl}
                        size="lg"
                        tone={activeDetail.role === 'CONSULTANT' ? 'solid' : 'soft'}
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-editorial text-2xl font-bold text-charcoal">
                            {activeDetail.name}
                          </h2>
                          <UserRolePill role={activeDetail.role} />
                          {activeDetail.isActive ? (
                            <Badge variant="softGreen">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Active</span>
                            </Badge>
                          ) : (
                            <Badge className="border border-danger/40 bg-danger-soft text-danger">
                              <Ban className="h-3 w-3" />
                              <span>Suspended</span>
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-charcoal-muted">
                          {activeDetail.email ?? activeDetail.phoneNumber ?? 'No email or phone'}
                        </p>
                      </div>
                    </div>

                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/users/${activeDetail.id}`}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Public profile</span>
                      </Link>
                    </Button>
                  </div>

                  {!activeDetail.isActive && (
                    <Alert variant="error" title="Account currently suspended">
                      Sign-in and protected actions are blocked for this user. All historical posts, comments, assessments, and audit records remain preserved.
                    </Alert>
                  )}
                </CardHeader>

                <CardContent className="pt-5 space-y-6">
                  {/* Personal & account details */}
                  <section aria-label="Account summary">
                    <dl className="grid gap-4 rounded-xl border border-border-subtle bg-ivory/60 p-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-medium text-charcoal-muted">
                          Personal district
                        </dt>
                        <dd className="font-semibold text-charcoal">
                          {activeDetail.districtName ?? 'Bangladesh'}
                          {activeDetail.districtId ? ` (${activeDetail.districtId})` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-charcoal-muted">
                          Contact information
                        </dt>
                        <dd className="font-semibold text-charcoal">
                          {activeDetail.contactInfo ?? 'Not provided'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-charcoal-muted">
                          Member since
                        </dt>
                        <dd className="font-semibold text-charcoal">
                          {formatDate(activeDetail.createdAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-charcoal-muted">
                          Main crop focus
                        </dt>
                        <dd className="font-semibold text-charcoal">
                          {cropNames.length > 0 ? cropNames.join(', ') : 'None listed'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  {/* Activity counts */}
                  <section aria-label="Activity totals" className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                      Platform activity (preserved across status changes)
                    </h3>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-xl border border-border-subtle bg-surface p-3 text-center">
                        <p className="font-editorial text-xl font-bold text-charcoal">
                          {activeDetail.postCount}
                        </p>
                        <p className="text-xs text-charcoal-muted">Posts</p>
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-surface p-3 text-center">
                        <p className="font-editorial text-xl font-bold text-charcoal">
                          {activeDetail.commentCount}
                        </p>
                        <p className="text-xs text-charcoal-muted">Comments</p>
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-surface p-3 text-center">
                        <p className="font-editorial text-xl font-bold text-charcoal">
                          {activeDetail.assessmentCount}
                        </p>
                        <p className="text-xs text-charcoal-muted">Assessments</p>
                      </div>
                    </div>
                  </section>

                  {/* Read-only verified consultant credentials */}
                  {activeDetail.role === 'CONSULTANT' && (
                    <section
                      aria-label="Verified consultant credentials"
                      className="rounded-xl border border-border-subtle bg-forest-soft/50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Lock className="h-4 w-4 text-forest" />
                          <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal">
                            Verified consultant credentials (read-only)
                          </h3>
                        </div>
                        <ConsultantBadge compact />
                      </div>

                      <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs font-medium text-charcoal-muted">
                            Designation
                          </dt>
                          <dd className="font-semibold text-charcoal">
                            {activeDetail.designation ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-charcoal-muted">
                            Organization
                          </dt>
                          <dd className="font-semibold text-charcoal">
                            {activeDetail.organization ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-charcoal-muted">
                            Specialization
                          </dt>
                          <dd className="font-semibold text-charcoal">
                            {activeDetail.specialization ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-charcoal-muted">
                            Years of experience
                          </dt>
                          <dd className="font-semibold text-charcoal">
                            {activeDetail.yearsExperience != null
                              ? `${activeDetail.yearsExperience} years`
                              : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-charcoal-muted">
                            Verified service district
                          </dt>
                          <dd className="font-semibold text-charcoal">
                            {activeDetail.serviceDistrictName ??
                              activeDetail.districtName ??
                              '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-charcoal-muted">
                            Verified on
                          </dt>
                          <dd className="font-semibold text-charcoal">
                            {formatDate(activeDetail.verifiedAt)}
                          </dd>
                        </div>
                      </dl>
                    </section>
                  )}

                  {/* Prior verification applications */}
                  {activeDetail.applicationHistory.length > 0 && (
                    <section aria-label="Verification application history" className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <History className="h-4 w-4 text-forest" />
                        <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                          Consultant verification history ({activeDetail.applicationHistory.length})
                        </h3>
                      </div>

                      <ul className="space-y-2">
                        {activeDetail.applicationHistory.map((app) => (
                          <li
                            key={app.id}
                            className="rounded-lg border border-border-subtle bg-ivory/60 px-3.5 py-2.5 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-charcoal">
                                {app.designation} · {app.organization}
                              </span>
                              <Badge
                                variant={
                                  app.status === 'APPROVED'
                                    ? 'confirmed'
                                    : app.status === 'REJECTED'
                                      ? 'suspected'
                                      : 'reviewRequired'
                                }
                              >
                                {app.status}
                              </Badge>
                            </div>
                            <p className="text-charcoal-muted">
                              Submitted {formatDate(app.submittedAt)}
                              {app.reviewedAt
                                ? ` · Reviewed ${formatDate(app.reviewedAt)} by ${app.reviewedByAdminName ?? 'Admin'}`
                                : ''}
                            </p>
                            {app.reviewRemarks && (
                              <p className="text-charcoal">Remarks: {app.reviewRemarks}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* Suspend / Reactivate controls */}
                  <section className="border-t border-border-subtle pt-4">
                    {isSelfAccount ? (
                      <p className="text-xs font-medium text-charcoal-muted">
                        Self-suspension is disabled for your active administrator account.
                      </p>
                    ) : activeDetail.isActive ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-charcoal-muted">
                          Suspending immediately blocks login and mutations while keeping past records intact.
                        </p>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={openStatusDialog}
                        >
                          <Ban className="h-4 w-4" />
                          <span>Suspend account</span>
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-charcoal-muted">
                          Reactivating restores login and role permissions for this user.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          onClick={openStatusDialog}
                        >
                          <UserCheck className="h-4 w-4" />
                          <span>Reactivate account</span>
                        </Button>
                      </div>
                    )}
                  </section>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      )}

      {/* Suspend / Reactivate confirmation dialog */}
      <Dialog
        open={Boolean(statusDialogOpen && activeDetail)}
        onClose={closeStatusDialog}
        title={
          activeDetail?.isActive
            ? `Suspend ${activeDetail.name}`
            : `Reactivate ${activeDetail?.name ?? 'account'}`
        }
        description={
          activeDetail?.isActive
            ? 'This blocks sign-in and all protected actions. Existing posts, comments, consultant assessments, and audit logs will remain preserved.'
            : 'This restores normal login and platform permissions for this account.'
        }
      >
        <form onSubmit={handleConfirmStatusChange} className="space-y-4">
          <ErrorBanner message={statusDialogError} />

          <div>
            <Label htmlFor="user-status-reason">
              Reason / administrative note (optional)
            </Label>
            <Textarea
              id="user-status-reason"
              rows={3}
              placeholder={
                activeDetail?.isActive
                  ? 'e.g. Repeated policy violations reported by community...'
                  : 'e.g. Identity verified and account restored...'
              }
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={closeStatusDialog}
              disabled={updatingStatus}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={activeDetail?.isActive ? 'destructive' : 'default'}
              disabled={updatingStatus}
            >
              {updatingStatus
                ? 'Updating...'
                : activeDetail?.isActive
                  ? 'Confirm suspension'
                  : 'Confirm reactivation'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
