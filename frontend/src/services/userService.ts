import { normalizeBangladeshPhoneNumber } from '../lib/phone'
import { validateAvatarImageFile } from '../lib/validators'
import { mockStore } from '../mocks/mockStore'
import type {
  AuthUser,
  ChangePasswordPayload,
  ConfirmEmailChangePayload,
  ConfirmPhoneChangePayload,
  ContactChangeResponse,
  PublicUserProfile,
  RequestEmailChangePayload,
  RequestEmailChangeResponse,
  RequestPhoneOtpResponse,
  UpdateProfilePayload,
  VerifyPhoneOtpResponse,
} from '../types/auth'
import {
  apiClient,
  ApiClientError,
  IS_MOCK_API_ENABLED,
  normalizeApiError,
  setStoredAccessToken,
} from './apiClient'

/**
 * Authenticated profile, password, and verified contact-change service.
 * Note: All phone/email change endpoints remain authenticated (excluded from PUBLIC_AUTH_PATHS)
 * so session expiration (HTTP 401) participates in global logout handling, while wrong OTPs/tokens
 * must return 400/422 validation errors from the backend.
 */
export const userService = {
  async getPublicProfile(userId: string): Promise<PublicUserProfile> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.getPublicProfile(userId)
    }

    try {
      const { data } = await apiClient.get<PublicUserProfile>(`/users/${userId}`)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async updateMe(payload: UpdateProfilePayload): Promise<AuthUser> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.updateMe(payload)
    }

    try {
      const { data } = await apiClient.patch<AuthUser>('/users/me', payload)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async uploadAvatar(file: File): Promise<AuthUser> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.uploadMyAvatar(file)
    }

    const validationError = await validateAvatarImageFile(file)
    if (validationError) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_AVATAR_IMAGE',
        message: validationError,
      })
    }

    try {
      const formData = new FormData()
      formData.append('avatar', file)
      const { data } = await apiClient.put<AuthUser>('/users/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async removeAvatar(): Promise<AuthUser> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.removeMyAvatar()
    }

    try {
      const { data } = await apiClient.delete<AuthUser>('/users/me/avatar')
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async changePassword(payload: ChangePasswordPayload): Promise<void> {
    if (IS_MOCK_API_ENABLED) {
      await mockStore.changePassword(payload)
      return
    }

    try {
      const { data } = await apiClient.patch<{ accessToken?: string } | undefined>(
        '/users/me/password',
        payload,
      )
      if (data && typeof data === 'object' && typeof data.accessToken === 'string') {
        setStoredAccessToken(data.accessToken)
      }
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async requestPhoneChangeVerification(
    newPhoneNumber: string,
  ): Promise<RequestPhoneOtpResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.requestPhoneVerification({
        phoneNumber: newPhoneNumber,
        purpose: 'PHONE_CHANGE',
      })
    }

    try {
      const { data } = await apiClient.post<RequestPhoneOtpResponse>(
        '/users/me/phone/verification-request',
        {
          newPhoneNumber:
            normalizeBangladeshPhoneNumber(newPhoneNumber) ?? newPhoneNumber.trim(),
        },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async verifyPhoneChangeOtp(payload: {
    newPhoneNumber: string
    code: string
  }): Promise<VerifyPhoneOtpResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.verifyPhoneOtp({
        phoneNumber: payload.newPhoneNumber,
        code: payload.code,
        purpose: 'PHONE_CHANGE',
      })
    }

    try {
      const { data } = await apiClient.post<VerifyPhoneOtpResponse>(
        '/users/me/phone/verification-verify',
        {
          newPhoneNumber:
            normalizeBangladeshPhoneNumber(payload.newPhoneNumber) ??
            payload.newPhoneNumber.trim(),
          code: payload.code.trim(),
        },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async confirmPhoneChange(
    payload: ConfirmPhoneChangePayload,
  ): Promise<ContactChangeResponse> {
    if (IS_MOCK_API_ENABLED) {
      const result = await mockStore.confirmPhoneChange(payload)
      if (result.accessToken) {
        setStoredAccessToken(result.accessToken)
      }
      return result
    }

    try {
      const { data } = await apiClient.patch<ContactChangeResponse>('/users/me/phone', {
        newPhoneNumber:
          normalizeBangladeshPhoneNumber(payload.newPhoneNumber) ??
          payload.newPhoneNumber.trim(),
        verificationToken: payload.verificationToken,
      })
      if (data.accessToken) {
        setStoredAccessToken(data.accessToken)
      }
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async requestEmailChange(
    payload: RequestEmailChangePayload,
  ): Promise<RequestEmailChangeResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.requestEmailChange(payload)
    }

    try {
      const { data } = await apiClient.post<RequestEmailChangeResponse>(
        '/users/me/email/change-request',
        { newEmail: payload.newEmail.trim() },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async confirmEmailChange(
    payload: ConfirmEmailChangePayload,
  ): Promise<ContactChangeResponse> {
    if (IS_MOCK_API_ENABLED) {
      const result = await mockStore.confirmEmailChange(payload)
      if (result.accessToken) {
        setStoredAccessToken(result.accessToken)
      }
      return result
    }

    try {
      const { data } = await apiClient.patch<ContactChangeResponse>('/users/me/email/confirm', {
        token: payload.token.trim(),
      })
      if (data.accessToken) {
        setStoredAccessToken(data.accessToken)
      }
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },
}
