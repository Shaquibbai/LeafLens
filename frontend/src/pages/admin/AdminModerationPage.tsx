import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  EyeOff,
  Flag,
  History,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { ImageGallery } from '../../components/common/ImageGallery'
import { LoadingState } from '../../components/common/LoadingState'
import { StatusBadge } from '../../components/common/StatusBadge'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader } from '../../components/ui/card'
import { Dialog } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Select } from '../../components/ui/select'
import { Textarea } from '../../components/ui/textarea'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { generatePostHeading } from '../../lib/postTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import { adminService } from '../../services/adminService'
import type {
  AdminModerationTargetDetail,
  FlaggedContentItem,
  ModerationFlagStatus,
} from '../../types/admin'

type FlagStatusFilter = ModerationFlagStatus | 'ALL'
type TargetTypeFilter = 'ALL' | 'POST' | 'COMMENT'

type DialogAction =
  | { type: 'DISMISS'; flag: FlaggedContentItem }
  | { type: 'HIDE'; targetType: 'POST' | 'COMMENT'; targetId: string; postId: string }
  | { type: 'RESTORE'; targetType: 'POST' | 'COMMENT'; targetId: string; postId: string }

const STATUS_TABS: { value: FlagStatusFilter; label: string }[] = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'DISMISSED', label: 'Dismissed' },
  { value: 'REMOVED', label: 'Removed' },
  { value: 'ALL', label: 'All' },
]

function parseStatusParam(raw: string | null): FlagStatusFilter {
  if (raw === 'PENDING' || raw === 'DISMISSED' || raw === 'REMOVED' || raw === 'ALL') {
    return raw
  }
  return 'ALL'
}

function parseTargetTypeParam(raw: string | null): TargetTypeFilter {
  if (raw === 'POST' || raw === 'COMMENT' || raw === 'ALL') {
    return raw
  }
  return 'ALL'
}

