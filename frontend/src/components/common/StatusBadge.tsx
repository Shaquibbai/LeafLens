import { AlertCircle, CheckCircle2, Diamond } from 'lucide-react'
import { POST_STATUS_META } from '../../constants/statuses'
import type { PostStatus } from '../../types/post'
import { Badge } from '../ui/badge'

interface StatusBadgeProps {
  status: PostStatus
  diseaseName?: string | null
  className?: string
}

export function StatusBadge({ status, diseaseName, className }: StatusBadgeProps) {
  const meta = POST_STATUS_META[status]

  if (status === 'CONFIRMED') {
    return (
      <Badge variant="confirmed" className={className}>
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{diseaseName ? `${meta.label}: ${diseaseName}` : meta.label}</span>
      </Badge>
    )
  }

  if (status === 'REVIEW_REQUIRED') {
    return (
      <Badge variant="reviewRequired" className={className}>
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-warm" />
        <span>{meta.label}</span>
      </Badge>
    )
  }

  return (
    <Badge variant="suspected" className={className}>
      <Diamond className="h-3 w-3 shrink-0 fill-terracotta text-terracotta" />
      <span>{diseaseName ? `${meta.label}: ${diseaseName}` : meta.label}</span>
    </Badge>
  )
}
