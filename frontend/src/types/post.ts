import type { UserSummary } from './auth'

export type PostStatus = 'SUSPECTED' | 'REVIEW_REQUIRED' | 'CONFIRMED'

export type FeedStatusFilter = 'ALL' | 'NEEDS_ADVICE' | 'SUSPECTED' | 'CONFIRMED'

export interface PostImage {
  id: string
  url: string
  mimeType: string
  fileSize: number
  displayOrder: number
  altText?: string
}

export interface PostLocation {
  divisionId: string
  divisionName: string
  districtId: string
  districtName: string
  upazilaId: string
  upazilaName: string
  latitude?: number | null
  longitude?: number | null
}

export interface ConsultantConfirmation {
  id: string
  postId: string
  consultant: UserSummary
  diseaseId: string
  diseaseName: string
  remarks?: string | null
  confirmedAt: string
  isCurrent: boolean
}

export type ConsultantAssessmentAction = 'KEEP_SUSPECTED' | 'REQUEST_MORE_PHOTOS'

export interface ConsultantAssessment {
  id: string
  postId: string
  consultant: UserSummary
  action: ConsultantAssessmentAction
  remarks: string
  createdAt: string
}

export interface PostStatusHistoryEntry {
  id: string
  postId: string
  oldStatus: PostStatus | null
  newStatus: PostStatus
  changedByUserId: string | null
  changedByName?: string | null
  reason?: string | null
  createdAt: string
}

export interface PostComment {
  id: string
  postId: string
  author: UserSummary
  body: string
  createdAt: string
  updatedAt: string
}

export interface Post {
  id: string
  author: UserSummary
  cropId: string
  cropName: string
  location: PostLocation
  description?: string | null
  status: PostStatus
  images: PostImage[]
  activeConfirmation?: ConsultantConfirmation | null
  latestAssessment?: ConsultantAssessment | null
  helpfulCount: number
  seeTooCount: number
  commentCount: number
  viewerHasMarkedHelpful?: boolean
  viewerSeesToo?: boolean
  viewerHasSaved?: boolean
  createdAt: string
  updatedAt: string
}

export interface PostDetail extends Post {
  confirmationHistory: ConsultantConfirmation[]
  assessments: ConsultantAssessment[]
  statusHistory: PostStatusHistoryEntry[]
}

export interface PostFilters {
  search?: string
  status?: FeedStatusFilter
  cropId?: string
  districtId?: string
  upazilaId?: string
  authorId?: string
  page?: number
  limit?: number
}

export interface CreatePostPayload {
  cropId: string
  districtId: string
  upazilaId: string
  description?: string
  latitude?: number | null
  longitude?: number | null
  images: File[]
}

export interface UpdatePostPayload {
  cropId?: string
  districtId?: string
  upazilaId?: string
  description?: string
  latitude?: number | null
  longitude?: number | null
  keepImageIds?: string[]
  newImages?: File[]
}

export interface ReportContentPayload {
  reason: string
  details?: string
}

export interface LocalRegionSummary {
  regionName: string
  districtId?: string | null
  confirmedCount: number
  unconfirmedCount: number
  totalCount: number
  topCropName?: string | null
}
