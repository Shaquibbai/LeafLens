import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  Clock,
  FileSearch,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader } from '../../components/ui/card'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Select } from '../../components/ui/select'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { sanitizeAuditText } from '../../lib/sanitizeAudit'
import { cn, formatRelativeDate } from '../../lib/utils'
import { adminService } from '../../services/adminService'
import type {
  AdminAuditAction,
  AdminAuditEntityType,
  AdminAuditLogEntry,
} from '../../types/admin'
import type { UserRole } from '../../types/auth'

type ActorRoleFilter = UserRole | 'ALL'
type ActionFilter = AdminAuditAction | 'ALL'
type EntityTypeFilter = AdminAuditEntityType | 'ALL'
type DateRangeFilter = 'all' | '7d' | '30d' | '90d'

const PAGE_SIZE = 15

const AUDIT_ACTIONS: AdminAuditAction[] = [
  'CONSULTANT_APPLICATION_APPROVED',
  'CONSULTANT_APPLICATION_REJECTED',
  'USER_SUSPENDED',
  'USER_REACTIVATED',
  'MODERATION_FLAG_DISMISSED',
  'MODERATION_POST_HIDDEN',
  'MODERATION_POST_RESTORED',
  'MODERATION_COMMENT_HIDDEN',
  'MODERATION_COMMENT_RESTORED',
]

const ENTITY_TYPES: AdminAuditEntityType[] = [
  'CONSULTANT_APPLICATION',
  'USER',
  'POST',
  'COMMENT',
  'CONTENT_FLAG',
]

