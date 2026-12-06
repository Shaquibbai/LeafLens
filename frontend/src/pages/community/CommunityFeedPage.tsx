import { useCallback, useEffect, useRef, useState } from 'react'
import { Map as MapIcon, RefreshCw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { StatusBadge } from '../../components/common/StatusBadge'
import { UserAvatar } from '../../components/common/UserAvatar'
import { PostCard } from '../../components/community/PostCard'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { CROPS } from '../../constants/crops'
import { useAuth } from '../../hooks/useAuth'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { cn } from '../../lib/utils'
import { consultantService } from '../../services/consultantService'
import { postService } from '../../services/postService'
import type { ActiveConsultantSummary } from '../../types/consultant'
import type {
  FeedStatusFilter,
  LocalRegionSummary,
  Post,
} from '../../types/post'

const STATUS_FILTERS: { id: FeedStatusFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'NEEDS_ADVICE', label: 'Needs advice' },
  { id: 'SUSPECTED', label: 'Suspected' },
  { id: 'CONFIRMED', label: 'Confirmed' },
]

export const DEFAULT_FEED_PAGE_SIZE = 10

interface CommunityFeedPageProps {
  pageSize?: number
}

export function CommunityFeedPage({
  pageSize = DEFAULT_FEED_PAGE_SIZE,
}: CommunityFeedPageProps = {}) {
  useDocumentTitle('Today in the fields')
  const { user } = useAuth()

  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)
  const [statusFilter, setStatusFilter] = useState<FeedStatusFilter>('ALL')
  const [cropFilter, setCropFilter] = useState<string>('')

  const [posts, setPosts] = useState<Post[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [totalPosts, setTotalPosts] = useState(0)
  const [localSummary, setLocalSummary] = useState<LocalRegionSummary | null>(null)
  const [activeConsultants, setActiveConsultants] = useState<ActiveConsultantSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const requestSeqRef = useRef(0)
  const loadMoreLockRef = useRef(false)
  const userDistrictId = user?.districtId

  const fetchFeedPage = useCallback(
    async (targetPage: number) => {
      return postService.getPosts({
        search: debouncedSearch || undefined,
        status: statusFilter,
        cropId: cropFilter || undefined,
        page: targetPage,
        limit: pageSize,
      })
    },
    [debouncedSearch, statusFilter, cropFilter, pageSize],
  )

  useEffect(() => {
    let cancelled = false
    const reqId = ++requestSeqRef.current
    loadMoreLockRef.current = false

    fetchFeedPage(1)
      .then((feedResult) => {
        if (cancelled || reqId !== requestSeqRef.current) return
        setPosts(feedResult.items)
        setPage(feedResult.page)
        setHasMore(feedResult.hasMore)
        setTotalPosts(feedResult.total)
        setLoadingMore(false)
        setLoadMoreError(null)
        setError(null)
      })
      .catch((err) => {
        if (cancelled || reqId !== requestSeqRef.current) return
        setError(err instanceof Error ? err.message : 'Unable to load community posts.')
      })
      .finally(() => {
        if (!cancelled && reqId === requestSeqRef.current) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [fetchFeedPage, refreshTick])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      postService.getLocalSummary(userDistrictId),
      consultantService.getActiveWeekly(),
    ])
      .then(([summaryResult, consultantsResult]) => {
        if (cancelled) return
        setLocalSummary(summaryResult)
        setActiveConsultants(consultantsResult)
      })
      .catch(() => {
        // Sidebar summary and weekly active list are best-effort; feed errors show above
      })
    return () => {
      cancelled = true
    }
  }, [userDistrictId, refreshTick])

  function handleStatusFilterChange(nextStatus: FeedStatusFilter) {
    setStatusFilter(nextStatus)
    setPage(1)
    setLoadMoreError(null)
    setLoading(true)
  }

  function handleCropFilterChange(nextCropId: string) {
    setCropFilter(nextCropId)
    setPage(1)
    setLoadMoreError(null)
    setLoading(true)
  }

  function handleResetFilters() {
    setSearchInput('')
    setStatusFilter('ALL')
    setCropFilter('')
    setPage(1)
    setLoadMoreError(null)
    setLoading(true)
  }

  function handleRefresh() {
    setLoading(true)
    setError(null)
    setLoadMoreError(null)
    setPage(1)
    setRefreshTick((t) => t + 1)
  }

  async function handleLoadMore() {
    if (loadMoreLockRef.current || loading || loadingMore || !hasMore) {
      return
    }
    const activeReqId = requestSeqRef.current
    const nextPage = page + 1
    loadMoreLockRef.current = true
    setLoadingMore(true)
    setLoadMoreError(null)

    try {
      const nextResult = await fetchFeedPage(nextPage)
      if (activeReqId !== requestSeqRef.current) {
        return
      }
      setPosts((prev) => {
        const existingIds = new Set(prev.map((item) => item.id))
        const appended = nextResult.items.filter((item) => !existingIds.has(item.id))
        return [...prev, ...appended]
      })
      setPage(nextResult.page)
      setHasMore(nextResult.hasMore)
      setTotalPosts(nextResult.total)
    } catch (err) {
      if (activeReqId !== requestSeqRef.current) {
        return
      }
      setLoadMoreError(
        err instanceof Error ? err.message : 'Unable to load more observations.',
      )
    } finally {
      if (activeReqId === requestSeqRef.current) {
        loadMoreLockRef.current = false
        setLoadingMore(false)
      }
    }
  }

  async function handleToggleHelpful(post: Post) {
    try {
      const updated = await postService.toggleHelpful(
        post.id,
        Boolean(post.viewerHasMarkedHelpful),
      )
      setPosts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update reaction.')
    }
  }

  async function handleToggleSeeToo(post: Post) {
    try {
      const updated = await postService.toggleSeeToo(
        post.id,
        Boolean(post.viewerSeesToo),
      )
      setPosts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update reaction.')
    }
  }

  async function handleToggleSave(post: Post) {
    try {
      const result = await postService.toggleSavePost(
        post.id,
        Boolean(post.viewerHasSaved),
      )
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id ? { ...item, viewerHasSaved: result.saved } : item,
        ),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bookmark.')
    }
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
          Today in the fields
        </h1>
        <p className="mt-1 text-sm text-charcoal-muted">
          Share crop observations, compare field notes with neighbours, and read verified consultant assessments.
        </p>
      </div>

      {/* Main 2-column grid */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_310px]">
        {/* Left feed column */}
        <div className="space-y-5">
          {/* Search & filters */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="community-search"
                className="mb-1.5 block text-xs font-semibold text-charcoal"
              >
                Search posts
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
                <Input
                  id="community-search"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value)
                    setPage(1)
                    setLoadMoreError(null)
                  }}
                  placeholder='Try "potato" or "Bogura"'
                  className="pl-10"
                />
              </div>
            </div>

            {/* Status filter pills */}
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by status">
              {STATUS_FILTERS.map((filter) => {
                const active = statusFilter === filter.id
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => handleStatusFilterChange(filter.id)}
                    aria-pressed={active}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                      active
                        ? 'border-forest bg-forest text-white'
                        : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                    )}
                  >
                    {filter.label}
                  </button>
                )
              })}
            </div>

            {/* Crop filter pills + refresh */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by crop">
                <button
                  type="button"
                  onClick={() => handleCropFilterChange('')}
                  aria-pressed={cropFilter === ''}
                  className={cn(
                    'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    cropFilter === ''
                      ? 'border-forest bg-forest text-white'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )}
                >
                  All crops
                </button>
                {CROPS.map((crop) => {
                  const active = cropFilter === crop.id
                  return (
                    <button
                      key={crop.id}
                      type="button"
                      onClick={() => handleCropFilterChange(crop.id)}
                      aria-pressed={active}
                      className={cn(
                        'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                        active
                          ? 'border-forest bg-forest text-white'
                          : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                      )}
                    >
                      {crop.name}
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-charcoal-muted hover:bg-surface-muted hover:text-charcoal cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <ErrorBanner message={error} />

          {loading ? (
            <LoadingState label="Loading observations..." />
          ) : posts.length === 0 ? (
            <EmptyState
              title="No matching observations"
              description="Try clearing a filter or searching another crop or district, or share a new observation from your field."
              action={
                <Button
                  variant="outline"
                  onClick={handleResetFilters}
                >
                  Reset filters
                </Button>
              }
            />
          ) : (
            <div className="space-y-5">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onToggleHelpful={handleToggleHelpful}
                  onToggleSeeToo={handleToggleSeeToo}
                  onToggleSave={handleToggleSave}
                />
              ))}

              <div className="space-y-3 pt-2">
                <ErrorBanner message={loadMoreError} />
                {hasMore ? (
                  <div className="flex flex-col items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleLoadMore()}
                      disabled={loadingMore}
                    >
                      {loadingMore ? 'Loading more...' : 'Load more observations'}
                    </Button>
                    <p className="text-xs text-charcoal-muted">
                      Showing {posts.length} of {totalPosts} observation
                      {totalPosts === 1 ? '' : 's'}
                    </p>
                  </div>
                ) : (
                  <p
                    data-testid="feed-end-of-results"
                    className="text-center text-xs text-charcoal-muted"
                  >
                    Showing all {posts.length} matching observation
                    {posts.length === 1 ? '' : 's'}.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right community sidebar */}
        <aside className="space-y-4">
          {/* Local report summary */}
          <div className="rounded-xl border border-border-subtle bg-forest-soft/65 p-5 space-y-3">
            <h2 className="text-sm font-bold text-charcoal">
              {localSummary ? `Near ${localSummary.regionName}` : 'Regional summary'}
            </h2>
            {localSummary ? (
              <p className="text-sm leading-relaxed text-charcoal">
                {localSummary.totalCount} unique report
                {localSummary.totalCount === 1 ? '' : 's'}
                {localSummary.topCropName ? ` (most often ${localSummary.topCropName.toLowerCase()})` : ''}:{' '}
                <strong>{localSummary.confirmedCount} confirmed</strong> and{' '}
                <strong>{localSummary.unconfirmedCount} unconfirmed</strong>.
              </p>
            ) : (
              <p className="text-sm text-charcoal-muted">
                Regional crop-health statistics update as observations are posted.
              </p>
            )}
            <Button variant="outline" className="w-full bg-surface" asChild>
              <Link to="/map">
                <MapIcon className="h-4 w-4" />
                <span>View map status (Phase 4)</span>
              </Link>
            </Button>
          </div>

          {/* How to read reports */}
          <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-charcoal">How to read reports</h2>

            <div className="space-y-1">
              <StatusBadge status="CONFIRMED" />
              <p className="text-xs text-charcoal-muted">
                A verified agricultural consultant has confirmed the case.
              </p>
            </div>

            <div className="space-y-1">
              <StatusBadge status="SUSPECTED" />
              <p className="text-xs text-charcoal-muted">
                Reported or under assessment, not yet confirmed. Use the{' '}
                <strong>Needs advice</strong> filter to view suspected posts without a consultant note yet.
              </p>
            </div>

            <div className="space-y-1">
              <StatusBadge status="REVIEW_REQUIRED" />
              <p className="text-xs text-charcoal-muted">
                A consultant asked for clearer photos, or the author updated photos on a confirmed post.
              </p>
            </div>
          </div>

          {/* Consultants answering this week */}
          <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-charcoal">
              Consultants answering this week
            </h2>
            {activeConsultants.length === 0 ? (
              <p className="text-xs text-charcoal-muted">
                Verified consultants review community observations daily.
              </p>
            ) : (
              <ul className="space-y-3">
                {activeConsultants.map((entry) => (
                  <li key={entry.consultant.id}>
                    <Link
                      to={`/users/${entry.consultant.id}`}
                      className="flex items-center gap-3 rounded-lg p-1 -m-1 hover:bg-surface-muted transition-colors"
                    >
                      <UserAvatar
                        name={entry.consultant.name}
                        avatarUrl={entry.consultant.avatarUrl}
                        size="md"
                        tone="solid"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-charcoal">
                            {entry.consultant.name}
                          </span>
                          <ConsultantBadge compact />
                        </div>
                        <p className="truncate text-xs text-charcoal-muted">
                          {entry.specialization} · {entry.districtName}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
