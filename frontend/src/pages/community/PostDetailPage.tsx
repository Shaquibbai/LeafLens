import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  ImagePlus,
  MapPin,
  Pencil,
  ThumbsUp,
  Trash2,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { ImageGallery } from '../../components/common/ImageGallery'
import { LoadingState } from '../../components/common/LoadingState'
import { LocationSelector } from '../../components/common/LocationSelector'
import { StatusBadge } from '../../components/common/StatusBadge'
import { UserAvatar } from '../../components/common/UserAvatar'
import { CommentSection } from '../../components/community/CommentSection'
import { ReportContentDialog } from '../../components/community/ReportContentDialog'
import { AssessmentPanel } from '../../components/consultant/AssessmentPanel'
import { Alert } from '../../components/ui/alert'
import { Button } from '../../components/ui/button'
import { Dialog } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Select } from '../../components/ui/select'
import { Textarea } from '../../components/ui/textarea'
import { CROPS } from '../../constants/crops'
import { POST_STATUS_META } from '../../constants/statuses'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { generatePostHeading } from '../../lib/postTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import { MAX_IMAGES_PER_POST, validateImageFile } from '../../lib/validators'
import { commentService } from '../../services/commentService'
import { consultantService } from '../../services/consultantService'
import { postService } from '../../services/postService'
import type { AssessPostPayload, ConfirmPostPayload } from '../../types/consultant'
import type {
  PostComment,
  PostDetail,
  PostImage,
  ReportContentPayload,
} from '../../types/post'

interface NewEditPhoto {
  id: string
  file: File
  previewUrl: string
}

function parseOptionalCoordinatePair(
  latRaw: string,
  lngRaw: string,
): {
  valid: boolean
  latitude: number | null
  longitude: number | null
  error?: string
} {
  const latText = latRaw.trim()
  const lngText = lngRaw.trim()
  if (!latText && !lngText) {
    return { valid: true, latitude: null, longitude: null }
  }
  if (!latText || !lngText) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Please enter both latitude and longitude, or clear both.',
    }
  }
  const latitude = Number(latText)
  const longitude = Number(lngText)
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Latitude must be between -90 and 90, and longitude between -180 and 180.',
    }
  }
  return {
    valid: true,
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
  }
}

