import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  FileText,
  Flag,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader } from '../../components/ui/card'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { sanitizeAuditText } from '../../lib/sanitizeAudit'
import { formatRelativeDate } from '../../lib/utils'
import { adminService } from '../../services/adminService'
import type { AdminAuditLogEntry, AdminOverviewStats } from '../../types/admin'

const AUDIT_ACTION_LABELS: Record<string, string> = {
  CONSULTANT_APPLICATION_APPROVED: 'Application approved',
  CONSULTANT_APPLICATION_REJECTED: 'Application rejected',
  USER_SUSPENDED: 'Account suspended',
  USER_REACTIVATED: 'Account reactivated',
  MODERATION_FLAG_DISMISSED: 'Flag dismissed',
  MODERATION_POST_HIDDEN: 'Observation hidden',
  MODERATION_POST_RESTORED: 'Observation restored',
  MODERATION_COMMENT_HIDDEN: 'Comment hidden',
  MODERATION_COMMENT_RESTORED: 'Comment restored',
}

function resolveActivityDestination(
  entry: AdminAuditLogEntry,
  activePostIds: Set<string>,
  knownUserIds: Set<string>,
): { to: string; label: string } {
  if (entry.entityType === 'CONSULTANT_APPLICATION') {
    return { to: '/admin/verifications', label: 'View verifications' }
  }
  if (entry.entityType === 'USER') {
    if (knownUserIds.has(entry.entityId)) {
      return { to: `/users/${entry.entityId}`, label: 'View member profile' }
    }
    return { to: '/admin/users', label: 'Open users' }
  }
  if (entry.entityType === 'POST') {
    if (entry.action !== 'MODERATION_POST_HIDDEN' && activePostIds.has(entry.entityId)) {
      return { to: `/posts/${entry.entityId}`, label: 'Open report' }
    }
    return { to: '/admin/moderation', label: 'Open moderation' }
  }
  if (entry.entityType === 'COMMENT' || entry.entityType === 'CONTENT_FLAG') {
    return { to: '/admin/moderation', label: 'Open moderation' }
  }
  return { to: '/admin/audit-logs', label: 'View audit logs' }
}

