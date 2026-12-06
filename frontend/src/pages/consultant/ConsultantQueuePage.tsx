import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, MapPin, Search, Sparkles } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { ImageGallery } from '../../components/common/ImageGallery'
import { LoadingState } from '../../components/common/LoadingState'
import { LocationSelector } from '../../components/common/LocationSelector'
import { StatusBadge } from '../../components/common/StatusBadge'
import { AssessmentPanel } from '../../components/consultant/AssessmentPanel'
import { Alert } from '../../components/ui/alert'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Select } from '../../components/ui/select'
import { CROPS } from '../../constants/crops'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { generatePostHeading } from '../../lib/postTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import { consultantService } from '../../services/consultantService'
import { postService } from '../../services/postService'
import type {
  AssessPostPayload,
  ConfirmPostPayload,
  ConsultantQueueDateRange,
  ConsultantQueueItem,
  ConsultantQueueStatusFilter,
} from '../../types/consultant'
import type { PostDetail } from '../../types/post'

const STATUS_OPTIONS: { value: ConsultantQueueStatusFilter; label: string }[] = [
  { value: 'ALL_OPEN', label: 'All open reports' },
  { value: 'NEEDS_INITIAL_REVIEW', label: 'Needs initial review' },
  { value: 'SUSPECTED', label: 'Suspected' },
  { value: 'REVIEW_REQUIRED', label: 'Review required' },
]

