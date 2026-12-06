import { Bookmark, Eye, MessageSquare, ThumbsUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { generatePostHeading } from '../../lib/postTitle'
import { cn, formatRelativeDate } from '../../lib/utils'
import type { Post } from '../../types/post'
import { ConsultantBadge } from '../common/ConsultantBadge'
import { StatusBadge } from '../common/StatusBadge'
import { UserAvatar } from '../common/UserAvatar'

interface PostCardProps {
  post: Post
  onToggleHelpful?: (post: Post) => void
  onToggleSeeToo?: (post: Post) => void
  onToggleSave?: (post: Post) => void
  compact?: boolean
}

export function PostCard({
  post,
  onToggleHelpful,
  onToggleSeeToo,
  onToggleSave,
  compact = false,
}: PostCardProps) {
  const heading = generatePostHeading({
    description: post.description,
    cropName: post.cropName,
    upazilaName: post.location.upazilaName,
    districtName: post.location.districtName,
  })

  const primaryImage = post.images[0]
  const isConfirmed = post.status === 'CONFIRMED'
  const consultantNote = post.activeConfirmation
    ? {
        consultant: post.activeConfirmation.consultant,
        remarks: post.activeConfirmation.remarks,
      }
    : post.latestAssessment
      ? {
          consultant: post.latestAssessment.consultant,
          remarks: post.latestAssessment.remarks,
        }
      : null

  return (
    <article
      className={cn(
        'overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-(--ll-shadow-card)',
        isConfirmed
          ? 'border-t-4 border-t-forest'
          : 'border-t-4 border-t-terracotta/80',
      )}
    >
      <div className="p-5 space-y-4">
        {/* Author & status header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to={`/users/${post.author.id}`} className="shrink-0">
              <UserAvatar name={post.author.name} avatarUrl={post.author.avatarUrl} size="md" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/users/${post.author.id}`}
                  className="text-sm font-bold text-charcoal hover:text-forest hover:underline"
                >
                  {post.author.name}
                </Link>
                {post.author.role === 'CONSULTANT' && <ConsultantBadge compact />}
              </div>
              <p className="text-xs text-charcoal-muted">
                {post.location.upazilaName}, {post.location.districtName} ·{' '}
                {formatRelativeDate(post.createdAt)}
              </p>
            </div>
          </div>

          <StatusBadge
            status={post.status}
            diseaseName={post.activeConfirmation?.diseaseName}
          />
        </div>

        {/* Crop, heading & description */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
            {post.cropName}
          </p>
          <h2 className="font-editorial text-xl font-bold leading-snug text-charcoal">
            <Link
              to={`/posts/${post.id}`}
              className="hover:text-forest transition-colors"
            >
              {heading}
            </Link>
          </h2>
          {!compact && post.description && (
            <p className="text-sm leading-relaxed text-charcoal/90 line-clamp-3">
              {post.description}
            </p>
          )}
        </div>

        {/* Primary photograph */}
        {primaryImage && (
          <Link
            to={`/posts/${post.id}`}
            className="relative block overflow-hidden rounded-xl border border-border-subtle bg-surface-muted"
          >
            <img
              src={primaryImage.url}
              alt={primaryImage.altText || `${post.cropName} observation`}
              className={cn(
                'w-full object-cover object-center transition-transform duration-300 hover:scale-[1.01]',
                compact ? 'aspect-[16/10]' : 'aspect-[16/9]',
              )}
              loading="lazy"
            />
            {post.images.length > 1 && (
              <span className="absolute bottom-2.5 right-2.5 rounded-full bg-charcoal/80 px-2.5 py-1 text-xs font-medium text-white">
                +{post.images.length - 1} more photo{post.images.length > 2 ? 's' : ''}
              </span>
            )}
          </Link>
        )}

        {/* Inline consultant summary */}
        {!compact && consultantNote && (
          <div className="rounded-xl bg-forest-soft/75 p-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <UserAvatar
                name={consultantNote.consultant.name}
                avatarUrl={consultantNote.consultant.avatarUrl}
                size="sm"
                tone="solid"
              />
              <Link
                to={`/users/${consultantNote.consultant.id}`}
                className="text-sm font-bold text-charcoal hover:underline"
              >
                {consultantNote.consultant.name}
              </Link>
              <ConsultantBadge />
            </div>
            {consultantNote.remarks && (
              <p className="text-sm leading-relaxed text-charcoal">
                {consultantNote.remarks}
              </p>
            )}
          </div>
        )}

        {/* Interactions footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {onToggleHelpful && (
              <button
                type="button"
                onClick={() => onToggleHelpful(post)}
                aria-pressed={post.viewerHasMarkedHelpful}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  post.viewerHasMarkedHelpful
                    ? 'border-forest bg-forest-soft text-forest'
                    : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                )}
              >
                <ThumbsUp className="h-3.5 w-3.5" />
                <span>Helpful · {post.helpfulCount}</span>
              </button>
            )}

            {onToggleSeeToo && (
              <button
                type="button"
                onClick={() => onToggleSeeToo(post)}
                aria-pressed={post.viewerSeesToo}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  post.viewerSeesToo
                    ? 'border-terracotta bg-terracotta-soft text-charcoal'
                    : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                )}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>I see this too · {post.seeTooCount}</span>
              </button>
            )}

            <Link
              to={`/posts/${post.id}`}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-charcoal-muted hover:text-charcoal"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Comments · {post.commentCount}</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(post)}
                aria-label={post.viewerHasSaved ? 'Remove bookmark' : 'Save observation'}
                aria-pressed={post.viewerHasSaved}
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer',
                  post.viewerHasSaved
                    ? 'border-forest bg-forest-soft text-forest'
                    : 'border-border-subtle bg-surface text-charcoal-muted hover:text-charcoal',
                )}
              >
                <Bookmark
                  className={cn('h-4 w-4', post.viewerHasSaved && 'fill-current')}
                />
              </button>
            )}

            <Link
              to={`/posts/${post.id}`}
              className="text-xs font-semibold text-forest underline-offset-4 hover:underline"
            >
              Open post
            </Link>
          </div>
        </div>
      </div>
    </article>
  )
}