export function PostDetailPage() {
  const { postId } = useParams()
  const navigate = useNavigate()
  const { user, isConsultant, isAdmin } = useAuth()

  const [post, setPost] = useState<PostDetail | null>(null)
  const [comments, setComments] = useState<PostComment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  // Report dialog state
  const [reportTarget, setReportTarget] = useState<
    { type: 'POST'; id: string } | { type: 'COMMENT'; id: string } | null
  >(null)

  // Author edit dialog state
  const [editOpen, setEditOpen] = useState(false)
  const [editCropId, setEditCropId] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editDistrictId, setEditDistrictId] = useState('')
  const [editUpazilaId, setEditUpazilaId] = useState('')
  const [editLatitude, setEditLatitude] = useState('')
  const [editLongitude, setEditLongitude] = useState('')
  const [locatingEditGps, setLocatingEditGps] = useState(false)
  const [editKeptImages, setEditKeptImages] = useState<PostImage[]>([])
  const [editNewPhotos, setEditNewPhotos] = useState<NewEditPhoto[]>([])
  const [editError, setEditError] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  // Author delete confirmation dialog state
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const heading = post
    ? generatePostHeading({
        description: post.description,
        cropName: post.cropName,
        upazilaName: post.location.upazilaName,
        districtName: post.location.districtName,
      })
    : 'Observation details'

  useDocumentTitle(heading)

  useEffect(() => {
    if (!postId) return
    let cancelled = false
    Promise.all([
      postService.getPostById(postId),
      commentService.getComments(postId),
    ])
      .then(([postData, commentData]) => {
        if (!cancelled) {
          setPost(postData)
          setComments(commentData)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load observation.')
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
  }, [postId])

  function openEditDialog() {
    if (!post) return
    setEditCropId(post.cropId)
    setEditDescription(post.description ?? '')
    setEditDistrictId(post.location.districtId)
    setEditUpazilaId(post.location.upazilaId)
    setEditLatitude(
      post.location.latitude !== undefined && post.location.latitude !== null
        ? String(post.location.latitude)
        : '',
    )
    setEditLongitude(
      post.location.longitude !== undefined && post.location.longitude !== null
        ? String(post.location.longitude)
        : '',
    )
    setLocatingEditGps(false)
    setEditKeptImages(post.images)
    setEditNewPhotos([])
    setEditError(null)
    setEditOpen(true)
  }

  function handleDetectEditGps() {
    if (!navigator.geolocation) {
      setEditError('GPS location is not supported on this device or browser.')
      return
    }
    setEditError(null)
    setLocatingEditGps(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setEditLatitude(position.coords.latitude.toFixed(5))
        setEditLongitude(position.coords.longitude.toFixed(5))
        setLocatingEditGps(false)
      },
      () => {
        setEditError('Could not retrieve your GPS coordinates. You can enter them manually or leave them blank.')
        setLocatingEditGps(false)
      },
      { timeout: 8000 },
    )
  }

  function handleClearEditGps() {
    setEditLatitude('')
    setEditLongitude('')
    setEditError(null)
  }

  function closeEditDialog() {
    editNewPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl))
    setEditNewPhotos([])
    setEditOpen(false)
  }

  async function handleEditAddPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length === 0) return
    setEditError(null)

    const remainingSlots =
      MAX_IMAGES_PER_POST - (editKeptImages.length + editNewPhotos.length)
    if (remainingSlots <= 0) {
      setEditError('A post can have at most 3 photographs.')
      return
    }

    for (const file of files.slice(0, remainingSlots)) {
      const errMsg = await validateImageFile(file)
      if (errMsg) {
        setEditError(errMsg)
        return
      }
    }

    const added = files.slice(0, remainingSlots).map((file, idx) => ({
      id: `edit-new-${Date.now()}-${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    setEditNewPhotos((prev) => [...prev, ...added])
  }

  async function handleEditReplaceKeptPhoto(
    keptImageId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setEditError(null)

    const errMsg = await validateImageFile(file)
    if (errMsg) {
      setEditError(errMsg)
      return
    }

    setEditKeptImages((prev) => prev.filter((item) => item.id !== keptImageId))
    setEditNewPhotos((prev) => [
      ...prev,
      {
        id: `edit-replace-${Date.now()}`,
        file,
        previewUrl: URL.createObjectURL(file),
      },
    ])
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault()
    if (!post) return
    setEditError(null)

    if (!editDistrictId || !editUpazilaId) {
      setEditError('District and upazila are required.')
      return
    }
    const totalCount = editKeptImages.length + editNewPhotos.length
    if (totalCount < 1 || totalCount > MAX_IMAGES_PER_POST) {
      setEditError('A post must keep between 1 and 3 photographs.')
      return
    }
    const parsedCoords = parseOptionalCoordinatePair(editLatitude, editLongitude)
    if (!parsedCoords.valid) {
      setEditError(parsedCoords.error ?? 'Invalid GPS coordinates.')
      return
    }

    setSavingEdit(true)
    try {
      const updated = await postService.updatePost(post.id, {
        cropId: editCropId,
        description: editDescription,
        districtId: editDistrictId,
        upazilaId: editUpazilaId,
        latitude: parsedCoords.latitude,
        longitude: parsedCoords.longitude,
        keepImageIds: editKeptImages.map((img) => img.id),
        newImages: editNewPhotos.map((p) => p.file),
      })
      setPost(updated)
      closeEditDialog()
      setActionNotice(
        updated.status === 'REVIEW_REQUIRED' && post.status === 'CONFIRMED'
          ? 'Observation updated. Because report content changed on a confirmed post, its status is now Review required and it requires a new consultant assessment.'
          : 'Observation updated.',
      )
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save edits.')
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleDeletePost() {
    if (!post) return
    setDeleting(true)
    try {
      await postService.deletePost(post.id)
      navigate('/community', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete post.')
      setDeleteOpen(false)
    } finally {
      setDeleting(false)
    }
  }

  async function handleToggleHelpful() {
    if (!post) return
    setActionError(null)
    try {
      const updated = await postService.toggleHelpful(
        post.id,
        Boolean(post.viewerHasMarkedHelpful),
      )
      setPost((prev) => (prev ? { ...prev, ...updated } : prev))
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update helpful vote.',
      )
    }
  }

  async function handleToggleSeeToo() {
    if (!post) return
    setActionError(null)
    try {
      const updated = await postService.toggleSeeToo(
        post.id,
        Boolean(post.viewerSeesToo),
      )
      setPost((prev) => (prev ? { ...prev, ...updated } : prev))
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update observation reaction.',
      )
    }
  }

  async function handleToggleSave() {
    if (!post) return
    setActionError(null)
    try {
      const res = await postService.toggleSavePost(post.id, Boolean(post.viewerHasSaved))
      setPost((prev) => (prev ? { ...prev, viewerHasSaved: res.saved } : prev))
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update saved observation.',
      )
    }
  }

  async function handleAddComment(body: string) {
    if (!post) return
    const created = await commentService.addComment(post.id, body)
    setComments((prev) => [...prev, created])
    setPost((prev) =>
      prev ? { ...prev, commentCount: prev.commentCount + 1 } : prev,
    )
  }

  async function handleEditComment(commentId: string, body: string) {
    const updated = await commentService.updateComment(commentId, body)
    setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
  }

  async function handleDeleteComment(commentId: string) {
    await commentService.deleteComment(commentId)
    setComments((prev) => prev.filter((c) => c.id !== commentId))
    setPost((prev) =>
      prev ? { ...prev, commentCount: Math.max(0, prev.commentCount - 1) } : prev,
    )
  }

  async function handleReportSubmit(payload: ReportContentPayload) {
    if (!reportTarget || !post) return
    if (reportTarget.type === 'POST') {
      await postService.reportPost(reportTarget.id, payload)
      setActionNotice('Thank you. This observation has been flagged for moderator review.')
    } else {
      await commentService.reportComment(post.id, reportTarget.id, payload)
      setActionNotice('Thank you. This comment has been flagged for moderator review.')
    }
  }

  async function handleConsultantConfirm(payload: ConfirmPostPayload) {
    if (!post) return
    const updated = await consultantService.confirmPost(post.id, payload)
    setPost(updated)
  }

  async function handleConsultantAssess(payload: AssessPostPayload) {
    if (!post) return
    const updated = await consultantService.assessPost(post.id, payload)
    setPost(updated)
  }

  if (loading) {
    return <LoadingState label="Loading observation..." />
  }

  if (error || !post) {
    return (
      <div className="space-y-4">
        <Link
          to={isAdmin ? '/admin/reports' : '/community'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isAdmin ? 'Back to admin reports' : 'Back to community'}</span>
        </Link>
        <ErrorBanner message={error ?? 'Observation not found.'} />
      </div>
    )
  }

  const isAuthor = user?.id === post.author.id
  const historicalConfirmations = post.confirmationHistory.filter((c) => !c.isCurrent)
  const editImagesChanged =
    editKeptImages.map((i) => i.id).join(',') !== post.images.map((i) => i.id).join(',') ||
    editNewPhotos.length > 0
  const parsedEditCoords = parseOptionalCoordinatePair(editLatitude, editLongitude)
  const editGpsChanged = parsedEditCoords.valid
    ? parsedEditCoords.latitude !== (post.location.latitude ?? null) ||
      parsedEditCoords.longitude !== (post.location.longitude ?? null)
    : true
  const editHasMeaningfulChange =
    editImagesChanged ||
    editCropId !== post.cropId ||
    editDistrictId !== post.location.districtId ||
    editUpazilaId !== post.location.upazilaId ||
    editGpsChanged ||
    (editDescription.trim() || null) !== (post.description ?? null)
  const editWillInvalidateConfirmation =
    post.status === 'CONFIRMED' && editHasMeaningfulChange

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={isAdmin ? '/admin/reports' : '/community'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isAdmin ? 'Back to reports' : 'Back to community'}</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isAuthor && !isAdmin && (
            <>
              <Button variant="outline" size="sm" onClick={openEditDialog}>
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit post</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-danger hover:bg-danger-soft"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </Button>
            </>
          )}

          {!isAuthor && !isAdmin && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setReportTarget({ type: 'POST', id: post.id })}
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Report</span>
            </Button>
          )}
        </div>
      </div>

      {actionNotice && <Alert variant="success">{actionNotice}</Alert>}
      <ErrorBanner message={actionError} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_330px]">
        {/* Main content column */}
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge
                status={post.status}
                diseaseName={post.activeConfirmation?.diseaseName}
              />
              <span className="text-xs font-medium text-charcoal-muted">
                {post.cropName} · Report {post.id}
              </span>
            </div>

            <h1 className="font-editorial text-3xl font-bold leading-tight text-charcoal sm:text-4xl">
              {heading}
            </h1>

            <div className="flex items-center gap-3 pt-1">
              <Link to={`/users/${post.author.id}`}>
                <UserAvatar
                  name={post.author.name}
                  avatarUrl={post.author.avatarUrl}
                  size="md"
                />
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/users/${post.author.id}`}
                    className="text-sm font-bold text-charcoal hover:text-forest hover:underline"
                  >
                    {post.author.name}
                  </Link>
                  <span className="text-xs text-charcoal-muted">
                    · {post.author.role === 'CONSULTANT' ? 'Consultant' : 'Farmer'}
                  </span>
                  {post.author.role === 'CONSULTANT' && <ConsultantBadge compact />}
                </div>
                <p className="flex items-center gap-1 text-xs text-charcoal-muted">
                  <MapPin className="h-3 w-3" />
                  <span>
                    {post.location.upazilaName}, {post.location.districtName} ·{' '}
                    {formatRelativeDate(post.createdAt)}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <ImageGallery images={post.images} cropName={post.cropName} />

          {post.description && (
            <p className="text-base leading-relaxed text-charcoal">{post.description}</p>
          )}

          {/* Consultant confirmations & assessments */}
          <section aria-labelledby="assessments-heading" className="space-y-3">
            <h2
              id="assessments-heading"
              className="font-editorial text-xl font-bold text-charcoal"
            >
              Consultant assessments
            </h2>

            {!post.activeConfirmation &&
            post.assessments.length === 0 &&
            historicalConfirmations.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong bg-surface/60 px-4 py-5 text-sm text-charcoal-muted">
                No verified consultant assessment yet. Neighbouring farmers can share observations below while waiting for a consultant review.
              </p>
            ) : (
              <div className="space-y-3">
                {post.activeConfirmation && (
                  <div className="rounded-xl border border-forest/30 bg-forest-soft/80 p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar
                          name={post.activeConfirmation.consultant.name}
                          avatarUrl={post.activeConfirmation.consultant.avatarUrl}
                          size="md"
                          tone="solid"
                        />
                        <div>
                          <Link
                            to={`/users/${post.activeConfirmation.consultant.id}`}
                            className="text-sm font-bold text-charcoal hover:underline"
                          >
                            {post.activeConfirmation.consultant.name}
                          </Link>
                          <p className="text-xs text-charcoal-muted">
                            {post.activeConfirmation.consultant.specialization ??
                              'Verified consultant'}{' '}
                            · {formatRelativeDate(post.activeConfirmation.confirmedAt)}
                          </p>
                        </div>
                      </div>
                      <ConsultantBadge />
                    </div>

                    <StatusBadge
                      status="CONFIRMED"
                      diseaseName={post.activeConfirmation.diseaseName}
                    />

                    {post.activeConfirmation.remarks && (
                      <p className="text-sm leading-relaxed text-charcoal">
                        {post.activeConfirmation.remarks}
                      </p>
                    )}
                  </div>
                )}

                {post.assessments.map((assessment) => (
                  <div
                    key={assessment.id}
                    className="rounded-xl border border-border-subtle bg-forest-soft/55 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar
                          name={assessment.consultant.name}
                          avatarUrl={assessment.consultant.avatarUrl}
                          size="sm"
                          tone="solid"
                        />
                        <div>
                          <Link
                            to={`/users/${assessment.consultant.id}`}
                            className="text-sm font-bold text-charcoal hover:underline"
                          >
                            {assessment.consultant.name}
                          </Link>
                          <p className="text-xs text-charcoal-muted">
                            {assessment.consultant.specialization ?? 'Consultant'} ·{' '}
                            {formatRelativeDate(assessment.createdAt)}
                          </p>
                        </div>
                      </div>
                      <ConsultantBadge compact />
                    </div>

                    <span className="inline-flex rounded-full border border-dashed border-terracotta-border bg-terracotta-soft px-2.5 py-0.5 text-xs font-semibold text-charcoal">
                      {assessment.action === 'REQUEST_MORE_PHOTOS'
                        ? 'Requested additional photos'
                        : 'Kept as suspected'}
                    </span>

                    <p className="text-sm leading-relaxed text-charcoal">
                      {assessment.remarks}
                    </p>
                  </div>
                ))}

                {historicalConfirmations.map((oldConf) => (
                  <div
                    key={oldConf.id}
                    className="rounded-xl border border-dashed border-border-strong bg-surface-muted/70 p-4 space-y-1.5"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
                      Previous confirmation (invalidated after report edit)
                    </p>
                    <p className="text-sm font-medium text-charcoal">
                      {oldConf.diseaseName} — confirmed by {oldConf.consultant.name} (
                      {formatRelativeDate(oldConf.confirmedAt)})
                    </p>
                    {oldConf.remarks && (
                      <p className="text-xs text-charcoal-muted">{oldConf.remarks}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <CommentSection
            comments={comments}
            onAddComment={handleAddComment}
            onEditComment={handleEditComment}
            onDeleteComment={handleDeleteComment}
            onReportComment={(commentId) =>
              setReportTarget({ type: 'COMMENT', id: commentId })
            }
          />
        </div>

        {/* Right detail sidebar */}
        <aside className="space-y-4">
          {/* Report journey */}
          <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-charcoal">Report journey</h2>
            <ol className="space-y-3">
              {post.statusHistory.map((entry, idx) => (
                <li key={entry.id} className="flex items-start gap-2.5 text-xs">
                  {entry.newStatus === 'CONFIRMED' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                  ) : (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                  )}
                  <div>
                    <p className="font-semibold text-charcoal">
                      {idx + 1}.{' '}
                      {entry.oldStatus === null
                        ? 'Observed'
                        : POST_STATUS_META[entry.newStatus].label}
                    </p>
                    <p className="text-charcoal-muted">
                      {entry.reason ?? 'Status updated'} ·{' '}
                      {formatRelativeDate(entry.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Community reactions & bookmark (Farmer / Consultant) */}
          {!isAdmin && (
            <div className="rounded-xl border border-border-subtle bg-forest-soft/65 p-5 space-y-3">
              <h2 className="text-sm font-bold text-charcoal">I see this too</h2>
              <p className="text-xs text-charcoal-muted">
                Tell neighbours if the same signs are appearing in your field.
              </p>

              <Button
                type="button"
                variant={post.viewerSeesToo ? 'default' : 'outline'}
                className={cn('w-full', !post.viewerSeesToo && 'bg-surface')}
                onClick={() => void handleToggleSeeToo()}
              >
                <Eye className="h-4 w-4" />
                <span>I see this too · {post.seeTooCount} farmers</span>
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={post.viewerHasMarkedHelpful ? 'secondary' : 'outline'}
                  size="sm"
                  className={!post.viewerHasMarkedHelpful ? 'bg-surface' : undefined}
                  onClick={() => void handleToggleHelpful()}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>Helpful · {post.helpfulCount}</span>
                </Button>

                <Button
                  type="button"
                  variant={post.viewerHasSaved ? 'secondary' : 'outline'}
                  size="sm"
                  className={!post.viewerHasSaved ? 'bg-surface' : undefined}
                  onClick={() => void handleToggleSave()}
                >
                  <Bookmark
                    className={cn('h-3.5 w-3.5', post.viewerHasSaved && 'fill-current')}
                  />
                  <span>{post.viewerHasSaved ? 'Saved' : 'Save'}</span>
                </Button>
              </div>
            </div>
          )}

          {/* Verified consultant assessment actions — never shown to farmers or admins */}
          {isConsultant && (
            <AssessmentPanel
              post={post}
              onConfirm={handleConsultantConfirm}
              onAssess={handleConsultantAssess}
            />
          )}
        </aside>
      </div>

      {/* Author edit dialog */}
      <Dialog
        open={editOpen}
        onClose={closeEditDialog}
        title="Edit observation"
        description="Update crop, location, description, or photographs (1 to 3 photos)."
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <ErrorBanner message={editError} />

          {editWillInvalidateConfirmation && (
            <Alert variant="info" title="Confirmation notice">
              Editing report content on a confirmed post invalidates the active confirmation and sets status to <strong>Review required</strong> until a verified consultant submits a new assessment.
            </Alert>
          )}

          <div>
            <Label htmlFor="edit-crop">Crop</Label>
            <Select
              id="edit-crop"
              value={editCropId}
              onChange={(e) => setEditCropId(e.target.value)}
            >
              {CROPS.map((crop) => (
                <option key={crop.id} value={crop.id}>
                  {crop.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Photos ({editKeptImages.length + editNewPhotos.length} of 3)</Label>
            <div className="grid grid-cols-3 gap-2">
              {editKeptImages.map((img) => (
                <div
                  key={img.id}
                  className="overflow-hidden rounded-lg border border-border-subtle"
                >
                  <img
                    src={img.url}
                    alt={img.altText || 'Existing photo'}
                    className="aspect-square w-full object-cover"
                  />
                  <div className="grid grid-cols-2 divide-x divide-border-subtle bg-surface">
                    <label className="cursor-pointer py-1 text-center text-[11px] font-semibold text-forest hover:bg-forest-soft/50">
                      Replace
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleEditReplaceKeptPhoto(img.id, e)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditKeptImages((prev) => prev.filter((item) => item.id !== img.id))
                      }
                      className="py-1 text-[11px] font-semibold text-danger hover:bg-danger-soft cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {editNewPhotos.map((item) => (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-lg border border-forest/40"
                >
                  <img
                    src={item.previewUrl}
                    alt="New upload preview"
                    className="aspect-square w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(item.previewUrl)
                      setEditNewPhotos((prev) => prev.filter((p) => p.id !== item.id))
                    }}
                    className="w-full bg-surface py-1 text-[11px] font-semibold text-danger hover:bg-danger-soft cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            {editKeptImages.length + editNewPhotos.length < MAX_IMAGES_PER_POST && (
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong px-3 py-1.5 text-xs font-semibold text-charcoal hover:bg-surface-muted">
                <ImagePlus className="h-3.5 w-3.5 text-forest" />
                <span>Add photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleEditAddPhotos(e)}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <LocationSelector
            districtId={editDistrictId}
            upazilaId={editUpazilaId}
            onDistrictChange={setEditDistrictId}
            onUpazilaChange={setEditUpazilaId}
            idPrefix="edit-post"
          />

          <div className="space-y-2.5 rounded-lg border border-border-subtle bg-ivory/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-charcoal">
                  Optional field GPS coordinates
                </p>
                <p className="text-[11px] text-charcoal-muted">
                  Only visible to you; never shown on public feeds or to other members.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDetectEditGps}
                  disabled={locatingEditGps}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{locatingEditGps ? 'Detecting GPS...' : 'Detect GPS'}</span>
                </Button>
                {(editLatitude.trim() !== '' || editLongitude.trim() !== '') && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearEditGps}
                  >
                    Clear GPS
                  </Button>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="edit-post-latitude" className="text-xs">
                  Latitude
                </Label>
                <Input
                  id="edit-post-latitude"
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  placeholder="e.g. 24.8481"
                  value={editLatitude}
                  onChange={(e) => setEditLatitude(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="edit-post-longitude" className="text-xs">
                  Longitude
                </Label>
                <Input
                  id="edit-post-longitude"
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  placeholder="e.g. 89.3730"
                  value={editLongitude}
                  onChange={(e) => setEditLongitude(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="edit-description">Description</Label>
            <Textarea
              id="edit-description"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              rows={4}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeEditDialog}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Author delete confirmation dialog */}
      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete observation"
        description="This removes the observation from the community feed and agricultural map. Historical confirmation records are retained for audit integrity."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setDeleteOpen(false)}>
            Keep post
          </Button>
          <Button
            variant="destructive"
            disabled={deleting}
            onClick={() => void handleDeletePost()}
          >
            {deleting ? 'Deleting...' : 'Delete observation'}
          </Button>
        </div>
      </Dialog>

      {/* Content report dialog */}
      <ReportContentDialog
        open={Boolean(reportTarget)}
        targetLabel={reportTarget?.type === 'COMMENT' ? 'comment' : 'observation'}
        onClose={() => setReportTarget(null)}
        onSubmit={handleReportSubmit}
      />
    </div>
  )
}