export function ConsultantQueuePage() {
  useDocumentTitle('Review queue')
  const [searchParams, setSearchParams] = useSearchParams()

  const initialStatusParam = searchParams.get('status') as ConsultantQueueStatusFilter | null
  const initialPostParam = searchParams.get('post')

  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)
  const [statusFilter, setStatusFilter] = useState<ConsultantQueueStatusFilter>(
    initialStatusParam && STATUS_OPTIONS.some((s) => s.value === initialStatusParam)
      ? initialStatusParam
      : 'ALL_OPEN',
  )
  const [cropId, setCropId] = useState('')
  const [divisionId, setDivisionId] = useState('')
  const [districtId, setDistrictId] = useState('')
  const [upazilaId, setUpazilaId] = useState('')
  const [dateRange, setDateRange] = useState<ConsultantQueueDateRange>('all')
  const [prioritizeMatches, setPrioritizeMatches] = useState(true)

  const [queueItems, setQueueItems] = useState<ConsultantQueueItem[]>([])
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialPostParam)
  const [selectedDetail, setSelectedDetail] = useState<PostDetail | null>(null)
  const [loadingQueue, setLoadingQueue] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)

  const loadQueue = useCallback(async () => {
    const items = await consultantService.getReviewQueue({
      search: debouncedSearch || undefined,
      status: statusFilter,
      cropId: cropId || undefined,
      divisionId: divisionId || undefined,
      districtId: districtId || undefined,
      upazilaId: upazilaId || undefined,
      dateRange,
      prioritizeMatches,
    })
    return items
  }, [
    debouncedSearch,
    statusFilter,
    cropId,
    divisionId,
    districtId,
    upazilaId,
    dateRange,
    prioritizeMatches,
  ])

  useEffect(() => {
    let cancelled = false
    loadQueue()
      .then((items) => {
        if (!cancelled) {
          setQueueItems(items)
          setSelectedPostId((prev) => {
            if (prev && items.some((i) => i.id === prev)) return prev
            return items[0]?.id ?? null
          })
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load review queue.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingQueue(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [loadQueue])

  useEffect(() => {
    if (!selectedPostId) {
      return
    }
    let cancelled = false
    postService
      .getPostById(selectedPostId)
      .then((detail) => {
        if (!cancelled) {
          setSelectedDetail(detail)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSelectedDetail(null)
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
  }, [selectedPostId])

  function handleSelectQueueItem(postId: string) {
    setSyncNotice(null)
    if (postId !== selectedPostId) {
      setLoadingDetail(true)
      setSelectedPostId(postId)
      const next = new URLSearchParams(searchParams)
      next.set('post', postId)
      setSearchParams(next, { replace: true })
    }
  }

  async function syncQueueAfterAssessment(updated: PostDetail, notice: string) {
    setSyncNotice(notice)
    const refreshedItems = await loadQueue()
    setQueueItems(refreshedItems)

    if (updated.status === 'CONFIRMED' || !refreshedItems.some((i) => i.id === updated.id)) {
      const nextItem = refreshedItems[0] ?? null
      setSelectedPostId(nextItem?.id ?? null)
      if (!nextItem) {
        setSelectedDetail(null)
      }
      const nextParams = new URLSearchParams(searchParams)
      if (nextItem) {
        nextParams.set('post', nextItem.id)
      } else {
        nextParams.delete('post')
      }
      setSearchParams(nextParams, { replace: true })
    } else {
      setSelectedDetail(updated)
    }
  }

  async function handleConfirm(payload: ConfirmPostPayload) {
    if (!selectedDetail) return
    const updated = await consultantService.confirmPost(selectedDetail.id, payload)
    await syncQueueAfterAssessment(
      updated,
      `Report ${updated.id} confirmed as ${updated.activeConfirmation?.diseaseName ?? 'confirmed case'} and removed from the open review queue.`,
    )
  }

  async function handleAssess(payload: AssessPostPayload) {
    if (!selectedDetail) return
    const updated = await consultantService.assessPost(selectedDetail.id, payload)
    const message =
      payload.action === 'REQUEST_MORE_PHOTOS'
        ? `Requested additional photos for ${updated.id}. Status updated to Review required.`
        : `Assessment note recorded for ${updated.id}. Status remains Suspected.`
    await syncQueueAfterAssessment(updated, message)
  }

  function resetFilters() {
    setSearchInput('')
    setStatusFilter('ALL_OPEN')
    setCropId('')
    setDivisionId('')
    setDistrictId('')
    setUpazilaId('')
    setDateRange('all')
    setPrioritizeMatches(true)
    setSearchParams({}, { replace: true })
  }

  const activeDetail =
    selectedPostId && selectedDetail?.id === selectedPostId ? selectedDetail : null

  return (
    <div className="space-y-5">
      {/* Queue filters */}
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-bold text-charcoal">
              Nationwide review queue · {queueItems.length}
            </h2>
            <p className="text-xs text-charcoal-muted">
              Browse Suspected and Review required reports from anywhere in Bangladesh.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPrioritizeMatches((prev) => !prev)}
              aria-pressed={prioritizeMatches}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                prioritizeMatches
                  ? 'border-forest bg-forest-soft text-forest'
                  : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Prioritize my district & crops</span>
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-charcoal-muted hover:bg-surface-muted hover:text-charcoal cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
            <Input
              aria-label="Search queue"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search crop, place, or ID..."
              className="pl-10"
            />
          </div>

          <Select
            aria-label="Filter queue by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as ConsultantQueueStatusFilter)
            }
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter queue by crop"
            value={cropId}
            onChange={(e) => setCropId(e.target.value)}
          >
            <option value="">All crops</option>
            {CROPS.map((crop) => (
              <option key={crop.id} value={crop.id}>
                {crop.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter queue by date"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as ConsultantQueueDateRange)}
          >
            <option value="all">All dates</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </Select>
        </div>

        <LocationSelector
          divisionId={divisionId}
          districtId={districtId}
          upazilaId={upazilaId}
          onDivisionChange={setDivisionId}
          onDistrictChange={setDistrictId}
          onUpazilaChange={setUpazilaId}
          divisionLabel="Filter by division (optional)"
          districtLabel="Filter by district (optional)"
          upazilaLabel="Filter by upazila (optional)"
          idPrefix="queue-filter"
        />
      </section>

      <ErrorBanner message={error} />
      {syncNotice && <Alert variant="success">{syncNotice}</Alert>}

      {loadingQueue ? (
        <LoadingState label="Loading review queue..." />
      ) : queueItems.length === 0 ? (
        <EmptyState
          title="No matching open reports"
          description="Try broadening your crop, location, status, or date filters to inspect other reports across Bangladesh."
          action={
            <Button variant="outline" onClick={resetFilters}>
              Show all open reports
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Left queue list */}
          <aside className="space-y-3" aria-label="Open reports list">
            {queueItems.map((item) => {
              const selected = item.id === selectedPostId
              const heading = generatePostHeading({
                description: item.description,
                cropName: item.cropName,
                upazilaName: item.location.upazilaName,
                districtName: item.location.districtName,
              })

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectQueueItem(item.id)}
                  aria-current={selected ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl border bg-surface p-3.5 text-left transition-colors cursor-pointer',
                    selected
                      ? 'border-forest ring-2 ring-forest/20'
                      : 'border-border-subtle hover:border-border-strong',
                  )}
                >
                  {item.images[0] && (
                    <img
                      src={item.images[0].url}
                      alt={item.cropName}
                      className="h-16 w-16 shrink-0 rounded-lg object-cover border border-border-subtle"
                    />
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="line-clamp-2 text-sm font-bold leading-snug text-charcoal">
                      {heading}
                    </p>
                    <p className="text-xs text-charcoal-muted">
                      {item.cropName} · {item.location.upazilaName},{' '}
                      {item.location.districtName}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={item.status} />
                      {item.hasAnyAssessment ? (
                        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-charcoal-muted">
                          Has note
                        </span>
                      ) : (
                        <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                          Needs review
                        </span>
                      )}
                    </div>

                    {(item.matchesServiceDistrict ||
                      item.matchesCrop ||
                      item.isOwnPost) && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {item.matchesServiceDistrict && (
                          <span className="text-[11px] font-semibold text-forest">
                            • Your service district
                          </span>
                        )}
                        {item.matchesCrop && (
                          <span className="text-[11px] font-semibold text-forest">
                            • Your crop focus
                          </span>
                        )}
                        {item.isOwnPost && (
                          <span className="text-[11px] font-semibold text-terracotta">
                            • Your observation
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              )
            })}
          </aside>

          {/* Right selected report preview + AssessmentPanel */}
          <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-5">
            {loadingDetail || !activeDetail ? (
              <LoadingState label="Loading report details..." />
            ) : (
              <>
                <ImageGallery
                  images={activeDetail.images}
                  cropName={activeDetail.cropName}
                />

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={activeDetail.status} />
                      <span className="text-xs font-medium text-charcoal-muted">
                        {activeDetail.cropName} · Report {activeDetail.id}
                      </span>
                    </div>
                    <span className="flex items-center gap-1 text-xs text-charcoal-muted">
                      <MapPin className="h-3.5 w-3.5" />
                      {activeDetail.location.upazilaName},{' '}
                      {activeDetail.location.districtName} · {activeDetail.author.name} ·{' '}
                      {formatRelativeDate(activeDetail.createdAt)}
                    </span>
                  </div>

                  <h3 className="font-editorial text-2xl font-bold text-charcoal">
                    {generatePostHeading({
                      description: activeDetail.description,
                      cropName: activeDetail.cropName,
                      upazilaName: activeDetail.location.upazilaName,
                      districtName: activeDetail.location.districtName,
                    })}
                  </h3>

                  {activeDetail.description && (
                    <p className="text-sm leading-relaxed text-charcoal">
                      {activeDetail.description}
                    </p>
                  )}

                  <div className="pt-1">
                    <Link
                      to={`/posts/${activeDetail.id}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest underline underline-offset-4"
                    >
                      <span>Open full post and comments</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {activeDetail.latestAssessment && (
                  <div className="rounded-xl border border-border-subtle bg-forest-soft/55 p-4 space-y-1">
                    <p className="text-xs font-semibold text-forest">
                      Latest consultant note by {activeDetail.latestAssessment.consultant.name} ·{' '}
                      {formatRelativeDate(activeDetail.latestAssessment.createdAt)}
                    </p>
                    <p className="text-sm text-charcoal">
                      {activeDetail.latestAssessment.remarks}
                    </p>
                  </div>
                )}

                <AssessmentPanel
                  key={activeDetail.id}
                  post={activeDetail}
                  onConfirm={handleConfirm}
                  onAssess={handleAssess}
                />
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
