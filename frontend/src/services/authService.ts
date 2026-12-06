import { normalizeBangladeshPhoneNumber } from '../lib/phone'
import { mockStore } from '../mocks/mockStore'
import { isEligibleAuthenticatedUser } from '../routes/routeAuthorization'
import type {
  AuthSession,
  AuthUser,
  ConsultantApplicationPayload,
  ConsultantApplicationReceipt,
  ForgotPasswordPayload,
  ForgotPasswordResponse,
  LoginPayload,
  RegisterFarmerPayload,
  RequestPhoneOtpPayload,
  RequestPhoneOtpResponse,
  ResetFarmerPasswordPayload,
  ResetPasswordPayload,
  ResetPasswordResponse,
  VerifyPhoneOtpPayload,
  VerifyPhoneOtpResponse,
} from '../types/auth'
import {
  apiClient,
  ApiClientError,
  IS_MOCK_API_ENABLED,
  normalizeApiError,
  setStoredAccessToken,
} from './apiClient'

export const authService = {
  async login(payload: LoginPayload): Promise<AuthSession> {
    if (IS_MOCK_API_ENABLED) {
      const session = await mockStore.login(payload)
      setStoredAccessToken(session.accessToken)
      return session
    }

    try {
      const requestBody =
        'phoneNumber' in payload && payload.phoneNumber !== undefined
          ? {
              phoneNumber:
                normalizeBangladeshPhoneNumber(payload.phoneNumber) ??
                payload.phoneNumber.trim(),
              password: payload.password,
            }
          : {
              email: payload.email.trim(),
              password: payload.password,
            }
      const { data } = await apiClient.post<AuthSession>('/auth/login', requestBody, {
        skipAuthFailureHandler: true,
      })
      setStoredAccessToken(data.accessToken ?? null)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async requestPhoneVerification(
    payload: RequestPhoneOtpPayload,
  ): Promise<RequestPhoneOtpResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.requestPhoneVerification(payload)
    }

    try {
      const { data } = await apiClient.post<RequestPhoneOtpResponse>(
        '/auth/phone-verification/request',
        {
          phoneNumber:
            normalizeBangladeshPhoneNumber(payload.phoneNumber) ?? payload.phoneNumber.trim(),
          purpose: payload.purpose,
        },
        { skipAuthFailureHandler: true },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async verifyPhoneOtp(payload: VerifyPhoneOtpPayload): Promise<VerifyPhoneOtpResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.verifyPhoneOtp(payload)
    }

    try {
      const { data } = await apiClient.post<VerifyPhoneOtpResponse>(
        '/auth/phone-verification/verify',
        {
          phoneNumber:
            normalizeBangladeshPhoneNumber(payload.phoneNumber) ?? payload.phoneNumber.trim(),
          code: payload.code.trim(),
          purpose: payload.purpose,
        },
        { skipAuthFailureHandler: true },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async registerFarmer(payload: RegisterFarmerPayload): Promise<AuthSession> {
    if (IS_MOCK_API_ENABLED) {
      const session = await mockStore.registerFarmer(payload)
      setStoredAccessToken(session.accessToken)
      return session
    }

    try {
      const { data } = await apiClient.post<AuthSession>(
        '/auth/register',
        {
          ...payload,
          phoneNumber:
            normalizeBangladeshPhoneNumber(payload.phoneNumber) ?? payload.phoneNumber.trim(),
          email: payload.email?.trim() || undefined,
          role: 'FARMER',
        },
        { skipAuthFailureHandler: true },
      )
      setStoredAccessToken(data.accessToken ?? null)
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  /**
   * Public consultant verification application endpoint.
   * Does not create an active user session or grant platform access until admin approval.
   */
  async submitConsultantApplication(
    payload: ConsultantApplicationPayload,
  ): Promise<ConsultantApplicationReceipt> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.submitConsultantApplication(payload)
    }

    try {
      const formData = new FormData()
      formData.append('name', payload.name)
      formData.append('email', payload.email)
      formData.append(
        'phoneNumber',
        normalizeBangladeshPhoneNumber(payload.phoneNumber) ?? payload.phoneNumber.trim(),
      )
      formData.append('password', payload.password)
      formData.append('districtId', payload.districtId)
      if (payload.mainCropIds?.length) {
        payload.mainCropIds.forEach((id) => formData.append('mainCropIds', id))
      }
      formData.append('designation', payload.designation)
      formData.append('organization', payload.organization)
      formData.append('specialization', payload.specialization)
      formData.append('yearsExperience', String(payload.yearsExperience))
      formData.append('contactInfo', payload.contactInfo)
      formData.append('verificationToken', payload.verificationToken)
      if (payload.document) {
        formData.append('document', payload.document)
      }

      const { data } = await apiClient.post<ConsultantApplicationReceipt>(
        '/consultant-applications',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          skipAuthFailureHandler: true,
        },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getMe(): Promise<AuthUser> {
    if (IS_MOCK_API_ENABLED) {
      try {
        return await mockStore.getCurrentUser()
      } catch (error) {
        setStoredAccessToken(null)
        throw error
      }
    }

    try {
      const { data } = await apiClient.get<{ user: AuthUser } | AuthUser>('/auth/me')
      const resolved = data && typeof data === 'object' && 'user' in data ? data.user : data
      if (!isEligibleAuthenticatedUser(resolved)) {
        setStoredAccessToken(null)
        throw new ApiClientError({
          status: 403,
          code: 'SESSION_INVALID',
          message: 'Your account is not active or verified for access.',
        })
      }
      return resolved
    } catch (error) {
      const normalized = normalizeApiError(error)
      if (normalized.status === 401 || normalized.status === 403) {
        setStoredAccessToken(null)
      }
      throw normalized
    }
  },

  /**
   * Restores an active session during application startup.
   * - In mock mode, reads the isolated mock session record and validates it against mockStore.
   * - In production mode, queries GET /auth/me (relying on server-managed HttpOnly cookies
   *   via withCredentials=true, never localStorage). Note: backend /auth/* routes are not yet
   *   implemented in backend/src/app.ts, so missing/401 responses resolve cleanly to null.
   */
  async restoreSession(): Promise<AuthUser | null> {
    if (IS_MOCK_API_ENABLED) {
      try {
        const session = await mockStore.restoreSession()
        if (!session) {
          setStoredAccessToken(null)
          return null
        }
        setStoredAccessToken(session.accessToken)
        return session.user
      } catch {
        await mockStore.logout().catch(() => undefined)
        setStoredAccessToken(null)
        return null
      }
    }

    try {
      const { data } = await apiClient.get<{ user: AuthUser } | AuthUser>('/auth/me', {
        skipAuthFailureHandler: true,
      })
      const resolved = data && typeof data === 'object' && 'user' in data ? data.user : data
      if (!isEligibleAuthenticatedUser(resolved)) {
        setStoredAccessToken(null)
        return null
      }
      return resolved
    } catch (error) {
      const normalized = normalizeApiError(error)
      if (normalized.status === 401 || normalized.status === 403 || normalized.status === 404) {
        setStoredAccessToken(null)
        return null
      }

      throw new ApiClientError({
        status: normalized.status,
        code: normalized.code,
        message:
          normalized.status === 0
            ? normalized.message
            : 'Unable to verify your session right now. Please try again.',
      })
    }
  },

  async logout(): Promise<void> {
    if (IS_MOCK_API_ENABLED) {
      await mockStore.logout()
      setStoredAccessToken(null)
      return
    }

    try {
      await apiClient.post('/auth/logout', undefined, { skipAuthFailureHandler: true })
    } catch {
      // Clear local token even if server session already expired
    } finally {
      setStoredAccessToken(null)
    }
  },

  async forgotPassword(payload: ForgotPasswordPayload): Promise<ForgotPasswordResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.requestPasswordReset(payload.email)
    }

    try {
      const { data } = await apiClient.post<ForgotPasswordResponse>(
        '/auth/forgot-password',
        { email: payload.email.trim() },
        { skipAuthFailureHandler: true },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async validateEmailResetToken(
    token: string,
  ): Promise<{ valid: true; targetLoginPath: '/login' | '/admin/login' } | null> {
    if (!IS_MOCK_API_ENABLED) {
      return null
    }
    return mockStore.validateEmailResetToken(token)
  },

  async resetPassword(payload: ResetPasswordPayload): Promise<ResetPasswordResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.resetPassword(payload.token, payload.newPassword)
    }

    try {
      const { data } = await apiClient.post<ResetPasswordResponse>(
        '/auth/reset-password',
        { token: payload.token.trim(), newPassword: payload.newPassword },
        { skipAuthFailureHandler: true },
      )
      return (
        data ?? {
          message:
            'Your password has been updated. You can now log in with your new password.',
        }
      )
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async resetFarmerPassword(
    payload: ResetFarmerPasswordPayload,
  ): Promise<ResetPasswordResponse> {
    if (IS_MOCK_API_ENABLED) {
      return mockStore.resetFarmerPassword(payload)
    }

    try {
      const { data } = await apiClient.post<ResetPasswordResponse>(
        '/auth/password-recovery/farmer/reset',
        {
          phoneNumber:
            normalizeBangladeshPhoneNumber(payload.phoneNumber) ??
            payload.phoneNumber.trim(),
          verificationToken: payload.verificationToken,
          newPassword: payload.newPassword,
        },
        { skipAuthFailureHandler: true },
      )
      return (
        data ?? {
          message:
            'Your password has been updated. You can now log in with your new password.',
          targetLoginPath: '/login',
        }
      )
    } catch (error) {
      throw normalizeApiError(error)
    }
  },
}