export function AdminOverviewPage() {
  useDocumentTitle('Platform overview')

  const [overview, setOverview] = useState<AdminOverviewStats | null>(null)
  const [activePostIds, setActivePostIds] = useState<Set<string>>(() => new Set())
  const [knownUserIds, setKnownUserIds] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const loadOverviewData = useCallback(async () => {
    const overviewData = await adminService.getOverview()
    // Best-effort lookup to keep activity destination links valid without failing overview if secondary list fails
    const [reportsRes, usersRes] = await Promise.allSettled([
      adminService.getReports({ status: 'ALL' }),
      adminService.getUsers(),
    ])
    return {
      overviewData,
      postIds:
        reportsRes.status === 'fulfilled'
          ? new Set(reportsRes.value.map((p) => p.id))
          : new Set<string>(),
      userIds:
        usersRes.status === 'fulfilled'
          ? new Set(usersRes.value.map((u) => u.id))
          : new Set<string>(),
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    loadOverviewData()
      .then(({ overviewData, postIds, userIds }) => {
        if (!cancelled) {
          setOverview(overviewData)
          setActivePostIds(postIds)
          setKnownUserIds(userIds)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load platform overview.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [loadOverviewData, refreshTick])

  function handleRetry() {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }

  if (loading) {
    return <LoadingState label="Loading platform overview..." />
  }

  if (error || !overview) {
    return (
      <div className="space-y-4">
        <ErrorBanner message={error ?? 'Unable to load platform overview.'} />
        <Button type="button" variant="outline" onClick={handleRetry}>
          <RefreshCw className="h-4 w-4" />
          <span>Retry</span>
        </Button>
      </div>
    )
  }

  const maxCropCount = Math.max(
    1,
    ...overview.reportsByCropThisWeek.map((item) => item.count),
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
            Platform overview
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Monitor member accounts, pending consultant verifications, moderation flags, and active crop reports across LeafLens.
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
          <span>Refresh metrics</span>
        </Button>
      </div>

      {/* Primary administration summary */}
      <section
        aria-label="Platform statistics"
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
      >
        {/* Users breakdown */}
        <Card className="flex flex-col justify-between p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
                Platform users
              </span>
              <Users className="h-4 w-4 text-forest" />
            </div>
            <p className="font-editorial text-3xl font-bold text-charcoal">
              {overview.totalUsers}
            </p>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-charcoal-muted">
              <div className="flex items-center justify-between">
                <dt>Farmers</dt>
                <dd className="font-semibold text-charcoal">{overview.farmersCount}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt>Consultants</dt>
                <dd className="font-semibold text-charcoal">{overview.consultantsCount}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt>Admins</dt>
                <dd className="font-semibold text-charcoal">{overview.adminsCount}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt>Suspended</dt>
                <dd
                  className={
                    overview.suspendedUsersCount > 0
                      ? 'font-semibold text-danger'
                      : 'font-semibold text-charcoal'
                  }
                >
                  {overview.suspendedUsersCount}
                </dd>
              </div>
            </dl>
          </div>

          <Link
            to="/admin/users"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-forest underline-offset-4 hover:underline"
          >
            <span>Manage user directory</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>

        {/* Pending consultant applications */}
        <Card className="flex flex-col justify-between border-l-4 border-l-forest p-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
                Consultant applications
              </span>
              <BadgeCheck className="h-4 w-4 text-forest" />
            </div>
            <p className="font-editorial text-3xl font-bold text-charcoal">
              {overview.pendingVerifications}
            </p>
            <p className="text-xs leading-relaxed text-charcoal-muted">
              Awaiting credential inspection before platform and assessment access activates.
            </p>
          </div>

          <Link
            to="/admin/verifications?status=PENDING"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-forest underline-offset-4 hover:underline"
          >
            <span>Review pending applications</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>

        {/* Unresolved content moderation flags */}
        <Card className="flex flex-col justify-between border-l-4 border-l-terracotta p-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
                Moderation flags
              </span>
              <Flag className="h-4 w-4 text-terracotta" />
            </div>
            <p className="font-editorial text-3xl font-bold text-charcoal">
              {overview.unresolvedFlags}
            </p>
            <p className="text-xs leading-relaxed text-charcoal-muted">
              Unresolved user safety flags on posts and comments. Separate from crop statuses.
            </p>
          </div>

          <Link
            to="/admin/moderation?status=PENDING"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-forest underline-offset-4 hover:underline"
          >
            <span>Open moderation queue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>

        {/* Active agricultural reports (excluding soft-deleted posts) */}
        <Card className="flex flex-col justify-between p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
                Active crop reports
              </span>
              <FileText className="h-4 w-4 text-forest" />
            </div>
            <div className="flex items-baseline gap-2">
              <p className="font-editorial text-3xl font-bold text-charcoal">
                {overview.totalPosts}
              </p>
              <span className="text-xs text-charcoal-muted">published</span>
            </div>
            <dl className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-charcoal-muted">Suspected</dt>
                <dd className="font-semibold text-charcoal">{overview.suspectedReports}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-charcoal-muted">Review required</dt>
                <dd className="font-semibold text-charcoal">
                  {overview.reviewRequiredReports}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-charcoal-muted">Confirmed</dt>
                <dd className="font-semibold text-forest">{overview.confirmedReports}</dd>
              </div>
            </dl>
          </div>

          <Link
            to="/admin/reports"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-forest underline-offset-4 hover:underline"
          >
            <span>Open report oversight</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
      </section>

      {/* Secondary analytical & activity row */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        {/* Weekly crop breakdown */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-xl font-bold text-charcoal">
                Reports by crop this week
              </h2>
              <p className="text-xs text-charcoal-muted">
                Active non-deleted observations submitted in the last 7 days.
              </p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {overview.reportsByCropThisWeek.length === 0 ? (
              <EmptyState
                title="No reports recorded this week"
                description="Active farmer and consultant observations from the last 7 days will appear here."
              />
            ) : (
              <ul className="space-y-3.5">
                {overview.reportsByCropThisWeek.map((item) => {
                  const pct = Math.max(
                    8,
                    Math.round((item.count / maxCropCount) * 100),
                  )
                  return (
                    <li key={item.cropId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-charcoal">{item.cropName}</span>
                        <span className="text-xs font-medium text-charcoal-muted">
                          {item.count} {item.count === 1 ? 'report' : 'reports'}
                        </span>
                      </div>
                      <div
                        className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted"
                        role="progressbar"
                        aria-label={`${item.cropName} weekly reports`}
                        aria-valuenow={item.count}
                        aria-valuemin={0}
                        aria-valuemax={maxCropCount}
                      >
                        <div
                          className="h-full rounded-full bg-forest transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            {overview.suspendedUsersCount > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-amber-soft/60 px-3.5 py-2.5 text-xs text-charcoal">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-warm" />
                  <span>
                    {overview.suspendedUsersCount} suspended account
                    {overview.suspendedUsersCount === 1 ? '' : 's'} currently blocked
                  </span>
                </span>
                <Link
                  to="/admin/users?isActive=SUSPENDED"
                  className="font-semibold text-forest underline-offset-4 hover:underline"
                >
                  Inspect
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent platform activity */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-xl font-bold text-charcoal">
                Recent platform activity
              </h2>
              <p className="text-xs text-charcoal-muted">
                Latest immutable administrative audit events.
              </p>
            </div>
            <Link
              to="/admin/audit-logs"
              className="text-xs font-semibold text-forest underline-offset-4 hover:underline"
            >
              View audit ledger →
            </Link>
          </CardHeader>
          <CardContent>
            {overview.recentActivity.length === 0 ? (
              <EmptyState
                title="No administrative actions recorded yet"
                description="Consultant verification decisions, user suspensions, and moderation actions will be logged here."
              />
            ) : (
              <ol className="divide-y divide-border-subtle">
                {overview.recentActivity.map((entry) => {
                  const destination = resolveActivityDestination(
                    entry,
                    activePostIds,
                    knownUserIds,
                  )
                  const safeAction = sanitizeAuditText(entry.action) ?? 'ADMIN_EVENT'
                  const safeTargetLabel = sanitizeAuditText(entry.targetLabel)
                  const safeActorName = sanitizeAuditText(entry.actorName) ?? 'System / Unknown actor'
                  const safeDetails =
                    sanitizeAuditText(entry.details) ?? 'No additional details recorded.'
                  return (
                    <li key={entry.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="softGreen">
                            {AUDIT_ACTION_LABELS[safeAction] ?? safeAction}
                          </Badge>
                          {safeTargetLabel && (
                            <span className="text-xs font-semibold text-charcoal">
                              {safeTargetLabel}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-charcoal-muted">
                          {formatRelativeDate(entry.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-charcoal-muted">
                        <span className="font-semibold text-charcoal">
                          {safeActorName}
                        </span>{' '}
                        · {safeDetails}
                      </p>

                      <div>
                        <Link
                          to={destination.to}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-forest underline-offset-4 hover:underline"
                        >
                          <span>{destination.label}</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