function formatDateTime(isoDate?: string | null): string {
  if (!isoDate) return '—'
  const d = new Date(isoDate)
  if (Number.isNaN(d.getTime())) return isoDate
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function FlagStatusBadge({ status }: { status: ModerationFlagStatus }) {
  if (status === 'DISMISSED') {
    return <Badge variant="neutral">Dismissed</Badge>
  }
  if (status === 'REMOVED') {
    return (
      <Badge className="border border-danger/35 bg-danger-soft text-danger">
        Removed
      </Badge>
    )
  }
  return (
    <Badge variant="reviewRequired">
      <span>Pending</span>
    </Badge>
  )
}

export function AdminModerationPage() {
  useDocumentTitle('Content moderation')
  const [searchParams, setSearchParams] = useSearchParams()

  const [statusFilter, setStatusFilter] = useState<FlagStatusFilter>(() =>
    parseStatusParam(searchParams.get('status')),
  )
  const [targetTypeFilter, setTargetTypeFilter] = useState<TargetTypeFilter>(() =>
    parseTargetTypeParam(searchParams.get('targetType')),
  )
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)

  const [flags, setFlags] = useState<FlaggedContentItem[]>([])
  const [allFlags, setAllFlags] = useState<FlaggedContentItem[]>([])
  const [selectedFlagId, setSelectedFlagId] = useState<string | null>(null)
  const [detailState, setDetailState] = useState<{
    key: string
    detail: AdminModerationTargetDetail | null
    error: string | null
  } | null>(null)

  const [loadingList, setLoadingList] = useState(true)
  const [detailRetryTick, setDetailRetryTick] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const [dialogAction, setDialogAction] = useState<DialogAction | null>(null)
  const [actionNote, setActionNote] = useState('')
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [submittingAction, setSubmittingAction] = useState(false)
  const submittingRef = useRef(false)

  const fetchQueue = useCallback(async () => {
    const [filteredList, fullList] = await Promise.all([
      adminService.getModerationQueue({
        status: statusFilter,
        targetType: targetTypeFilter,
        search: debouncedSearch || undefined,
      }),
      adminService.getModerationQueue({ status: 'ALL' }),
    ])
    return { filteredList, fullList }
  }, [statusFilter, targetTypeFilter, debouncedSearch])

  useEffect(() => {
    let cancelled = false
    fetchQueue()
      .then(({ filteredList, fullList }) => {
        if (!cancelled) {
          setFlags(filteredList)
          setAllFlags(fullList)
          setSelectedFlagId((prev) => {
            if (prev && filteredList.some((item) => item.id === prev)) return prev
            return filteredList[0]?.id ?? null
          })
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load moderation flags.',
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
  }, [fetchQueue, refreshTick])

  const selectedFlag = useMemo(
    () => flags.find((item) => item.id === selectedFlagId) ?? null,
    [flags, selectedFlagId],
  )
  const selectedTargetKey = selectedFlag
    ? `${selectedFlag.targetType}:${selectedFlag.targetId}`
    : null

  useEffect(() => {
    if (!selectedFlag || !selectedTargetKey) return
    let cancelled = false
    adminService
      .getModerationTarget(selectedFlag.targetType, selectedFlag.targetId)
      .then((detail) => {
        if (!cancelled) {
          setDetailState({
            key: selectedTargetKey,
            detail,
            error: null,
          })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDetailState({
            key: selectedTargetKey,
            detail: null,
            error:
              err instanceof Error
                ? err.message
                : 'Unable to load reported content details.',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [selectedFlag, selectedTargetKey, refreshTick, detailRetryTick])

  function handleSelectFlag(item: FlaggedContentItem) {
    setNotice(null)
    if (item.id !== selectedFlagId) {
      setSelectedFlagId(item.id)
    }
  }

  function handleRetryDetail() {
    setDetailState(null)
    setDetailRetryTick((t) => t + 1)
  }

  function handleStatusTabChange(nextStatus: FlagStatusFilter) {
    setStatusFilter(nextStatus)
    setNotice(null)
    const nextParams = new URLSearchParams(searchParams)
    if (nextStatus === 'ALL') {
      nextParams.delete('status')
    } else {
      nextParams.set('status', nextStatus)
    }
    setSearchParams(nextParams, { replace: true })
  }

  function handleTargetTypeChange(nextType: TargetTypeFilter) {
    setTargetTypeFilter(nextType)
    setNotice(null)
    const nextParams = new URLSearchParams(searchParams)
    if (nextType === 'ALL') {
      nextParams.delete('targetType')
    } else {
      nextParams.set('targetType', nextType)
    }
    setSearchParams(nextParams, { replace: true })
  }

  function handleRetry() {
    setLoadingList(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }

  function openActionDialog(action: DialogAction) {
    setDialogAction(action)
    setActionNote('')
    setDialogError(null)
  }

  function closeActionDialog() {
    if (submittingAction) return
    setDialogAction(null)
    setDialogError(null)
  }

  const counts = useMemo(
    () => ({
      PENDING: allFlags.filter((f) => f.status === 'PENDING').length,
      DISMISSED: allFlags.filter((f) => f.status === 'DISMISSED').length,
      REMOVED: allFlags.filter((f) => f.status === 'REMOVED').length,
      ALL: allFlags.length,
    }),
    [allFlags],
  )

  async function handleConfirmDialog(event: FormEvent) {
    event.preventDefault()
    if (!dialogAction || submittingAction || submittingRef.current) return
    submittingRef.current = true
    setDialogError(null)
    setNotice(null)
    setSubmittingAction(true)

    const note = actionNote.trim() || undefined
    try {
      let successMessage = ''
      let inspectTarget: { targetType: 'POST' | 'COMMENT'; targetId: string }

      if (dialogAction.type === 'DISMISS') {
        await adminService.dismissFlag(dialogAction.flag.id, note)
        inspectTarget = {
          targetType: dialogAction.flag.targetType,
          targetId: dialogAction.flag.targetId,
        }
        successMessage = `Flag ${dialogAction.flag.id} dismissed. Target content and sibling flags remain unchanged.`
      } else {
        await adminService.moderateTarget(dialogAction.targetType, dialogAction.targetId, {
          action: dialogAction.type,
          reason: note,
        })
        inspectTarget = {
          targetType: dialogAction.targetType,
          targetId: dialogAction.targetId,
        }
        successMessage =
          dialogAction.type === 'HIDE'
            ? `${dialogAction.targetType === 'POST' ? 'Observation' : 'Comment'} hidden by moderation. Pending flags resolved as removed.`
            : `${dialogAction.targetType === 'POST' ? 'Observation' : 'Comment'} restored to the community. Resolved flags remain closed.`
      }

      const [{ filteredList, fullList }, updatedDetail] = await Promise.all([
        fetchQueue(),
        adminService.getModerationTarget(inspectTarget.targetType, inspectTarget.targetId),
      ])
      setFlags(filteredList)
      setAllFlags(fullList)
      const nextSelectedFlag =
        (selectedFlagId ? filteredList.find((item) => item.id === selectedFlagId) : undefined) ??
        filteredList[0] ??
        null
      const nextSelectedId = nextSelectedFlag?.id ?? null
      setSelectedFlagId(nextSelectedId)

      const updatedKey = `${inspectTarget.targetType}:${inspectTarget.targetId}`
      if (
        nextSelectedFlag &&
        `${nextSelectedFlag.targetType}:${nextSelectedFlag.targetId}` === updatedKey
      ) {
        setDetailState({
          key: updatedKey,
          detail: updatedDetail,
          error: null,
        })
      } else {
        setDetailState(null)
      }

      setNotice(successMessage)
      setActionNote('')
      setDialogAction(null)
    } catch (err) {
      setDialogError(
        err instanceof Error
          ? err.message
          : 'Unable to apply moderation action. Please try again.',
      )
    } finally {
      submittingRef.current = false
      setSubmittingAction(false)
    }
  }

  const isCurrentDetail =
    Boolean(selectedTargetKey) && detailState?.key === selectedTargetKey
  const activeDetail = isCurrentDetail ? (detailState?.detail ?? null) : null
  const detailError = isCurrentDetail ? (detailState?.error ?? null) : null
  const showDetailLoading = Boolean(selectedFlag) && !isCurrentDetail

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
            Content moderation
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Review user-submitted safety flags on posts and comments, inspect soft-deleted targets, dismiss invalid flags, or hide and restore moderated content.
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
          <span>Refresh queue</span>
        </Button>
      </div>

      {/* Filters bar */}
      <section className="rounded-xl border border-border-subtle bg-surface p-4 shadow-(--ll-shadow-card) space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Filter moderation flags by status"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleStatusTabChange(tab.value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    active
                      ? 'border-forest bg-forest text-white'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[11px]',
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-surface-muted text-charcoal-muted',
                    )}
                  >
                    {counts[tab.value]}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center w-full lg:w-auto">
            <div className="sm:w-44">
              <Label htmlFor="moderation-target-type" className="sr-only">
                Filter by content type
              </Label>
              <Select
                id="moderation-target-type"
                aria-label="Filter moderation flags by content type"
                value={targetTypeFilter}
                onChange={(e) =>
                  handleTargetTypeChange(e.target.value as TargetTypeFilter)
                }
              >
                <option value="ALL">All content types</option>
                <option value="POST">Posts only</option>
                <option value="COMMENT">Comments only</option>
              </Select>
            </div>

            <div className="relative flex-1 sm:min-w-[260px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
              <Input
                aria-label="Search moderation flags"
                placeholder="Search reason, preview, author, reporter, ID..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </div>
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
      {notice && <Alert variant="success">{notice}</Alert>}

      {loadingList ? (
        <LoadingState label="Loading moderation queue..." />
      ) : error && flags.length === 0 ? null : flags.length === 0 ? (
        <EmptyState
          title="No matching moderation flags"
          description={
            statusFilter === 'PENDING' && !debouncedSearch && targetTypeFilter === 'ALL'
              ? 'All user-submitted content flags have been reviewed.'
              : 'Try broadening your search, content-type filter, or flag status tab.'
          }
          action={
            (statusFilter !== 'ALL' ||
              targetTypeFilter !== 'ALL' ||
              Boolean(searchInput)) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearchInput('')
                  handleStatusTabChange('ALL')
                  handleTargetTypeChange('ALL')
                }}
              >
                Show all flags
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
          {/* Left queue */}
          <div className="space-y-3" aria-label="Moderation flag queue">
            {flags.map((item) => {
              const isSelected = item.id === selectedFlag?.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectFlag(item)}
                  aria-pressed={isSelected}
                  className={cn(
                    'w-full rounded-xl border p-4 text-left transition-colors cursor-pointer space-y-2',
                    isSelected
                      ? 'border-forest bg-forest-soft/65 shadow-xs'
                      : 'border-border-subtle bg-surface hover:border-border-strong hover:bg-surface-muted/40',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral">
                        {item.targetType === 'POST' ? (
                          <Flag className="h-3 w-3" />
                        ) : (
                          <MessageSquare className="h-3 w-3" />
                        )}
                        <span>{item.targetType}</span>
                      </Badge>
                      <FlagStatusBadge status={item.status} />
                    </div>
                    <span className="text-[11px] text-charcoal-muted">
                      {formatRelativeDate(item.createdAt)}
                    </span>
                  </div>

                  <p className="text-sm font-bold text-charcoal line-clamp-2">
                    {item.previewText}
                  </p>

                  <p className="text-xs font-medium text-charcoal">
                    Reason: {item.reason}
                  </p>

                  {(item.cropName || item.locationLabel) && (
                    <p className="text-xs text-charcoal-muted">
                      {[item.cropName, item.locationLabel].filter(Boolean).join(' · ')}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-charcoal-muted">
                    <span>
                      By {item.authorName} · Flagged by {item.reporterName}
                    </span>
                    {item.targetDeletedAt && (
                      <span className="font-semibold text-danger">
                        {item.targetDeletedBy === 'AUTHOR'
                          ? 'Deleted by author'
                          : 'Hidden'}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          {/* Right detail panel */}
          <div className="h-fit">
            {showDetailLoading ? (
              <LoadingState label="Inspecting flagged content..." />
            ) : detailError ? (
              <div className="space-y-3">
                <ErrorBanner message={detailError} />
                <Button type="button" variant="outline" size="sm" onClick={handleRetryDetail}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </Button>
              </div>
            ) : selectedFlag && activeDetail ? (
              <Card>
                <CardHeader className="border-b border-border-subtle pb-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">{activeDetail.targetType}</Badge>
                        <FlagStatusBadge status={selectedFlag.status} />
                        {activeDetail.isDeleted && (
                          <Badge className="border border-danger/40 bg-danger-soft text-danger">
                            {activeDetail.deletedBy === 'AUTHOR'
                              ? 'Deleted by author'
                              : 'Hidden by moderation'}
                          </Badge>
                        )}
                      </div>
                      <h2 className="font-editorial text-2xl font-bold text-charcoal">
                        {activeDetail.targetType === 'POST'
                          ? `Flagged observation ${activeDetail.postId}`
                          : `Flagged comment ${activeDetail.targetId}`}
                      </h2>
                      <p className="text-xs text-charcoal-muted">
                        Selected flag {selectedFlag.id} · Submitted{' '}
                        {formatDateTime(selectedFlag.createdAt)} by{' '}
                        <span className="font-semibold text-charcoal">
                          {selectedFlag.reporterName}
                        </span>
                      </p>
                    </div>

                    {/* Action controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedFlag.status === 'PENDING' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            openActionDialog({ type: 'DISMISS', flag: selectedFlag })
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Dismiss flag</span>
                        </Button>
                      )}

                      {!activeDetail.isDeleted && (
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() =>
                            openActionDialog({
                              type: 'HIDE',
                              targetType: activeDetail.targetType,
                              targetId: activeDetail.targetId,
                              postId: activeDetail.postId,
                            })
                          }
                        >
                          <EyeOff className="h-4 w-4" />
                          <span>
                            Hide {activeDetail.targetType === 'POST' ? 'post' : 'comment'}
                          </span>
                        </Button>
                      )}

                      {activeDetail.isDeleted &&
                        activeDetail.deletedBy === 'MODERATION' && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                              openActionDialog({
                                type: 'RESTORE',
                                targetType: activeDetail.targetType,
                                targetId: activeDetail.targetId,
                                postId: activeDetail.postId,
                              })
                            }
                          >
                            <RotateCcw className="h-4 w-4" />
                            <span>Restore content</span>
                          </Button>
                        )}
                    </div>
                  </div>

                  {activeDetail.isDeleted && activeDetail.deletedBy === 'AUTHOR' && (
                    <Alert variant="info" title="Deleted by author">
                      This content was deleted by its author on{' '}
                      {formatDateTime(activeDetail.deletedAt)}. You can inspect it and dismiss or resolve pending flags, but author-deleted content cannot be restored through moderation.
                    </Alert>
                  )}

                  {activeDetail.isDeleted && activeDetail.deletedBy === 'MODERATION' && (
                    <Alert variant="info" title="Hidden by moderation">
                      Removed from public community feeds on{' '}
                      {formatDateTime(activeDetail.deletedAt)}. Restoring content returns it to visibility without reopening previously resolved flags.
                    </Alert>
                  )}
                </CardHeader>

                <CardContent className="pt-5 space-y-6">
                  {/* Target content preview */}
                  {activeDetail.targetType === 'POST' && activeDetail.post ? (
                    <section aria-label="Reported observation details" className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                          Reported observation
                        </h3>
                        {!activeDetail.isDeleted && (
                          <Button variant="outline" size="sm" asChild>
                            <Link to={`/posts/${activeDetail.post.id}`}>
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>View live post</span>
                            </Link>
                          </Button>
                        )}
                      </div>

                      <div className="rounded-xl border border-border-subtle bg-ivory/60 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge
                            status={activeDetail.post.status}
                            diseaseName={activeDetail.post.activeConfirmation?.diseaseName}
                          />
                          <span className="text-xs text-charcoal-muted">
                            {activeDetail.post.cropName} ·{' '}
                            {activeDetail.post.location.upazilaName},{' '}
                            {activeDetail.post.location.districtName} (
                            {activeDetail.post.location.divisionName})
                          </span>
                        </div>

                        <p className="font-editorial text-lg font-bold text-charcoal">
                          {generatePostHeading({
                            description: activeDetail.post.description,
                            cropName: activeDetail.post.cropName,
                            upazilaName: activeDetail.post.location.upazilaName,
                            districtName: activeDetail.post.location.districtName,
                          })}
                        </p>

                        <p className="text-xs text-charcoal-muted">
                          Author:{' '}
                          <span className="font-semibold text-charcoal">
                            {activeDetail.post.author.name}
                          </span>{' '}
                          · Submitted {formatDateTime(activeDetail.post.createdAt)}
                        </p>

                        {activeDetail.post.description && (
                          <p className="text-sm leading-relaxed text-charcoal">
                            {activeDetail.post.description}
                          </p>
                        )}

                        {activeDetail.post.images.length > 0 && (
                          <ImageGallery
                            images={activeDetail.post.images}
                            cropName={activeDetail.post.cropName}
                          />
                        )}
                      </div>
                    </section>
                  ) : activeDetail.targetType === 'COMMENT' && activeDetail.comment ? (
                    <section aria-label="Reported comment details" className="space-y-4">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Reported comment & parent context
                      </h3>

                      <div className="rounded-xl border border-border-subtle bg-ivory/60 p-4 space-y-2">
                        <p className="text-xs text-charcoal-muted">
                          Author:{' '}
                          <span className="font-semibold text-charcoal">
                            {activeDetail.comment.author.name}
                          </span>{' '}
                          · Posted {formatDateTime(activeDetail.comment.createdAt)}
                        </p>
                        <p className="rounded-lg border border-border-subtle bg-surface p-3 text-sm text-charcoal">
                          {activeDetail.comment.body}
                        </p>
                      </div>

                      {activeDetail.post ? (
                        <div className="rounded-xl border border-border-subtle bg-surface p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-charcoal-muted">
                              Parent post {activeDetail.post.id} ·{' '}
                              {activeDetail.post.cropName} ·{' '}
                              {activeDetail.post.location.upazilaName},{' '}
                              {activeDetail.post.location.districtName}
                            </p>
                            {!activeDetail.parentPostDeleted ? (
                              <Button variant="outline" size="sm" asChild>
                                <Link to={`/posts/${activeDetail.post.id}`}>
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span>Open parent post</span>
                                </Link>
                              </Button>
                            ) : (
                              <Badge variant="neutral">Parent post unavailable</Badge>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-charcoal">
                            {generatePostHeading({
                              description: activeDetail.post.description,
                              cropName: activeDetail.post.cropName,
                              upazilaName: activeDetail.post.location.upazilaName,
                              districtName: activeDetail.post.location.districtName,
                            })}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-charcoal-muted">
                          Parent observation record is unavailable.
                        </p>
                      )}
                    </section>
                  ) : (
                    <Alert variant="info" title="Target record unavailable">
                      The underlying post or comment record could not be loaded.
                    </Alert>
                  )}

                  {/* All flags on this target */}
                  <section aria-label="Flags on target" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-terracotta" />
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        All flags for this target ({activeDetail.flags.length})
                      </h3>
                    </div>

                    <ul className="space-y-2.5">
                      {activeDetail.flags.map((flagItem) => (
                        <li
                          key={flagItem.id}
                          className={cn(
                            'rounded-xl border p-3.5 text-xs space-y-1.5',
                            flagItem.id === selectedFlag.id
                              ? 'border-forest/45 bg-forest-soft/35'
                              : 'border-border-subtle bg-surface',
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <FlagStatusBadge status={flagItem.status} />
                              <span className="font-semibold text-charcoal">
                                {flagItem.reason}
                              </span>
                              <span className="text-charcoal-muted">({flagItem.id})</span>
                            </div>

                            {flagItem.status === 'PENDING' && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  openActionDialog({ type: 'DISMISS', flag: flagItem })
                                }
                              >
                                Dismiss
                              </Button>
                            )}
                          </div>

                          <p className="text-charcoal-muted">
                            Reported by {flagItem.reporterName} on{' '}
                            {formatDateTime(flagItem.createdAt)}
                          </p>

                          {flagItem.details && (
                            <p className="text-charcoal">Details: {flagItem.details}</p>
                          )}

                          {flagItem.reviewedAt && (
                            <p className="text-charcoal-muted">
                              Reviewed by {flagItem.reviewedByAdminName ?? 'Administrator'} on{' '}
                              {formatDateTime(flagItem.reviewedAt)}
                              {flagItem.resolutionNote
                                ? ` · Note: ${flagItem.resolutionNote}`
                                : ''}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>

                  {/* Moderation history */}
                  <section aria-label="Moderation history" className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <History className="h-4 w-4 text-forest" />
                      <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                        Moderation action history ({activeDetail.moderationHistory.length})
                      </h3>
                    </div>

                    {activeDetail.moderationHistory.length === 0 ? (
                      <p className="text-xs text-charcoal-muted">
                        No moderation actions recorded on this target yet.
                      </p>
                    ) : (
                      <ol className="space-y-2">
                        {activeDetail.moderationHistory.map((actionItem) => (
                          <li
                            key={actionItem.id}
                            className="rounded-lg border border-border-subtle bg-ivory/60 px-3.5 py-2.5 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-charcoal">
                                {actionItem.action} by {actionItem.adminName}
                              </span>
                              <span className="text-charcoal-muted">
                                {formatDateTime(actionItem.createdAt)}
                              </span>
                            </div>
                            {actionItem.reason && (
                              <p className="text-charcoal">Note: {actionItem.reason}</p>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      )}

      {/* Moderation Confirmation Dialog */}
      <Dialog
        open={Boolean(dialogAction)}
        onClose={closeActionDialog}
        title={
          dialogAction?.type === 'DISMISS'
            ? `Dismiss flag ${dialogAction.flag.id}`
            : dialogAction?.type === 'HIDE'
              ? `Hide ${dialogAction.targetType === 'POST' ? 'observation' : 'comment'} ${dialogAction.targetId}`
              : `Restore ${dialogAction?.targetType === 'POST' ? 'observation' : 'comment'} ${dialogAction?.targetId ?? ''}`
        }
        description={
          dialogAction?.type === 'DISMISS'
            ? 'Dismissing this flag marks only this flag as reviewed without affecting sibling flags or hiding the underlying content.'
            : dialogAction?.type === 'HIDE'
              ? 'This soft-deletes the content from community feeds and resolves all outstanding pending flags on this target as removed. Previously dismissed flags remain dismissed.'
              : 'This restores moderation-hidden content back to public visibility without reopening previously resolved flags.'
        }
      >
        <form onSubmit={handleConfirmDialog} className="space-y-4">
          <ErrorBanner message={dialogError} />

          <div>
            <Label htmlFor="moderation-action-note">
              Administrative note / reason (optional)
            </Label>
            <Textarea
              id="moderation-action-note"
              rows={3}
              placeholder="Document the moderation rationale for the audit log..."
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={closeActionDialog}
              disabled={submittingAction}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={dialogAction?.type === 'HIDE' ? 'destructive' : 'default'}
              disabled={submittingAction}
            >
              {submittingAction
                ? 'Applying...'
                : dialogAction?.type === 'DISMISS'
                  ? 'Confirm dismiss'
                  : dialogAction?.type === 'HIDE'
                    ? 'Confirm hide'
                    : 'Confirm restore'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
