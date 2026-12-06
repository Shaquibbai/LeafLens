import type { VerificationApplicationStatus } from '../types/auth'
import type { PostStatus } from '../types/post'

export interface PostStatusMeta {
  status: PostStatus
  label: string
  description: string
  mapCategory: 'CONFIRMED' | 'UNCONFIRMED'
}

export const POST_STATUS_META: Record<PostStatus, PostStatusMeta> = {
  SUSPECTED: {
    status: 'SUSPECTED',
    label: 'Suspected',
    description: 'Reported or under initial assessment, not yet confirmed by a verified consultant.',
    mapCategory: 'UNCONFIRMED',
  },
  REVIEW_REQUIRED: {
    status: 'REVIEW_REQUIRED',
    label: 'Review required',
    description: 'Needs consultant review (more photos requested or post images were updated).',
    mapCategory: 'UNCONFIRMED',
  },
  CONFIRMED: {
    status: 'CONFIRMED',
    label: 'Confirmed',
    description: 'A verified agricultural consultant has confirmed this case.',
    mapCategory: 'CONFIRMED',
  },
}

export const APPLICATION_STATUS_LABELS: Record<VerificationApplicationStatus, string> = {
  PENDING: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
}

export function isUnconfirmedStatus(status: PostStatus): boolean {
  return status === 'SUSPECTED' || status === 'REVIEW_REQUIRED'
}
