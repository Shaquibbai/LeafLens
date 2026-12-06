import type { UserSummary, VerificationApplicationStatus } from './auth'
import type { ConsultantAssessmentAction, Post, PostStatus } from './post'

export interface ConsultantApplication {
  id: string
  applicantName: string
  applicantEmail: string
  phoneNumber?: string | null
  districtId: string
  districtName: string
  mainCropIds: string[]
  designation: string
  organization: string
  specialization: string
  yearsExperience: number
  contactInfo: string
  documentName?: string | null
  documentMimeType?: string | null
  documentFileSize?: number | null
  isSeededMockDocument?: boolean
  documentPreviewUrl?: string | null
  status: VerificationApplicationStatus
  submittedAt: string
  reviewedAt?: string | null
  reviewedByAdminName?: string | null
  reviewRemarks?: string | null
}

export interface ConfirmPostPayload {
  diseaseId: string
  remarks?: string
}

export interface AssessPostPayload {
  action: ConsultantAssessmentAction
  remarks: string
}

export interface ActiveConsultantSummary {
  consultant: UserSummary
  districtName: string
  specialization: string
  assessmentsThisWeek: number
}

export type ConsultantQueueStatusFilter =
  | 'ALL_OPEN'
  | 'NEEDS_INITIAL_REVIEW'
  | 'SUSPECTED'
  | 'REVIEW_REQUIRED'

export type ConsultantQueueDateRange = 'all' | '7d' | '30d' | '90d'

export interface ConsultantQueueFilters {
  search?: string
  status?: ConsultantQueueStatusFilter
  cropId?: string
  divisionId?: string
  districtId?: string
  upazilaId?: string
  dateRange?: ConsultantQueueDateRange
  prioritizeMatches?: boolean
}

export interface ConsultantQueueItem extends Post {
  matchesServiceDistrict: boolean
  matchesCrop: boolean
  priorityScore: number
  hasAnyAssessment: boolean
  isOwnPost: boolean
}

export interface ConsultantHistoryItem {
  id: string
  kind: 'CONFIRMATION' | 'ASSESSMENT'
  postId: string
  postHeading: string
  cropId: string
  cropName: string
  locationLabel: string
  currentPostStatus: PostStatus
  postDeleted: boolean
  diseaseName?: string | null
  assessmentAction?: ConsultantAssessmentAction
  isCurrentConfirmation?: boolean
  remarks?: string | null
  createdAt: string
}

export interface ConsultantWorkspaceOverview {
  awaitingInitialReview: number
  suspectedWithNote: number
  needsMorePhotos: number
  confirmedTotal: number
  myAssessmentsCount: number
  myActiveConfirmationsCount: number
  matchingPriorityCount: number
  recentActivity: ConsultantHistoryItem[]
}