const ACTION_LABELS: Record<string, string> = {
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

const ENTITY_LABELS: Record<string, string> = {
  CONSULTANT_APPLICATION: 'Consultant application',
  USER: 'Member account',
  POST: 'Crop observation',
  COMMENT: 'Comment',
  CONTENT_FLAG: 'Moderation flag',
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin',
  CONSULTANT: 'Consultant',
  FARMER: 'Farmer',
  SYSTEM: 'System',
}

function parseInitialActorRole(raw: string | null): ActorRoleFilter {
  if (raw === 'ADMIN' || raw === 'CONSULTANT' || raw === 'FARMER' || raw === 'ALL') {
    return raw
  }
  return 'ALL'
}

function parseInitialAction(raw: string | null): ActionFilter {
  if (raw && (AUDIT_ACTIONS as string[]).includes(raw)) {
    return raw as AdminAuditAction
  }
  return 'ALL'
}

function parseInitialEntityType(raw: string | null): EntityTypeFilter {
  if (raw && (ENTITY_TYPES as string[]).includes(raw)) {
    return raw as AdminAuditEntityType
  }
  return 'ALL'
}

function parseInitialDateRange(raw: string | null): DateRangeFilter {
  if (raw === 'all' || raw === '7d' || raw === '30d' || raw === '90d') {
    return raw
  }
  return 'all'
}

function formatActionLabel(action: unknown): string {
  const safe = sanitizeAuditText(action)
  if (!safe) return 'Unknown event'
  return ACTION_LABELS[safe] ?? safe.replaceAll('_', ' ').toLowerCase()
}

function formatEntityLabel(entityType: unknown): string {
  const safe = sanitizeAuditText(entityType)
  if (!safe) return 'Unknown target'
  return ENTITY_LABELS[safe] ?? safe.replaceAll('_', ' ').toLowerCase()
}

function formatRoleLabel(role: unknown): string {
  const safe = sanitizeAuditText(role)
  if (!safe) return 'Role unavailable'
  return ROLE_LABELS[safe] ?? safe
}

function getActionBadgeVariant(
  action: unknown,
): 'softGreen' | 'suspected' | 'reviewRequired' | 'neutral' {
  switch (action) {
    case 'CONSULTANT_APPLICATION_APPROVED':
    case 'USER_REACTIVATED':
    case 'MODERATION_POST_RESTORED':
    case 'MODERATION_COMMENT_RESTORED':
      return 'softGreen'
    case 'CONSULTANT_APPLICATION_REJECTED':
    case 'USER_SUSPENDED':
    case 'MODERATION_POST_HIDDEN':
    case 'MODERATION_COMMENT_HIDDEN':
      return 'suspected'
    case 'MODERATION_FLAG_DISMISSED':
      return 'reviewRequired'
    default:
      return 'neutral'
  }
}

function formatAuditTimestamp(isoDate: unknown): string {
  const safe = sanitizeAuditText(isoDate)
  if (!safe) return 'Timestamp unavailable'
  const date = new Date(safe)
  if (Number.isNaN(date.getTime())) return safe
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AdminAuditLogsPage() {
  useDocumentTitle('Audit logs')
  const [searchParams, setSearchParams] = useSearchParams()

  const urlSearchValue = searchParams.get('search') ?? ''
  const [searchInput, setSearchInput] = useState(urlSearchValue)
  const [syncedUrlSearch, setSyncedUrlSearch] = useState(urlSearchValue)

  // Synchronize search input only when URL query parameter changes externally
  if (urlSearchValue !== syncedUrlSearch) {
    setSyncedUrlSearch(urlSearchValue)
    setSearchInput(urlSearchValue)
  }

  const debouncedSearch = useDebounce(searchInput, 250)
  const effectiveSearch = searchInput.trim() === '' ? '' : debouncedSearch.trim()

  const actorRoleFilter = parseInitialActorRole(searchParams.get('actorRole'))
  const actionFilter = parseInitialAction(searchParams.get('action'))
  const entityTypeFilter = parseInitialEntityType(searchParams.get('entityType'))
  const dateRangeFilter = parseInitialDateRange(searchParams.get('dateRange'))

  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([])
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const updateUrlParam = useCallback(
    (key: string, value: string, defaultValue = '') => {
      const next = new URLSearchParams(searchParams)
      if (!value || value === defaultValue) {
        next.delete(key)
      } else {
        next.set(key, value)
      }
      if (next.toString() !== searchParams.toString()) {
        setSearchParams(next, { replace: true })
      }
    },
    [searchParams, setSearchParams],
  )

  // Persist debounced search to URL query params using replace navigation
  useEffect(() => {
    const trimmedInput = searchInput.trim()
    const normalizedDebounced = debouncedSearch.trim()
    if (trimmedInput !== normalizedDebounced) return
    if (normalizedDebounced === urlSearchValue) return

    const next = new URLSearchParams(searchParams)
    if (!normalizedDebounced) {
      next.delete('search')
    } else {
      next.set('search', normalizedDebounced)
    }
    setSearchParams(next, { replace: true })
  }, [debouncedSearch, searchInput, urlSearchValue, searchParams, setSearchParams])

  const fetchLogs = useCallback(async () => {
    return adminService.getAuditLogs({
      search: effectiveSearch || undefined,
      actorRole: actorRoleFilter,
      action: actionFilter,
      entityType: entityTypeFilter,
      dateRange: dateRangeFilter,
    })
  }, [effectiveSearch, actorRoleFilter, actionFilter, entityTypeFilter, dateRangeFilter])

  useEffect(() => {
    let cancelled = false
    fetchLogs()
      .then((entries) => {
        if (!cancelled) {
          setLogs(entries)
          setVisibleCount(PAGE_SIZE)
          setSelectedLogId((prev) => {
            if (prev && entries.some((entry) => entry.id === prev)) return prev
            return entries[0]?.id ?? null
          })
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load administrative audit logs.',
          )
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
  }, [fetchLogs, refreshTick])

  const selectedLog =
    logs.find((entry) => entry.id === selectedLogId) ?? logs[0] ?? null
  const visibleLogs = logs.slice(0, visibleCount)
  const hasMoreLogs = logs.length > visibleLogs.length

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    actorRoleFilter !== 'ALL' ||
    actionFilter !== 'ALL' ||
    entityTypeFilter !== 'ALL' ||
    dateRangeFilter !== 'all'

  const handleResetFilters = () => {
    setSearchInput('')
    setSyncedUrlSearch('')
    setSearchParams({}, { replace: true })
  }

  const handleRefresh = () => {
    setError(null)
    setLoading(true)
    setRefreshTick((n) => n + 1)
  }

  return (
    <div className="space-y-6">
      {/* Editorial header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-forest">
            Governance &amp; compliance
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-bold text-charcoal sm:text-3xl">
            Audit logs
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-charcoal-muted">
            Chronological, read-only ledger of verification decisions, account status
            updates, and content moderation actions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="neutral" className="gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            Read-only ledger
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={loading}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Production immutability clarity */}
      <Alert variant="info">
        <div className="flex items-start gap-2 text-xs leading-relaxed">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
          <span>
            This workspace is strictly read-only—audit records cannot be edited, deleted,
            or purged from the interface. In mock mode, entries are stored locally in the
            browser; in production, append-only immutability is enforced by backend write
            controls and database permissions.
          </span>
        </div>
      </Alert>

      {/* Filter toolbar */}
      <Card>
        <CardContent className="pt-5">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-3 space-y-1.5">
              <Label htmlFor="audit-search">Search audit ledger</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
                <Input
                  id="audit-search"
                  value={searchInput}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    setSearchInput(nextVal)
                    if (!nextVal.trim() && searchParams.has('search')) {
                      updateUrlParam('search', '')
                    }
                  }}
                  placeholder="Actor, target ID, reason, or summary..."
                  className="pl-9"
                />
              </div>
            </div>

            <div className="lg:col-span-2 space-y-1.5">
              <Label htmlFor="audit-actor-role">Actor role</Label>
              <Select
                id="audit-actor-role"
                value={actorRoleFilter}
                onChange={(e) =>
                  updateUrlParam('actorRole', e.target.value as ActorRoleFilter, 'ALL')
                }
              >
                <option value="ALL">All roles</option>
                <option value="ADMIN">Admin</option>
                <option value="CONSULTANT">Consultant</option>
                <option value="FARMER">Farmer</option>
              </Select>
            </div>

            <div className="lg:col-span-3 space-y-1.5">
              <Label htmlFor="audit-action-filter">Event type</Label>
              <Select
                id="audit-action-filter"
                value={actionFilter}
                onChange={(e) =>
                  updateUrlParam('action', e.target.value as ActionFilter, 'ALL')
                }
              >
                <option value="ALL">All events</option>
                {AUDIT_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {formatActionLabel(action)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-2 space-y-1.5">
              <Label htmlFor="audit-entity-filter">Target entity</Label>
              <Select
                id="audit-entity-filter"
                value={entityTypeFilter}
                onChange={(e) =>
                  updateUrlParam('entityType', e.target.value as EntityTypeFilter, 'ALL')
                }
              >
                <option value="ALL">All targets</option>
                {ENTITY_TYPES.map((entity) => (
                  <option key={entity} value={entity}>
                    {formatEntityLabel(entity)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-2 space-y-1.5">
              <Label htmlFor="audit-date-range">Period</Label>
              <Select
                id="audit-date-range"
                value={dateRangeFilter}
                onChange={(e) =>
                  updateUrlParam('dateRange', e.target.value as DateRangeFilter, 'all')
                }
              >
                <option value="all">All time</option>
                <option value="7d">7 days</option>
                <option value="30d">30 days</option>
                <option value="90d">90 days</option>
              </Select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs text-charcoal-muted">
            <span>
              Showing <strong className="text-charcoal">{visibleLogs.length}</strong> of{' '}
              <strong className="text-charcoal">{logs.length}</strong> matching audit{' '}
              {logs.length === 1 ? 'record' : 'records'}
            </span>
            {hasActiveFilters && (
              <Button type="button" variant="ghost" size="sm" onClick={handleResetFilters}>
                Reset filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="space-y-2">
          <ErrorBanner message={error} />
          <div>
            <Button type="button" variant="outline" size="sm" onClick={handleRefresh}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </Button>
          </div>
        </div>
      )}

      {loading && logs.length === 0 ? (
        <LoadingState label="Loading administrative audit trail..." />
      ) : error && logs.length === 0 ? null : logs.length === 0 ? (
        <EmptyState
          title="No matching audit records"
          description="Try broadening your search, changing the date window, or clearing event filters."
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Chronological ledger list */}
          <section aria-label="Audit log entries" className="lg:col-span-7 space-y-3">
            {visibleLogs.map((entry) => {
              const isSelected = selectedLog?.id === entry.id
              const safeActor = sanitizeAuditText(entry.actorName) ?? 'System / Unknown actor'
              const safeEntityId = sanitizeAuditText(entry.entityId)
              const safeId = sanitizeAuditText(entry.id) ?? 'Unknown ID'
              const safeTarget =
                sanitizeAuditText(entry.targetLabel) ?? safeEntityId ?? 'Target unavailable'
              const safeDetails =
                sanitizeAuditText(entry.details) ?? 'No event summary recorded.'
              const safeBefore = sanitizeAuditText(entry.beforeValue)
              const safeAfter = sanitizeAuditText(entry.afterValue)

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedLogId(entry.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    'w-full rounded-2xl border bg-surface p-4 text-left transition-colors',
                    isSelected
                      ? 'border-forest ring-2 ring-forest/15'
                      : 'border-border-subtle hover:border-forest/40',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={getActionBadgeVariant(entry.action)}>
                        {formatActionLabel(entry.action)}
                      </Badge>
                      <Badge variant="neutral">{formatEntityLabel(entry.entityType)}</Badge>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-charcoal-muted">
                      <Clock className="h-3.5 w-3.5" />
                      {formatRelativeDate(entry.createdAt)}
                    </span>
                  </div>

                  <p className="mt-2 font-semibold text-charcoal">{safeTarget}</p>

                  <p className="mt-1 line-clamp-2 text-sm text-charcoal-muted">
                    {safeDetails}
                  </p>

                  {(safeBefore || safeAfter) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-md bg-ivory px-2 py-0.5 font-medium text-charcoal-muted">
                        {safeBefore ?? 'Unset'}
                      </span>
                      <ArrowRight className="h-3 w-3 text-charcoal-muted" />
                      <span className="rounded-md bg-forest-soft px-2 py-0.5 font-semibold text-forest">
                        {safeAfter ?? 'Unset'}
                      </span>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle/70 pt-2.5 text-xs text-charcoal-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-forest" />
                      <span className="font-medium text-charcoal">{safeActor}</span>
                      <span>({formatRoleLabel(entry.actorRole)})</span>
                    </span>
                    <span className="font-mono text-[11px]">{safeEntityId ?? safeId}</span>
                  </div>
                </button>
              )
            })}

            {hasMoreLogs && (
              <div className="pt-2 text-center">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                >
                  Show more ({logs.length - visibleLogs.length} remaining)
                </Button>
              </div>
            )}
          </section>

          {/* Structured detail panel */}
          <aside aria-label="Audit event details" className="lg:col-span-5">
            {selectedLog ? (
              <Card className="lg:sticky lg:top-6">
                <CardHeader className="space-y-3 border-b border-border-subtle">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-forest">
                      <FileSearch className="h-4 w-4" />
                      Event record
                    </div>
                    <Badge variant="neutral">
                      {sanitizeAuditText(selectedLog.outcome) ?? 'RECORDED'}
                    </Badge>
                  </div>

                  <div>
                    <h2 className="font-editorial text-xl font-bold text-charcoal">
                      {formatActionLabel(selectedLog.action)}
                    </h2>
                    <p className="mt-0.5 text-sm text-charcoal-muted">
                      {sanitizeAuditText(selectedLog.targetLabel) ??
                        sanitizeAuditText(selectedLog.entityId) ??
                        'Target snapshot unavailable'}
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5 pt-5">
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div className="rounded-xl border border-border-subtle bg-ivory/70 p-3">
                      <dt className="text-xs font-medium text-charcoal-muted">Actor</dt>
                      <dd className="mt-0.5 font-semibold text-charcoal">
                        {sanitizeAuditText(selectedLog.actorName) ?? 'System / Unknown actor'}
                      </dd>
                      <dd className="mt-0.5 text-xs text-charcoal-muted">
                        Role: {formatRoleLabel(selectedLog.actorRole)}
                      </dd>
                    </div>

                    <div className="rounded-xl border border-border-subtle bg-ivory/70 p-3">
                      <dt className="text-xs font-medium text-charcoal-muted">Timestamp</dt>
                      <dd className="mt-0.5 font-semibold text-charcoal">
                        {formatAuditTimestamp(selectedLog.createdAt)}
                      </dd>
                      <dd className="mt-0.5 text-xs text-charcoal-muted">
                        {formatRelativeDate(selectedLog.createdAt)}
                      </dd>
                    </div>

                    <div className="rounded-xl border border-border-subtle bg-ivory/70 p-3">
                      <dt className="text-xs font-medium text-charcoal-muted">Target entity</dt>
                      <dd className="mt-0.5 font-semibold text-charcoal">
                        {formatEntityLabel(selectedLog.entityType)}
                      </dd>
                      <dd className="mt-0.5 font-mono text-xs text-charcoal-muted">
                        {sanitizeAuditText(selectedLog.entityId) ?? 'No target ID'}
                      </dd>
                    </div>

                    <div className="rounded-xl border border-border-subtle bg-ivory/70 p-3">
                      <dt className="text-xs font-medium text-charcoal-muted">
                        Audit record ID
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-semibold text-charcoal break-all">
                        {sanitizeAuditText(selectedLog.id) ?? 'Unknown ID'}
                      </dd>
                      <dd className="mt-0.5 font-mono text-[11px] text-charcoal-muted">
                        {sanitizeAuditText(selectedLog.action) ?? 'UNKNOWN_ACTION'}
                      </dd>
                    </div>
                  </dl>

                  {(selectedLog.beforeValue !== undefined && selectedLog.beforeValue !== null) ||
                  (selectedLog.afterValue !== undefined && selectedLog.afterValue !== null) ? (
                    <section
                      aria-label="State transition"
                      className="rounded-xl border border-border-subtle bg-surface p-3.5 space-y-2"
                    >
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        State transition
                      </h3>
                      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                        <div className="rounded-lg bg-ivory px-3 py-2 text-xs">
                          <p className="text-[11px] text-charcoal-muted">Before</p>
                          <p className="font-semibold text-charcoal break-words">
                            {sanitizeAuditText(selectedLog.beforeValue) ?? 'Not recorded'}
                          </p>
                        </div>
                        <ArrowRight className="hidden h-4 w-4 text-charcoal-muted sm:block" />
                        <div className="rounded-lg bg-forest-soft/70 px-3 py-2 text-xs">
                          <p className="text-[11px] text-forest">After</p>
                          <p className="font-semibold text-charcoal break-words">
                            {sanitizeAuditText(selectedLog.afterValue) ?? 'Not recorded'}
                          </p>
                        </div>
                      </div>
                    </section>
                  ) : null}

                  {sanitizeAuditText(selectedLog.reason) && (
                    <section
                      aria-label="Administrative reason"
                      className="rounded-xl border border-border-subtle bg-surface p-3.5 space-y-1"
                    >
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Recorded reason / note
                      </h3>
                      <p className="text-sm text-charcoal break-words">
                        {sanitizeAuditText(selectedLog.reason)}
                      </p>
                    </section>
                  )}

                  {sanitizeAuditText(selectedLog.metadata) && (
                    <section
                      aria-label="Event metadata"
                      className="rounded-xl border border-border-subtle bg-surface p-3.5 space-y-1"
                    >
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Structured metadata
                      </h3>
                      <p className="font-mono text-xs leading-relaxed text-charcoal break-all">
                        {sanitizeAuditText(selectedLog.metadata)}
                      </p>
                    </section>
                  )}

                  <section
                    aria-label="Event summary"
                    className="rounded-xl border border-border-subtle bg-surface p-3.5 space-y-1"
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                      Event details
                    </h3>
                    <p className="text-sm leading-relaxed text-charcoal break-words">
                      {sanitizeAuditText(selectedLog.details) ??
                        'No additional event summary recorded.'}
                    </p>
                  </section>
                </CardContent>
              </Card>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  )
}
