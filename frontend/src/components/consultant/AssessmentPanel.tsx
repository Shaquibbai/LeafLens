import { useState, type FormEvent } from 'react'
import { ShieldAlert } from 'lucide-react'
import { getDiseasesByCrop } from '../../constants/diseases'
import { useAuth } from '../../hooks/useAuth'
import { cn } from '../../lib/utils'
import type { AssessPostPayload, ConfirmPostPayload } from '../../types/consultant'
import type { PostDetail } from '../../types/post'
import { ErrorBanner } from '../common/ErrorBanner'
import { Alert } from '../ui/alert'
import { Button } from '../ui/button'
import { Label } from '../ui/label'
import { Select } from '../ui/select'
import { Textarea } from '../ui/textarea'

type AssessmentChoice = 'CONFIRM' | 'KEEP_SUSPECTED' | 'REQUEST_MORE_PHOTOS'

interface AssessmentPanelProps {
  post: PostDetail
  onConfirm: (payload: ConfirmPostPayload) => Promise<void>
  onAssess: (payload: AssessPostPayload) => Promise<void>
}

/**
 * Verified consultant assessment controls.
 * Strictly rendered only when the signed-in user has the CONSULTANT role
 * and is NOT the author of the observation (no self-assessment).
 */
export function AssessmentPanel({
  post,
  onConfirm,
  onAssess,
}: AssessmentPanelProps) {
  const { user, isConsultant } = useAuth()
  const cropDiseases = getDiseasesByCrop(post.cropId)

  const [choice, setChoice] = useState<AssessmentChoice>('CONFIRM')
  const [diseaseId, setDiseaseId] = useState(
    post.activeConfirmation?.diseaseId ?? cropDiseases[0]?.id ?? '',
  )
  const [remarks, setRemarks] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  if (!isConsultant || !user) {
    return null
  }

  if (user.id === post.author.id) {
    return (
      <section className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2.5">
        <div className="flex items-center gap-2 text-charcoal">
          <ShieldAlert className="h-4 w-4 text-terracotta shrink-0" />
          <h3 className="font-editorial text-base font-bold">
            Own observation
          </h3>
        </div>
        <p className="text-xs leading-relaxed text-charcoal-muted">
          You published this observation. Consultants cannot officially assess or confirm their own posts; another verified consultant can review and assess it.
        </p>
      </section>
    )
  }

  const resolvedDiseaseId = cropDiseases.some((d) => d.id === diseaseId)
    ? diseaseId
    : cropDiseases[0]?.id ?? ''

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSuccessMsg(null)

    if (choice === 'CONFIRM') {
      if (!resolvedDiseaseId) {
        setError('Please choose the confirmed disease or pest.')
        return
      }
      setSubmitting(true)
      try {
        await onConfirm({
          diseaseId: resolvedDiseaseId,
          remarks: remarks.trim() || undefined,
        })
        setRemarks('')
        setSuccessMsg('Official confirmation recorded. Post status updated to Confirmed.')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to confirm report.')
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (!remarks.trim()) {
      setError('Please include a note explaining your assessment to the farmer.')
      return
    }

    setSubmitting(true)
    try {
      await onAssess({
        action: choice,
        remarks: remarks.trim(),
      })
      setRemarks('')
      setSuccessMsg(
        choice === 'KEEP_SUSPECTED'
          ? 'Assessment note recorded. Report remains Suspected.'
          : 'Photo request recorded. Report status updated to Review required.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit assessment.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-(--ll-shadow-card) space-y-4">
      <div>
        <h3 className="font-editorial text-lg font-bold text-charcoal">
          Verified consultant actions
        </h3>
        <p className="mt-0.5 text-xs text-charcoal-muted">
          Signed in as verified consultant {user.name}.
        </p>
      </div>

      <ErrorBanner message={error} />
      {successMsg && <Alert variant="success">{successMsg}</Alert>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label className="mb-1">Your assessment</Label>
          <div className="flex flex-col gap-2">
            {(
              [
                { id: 'CONFIRM', label: `Confirm ${post.cropName.toLowerCase()} case` },
                { id: 'KEEP_SUSPECTED', label: 'Keep as suspected' },
                { id: 'REQUEST_MORE_PHOTOS', label: 'Ask for more photos' },
              ] as const
            ).map((option) => {
              const active = choice === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    setChoice(option.id)
                    setError(null)
                    setSuccessMsg(null)
                  }}
                  aria-pressed={active}
                  className={cn(
                    'rounded-full border px-4 py-2 text-left text-xs font-semibold transition-colors cursor-pointer',
                    active
                      ? 'border-forest bg-forest text-white'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>

        {choice === 'CONFIRM' && (
          <div>
            <Label htmlFor="confirm-disease-select">Confirmed disease or pest</Label>
            <Select
              id="confirm-disease-select"
              value={resolvedDiseaseId}
              onChange={(e) => setDiseaseId(e.target.value)}
            >
              {cropDiseases.map((disease) => (
                <option key={disease.id} value={disease.id}>
                  {disease.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div>
          <Label htmlFor="consultant-note-input">
            Note to the farmer {choice === 'CONFIRM' ? '(optional)' : '(required)'}
          </Label>
          <Textarea
            id="consultant-note-input"
            placeholder="What you see, how sure you are, and safe next steps..."
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={3}
          />
        </div>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Submitting...' : 'Submit assessment'}
        </Button>
      </form>
    </section>
  )
}
