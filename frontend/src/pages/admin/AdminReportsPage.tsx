import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { ImageGallery } from '../../components/common/ImageGallery'
import { LoadingState } from '../../components/common/LoadingState'
import { LocationSelector } from '../../components/common/LocationSelector'
import { StatusBadge } from '../../components/common/StatusBadge'
import { UserAvatar } from '../../components/common/UserAvatar'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader } from '../../components/ui/card'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Select } from '../../components/ui/select'
import { CROPS } from '../../constants/crops'
import { POST_STATUS_META } from '../../constants/statuses'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { generatePostHeading } from '../../lib/postTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import { adminService } from '../../services/adminService'
import type { AdminOverviewStats, AdminReportListFilters } from '../../types/admin'
import type { Post, PostDetail, PostStatus } from '../../types/post'

type ReportStatusFilter = PostStatus | 'ALL'
type DateRangeFilter = NonNullable<AdminReportListFilters['dateRange']>

const PAGE_SIZE = 10

const STATUS_TABS: { value: ReportStatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'SUSPECTED', label: POST_STATUS_META.SUSPECTED.label },
  { value: 'REVIEW_REQUIRED', label: POST_STATUS_META.REVIEW_REQUIRED.label },
  { value: 'CONFIRMED', label: POST_STATUS_META.CONFIRMED.label },
]

function parseStatusParam(raw: string | null): ReportStatusFilter {
  if (
    raw === 'SUSPECTED' ||
    raw === 'REVIEW_REQUIRED' ||
    raw === 'CONFIRMED' ||
    raw === 'ALL'
  ) {
    return raw
  }
  return 'ALL'
}

function parseDateRangeParam(raw: string | null): DateRangeFilter {
  if (raw === '7d' || raw === '30d' || raw === '90d' || raw === 'all') {
    return raw
  }
  return 'all'
}

