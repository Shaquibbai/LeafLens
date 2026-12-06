import { mockStore } from '../mocks/mockStore'
import type { PaginatedResponse } from '../types/common'
import type {
  CreatePostPayload,
  LocalRegionSummary,
  Post,
  PostDetail,
  PostFilters,
  ReportContentPayload,
  UpdatePostPayload,
} from '../types/post'
import { apiClient, IS_MOCK_API_ENABLED, normalizeApiError } from './apiClient'

export const postService = {
  async getPosts(filters: PostFilters = {}): Promise<PaginatedResponse<Post>> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getPosts(filters)
    }

    try {
      const { data } = await apiClient.get<PaginatedResponse<Post>>('/posts', {
        params: filters,
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getPostById(postId: string): Promise<PostDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getPostById(postId)
    }

    try {
      const { data } = await apiClient.get<PostDetail>(`/posts/${postId}`)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async createPost(payload: CreatePostPayload): Promise<PostDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.createPost(payload)
    }

    try {
      const formData = new FormData()
      formData.append('cropId', payload.cropId)
      formData.append('districtId', payload.districtId)
      formData.append('upazilaId', payload.upazilaId)
      if (payload.description?.trim()) {
        formData.append('description', payload.description.trim())
      }
      if (payload.latitude != null) {
        formData.append('latitude', String(payload.latitude))
      }
      if (payload.longitude != null) {
        formData.append('longitude', String(payload.longitude))
      }
      payload.images.forEach((file) => formData.append('images', file))

      const { data } = await apiClient.post<PostDetail>('/posts', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async updatePost(postId: string, payload: UpdatePostPayload): Promise<PostDetail> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.updatePost(postId, payload)
    }

    try {
      const formData = new FormData()
      if (payload.cropId) formData.append('cropId', payload.cropId)
      if (payload.districtId) formData.append('districtId', payload.districtId)
      if (payload.upazilaId) formData.append('upazilaId', payload.upazilaId)
      if (payload.description !== undefined) {
        formData.append('description', payload.description)
      }
      if (payload.latitude !== undefined) {
        formData.append('latitude', payload.latitude === null ? '' : String(payload.latitude))
      }
      if (payload.longitude !== undefined) {
        formData.append('longitude', payload.longitude === null ? '' : String(payload.longitude))
      }
      if (payload.keepImageIds) {
        payload.keepImageIds.forEach((id) => formData.append('keepImageIds', id))
      }
      if (payload.newImages) {
        payload.newImages.forEach((file) => formData.append('images', file))
      }

      const { data } = await apiClient.patch<PostDetail>(`/posts/${postId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async deletePost(postId: string): Promise<void> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.deletePost(postId)
    }

    try {
      await apiClient.delete(`/posts/${postId}`)
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async toggleHelpful(postId: string, currentlyMarked: boolean): Promise<Post> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.toggleHelpful(postId)
    }

    try {
      const { data } = currentlyMarked
        ? await apiClient.delete<Post>(`/posts/${postId}/helpful`)
        : await apiClient.post<Post>(`/posts/${postId}/helpful`)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async toggleSeeToo(postId: string, currentlyMarked: boolean): Promise<Post> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.toggleSeeToo(postId)
    }

    try {
      const { data } = currentlyMarked
        ? await apiClient.delete<Post>(`/posts/${postId}/see-too`)
        : await apiClient.post<Post>(`/posts/${postId}/see-too`)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async toggleSavePost(postId: string, currentlySaved: boolean): Promise<{ saved: boolean }> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.toggleSavePost(postId)
    }

    try {
      if (currentlySaved) {
        await apiClient.delete(`/posts/${postId}/save`)
        return { saved: false }
      }
      await apiClient.post(`/posts/${postId}/save`)
      return { saved: true }
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getSavedPosts(): Promise<Post[]> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getSavedPosts()
    }

    try {
      const { data } = await apiClient.get<Post[]>('/saved-posts')
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async reportPost(postId: string, payload: ReportContentPayload): Promise<void> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.reportPost(postId, payload)
    }

    try {
      await apiClient.post(`/posts/${postId}/report`, payload)
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getLocalSummary(districtId?: string | null): Promise<LocalRegionSummary> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getLocalSummary(districtId)
    }

    try {
      const { data } = await apiClient.get<LocalRegionSummary>('/map/statistics', {
        params: districtId ? { districtId } : undefined,
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },
}
