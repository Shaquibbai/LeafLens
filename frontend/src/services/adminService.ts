import { mockStore } from '../mocks/mockStore'
import type {
  AdminApplicationListFilters,
  AdminAuditLogEntry,
  AdminAuditLogFilters,
  AdminManagedUser,
  AdminModerationFilters,
  AdminModerationTargetDetail,
  AdminOverviewStats,
  AdminReportListFilters,
  AdminUserDetail,
  AdminUserListFilters,
  FlaggedContentItem,
  ModerationTargetActionPayload,
  ReviewConsultantApplicationPayload,
  UpdateUserStatusPayload,
} from '../types/admin'
import type { ConsultantApplication } from '../types/consultant'
import type { Post, PostDetail } from '../types/post'
import { apiClient, IS_MOCK_API_ENABLED, normalizeApiError } from './apiClient'

/**
 * Strips empty strings and default UI sentinel values ('ALL', 'all') so live
 * HTTP requests never transmit synthetic filter placeholders as actual backend filters.
 */
function normalizeFilterParams<T extends object>(filters: T): Record<string, string> {
  const params: Record<string, string> = {}
  for (const [key, value] of Object.entries(filters as Record<string, unknown>)) {
    if (value === undefined || value === null) continue
    const str = String(value).trim()
    if (!str || str === 'ALL' || str === 'all') continue
    params[key] = str
  }
  return params
}

export const adminService = {
  async getOverview(): Promise<AdminOverviewStats> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getAdminOverview()
    }
    try {
      const { data } = await apiClient.get<AdminOverviewStats>('/admin/overview')
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getApplications(
    filters: AdminApplicationListFilters = {},
  ): Promise<ConsultantApplication[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getConsultantApplications(filters)
    }
    try {
      const { data } = await apiClient.get<ConsultantApplication[]>(
        '/admin/consultant-verification-requests',
        { params: normalizeFilterParams(filters) },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async reviewApplication(
    applicationId: string,
    payload: ReviewConsultantApplicationPayload,
  ): Promise<ConsultantApplication> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.reviewConsultantApplication(applicationId, payload)
    }
    try {
      const { data } = await apiClient.patch<ConsultantApplication>(
        `/admin/consultant-verification-requests/${applicationId}`,
        payload,
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getUsers(filters: AdminUserListFilters = {}): Promise<AdminManagedUser[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getAdminUsers(filters)
    }
    try {
      const { data } = await apiClient.get<AdminManagedUser[]>('/admin/users', {
        params: normalizeFilterParams(filters),
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getUserDetail(userId: string): Promise<AdminUserDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getAdminUserDetail(userId)
    }
    try {
      const { data } = await apiClient.get<AdminUserDetail>(`/admin/users/${userId}`)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async updateUserStatus(
    userId: string,
    payload: UpdateUserStatusPayload,
  ): Promise<AdminManagedUser> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.updateAdminUserStatus(userId, payload)
    }
    try {
      const { data } = await apiClient.patch<AdminManagedUser>(
        `/admin/users/${userId}/status`,
        payload,
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getModerationQueue(
    filters: AdminModerationFilters = {},
  ): Promise<FlaggedContentItem[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getModerationQueue(filters)
    }
    try {
      const { data } = await apiClient.get<FlaggedContentItem[]>('/admin/moderation', {
        params: normalizeFilterParams(filters),
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getModerationTarget(
    targetType: 'POST' | 'COMMENT',
    targetId: string,
  ): Promise<AdminModerationTargetDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getModerationTargetDetail(targetType, targetId)
    }
    try {
      const { data } = await apiClient.get<AdminModerationTargetDetail>(
        `/admin/moderation/targets/${targetType}/${targetId}`,
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async dismissFlag(flagId: string, reason?: string): Promise<FlaggedContentItem> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.dismissModerationFlag(flagId, reason)
    }
    try {
      const { data } = await apiClient.patch<FlaggedContentItem>(
        `/admin/moderation/flags/${flagId}`,
        { reason },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async moderateTarget(
    targetType: 'POST' | 'COMMENT',
    targetId: string,
    payload: ModerationTargetActionPayload,
  ): Promise<AdminModerationTargetDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.moderateContentTarget(targetType, targetId, payload)
    }
    try {
      const endpoint =
        targetType === 'POST'
          ? `/admin/posts/${targetId}/moderation`
          : `/admin/comments/${targetId}/moderation`
      const { data } = await apiClient.patch<AdminModerationTargetDetail>(
        endpoint,
        payload,
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getReports(filters: AdminReportListFilters = {}): Promise<Post[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getAdminReports(filters)
    }
    try {
      const { data } = await apiClient.get<Post[]>('/admin/reports', {
        params: normalizeFilterParams(filters),
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getReportDetail(postId: string): Promise<PostDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getAdminReportById(postId)
    }
    try {
      const { data } = await apiClient.get<PostDetail>(`/admin/reports/${postId}`)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getAuditLogs(filters: AdminAuditLogFilters = {}): Promise<AdminAuditLogEntry[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getAdminAuditLogs(filters)
    }
    try {
      const { data } = await apiClient.get<AdminAuditLogEntry[]>('/admin/audit-logs', {
        params: normalizeFilterParams(filters),
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },
}