function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AdminReportsPage() {
  useDocumentTitle('Agricultural report oversight')
  const [searchParams, setSearchParams] = useSearchParams()

  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>(() =>
    parseStatusParam(searchParams.get('status')),
  )
  const [cropId, setCropId] = useState(() => searchParams.get('cropId') ?? '')
  const [divisionId, setDivisionId] = useState(() => searchParams.get('divisionId') ?? '')
  const [districtId, setDistrictId] = useState(() => searchParams.get('districtId') ?? '')
  const [upazilaId, setUpazilaId] = useState(() => searchParams.get('upazilaId') ?? '')
  const [dateRange, setDateRange] = useState<DateRangeFilter>(() =>
    parseDateRangeParam(searchParams.get('dateRange')),
  )
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)

  const [reports, setReports] = useState<Post[]>([])
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE)
  const [overview, setOverview] = useState<AdminOverviewStats | null>(null)
  const [overviewError, setOverviewError] = useState<string | null>(null)
  const [retryingOverview, setRetryingOverview] = useState(false)
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null)
  const [reportDetail, setReportDetail] = useState<PostDetail | null>(null)

  const [loadingList, setLoadingList] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const updateUrlParam = useCallback(
    (key: string, value: string, defaultValue = '') => {
      const next = new URLSearchParams(searchParams)
      if (!value || value === defaultValue) {
        next.delete(key)
      } else {
        next.set(key, value)
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const fetchReports = useCallback(async () => {
    return Promise.allSettled([
      adminService.getReports({
        search: debouncedSearch || undefined,
        status: statusFilter,
        cropId: cropId || undefined,
        divisionId: divisionId || undefined,
        districtId: districtId || undefined,
        upazilaId: upazilaId || undefined,
        dateRange,
      }),
      adminService.getOverview(),
    ])
  }, [debouncedSearch, statusFilter, cropId, divisionId, districtId, upazilaId, dateRange])

  useEffect(() => {
    let cancelled = false
    fetchReports()
      .then(([reportsResult, overviewResult]) => {
        if (cancelled) return

        if (overviewResult.status === 'fulfilled') {
          setOverview(overviewResult.value)
          setOverviewError(null)
        } else {
          // Never retain stale platform metrics or treat failed totals as zero
          setOverview(null)
          setOverviewError(
            overviewResult.reason instanceof Error
              ? overviewResult.reason.message
              : 'Platform report totals could not be refreshed.',
          )
        }

        if (reportsResult.status === 'fulfilled') {
          const reportList = reportsResult.value
          setReports(reportList)
          setSelectedPostId((prev) => {
            if (prev && reportList.some((p) => p.id === prev)) return prev
            return reportList[0]?.id ?? null
          })
          setError(null)
        } else {
          setError(
            reportsResult.reason instanceof Error
              ? reportsResult.reason.message
              : 'Unable to load agricultural crop reports.',
          )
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
  }, [fetchReports, refreshTick])

  useEffect(() => {
    if (!selectedPostId) return
    let cancelled = false
    adminService
      .getReportDetail(selectedPostId)
      .then((detail) => {
        if (!cancelled) {
          setReportDetail(detail)
          setDetailError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setReportDetail(null)
          setDetailError(
            err instanceof Error ? err.message : 'Unable to load report details.',
          )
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
  }, [selectedPostId, refreshTick])

  function handleSelectReport(postId: string) {
    if (postId !== selectedPostId) {
      setLoadingDetail(true)
      setDetailError(null)
      setSelectedPostId(postId)
    }
  }

  function handleRetry() {
    setLoadingList(true)
    setError(null)
    setOverviewError(null)
    setRefreshTick((t) => t + 1)
  }

  async function handleRetryOverview() {
    if (retryingOverview) return
    setRetryingOverview(true)
    try {
      const freshOverview = await adminService.getOverview()
      setOverview(freshOverview)
      setOverviewError(null)
    } catch (err) {
      setOverview(null)
      setOverviewError(
        err instanceof Error
          ? err.message
          : 'Platform report totals could not be refreshed.',
      )
    } finally {
      setRetryingOverview(false)
    }
  }

  function resetFilters() {
    setSearchInput('')
    setStatusFilter('ALL')
    setCropId('')
    setDivisionId('')
    setDistrictId('')
    setUpazilaId('')
    setDateRange('all')
    setVisibleLimit(PAGE_SIZE)
    setSearchParams({}, { replace: true })
  }

  const hasActiveFilters = Boolean(
    searchInput ||
      statusFilter !== 'ALL' ||
      cropId ||
      divisionId ||
      districtId ||
      upazilaId ||
      dateRange !== 'all',
  )

  const visibleReports = reports.slice(0, visibleLimit)
  const activeDetail =
    selectedPostId && reportDetail?.id === selectedPostId ? reportDetail : null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
            Agricultural report oversight
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Read-only oversight of active crop health reports, regional distribution, consultant assessments, and status lifecycle history.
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
          <span>Refresh reports</span>
        </Button>
      </div>

      {/* Authoritative platform active counts (separate from moderation flags & excluding soft-deleted posts) */}
      {overviewError ? (
        <Alert
          variant="info"
          title="Platform report totals temporarily unavailable"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span>
              {overviewError} Filtered agricultural reports below remain available for
              read-only inspection.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRetryOverview}
              disabled={retryingOverview}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', retryingOverview && 'animate-spin')}
              />
              <span>{retryingOverview ? 'Retrying...' : 'Retry metrics'}</span>
            </Button>
          </div>
        </Alert>
      ) : (
        overview && (
          <section
            aria-label="Active report status totals"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-ivory/75 px-4 py-3 text-xs"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-charcoal">
                <FileText className="h-3.5 w-3.5 text-forest" />
                <span>Active non-deleted reports: {overview.totalPosts}</span>
              </span>
              <span className="text-border-strong">|</span>
              <span className="text-charcoal-muted">
                {POST_STATUS_META.SUSPECTED.label}:{' '}
                <strong className="text-charcoal">{overview.suspectedReports}</strong>
              </span>
              <span className="text-charcoal-muted">
                {POST_STATUS_META.REVIEW_REQUIRED.label}:{' '}
                <strong className="text-charcoal">{overview.reviewRequiredReports}</strong>
              </span>
              <span className="text-charcoal-muted">
                {POST_STATUS_META.CONFIRMED.label}:{' '}
                <strong className="text-forest">{overview.confirmedReports}</strong>
              </span>
            </div>

            <Link
              to="/admin/moderation"
              className="font-semibold text-forest underline-offset-4 hover:underline"
            >
              Go to content moderation flags →
            </Link>
          </section>
        )
      )}

      {/* Filters card */}
      <section className="rounded-xl border border-border-subtle bg-surface p-4 shadow-(--ll-shadow-card) space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Filter agricultural reports by status"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilter(tab.value)
                    setVisibleLimit(PAGE_SIZE)
                    updateUrlParam('status', tab.value, 'ALL')
                  }}
                  className={cn(
                    'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    active
                      ? 'border-forest bg-forest text-white'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-charcoal-muted underline-offset-4 hover:text-charcoal hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
            <Input
              aria-label="Search agricultural reports"
              placeholder="Search report ID, author, description, disease..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value)
                setVisibleLimit(PAGE_SIZE)
              }}
              className="pl-10"
            />
          </div>

          <div>
            <Label htmlFor="admin-reports-crop" className="sr-only">
              Filter by crop
            </Label>
            <Select
              id="admin-reports-crop"
              aria-label="Filter reports by crop"
              value={cropId}
              onChange={(e) => {
                setCropId(e.target.value)
                setVisibleLimit(PAGE_SIZE)
                updateUrlParam('cropId', e.target.value)
              }}
            >
              <option value="">All crops</option>
              {CROPS.map((crop) => (
                <option key={crop.id} value={crop.id}>
                  {crop.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="admin-reports-date" className="sr-only">
              Filter by time period
            </Label>
            <Select
              id="admin-reports-date"
              aria-label="Filter reports by time period"
              value={dateRange}
              onChange={(e) => {
                const next = e.target.value as DateRangeFilter
                setDateRange(next)
                setVisibleLimit(PAGE_SIZE)
                updateUrlParam('dateRange', next, 'all')
              }}
            >
              <option value="all">All dates</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </Select>
          </div>
        </div>

        <LocationSelector
          divisionId={divisionId}
          districtId={districtId}
          upazilaId={upazilaId}
          onDivisionChange={(next) => {
            setDivisionId(next)
            setVisibleLimit(PAGE_SIZE)
            updateUrlParam('divisionId', next)
          }}
          onDistrictChange={(next) => {
            setDistrictId(next)
            setVisibleLimit(PAGE_SIZE)
            updateUrlParam('districtId', next)
          }}
          onUpazilaChange={(next) => {
            setUpazilaId(next)
            setVisibleLimit(PAGE_SIZE)
            updateUrlParam('upazilaId', next)
          }}
          divisionLabel="Filter by division (optional)"
          districtLabel="Filter by district (optional)"
          upazilaLabel="Filter by upazila (optional)"
          idPrefix="admin-reports-loc"
        />
      </section>

      {error && (
        <div className="space-y-2">
          <ErrorBanner message={error} />
          <div>
            <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </Button>
          </div>
        </div>
      )}

      {loadingList ? (
        <LoadingState label="Loading agricultural reports..." />
      ) : error && reports.length === 0 ? null : reports.length === 0 ? (
        <EmptyState
          title="No matching agricultural reports"
          description="No active crop reports match the selected status, crop, administrative location, or date filters."
          action={
            hasActiveFilters && (
              <Button type="button" variant="outline" onClick={resetFilters}>
                Clear all filters
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <p className="text-xs font-medium text-charcoal-muted">
            Showing {visibleReports.length} of {reports.length} matching active report
            {reports.length === 1 ? '' : 's'} (soft-deleted posts excluded).
          </p>

          <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
            {/* Left report directory */}
            <div className="space-y-3" aria-label="Agricultural reports list">
              {visibleReports.map((post) => {
                const isSelected = post.id === selectedPostId
                const heading = generatePostHeading({
                  description: post.description,
                  cropName: post.cropName,
                  upazilaName: post.location.upazilaName,
                  districtName: post.location.districtName,
                })
                const thumb = post.images[0]

                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => handleSelectReport(post.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer space-y-2.5',
                      isSelected
                        ? 'border-forest bg-forest-soft/65 shadow-xs'
                        : 'border-border-subtle bg-surface hover:border-border-strong hover:bg-surface-muted/40',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      {thumb && (
                        <img
                          src={thumb.url}
                          alt={thumb.altText || `${post.cropName} thumbnail`}
                          className="h-14 w-16 shrink-0 rounded-lg border border-border-subtle object-cover bg-surface-muted"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-charcoal-muted">
                            {post.id} · {post.cropName}
                          </span>
                          <span className="text-[11px] text-charcoal-muted">
                            {formatRelativeDate(post.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm font-bold leading-snug text-charcoal line-clamp-2">
                          {heading}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge
                        status={post.status}
                        diseaseName={post.activeConfirmation?.diseaseName}
                      />
                      <span className="text-[11px] text-charcoal-muted">
                        {post.author.name} · {post.location.upazilaName},{' '}
                        {post.location.districtName}
                      </span>
                    </div>
                  </button>
                )
              })}

              {visibleReports.length < reports.length && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                >
                  Show more reports ({reports.length - visibleReports.length} remaining)
                </Button>
              )}
            </div>

            {/* Right read-only inspector */}
            <div className="h-fit">
              {loadingDetail ? (
                <LoadingState label="Loading report history..." />
              ) : detailError ? (
                <div className="space-y-3">
                  <ErrorBanner message={detailError} />
                  <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </Button>
                </div>
              ) : activeDetail ? (
                <Card>
                  <CardHeader className="border-b border-border-subtle pb-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            status={activeDetail.status}
                            diseaseName={activeDetail.activeConfirmation?.diseaseName}
                          />
                          <span className="text-xs font-medium text-charcoal-muted">
                            {activeDetail.cropName} · Report {activeDetail.id}
                          </span>
                        </div>
                        <h2 className="font-editorial text-2xl font-bold text-charcoal">
                          {generatePostHeading({
                            description: activeDetail.description,
                            cropName: activeDetail.cropName,
                            upazilaName: activeDetail.location.upazilaName,
                            districtName: activeDetail.location.districtName,
                          })}
                        </h2>
                      </div>

                      <Button variant="outline" size="sm" asChild>
                        <Link to={`/posts/${activeDetail.id}`}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Open report page</span>
                        </Link>
                      </Button>
                    </div>

                    <Alert variant="info">
                      Read-only administrative oversight. Only verified agricultural consultants may assess or confirm crop diseases.
                    </Alert>
                  </CardHeader>

                  <CardContent className="pt-5 space-y-6">
                    {/* Author & Administrative Location */}
                    <section aria-label="Report metadata" className="grid gap-4 rounded-xl border border-border-subtle bg-ivory/60 p-4 text-sm sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-medium text-charcoal-muted">Reporter</p>
                        <Link
                          to={`/users/${activeDetail.author.id}`}
                          className="mt-1 inline-flex items-center gap-2 font-semibold text-charcoal hover:text-forest hover:underline"
                        >
                          <UserAvatar
                            name={activeDetail.author.name}
                            avatarUrl={activeDetail.author.avatarUrl}
                            size="sm"
                          />
                          <span>{activeDetail.author.name}</span>
                        </Link>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-charcoal-muted">
                          Administrative location
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1.5 font-semibold text-charcoal">
                          <MapPin className="h-3.5 w-3.5 text-forest" />
                          <span>
                            {activeDetail.location.upazilaName},{' '}
                            {activeDetail.location.districtName} (
                            {activeDetail.location.divisionName})
                          </span>
                        </p>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-charcoal-muted">
                          Submitted at
                        </p>
                        <p className="font-semibold text-charcoal">
                          {formatDateTime(activeDetail.createdAt)}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-charcoal-muted">
                          Last updated
                        </p>
                        <p className="font-semibold text-charcoal">
                          {formatDateTime(activeDetail.updatedAt)}
                        </p>
                      </div>
                    </section>

                    {/* Description & Photos */}
                    <section aria-label="Field evidence" className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Field notes & photographs
                      </h3>
                      {activeDetail.description ? (
                        <p className="text-sm leading-relaxed text-charcoal">
                          {activeDetail.description}
                        </p>
                      ) : (
                        <p className="text-xs italic text-charcoal-muted">
                          No description provided by the author.
                        </p>
                      )}
                      {activeDetail.images.length > 0 && (
                        <ImageGallery
                          images={activeDetail.images}
                          cropName={activeDetail.cropName}
                        />
                      )}
                    </section>

                    {/* Confirmation History */}
                    <section aria-label="Confirmation history" className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Consultant confirmations ({activeDetail.confirmationHistory.length})
                      </h3>

                      {activeDetail.confirmationHistory.length === 0 ? (
                        <p className="text-xs text-charcoal-muted">
                          No consultant disease confirmation recorded for this report.
                        </p>
                      ) : (
                        <ul className="space-y-2.5">
                          {activeDetail.confirmationHistory.map((conf) => (
                            <li
                              key={conf.id}
                              className={cn(
                                'rounded-xl border p-3.5 text-xs space-y-1.5',
                                conf.isCurrent
                                  ? 'border-forest bg-forest-soft/55'
                                  : 'border-border-subtle bg-surface-muted/50',
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-charcoal">
                                    {conf.diseaseName}
                                  </span>
                                  <Badge variant={conf.isCurrent ? 'confirmed' : 'neutral'}>
                                    {conf.isCurrent ? (
                                      <>
                                        <CheckCircle2 className="h-3 w-3" />
                                        <span>Active confirmation</span>
                                      </>
                                    ) : (
                                      <span>Invalidated historical record</span>
                                    )}
                                  </Badge>
                                </div>
                                <span className="text-charcoal-muted">
                                  {formatDateTime(conf.confirmedAt)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-charcoal-muted">
                                <span>Consultant: {conf.consultant.name}</span>
                                <ConsultantBadge compact />
                              </div>

                              {conf.remarks && (
                                <p className="text-charcoal">{conf.remarks}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    {/* Assessment Notes */}
                    <section aria-label="Consultant assessment history" className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Consultant assessment notes ({activeDetail.assessments.length})
                      </h3>

                      {activeDetail.assessments.length === 0 ? (
                        <p className="text-xs text-charcoal-muted">
                          No non-confirming assessment notes recorded yet.
                        </p>
                      ) : (
                        <ul className="space-y-2.5">
                          {activeDetail.assessments.map((assessment) => (
                            <li
                              key={assessment.id}
                              className="rounded-xl border border-border-subtle bg-ivory/60 p-3.5 text-xs space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-charcoal">
                                    {assessment.consultant.name}
                                  </span>
                                  <ConsultantBadge compact />
                                  <Badge variant="neutral">
                                    {assessment.action === 'REQUEST_MORE_PHOTOS'
                                      ? 'Requested additional photos'
                                      : 'Kept as suspected'}
                                  </Badge>
                                </div>
                                <span className="text-charcoal-muted">
                                  {formatDateTime(assessment.createdAt)}
                                </span>
                              </div>
                              <p className="text-charcoal">{assessment.remarks}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    {/* Status History */}
                    <section aria-label="Status transition history" className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-forest" />
                        <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                          Status lifecycle ({activeDetail.statusHistory.length})
                        </h3>
                      </div>

                      <ol className="space-y-2">
                        {activeDetail.statusHistory.map((entry, idx) => (
                          <li
                            key={entry.id}
                            className="rounded-lg border border-border-subtle bg-surface px-3.5 py-2.5 text-xs space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-charcoal">
                                {idx + 1}.{' '}
                                {entry.oldStatus
                                  ? `${POST_STATUS_META[entry.oldStatus].label} → ${POST_STATUS_META[entry.newStatus].label}`
                                  : `Created as ${POST_STATUS_META[entry.newStatus].label}`}
                              </span>
                              <span className="text-charcoal-muted">
                                {formatDateTime(entry.createdAt)}
                              </span>
                            </div>
                            <p className="text-charcoal-muted">
                              {entry.reason ?? 'Status updated'}
                              {entry.changedByName ? ` · By ${entry.changedByName}` : ''}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </section>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
