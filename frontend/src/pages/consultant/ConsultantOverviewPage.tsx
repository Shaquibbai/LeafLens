import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { StatusBadge } from '../../components/common/StatusBadge'
import { Button } from '../../components/ui/button'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { generatePostHeading } from '../../lib/postTitle'
import { formatRelativeDate } from '../../lib/utils'
import { consultantService } from '../../services/consultantService'
import type {
  ConsultantQueueItem,
  ConsultantWorkspaceOverview,
} from '../../types/consultant'

export function ConsultantOverviewPage() {
  useDocumentTitle('Consultant workspace')

  const [overview, setOverview] = useState<ConsultantWorkspaceOverview | null>(null)
  const [priorityQueue, setPriorityQueue] = useState<ConsultantQueueItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      consultantService.getWorkspaceOverview(),
      consultantService.getReviewQueue({ prioritizeMatches: true }),
    ])
      .then(([overviewData, queueData]) => {
        if (!cancelled) {
          setOverview(overviewData)
          setPriorityQueue(queueData.filter((item) => !item.isOwnPost).slice(0, 4))
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load consultant overview.',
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
  }, [])

  if (loading) {
    return <LoadingState label="Loading consultant overview..." />
  }

  if (error || !overview) {
    return <ErrorBanner message={error ?? 'Unable to load overview.'} />
  }

  return (
    <div className="space-y-6">
      {/* Actionable summary strip */}
      <section aria-label="Actionable review summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/consultant/workspace/queue?status=NEEDS_INITIAL_REVIEW"
          className="group rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) transition-colors hover:border-forest/50"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
            Awaiting initial review
          </p>
          <p className="mt-2 font-editorial text-3xl font-bold text-charcoal">
            {overview.awaitingInitialReview}
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-forest group-hover:underline">
            <span>Open unreviewed reports</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </p>
        </Link>

        <Link
          to="/consultant/workspace/queue?status=REVIEW_REQUIRED"
          className="group rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) transition-colors hover:border-amber-warm"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
            Review required
          </p>
          <p className="mt-2 font-editorial text-3xl font-bold text-charcoal">
            {overview.needsMorePhotos}
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-forest group-hover:underline">
            <span>Check photo requests & edits</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </p>
        </Link>

        <Link
          to="/consultant/workspace/queue"
          className="group rounded-xl border border-border-subtle bg-forest-soft/60 p-5 shadow-(--ll-shadow-card) transition-colors hover:border-forest"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-forest">
            Local & crop matches
          </p>
          <p className="mt-2 font-editorial text-3xl font-bold text-charcoal">
            {overview.matchingPriorityCount}
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-forest group-hover:underline">
            <span>Review prioritized queue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </p>
        </Link>

        <Link
          to="/consultant/workspace/history"
          className="group rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) transition-colors hover:border-forest/50"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
            Confirmed community cases
          </p>
          <p className="mt-2 font-editorial text-3xl font-bold text-charcoal">
            {overview.confirmedTotal}
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-forest group-hover:underline">
            <span>Your assessments ({overview.myAssessmentsCount})</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </p>
        </Link>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Priority queue preview */}
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-xl font-bold text-charcoal">
                Reports needing attention
              </h2>
              <p className="text-xs text-charcoal-muted">
                Open reports across Bangladesh, prioritized by your district and crop expertise.
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/consultant/workspace/queue">Open full queue</Link>
            </Button>
          </div>

          {priorityQueue.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border-strong bg-ivory/60 px-4 py-6 text-sm text-charcoal-muted">
              All open community reports from other members have been confirmed.
            </p>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {priorityQueue.map((item) => {
                const heading = generatePostHeading({
                  description: item.description,
                  cropName: item.cropName,
                  upazilaName: item.location.upazilaName,
                  districtName: item.location.districtName,
                })
                return (
                  <li key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                    <Link
                      to={`/consultant/workspace/queue?post=${item.id}`}
                      className="flex items-start gap-3.5 rounded-lg p-1.5 -m-1.5 transition-colors hover:bg-surface-muted/70"
                    >
                      {item.images[0] && (
                        <img
                          src={item.images[0].url}
                          alt={item.cropName}
                          className="h-16 w-20 shrink-0 rounded-lg object-cover border border-border-subtle"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.status} />
                          {(item.matchesServiceDistrict || item.matchesCrop) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                              <Sparkles className="h-3 w-3" />
                              <span>
                                {item.matchesServiceDistrict && item.matchesCrop
                                  ? 'District & crop match'
                                  : item.matchesServiceDistrict
                                    ? 'Service district'
                                    : 'Crop match'}
                              </span>
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm font-bold text-charcoal">
                          {heading}
                        </p>
                        <p className="text-xs text-charcoal-muted">
                          {item.cropName} · {item.location.upazilaName},{' '}
                          {item.location.districtName} ·{' '}
                          {item.hasAnyAssessment ? 'Has consultant note' : 'Awaiting initial review'}
                        </p>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* Recent assessment activity */}
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-xl font-bold text-charcoal">
                Your recent activity
              </h2>
              <p className="text-xs text-charcoal-muted">
                Latest confirmations and assessment notes you submitted.
              </p>
            </div>
            <Link
              to="/consultant/workspace/history"
              className="text-xs font-semibold text-forest underline-offset-4 hover:underline"
            >
              All history
            </Link>
          </div>

          {overview.recentActivity.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border-strong bg-ivory/60 px-4 py-6 text-sm text-charcoal-muted">
              You have not submitted any assessments yet. Open the review queue to inspect an observation.
            </p>
          ) : (
            <ul className="space-y-3">
              {overview.recentActivity.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-lg border border-border-subtle bg-ivory/50 p-3 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal">
                      {entry.kind === 'CONFIRMATION' ? (
                        <CheckCircle2
                          className={
                            entry.isCurrentConfirmation
                              ? 'h-3.5 w-3.5 text-forest'
                              : 'h-3.5 w-3.5 text-charcoal-muted'
                          }
                        />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-terracotta" />
                      )}
                      {entry.kind === 'CONFIRMATION'
                        ? entry.isCurrentConfirmation
                          ? `Confirmed: ${entry.diseaseName}`
                          : `Historical confirmation (${entry.diseaseName})`
                        : entry.assessmentAction === 'REQUEST_MORE_PHOTOS'
                          ? 'Requested more photos'
                          : 'Kept as suspected'}
                    </span>
                    <span className="text-[11px] text-charcoal-muted">
                      {formatRelativeDate(entry.createdAt)}
                    </span>
                  </div>

                  {!entry.postDeleted ? (
                    <Link
                      to={`/posts/${entry.postId}`}
                      className="block truncate text-sm font-bold text-charcoal hover:text-forest hover:underline"
                    >
                      {entry.postHeading}
                    </Link>
                  ) : (
                    <p className="truncate text-sm font-medium text-charcoal-muted">
                      {entry.postHeading} (removed)
                    </p>
                  )}

                  <p className="text-xs text-charcoal-muted">
                    {entry.cropName} · {entry.locationLabel}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
