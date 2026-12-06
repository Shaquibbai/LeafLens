import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { ImagePlus, MapPin, RefreshCw, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LocationSelector } from '../../components/common/LocationSelector'
import { Button } from '../../components/ui/button'
import { Textarea } from '../../components/ui/textarea'
import { CROPS } from '../../constants/crops'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { cn } from '../../lib/utils'
import { MAX_IMAGES_PER_POST, validateImageFile } from '../../lib/validators'
import { postService } from '../../services/postService'

interface SelectedPhoto {
  id: string
  file: File
  previewUrl: string
}

export function CreatePostPage() {
  useDocumentTitle('Share what you are seeing')
  const { user } = useAuth()
  const navigate = useNavigate()

  const [photos, setPhotos] = useState<SelectedPhoto[]>([])
  const [cropId, setCropId] = useState('')
  const [districtId, setDistrictId] = useState(user?.districtId ?? '')
  const [upazilaId, setUpazilaId] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)
  const [locatingGps, setLocatingGps] = useState(false)
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    return () => {
      photos.forEach((item) => URL.revokeObjectURL(item.previewUrl))
    }
    // Revoke object URLs on unmount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function processIncomingFiles(fileList: FileList | null, replaceIndex?: number) {
    if (!fileList || fileList.length === 0) return
    setError(null)

    const files = Array.from(fileList)
    for (const file of files) {
      const validationError = await validateImageFile(file)
      if (validationError) {
        setError(validationError)
        return
      }
    }

    if (typeof replaceIndex === 'number') {
      const replacement = files[0]
      setPhotos((prev) =>
        prev.map((item, idx) => {
          if (idx !== replaceIndex) return item
          URL.revokeObjectURL(item.previewUrl)
          return {
            id: `${Date.now()}-${idx}`,
            file: replacement,
            previewUrl: URL.createObjectURL(replacement),
          }
        }),
      )
      return
    }

    const availableSlots = MAX_IMAGES_PER_POST - photos.length
    if (availableSlots <= 0) {
      setError('You can attach at most 3 photographs per observation.')
      return
    }

    const accepted = files.slice(0, availableSlots).map((file, index) => ({
      id: `${Date.now()}-${index}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }))

    if (files.length > availableSlots) {
      setError(`Only the first ${availableSlots} photo(s) were added (maximum 3 total).`)
    }

    setPhotos((prev) => [...prev, ...accepted])
  }

  function handleRemovePhoto(index: number) {
    setPhotos((prev) => {
      const target = prev[index]
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((_, i) => i !== index)
    })
  }

  function handleDetectGps() {
    if (!navigator.geolocation) {
      setError('GPS detection is not supported by your browser.')
      return
    }
    setError(null)
    setLocatingGps(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(Number(position.coords.latitude.toFixed(5)))
        setLongitude(Number(position.coords.longitude.toFixed(5)))
        setLocatingGps(false)
      },
      () => {
        setError('Unable to read device GPS coordinates. District and upazila are sufficient.')
        setLocatingGps(false)
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  const missingRequirements: string[] = []
  if (photos.length === 0) missingRequirements.push('at least 1 photo')
  if (!cropId) missingRequirements.push('the crop')
  if (!districtId) missingRequirements.push('district')
  if (!upazilaId) missingRequirements.push('upazila')

  const isReady = missingRequirements.length === 0

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    if (!isReady) {
      setError(`Still needed: ${missingRequirements.join(', ')}.`)
      return
    }

    setSubmitting(true)
    try {
      const created = await postService.createPost({
        cropId,
        districtId,
        upazilaId,
        description: description.trim() || undefined,
        latitude,
        longitude,
        images: photos.map((p) => p.file),
      })
      navigate(`/posts/${created.id}`, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish observation.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-editorial text-3xl font-bold text-charcoal sm:text-4xl">
          Share what you are seeing
        </h1>
        <p className="mt-1 text-sm text-charcoal-muted">
          A photo, a crop and a place are enough.
        </p>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Step 1: Photos */}
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
              1
            </span>
            <div>
              <h2 className="text-base font-bold text-charcoal">Add photos</h2>
              <p className="text-xs text-charcoal-muted">
                1 to 3 photos (JPEG, PNG, or WebP, max 3 MB each). Get close to the problem in daylight.
              </p>
            </div>
          </div>

          {photos.length === 0 ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-ivory/60 px-6 py-10 text-center transition-colors hover:bg-forest-soft/40">
              <ImagePlus className="mb-2 h-6 w-6 text-forest" />
              <span className="text-sm font-semibold text-charcoal">
                No photos yet — click to choose from your device
              </span>
              <span className="mt-1 text-xs text-charcoal-muted">
                Your previews will appear here.
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  void processIncomingFiles(e.target.files)
                  e.target.value = ''
                }}
                className="sr-only"
              />
            </label>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              {photos.map((photo, index) => (
                <div
                  key={photo.id}
                  className="overflow-hidden rounded-xl border border-border-subtle bg-surface-muted"
                >
                  <img
                    src={photo.previewUrl}
                    alt={`Selected crop photo ${index + 1}`}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <div className="flex items-center justify-between gap-2 bg-surface px-2.5 py-2 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-forest hover:underline">
                      <RefreshCw className="h-3 w-3" />
                      <span>Replace</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          void processIncomingFiles(e.target.files, index)
                          e.target.value = ''
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(index)}
                      className="inline-flex items-center gap-1 font-medium text-danger hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-charcoal hover:bg-surface-muted">
              <ImagePlus className="h-4 w-4 text-forest" />
              <span>{photos.length === 0 ? 'Choose files' : 'Add another photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={photos.length >= MAX_IMAGES_PER_POST}
                onChange={(e) => {
                  void processIncomingFiles(e.target.files)
                  e.target.value = ''
                }}
                className="sr-only"
              />
            </label>

            <span className="text-xs font-medium text-charcoal-muted">
              {photos.length} of {MAX_IMAGES_PER_POST} photos added
            </span>
          </div>
        </section>

        {/* Step 2: Crop */}
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
              2
            </span>
            <div>
              <h2 className="text-base font-bold text-charcoal">Which crop?</h2>
              <p className="text-xs text-charcoal-muted">
                Choose the crop affected in this observation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Select crop">
            {CROPS.map((crop) => {
              const selected = cropId === crop.id
              return (
                <button
                  key={crop.id}
                  type="button"
                  onClick={() => setCropId(crop.id)}
                  aria-pressed={selected}
                  className={cn(
                    'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer',
                    selected
                      ? 'border-forest bg-forest text-white font-semibold'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )}
                >
                  {crop.name}
                </button>
              )
            })}
          </div>
        </section>

        {/* Step 3: Location */}
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
              3
            </span>
            <div>
              <h2 className="text-base font-bold text-charcoal">Where is it?</h2>
              <p className="text-xs text-charcoal-muted">
                District and upazila are required so regional reports stay accurate.
              </p>
            </div>
          </div>

          <LocationSelector
            districtId={districtId}
            upazilaId={upazilaId}
            onDistrictChange={setDistrictId}
            onUpazilaChange={setUpazilaId}
            idPrefix="create-post"
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDetectGps}
              disabled={locatingGps}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>{locatingGps ? 'Detecting GPS...' : 'Add my GPS location'}</span>
            </Button>

            {latitude != null && longitude != null ? (
              <span className="inline-flex items-center gap-2 text-xs text-forest font-medium">
                GPS attached ({latitude}, {longitude})
                <button
                  type="button"
                  onClick={() => {
                    setLatitude(null)
                    setLongitude(null)
                  }}
                  className="text-charcoal-muted underline hover:text-charcoal cursor-pointer"
                >
                  Clear
                </button>
              </span>
            ) : (
              <span className="text-xs text-charcoal-muted">
                Optional. Exact coordinates are kept private.
              </span>
            )}
          </div>
        </section>

        {/* Step 4: Description */}
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
              4
            </span>
            <div>
              <h2 className="text-base font-bold text-charcoal">Anything to add?</h2>
              <p className="text-xs text-charcoal-muted">
                Optional. When did it start? How much of the field shows symptoms? The first sentence becomes your post headline.
              </p>
            </div>
          </div>

          <Textarea
            aria-label="Field observation description"
            placeholder="Spots appeared two days ago on the lower leaves after foggy mornings..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
          />
        </section>

        {/* Publish summary bar */}
        <div className="flex flex-col gap-3 rounded-xl bg-forest-soft/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-charcoal">
            {isReady
              ? 'Ready to publish to your community.'
              : `Still needed: ${missingRequirements.join(', ')}.`}
          </p>
          <Button type="submit" size="lg" disabled={!isReady || submitting}>
            {submitting ? 'Publishing...' : 'Publish'}
          </Button>
        </div>
      </form>
    </div>
  )
}
