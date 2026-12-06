import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  History,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader } from '../../components/ui/card'
import { Dialog } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Textarea } from '../../components/ui/textarea'
import { getCropById } from '../../constants/crops'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import { adminService } from '../../services/adminService'
import type { VerificationApplicationStatus } from '../../types/auth'
import type { ConsultantApplication } from '../../types/consultant'

type ApplicationStatusFilter = VerificationApplicationStatus | 'ALL'

const STATUS_TABS: { value: ApplicationStatusFilter; label: string }[] = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
]

function parseInitialStatusParam(raw: string | null): ApplicationStatusFilter {
  if (raw === 'PENDING' || raw === 'APPROVED' || raw === 'REJECTED' || raw === 'ALL') {
    return raw
  }
  return 'PENDING'
}

function formatFileSize(bytes?: number | null): string | null {
  if (bytes == null || !Number.isFinite(bytes)) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatTimestamp(isoDate?: string | null): string {
  if (!isoDate) return '—'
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

function ApplicationStatusBadge({ status }: { status: VerificationApplicationStatus }) {
  if (status === 'APPROVED') {
    return (
      <Badge variant="confirmed">
        <CheckCircle2 className="h-3 w-3" />
        <span>Approved</span>
      </Badge>
    )
  }
  if (status === 'REJECTED') {
    return (
      <Badge variant="suspected">
        <XCircle className="h-3 w-3 text-terracotta" />
        <span>Rejected</span>
      </Badge>
    )
  }
  return (
    <Badge variant="reviewRequired">
      <span>Pending review</span>
    </Badge>
  )
}

export function AdminVerificationsPage() {
  useDocumentTitle('Consultant verifications')
  const [searchParams, setSearchParams] = useSearchParams()

  const [statusFilter, setStatusFilter] = useState<ApplicationStatusFilter>(() =>
    parseInitialStatusParam(searchParams.get('status')),
  )
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)

  const [applications, setApplications] = useState<ConsultantApplication[]>([])
  const [allApplications, setAllApplications] = useState<ConsultantApplication[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  // Review confirmation dialog state
  const [decisionMode, setDecisionMode] = useState<'APPROVED' | 'REJECTED' | null>(null)
  const [decisionRemarks, setDecisionRemarks] = useState('')
  const [decisionError, setDecisionError] = useState<string | null>(null)
  const [submittingDecision, setSubmittingDecision] = useState(false)

  const fetchApplications = useCallback(async () => {
    const [filteredList, fullList] = await Promise.all([
      adminService.getApplications({
        status: statusFilter,
        search: debouncedSearch || undefined,
      }),
      adminService.getApplications({ status: 'ALL' }),
    ])
    return { filteredList, fullList }
  }, [statusFilter, debouncedSearch])

  useEffect(() => {
    let cancelled = false
    fetchApplications()
      .then(({ filteredList, fullList }) => {
        if (!cancelled) {
          setApplications(filteredList)
          setAllApplications(fullList)
          setSelectedId((prev) => {
            if (prev && filteredList.some((item) => item.id === prev)) return prev
            return filteredList[0]?.id ?? null
          })
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load consultant verification applications.',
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
  }, [fetchApplications, refreshTick])

  function handleStatusTabChange(nextStatus: ApplicationStatusFilter) {
    setStatusFilter(nextStatus)
    setNotice(null)
    const nextParams = new URLSearchParams(searchParams)
    if (nextStatus === 'PENDING') {
      nextParams.delete('status')
    } else {
      nextParams.set('status', nextStatus)
    }
    setSearchParams(nextParams, { replace: true })
  }

  function handleRetry() {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }

  function openDecisionDialog(mode: 'APPROVED' | 'REJECTED') {
    setDecisionMode(mode)
    setDecisionRemarks('')
    setDecisionError(null)
  }

  function closeDecisionDialog() {
    setDecisionMode(null)
    setDecisionError(null)
  }

  const selectedApplication = useMemo(
    () => applications.find((item) => item.id === selectedId) ?? null,
    [applications, selectedId],
  )

  const emailHistory = useMemo(() => {
    if (!selectedApplication) return []
    const targetEmail = selectedApplication.applicantEmail.toLowerCase()
    return allApplications
      .filter((item) => item.applicantEmail.toLowerCase() === targetEmail)
      .sort(
        (a, b) =>
          new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime(),
      )
  }, [allApplications, selectedApplication])

  const counts = useMemo(
    () => ({
      PENDING: allApplications.filter((a) => a.status === 'PENDING').length,
      APPROVED: allApplications.filter((a) => a.status === 'APPROVED').length,
      REJECTED: allApplications.filter((a) => a.status === 'REJECTED').length,
      ALL: allApplications.length,
    }),
    [allApplications],
  )

  async function handleSubmitDecision(event: FormEvent) {
    event.preventDefault()
    if (!selectedApplication || !decisionMode) return
    setDecisionError(null)
    setNotice(null)
    setSubmittingDecision(true)

    try {
      const updated = await adminService.reviewApplication(selectedApplication.id, {
        decision: decisionMode,
        reviewRemarks: decisionRemarks.trim() || undefined,
      })

      const { filteredList, fullList } = await fetchApplications()
      setApplications(filteredList)
      setAllApplications(fullList)
      setSelectedId((prev) => {
        if (prev && filteredList.some((item) => item.id === prev)) return prev
        return filteredList[0]?.id ?? null
      })

      setNotice(
        updated.status === 'APPROVED'
          ? `Approved ${updated.applicantName}. Verified consultant account activated with service district ${updated.districtName}.`
          : `Rejected application for ${updated.applicantName}. No platform account was created.`,
      )
      setDecisionRemarks('')
      setDecisionMode(null)
    } catch (err) {
      setDecisionError(
        err instanceof Error
          ? err.message
          : 'Unable to submit verification decision. Please try again.',
      )
    } finally {
      setSubmittingDecision(false)
    }
  }

  const formattedSize = formatFileSize(selectedApplication?.documentFileSize)
  const cropNames = (selectedApplication?.mainCropIds ?? [])
    .map((id) => getCropById(id)?.name ?? id)
    .filter(Boolean)

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
            Consultant verifications
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Inspect credentials, supporting accreditation documents, and prior submission history before activating verified consultant accounts.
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

      {/* Filters & search bar */}
      <section className="rounded-xl border border-border-subtle bg-surface p-4 shadow-(--ll-shadow-card) space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Filter applications by status"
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
                      active ? 'bg-white/20 text-white' : 'bg-surface-muted text-charcoal-muted',
                    )}
                  >
                    {counts[tab.value]}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-muted" />
            <Input
              aria-label="Search applications"
              placeholder="Search name, email, organization, or district..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
      </section>

      <ErrorBanner message={error} />
      {notice && <Alert variant="success">{notice}</Alert>}

      {loading ? (
        <LoadingState label="Loading consultant applications..." />
      ) : applications.length === 0 ? (
        <EmptyState
          title="No matching consultant applications"
          description={
            statusFilter === 'PENDING' && !debouncedSearch
              ? 'All pending consultant verification applications have been reviewed.'
              : 'Try clearing your search term or switching application status filters.'
          }
          action={
            (statusFilter !== 'ALL' || searchInput) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearchInput('')
                  handleStatusTabChange('ALL')
                }}
              >
                Show all applications
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Left list */}
          <div className="space-y-3" aria-label="Application list">
            {applications.map((app) => {
              const isSelected = app.id === selectedApplication?.id
              const priorCount = allApplications.filter(
                (other) =>
                  other.applicantEmail.toLowerCase() === app.applicantEmail.toLowerCase() &&
                  other.id !== app.id,
              ).length

              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(app.id)
                    setNotice(null)
                  }}
                  aria-pressed={isSelected}
                  className={cn(
                    'w-full rounded-xl border p-4 text-left transition-colors cursor-pointer space-y-2',
                    isSelected
                      ? 'border-forest bg-forest-soft/65 shadow-xs'
                      : 'border-border-subtle bg-surface hover:border-border-strong hover:bg-surface-muted/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-charcoal">
                        {app.applicantName}
                      </p>
                      <p className="truncate text-xs text-charcoal-muted">
                        {app.applicantEmail}
                      </p>
                    </div>
                    <ApplicationStatusBadge status={app.status} />
                  </div>

                  <p className="text-xs font-medium text-charcoal">
                    {app.designation} · {app.organization}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-charcoal-muted">
                    <span>
                      {app.districtName} · Submitted {formatRelativeDate(app.submittedAt)}
                    </span>
                    {priorCount > 0 && (
                      <span className="font-semibold text-forest">
                        +{priorCount} prior record{priorCount > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          {/* Right detail panel */}
          {selectedApplication && (
            <Card className="h-fit">
              <CardHeader className="border-b border-border-subtle pb-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-editorial text-2xl font-bold text-charcoal">
                        {selectedApplication.applicantName}
                      </h2>
                      <ApplicationStatusBadge status={selectedApplication.status} />
                    </div>
                    <p className="mt-1 text-sm text-charcoal-muted">
                      {selectedApplication.applicantEmail} · Reference {selectedApplication.id}
                    </p>
                  </div>

                  {selectedApplication.status === 'PENDING' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openDecisionDialog('REJECTED')}
                        className="border-danger/40 text-danger hover:bg-danger-soft"
                      >
                        <XCircle className="h-4 w-4" />
                        <span>Reject</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openDecisionDialog('APPROVED')}
                      >
                        <BadgeCheck className="h-4 w-4" />
                        <span>Approve & activate</span>
                      </Button>
                    </div>
                  )}
                </div>

                {selectedApplication.status !== 'PENDING' && (
                  <Alert
                    variant={
                      selectedApplication.status === 'APPROVED' ? 'success' : 'info'
                    }
                    title={
                      selectedApplication.status === 'APPROVED'
                        ? 'Approved & activated'
                        : 'Application rejected'
                    }
                  >
                    Reviewed by{' '}
                    <strong>
                      {selectedApplication.reviewedByAdminName ?? 'Administrator'}
                    </strong>{' '}
                    on {formatTimestamp(selectedApplication.reviewedAt)}.
                    {selectedApplication.reviewRemarks && (
                      <span className="block mt-1">
                        Remarks: {selectedApplication.reviewRemarks}
                      </span>
                    )}
                  </Alert>
                )}
              </CardHeader>

              <CardContent className="pt-5 space-y-6">
                {/* Professional credentials */}
                <section aria-label="Applicant credentials" className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                    Professional credentials & service scope
                  </h3>
                  <dl className="grid gap-4 rounded-xl border border-border-subtle bg-ivory/60 p-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">Designation</dt>
                      <dd className="font-semibold text-charcoal">
                        {selectedApplication.designation}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">Organization</dt>
                      <dd className="font-semibold text-charcoal">
                        {selectedApplication.organization}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">Specialization</dt>
                      <dd className="font-semibold text-charcoal">
                        {selectedApplication.specialization}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">Experience</dt>
                      <dd className="font-semibold text-charcoal">
                        {selectedApplication.yearsExperience}{' '}
                        {selectedApplication.yearsExperience === 1 ? 'year' : 'years'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">
                        Service district
                      </dt>
                      <dd className="font-semibold text-charcoal">
                        {selectedApplication.districtName} ({selectedApplication.districtId})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">
                        Contact information
                      </dt>
                      <dd className="font-semibold text-charcoal">
                        {selectedApplication.contactInfo}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">
                        Submitted at
                      </dt>
                      <dd className="font-semibold text-charcoal">
                        {formatTimestamp(selectedApplication.submittedAt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-charcoal-muted">
                        Main crop focus
                      </dt>
                      <dd className="font-semibold text-charcoal">
                        {cropNames.length > 0 ? cropNames.join(', ') : 'None specified'}
                      </dd>
                    </div>
                  </dl>
                </section>

                {/* Supporting document metadata & transient preview */}
                <section aria-label="Supporting document" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                      Supporting verification document
                    </h3>
                    {selectedApplication.isSeededMockDocument && (
                      <Badge variant="neutral">Demo Mock Document</Badge>
                    )}
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-surface p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-forest-soft text-forest">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="space-y-0.5 text-sm">
                          <p className="font-semibold text-charcoal">
                            {selectedApplication.documentName ?? 'No document uploaded'}
                          </p>
                          <p className="text-xs text-charcoal-muted">
                            {selectedApplication.documentMimeType ?? 'Unknown type'}
                            {formattedSize ? ` · ${formattedSize}` : ''}
                          </p>
                        </div>
                      </div>

                      {selectedApplication.documentPreviewUrl && (
                        <Button variant="outline" size="sm" asChild>
                          <a
                            href={selectedApplication.documentPreviewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Open preview</span>
                          </a>
                        </Button>
                      )}
                    </div>

                    {selectedApplication.documentPreviewUrl &&
                      selectedApplication.documentMimeType?.startsWith('image/') && (
                        <img
                          src={selectedApplication.documentPreviewUrl}
                          alt={`Supporting credential preview for ${selectedApplication.applicantName}`}
                          className="max-h-72 w-full rounded-lg border border-border-subtle object-contain bg-ivory"
                        />
                      )}

                    {!selectedApplication.documentPreviewUrl && (
                      <p className="text-xs text-charcoal-muted">
                        {selectedApplication.isSeededMockDocument
                          ? 'Seeded demo document metadata only. Uploaded images or PDFs attached in the current session expose a live preview link.'
                          : 'Document metadata is preserved; temporary file preview is unavailable after page reload in mock mode.'}
                      </p>
                    )}
                  </div>
                </section>

                {/* Previous application history for the same email */}
                <section aria-label="Application history for email" className="space-y-3">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-forest" />
                    <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal-muted">
                      Submission history for {selectedApplication.applicantEmail} ({emailHistory.length})
                    </h3>
                  </div>

                  <ol className="space-y-2.5">
                    {emailHistory.map((item) => {
                      const isCurrent = item.id === selectedApplication.id
                      return (
                        <li
                          key={item.id}
                          className={cn(
                            'rounded-xl border p-3.5 text-xs space-y-1.5',
                            isCurrent
                              ? 'border-forest/50 bg-forest-soft/45'
                              : 'border-border-subtle bg-ivory/60',
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <ApplicationStatusBadge status={item.status} />
                              <span className="font-semibold text-charcoal">
                                {isCurrent ? 'Selected application' : 'Previous submission'}
                              </span>
                              <span className="text-charcoal-muted">({item.id})</span>
                            </div>
                            <span className="text-charcoal-muted">
                              Submitted {formatTimestamp(item.submittedAt)}
                            </span>
                          </div>

                          <p className="text-charcoal-muted">
                            {item.designation} · {item.organization} ({item.districtName})
                          </p>

                          {item.reviewedAt && (
                            <p className="text-charcoal-muted">
                              Reviewed by {item.reviewedByAdminName ?? 'Administrator'} on{' '}
                              {formatTimestamp(item.reviewedAt)}
                            </p>
                          )}

                          {item.reviewRemarks && (
                            <p className="rounded-md bg-surface px-2.5 py-1.5 text-charcoal border border-border-subtle">
                              <span className="font-semibold">Remarks:</span> {item.reviewRemarks}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                </section>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Approve / Reject Confirmation Dialog */}
      <Dialog
        open={Boolean(decisionMode && selectedApplication)}
        onClose={closeDecisionDialog}
        title={
          decisionMode === 'APPROVED'
            ? 'Approve & activate consultant'
            : 'Reject consultant application'
        }
        description={
          decisionMode === 'APPROVED'
            ? `Approve ${selectedApplication?.applicantName ?? 'this applicant'} and activate a verified CONSULTANT account using their submitted credentials and locked service district (${selectedApplication?.districtName ?? ''}).`
            : `Reject ${selectedApplication?.applicantName ?? 'this applicant'}? No platform user account will be created, and the rejection record remains in verification history.`
        }
      >
        <form onSubmit={handleSubmitDecision} className="space-y-4">
          <ErrorBanner message={decisionError} />

          <div>
            <Label htmlFor="verification-review-remarks">
              {decisionMode === 'APPROVED'
                ? 'Approval note (optional)'
                : 'Rejection reason / remarks (optional)'}
            </Label>
            <Textarea
              id="verification-review-remarks"
              rows={3}
              placeholder={
                decisionMode === 'APPROVED'
                  ? 'e.g. DAE accreditation verified.'
                  : 'Explain why supporting credentials could not be approved...'
              }
              value={decisionRemarks}
              onChange={(e) => setDecisionRemarks(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={closeDecisionDialog}
              disabled={submittingDecision}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={decisionMode === 'REJECTED' ? 'destructive' : 'default'}
              disabled={submittingDecision}
            >
              {submittingDecision
                ? 'Submitting...'
                : decisionMode === 'APPROVED'
                  ? 'Confirm approval'
                  : 'Confirm rejection'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
