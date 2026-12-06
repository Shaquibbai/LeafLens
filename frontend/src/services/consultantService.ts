import { mockStore } from '../mocks/mockStore'
import type {
  ActiveConsultantSummary,
  AssessPostPayload,
  ConfirmPostPayload,
  ConsultantHistoryItem,
  ConsultantQueueFilters,
  ConsultantQueueItem,
  ConsultantWorkspaceOverview,
} from '../types/consultant'
import type { PostDetail } from '../types/post'
import { apiClient, IS_MOCK_API_ENABLED, normalizeApiError } from './apiClient'

export const consultantService = {
  async confirmPost(postId: string, payload: ConfirmPostPayload): Promise<PostDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.confirmPost(postId, payload)
    }

    try {
      const { data } = await apiClient.post<PostDetail>(
        `/posts/${postId}/confirmations`,
        payload,
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async assessPost(postId: string, payload: AssessPostPayload): Promise<PostDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.assessPost(postId, payload)
    }

    try {
      const { data } = await apiClient.post<PostDetail>(
        `/posts/${postId}/assessments`,
        payload,
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getWorkspaceOverview(): Promise<ConsultantWorkspaceOverview> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getConsultantOverview()
    }

    try {
      const { data } = await apiClient.get<ConsultantWorkspaceOverview>(
        '/consultant/workspace/overview',
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getReviewQueue(
    filters: ConsultantQueueFilters = {},
  ): Promise<ConsultantQueueItem[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getConsultantReviewQueue(filters)
    }

    try {
      const { data } = await apiClient.get<ConsultantQueueItem[]>(
        '/consultant/workspace/queue',
        { params: filters },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getMyAssessmentHistory(): Promise<ConsultantHistoryItem[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getConsultantAssessmentHistory()
    }

    try {
      const { data } = await apiClient.get<ConsultantHistoryItem[]>(
        '/consultant/workspace/history',
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getActiveWeekly(): Promise<ActiveConsultantSummary[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getActiveConsultantsThisWeek()
    }

    try {
      const { data } = await apiClient.get<ActiveConsultantSummary[]>(
        '/consultants/active-weekly',
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },
}
