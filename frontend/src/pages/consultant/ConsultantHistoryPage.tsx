import { useEffect, useState } from 'react'
import { CheckCircle2, Clock, History } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { StatusBadge } from '../../components/common/StatusBadge'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import { consultantService } from '../../services/consultantService'
import type { ConsultantHistoryItem } from '../../types/consultant'

type HistoryFilter = 'ALL' | 'ACTIVE_CONFIRMED' | 'INVALIDATED' | 'NOTES'

export function ConsultantHistoryPage() {
  useDocumentTitle('Assessment history')

  const [items, setItems] = useState<ConsultantHistoryItem[]>([])
  const [filter, setFilter] = useState<HistoryFilter>('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    consultantService
      .getMyAssessmentHistory()
      .then((data) => {
        if (!cancelled) {
          setItems(data)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load assessment history.',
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

  const visibleItems = items.filter((item) => {
    if (filter === 'ACTIVE_CONFIRMED') {
      return item.kind === 'CONFIRMATION' && Boolean(item.isCurrentConfirmation)
    }
    if (filter === 'INVALIDATED') {
      return item.kind === 'CONFIRMATION' && !item.isCurrentConfirmation
    }
    if (filter === 'NOTES') {
      return item.kind === 'ASSESSMENT'
    }
    return true
  })

  if (loading) {
    return <LoadingState label="Loading your assessment history..." />
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-editorial text-2xl font-bold text-charcoal">
            Your assessment history
          </h2>
          <p className="mt-0.5 text-xs text-charcoal-muted">
            Current confirmations are clearly separated from historical confirmations invalidated by later report edits.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter assessment history">
          {(
            [
              { id: 'ALL', label: `All (${items.length})` },
              {
                id: 'ACTIVE_CONFIRMED',
                label: `Active confirmations (${items.filter((i) => i.kind === 'CONFIRMATION' && i.isCurrentConfirmation).length})`,
              },
              {
                id: 'INVALIDATED',
                label: `Invalidated (${items.filter((i) => i.kind === 'CONFIRMATION' && !i.isCurrentConfirmation).length})`,
              },
              {
                id: 'NOTES',
                label: `Notes (${items.filter((i) => i.kind === 'ASSESSMENT').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              aria-pressed={filter === tab.id}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                filter === tab.id
                  ? 'border-forest bg-forest text-white'
                  : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorBanner message={error} />

      {visibleItems.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No matching assessment records"
          description="Your submitted disease confirmations and assessment notes will appear here."
          action={
            <Button variant="outline" asChild>
              <Link to="/consultant/workspace/queue">Go to review queue</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleItems.map((entry) => (
            <article
              key={entry.id}
              className={cn(
                'rounded-xl border bg-surface p-5 shadow-(--ll-shadow-card) space-y-2.5',
                entry.kind === 'CONFIRMATION' && !entry.isCurrentConfirmation
                  ? 'border-dashed border-border-strong bg-surface-muted/50'
                  : 'border-border-subtle',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {entry.kind === 'CONFIRMATION' ? (
                    entry.isCurrentConfirmation ? (
                      <Badge variant="confirmed">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Active confirmation: {entry.diseaseName}</span>
                      </Badge>
                    ) : (
                      <Badge variant="neutral">
                        <Clock className="h-3.5 w-3.5 text-charcoal-muted" />
                        <span>
                          Invalidated confirmation: {entry.diseaseName}
                        </span>
                      </Badge>
                    )
                  ) : entry.assessmentAction === 'REQUEST_MORE_PHOTOS' ? (
                    <Badge variant="reviewRequired">Requested more photos</Badge>
                  ) : (
                    <Badge variant="suspected">Kept as suspected</Badge>
                  )}

                  <span className="text-xs text-charcoal-muted">
                    {entry.cropName} · {entry.locationLabel} ·{' '}
                    {formatRelativeDate(entry.createdAt)}
                  </span>
                </div>

                {!entry.postDeleted && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-charcoal-muted">Current report:</span>
                    <StatusBadge status={entry.currentPostStatus} />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                {entry.postDeleted ? (
                  <h3 className="font-editorial text-lg font-bold text-charcoal-muted">
                    {entry.postHeading} (observation deleted by author)
                  </h3>
                ) : (
                  <h3 className="font-editorial text-lg font-bold text-charcoal">
                    <Link
                      to={`/posts/${entry.postId}`}
                      className="hover:text-forest hover:underline"
                    >
                      {entry.postHeading}
                    </Link>
                  </h3>
                )}

                {entry.remarks && (
                  <p className="text-sm leading-relaxed text-charcoal">
                    {entry.remarks}
                  </p>
                )}
              </div>

              {entry.kind === 'CONFIRMATION' && !entry.isCurrentConfirmation && (
                <p className="text-xs text-charcoal-muted">
                  This confirmation was preserved for audit history after the report was updated or re-assessed.
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
