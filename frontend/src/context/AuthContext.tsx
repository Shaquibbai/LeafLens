import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { mockStore } from '../mocks/mockStore'
import { isEligibleAuthenticatedUser } from '../routes/routeAuthorization'
import {
  ApiClientError,
  IS_MOCK_API_ENABLED,
  setStoredAccessToken,
} from '../services/apiClient'
import { subscribeToAuthFailure } from '../services/authEvents'
import { authService } from '../services/authService'
import type {
  AuthUser,
  ConsultantApplicationPayload,
  ConsultantApplicationReceipt,
  LoginPayload,
  RegisterFarmerPayload,
  UserRole,
} from '../types/auth'
import {
  AuthContext,
  type AuthContextValue,
  type LoginOptions,
} from './authContextValue'

function getRoleMismatchError(
  expectedRole: UserRole,
  actualRole: UserRole,
): ApiClientError {
  if (expectedRole === 'FARMER') {
    return new ApiClientError({
      status: 403,
      code: 'ROLE_MISMATCH',
      message: 'Only farmer accounts can sign in using a phone number here.',
    })
  }
  if (expectedRole === 'CONSULTANT') {
    return new ApiClientError({
      status: 403,
      code: 'ROLE_MISMATCH',
      message:
        actualRole === 'ADMIN'
          ? 'This email belongs to an administrator account. Select Admin or use the Administrator login page.'
          : 'Only approved consultant accounts can sign in under Consultant.',
    })
  }
  return new ApiClientError({
    status: 403,
    code: 'ROLE_MISMATCH',
    message: 'Access denied: only administrator accounts can sign in under Admin.',
  })
}

function isTransientSessionError(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    (error.status === 0 || error.status >= 500)
  )
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const hasActiveUserRef = useRef(false)

  const setAuthUser = useCallback((nextUser: AuthUser | null) => {
    hasActiveUserRef.current = Boolean(nextUser)
    setUser((prev) => {
      if (prev === null && nextUser === null) {
        return prev
      }
      return nextUser
    })
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const currentUser = await authService.restoreSession()
      setSessionError(null)
      setAuthUser(currentUser)
    } catch (error) {
      if (isTransientSessionError(error)) {
        setSessionError(
          error instanceof ApiClientError && error.message
            ? error.message
            : 'Unable to verify your session right now. Please try again.',
        )
      } else {
        setStoredAccessToken(null)
        setSessionError(null)
        setAuthUser(null)
      }
    } finally {
      setIsLoading(false)
    }
  }, [setAuthUser])

  useEffect(() => {
    const unsubscribe = subscribeToAuthFailure(() => {
      setStoredAccessToken(null)
      if (!hasActiveUserRef.current) {
        return
      }
      hasActiveUserRef.current = false
      setSessionError(null)
      setUser((prev) => (prev === null ? prev : null))
      setIsLoading(false)
      if (IS_MOCK_API_ENABLED) {
        void mockStore.logout().catch(() => undefined)
      }
    })

    return unsubscribe
  }, [])

  useEffect(() => {
    let cancelled = false

    authService
      .restoreSession()
      .then((currentUser) => {
        if (!cancelled) {
          setSessionError(null)
          setAuthUser(currentUser)
        }
      })
      .catch((error) => {
        if (isTransientSessionError(error)) {
          if (!cancelled) {
            setSessionError(
              error instanceof ApiClientError && error.message
                ? error.message
                : 'Unable to verify your session right now. Please try again.',
            )
          }
          return
        }

        setStoredAccessToken(null)
        if (!cancelled) {
          setSessionError(null)
          setAuthUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [setAuthUser])

  const login = useCallback(
    async (payload: LoginPayload, options?: LoginOptions): Promise<AuthUser> => {
      const session = await authService.login(payload)
      if (
        options?.expectedRole &&
        session.user.role !== options.expectedRole
      ) {
        await authService.logout().catch(() => undefined)
        throw getRoleMismatchError(options.expectedRole, session.user.role)
      }
      if (!isEligibleAuthenticatedUser(session.user)) {
        await authService.logout().catch(() => undefined)
        throw new ApiClientError({
          status: 403,
          code: 'SESSION_INVALID',
          message: 'This account is not eligible to sign in.',
        })
      }
      setSessionError(null)
      setAuthUser(session.user)
      setIsLoading(false)
      return session.user
    },
    [setAuthUser],
  )

  const registerFarmer = useCallback(
    async (payload: RegisterFarmerPayload): Promise<AuthUser> => {
      const session = await authService.registerFarmer(payload)
      setSessionError(null)
      setAuthUser(session.user)
      setIsLoading(false)
      return session.user
    },
    [setAuthUser],
  )

  const submitConsultantApplication = useCallback(
    async (
      payload: ConsultantApplicationPayload,
    ): Promise<ConsultantApplicationReceipt> => {
      return authService.submitConsultantApplication(payload)
    },
    [],
  )

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout()
    } finally {
      setSessionError(null)
      setAuthUser(null)
    }
  }, [setAuthUser])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isInitializing: isLoading,
      sessionError,
      isAuthenticated: Boolean(user),
      isFarmer: user?.role === 'FARMER',
      isConsultant: user?.role === 'CONSULTANT',
      isAdmin: user?.role === 'ADMIN',
      login,
      registerFarmer,
      submitConsultantApplication,
      logout,
      refreshUser,
      setUser: setAuthUser,
    }),
    [
      user,
      isLoading,
      sessionError,
      login,
      registerFarmer,
      submitConsultantApplication,
      logout,
      refreshUser,
      setAuthUser,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
