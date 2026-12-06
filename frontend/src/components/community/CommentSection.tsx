import { useState, type FormEvent } from 'react'
import { Flag, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { formatRelativeDate } from '../../lib/utils'
import type { PostComment } from '../../types/post'
import { ConsultantBadge } from '../common/ConsultantBadge'
import { ErrorBanner } from '../common/ErrorBanner'
import { Button } from '../ui/button'
import { Textarea } from '../ui/textarea'

interface CommentSectionProps {
  comments: PostComment[]
  onAddComment: (body: string) => Promise<void>
  onEditComment: (commentId: string, body: string) => Promise<void>
  onDeleteComment: (commentId: string) => Promise<void>
  onReportComment: (commentId: string) => void
}

export function CommentSection({
  comments,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onReportComment,
}: CommentSectionProps) {
  const { user, isAdmin } = useAuth()
  const [newComment, setNewComment] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingBody, setEditingBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleAddSubmit(event: FormEvent) {
    event.preventDefault()
    if (!newComment.trim()) {
      setError('Please write a comment before posting.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await onAddComment(newComment.trim())
      setNewComment('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add comment.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleEditSave(commentId: string) {
    if (!editingBody.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      await onEditComment(commentId, editingBody.trim())
      setEditingId(null)
      setEditingBody('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update comment.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section aria-labelledby="comments-heading" className="space-y-4">
      <h2 id="comments-heading" className="font-editorial text-xl font-bold text-charcoal">
        Community comments · {comments.length}
      </h2>

      <ErrorBanner message={error} />

      {comments.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong bg-surface/60 px-4 py-6 text-sm text-charcoal-muted">
          No comments yet. Neighbouring farmers and consultants can share what they notice below.
        </p>
      ) : (
        <div className="space-y-3">
          {comments.map((comment) => {
            const isAuthor = user?.id === comment.author.id
            const isEditing = editingId === comment.id
            const wasEdited = comment.updatedAt !== comment.createdAt

            return (
              <div
                key={comment.id}
                className="rounded-xl border border-border-subtle bg-surface p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      to={`/users/${comment.author.id}`}
                      className="font-bold text-charcoal hover:text-forest hover:underline"
                    >
                      {comment.author.name}
                    </Link>
                    <span className="text-xs text-charcoal-muted">
                      {comment.author.role === 'CONSULTANT' ? 'Consultant' : 'Farmer'}
                    </span>
                    {comment.author.role === 'CONSULTANT' && <ConsultantBadge compact />}
                    <span className="text-xs text-charcoal-muted">
                      · {formatRelativeDate(comment.createdAt)}
                      {wasEdited ? ' (edited)' : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {isAuthor && !isEditing && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(comment.id)
                            setEditingBody(comment.body)
                          }}
                          aria-label="Edit comment"
                          className="rounded-md p-1.5 text-charcoal-muted hover:bg-surface-muted hover:text-charcoal cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteComment(comment.id)}
                          aria-label="Delete comment"
                          className="rounded-md p-1.5 text-charcoal-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    {!isAuthor && !isAdmin && (
                      <button
                        type="button"
                        onClick={() => onReportComment(comment.id)}
                        title="Report comment"
                        aria-label="Report comment"
                        className="rounded-md p-1.5 text-charcoal-muted hover:bg-surface-muted hover:text-charcoal cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2 pt-1">
                    <Textarea
                      value={editingBody}
                      onChange={(e) => setEditingBody(e.target.value)}
                      rows={3}
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleEditSave(comment.id)}
                      >
                        Save comment
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        onClick={() => {
                          setEditingId(null)
                          setEditingBody('')
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-charcoal">{comment.body}</p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Per API_CONTRACT §9, ADMIN accounts do not create ordinary community comments */}
      {!isAdmin && (
        <form onSubmit={handleAddSubmit} className="space-y-3 pt-2">
          <label
            htmlFor="new-comment-input"
            className="block text-sm font-semibold text-charcoal"
          >
            Add a comment
          </label>
          <Textarea
            id="new-comment-input"
            placeholder="Share what you have seen nearby or ask a follow-up question..."
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            rows={3}
          />
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Posting...' : 'Post comment'}
          </Button>
        </form>
      )}
    </section>
  )
}
