import { useState, type FormEvent } from 'react'
import type { ReportContentPayload } from '../../types/post'
import { ErrorBanner } from '../common/ErrorBanner'
import { Button } from '../ui/button'
import { Dialog } from '../ui/dialog'
import { Label } from '../ui/label'
import { Select } from '../ui/select'
import { Textarea } from '../ui/textarea'

interface ReportContentDialogProps {
  open: boolean
  targetLabel: string
  onClose: () => void
  onSubmit: (payload: ReportContentPayload) => Promise<void>
}

const REPORT_REASONS = [
  'Unrelated to agriculture or spam',
  'Misleading or harmful chemical advice',
  'Abusive or disrespectful language',
  'Duplicate or fabricated observation',
  'Other moderation issue',
]

export function ReportContentDialog({
  open,
  targetLabel,
  onClose,
  onSubmit,
}: ReportContentDialogProps) {
  const [reason, setReason] = useState(REPORT_REASONS[0])
  const [details, setDetails] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleClose() {
    setError(null)
    onClose()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await onSubmit({ reason, details })
      setDetails('')
      onClose()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit report right now. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title={`Report ${targetLabel}`}
      description="Flag content for administrator moderation review. This does not change disease confirmation status."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner message={error} />
        <div>
          <Label htmlFor="report-reason">Reason</Label>
          <Select
            id="report-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {REPORT_REASONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="report-details">Additional details (optional)</Label>
          <Textarea
            id="report-details"
            placeholder="Briefly explain why this should be reviewed by moderators..."
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            rows={3}
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Submitting...' : 'Submit report'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
