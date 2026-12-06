import type { AuthUser, UserRole, VerificationApplicationStatus } from './auth'
import type { ConsultantApplication } from './consultant'
import type { PostComment, PostDetail, PostStatus } from './post'

export type ContentDeletionSource = 'AUTHOR' | 'MODERATION'

export type AdminAuditEntityType =
  | 'CONSULTANT_APPLICATION'
  | 'USER'
  | 'POST'
  | 'COMMENT'
  | 'CONTENT_FLAG'

export type AdminAuditAction =
  | 'CONSULTANT_APPLICATION_APPROVED'
  | 'CONSULTANT_APPLICATION_REJECTED'
  | 'USER_SUSPENDED'
  | 'USER_REACTIVATED'
  | 'MODERATION_FLAG_DISMISSED'
  | 'MODERATION_POST_HIDDEN'
  | 'MODERATION_POST_RESTORED'
  | 'MODERATION_COMMENT_HIDDEN'
  | 'MODERATION_COMMENT_RESTORED'

export interface AdminAuditLogEntry {
  id: string
  actorUserId: string
  actorName: string
  actorRole?: UserRole | string | null
  action: AdminAuditAction | string
  entityType: AdminAuditEntityType | string
  entityId: string
  targetLabel?: string | null
  beforeValue?: string | null
  afterValue?: string | null
  reason?: string | null
  outcome?: string | null
  details: string
  metadata?: Record<string, unknown> | null
  createdAt: string
}

export interface AdminOverviewStats {
  totalUsers: number
  farmersCount: number
  consultantsCount: number
  adminsCount: number
  suspendedUsersCount: number
  pendingVerifications: number
  totalPosts: number
  suspectedReports: number
  reviewRequiredReports: number
  confirmedReports: number
  unresolvedFlags: number
  reportsByCropThisWeek: {
    cropId: string
    cropName: string
    count: number
  }[]
  recentActivity: AdminAuditLogEntry[]
}

export interface AdminApplicationListFilters {
  status?: VerificationApplicationStatus | 'ALL'
  search?: string
}

export interface ReviewConsultantApplicationPayload {
  decision: 'APPROVED' | 'REJECTED'
  reviewRemarks?: string
}

export type AdminManagedUser = AuthUser & {
  postCount: number
  commentCount: number
  assessmentCount: number
}

export type AdminUserDetail = AdminManagedUser & {
  applicationHistory: ConsultantApplication[]
}

export interface AdminUserListFilters {
  search?: string
  role?: UserRole | 'ALL'
  isActive?: 'ALL' | 'ACTIVE' | 'SUSPENDED'
}

export interface UpdateUserStatusPayload {
  isActive: boolean
  reason?: string
}

export type ModerationFlagStatus = 'PENDING' | 'DISMISSED' | 'REMOVED'

export interface FlaggedContentItem {
  id: string
  targetType: 'POST' | 'COMMENT'
  targetId: string
  postId: string
  previewText: string
  cropName?: string | null
  locationLabel?: string | null
  authorName: string
  targetAuthorId: string
  targetDeletedAt: string | null
  targetDeletedBy: ContentDeletionSource | null
  reporterName: string
  reason: string
  details?: string | null
  status: ModerationFlagStatus
  reviewedByAdminName?: string | null
  reviewedAt?: string | null
  resolutionNote?: string | null
  flagCountForTarget: number
  createdAt: string
}

export interface AdminModerationFilters {
  status?: ModerationFlagStatus | 'ALL'
  targetType?: 'POST' | 'COMMENT' | 'ALL'
  search?: string
}

export interface AdminModerationActionRecord {
  id: string
  adminId: string
  adminName: string
  targetType: 'POST' | 'COMMENT'
  targetId: string
  postId: string
  flagId?: string | null
  action: 'DISMISS' | 'HIDE' | 'RESTORE'
  reason?: string | null
  createdAt: string
}

export interface ModerationTargetActionPayload {
  action: 'HIDE' | 'RESTORE'
  reason?: string
}

export interface AdminModerationTargetDetail {
  targetType: 'POST' | 'COMMENT'
  targetId: string
  postId: string
  post: PostDetail | null
  parentPostDeleted?: boolean
  comment:
    | (PostComment & {
        deletedAt: string | null
        deletedBy: ContentDeletionSource | null
      })
    | null
  isDeleted: boolean
  deletedAt: string | null
  deletedBy: ContentDeletionSource | null
  flags: FlaggedContentItem[]
  moderationHistory: AdminModerationActionRecord[]
}

export interface AdminReportListFilters {
  search?: string
  status?: PostStatus | 'ALL'
  cropId?: string
  divisionId?: string
  districtId?: string
  upazilaId?: string
  dateRange?: 'all' | '7d' | '30d' | '90d'
}

export interface AdminAuditLogFilters {
  search?: string
  actorRole?: UserRole | 'ALL'
  action?: AdminAuditAction | 'ALL'
  entityType?: AdminAuditEntityType | 'ALL'
  dateRange?: 'all' | '7d' | '30d' | '90d'
}
