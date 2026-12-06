import { mockStore } from '../mocks/mockStore'
import type { PostComment, ReportContentPayload } from '../types/post'
import { apiClient, IS_MOCK_API_ENABLED, normalizeApiError } from './apiClient'

export const commentService = {
  async getComments(postId: string): Promise<PostComment[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getComments(postId)
    }

    try {
      const { data } = await apiClient.get<{ items: PostComment[] } | PostComment[]>(
        `/posts/${postId}/comments`,
      )
      return Array.isArray(data) ? data : data.items
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async addComment(postId: string, body: string): Promise<PostComment> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.addComment(postId, body)
    }

    try {
      const { data } = await apiClient.post<PostComment>(`/posts/${postId}/comments`, {
        body,
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async updateComment(commentId: string, body: string): Promise<PostComment> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.updateComment(commentId, body)
    }

    try {
      const { data } = await apiClient.patch<PostComment>(`/comments/${commentId}`, {
        body,
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async deleteComment(commentId: string): Promise<void> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.deleteComment(commentId)
    }

    try {
      await apiClient.delete(`/comments/${commentId}`)
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async reportComment(
    postId: string,
    commentId: string,
    payload: ReportContentPayload,
  ): Promise<void> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.reportComment(postId, commentId, payload)
    }

    try {
      await apiClient.post(`/comments/${commentId}/report`, payload)
    } catch (error) {
      throw normalizeApiError(error)
    }
  },
}
