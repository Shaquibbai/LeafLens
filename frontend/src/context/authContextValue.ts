import { createContext } from 'react'
import type {
  AuthUser,
  ConsultantApplicationPayload,
  ConsultantApplicationReceipt,
  LoginPayload,
  RegisterFarmerPayload,
  UserRole,
} from '../types/auth'

export interface LoginOptions {
  /**
   * Optional expected account role selected in the login UI.
   * Verified before committing authenticated React state so GuestOnlyRoute
   * never redirects a role-mismatched login attempt.
   */
  expectedRole?: UserRole
}

export interface AuthContextValue {
  user: AuthUser | null
  isLoading: boolean
  /** Alias for `isLoading` during initial session restoration. */
  isInitializing?: boolean
  /** Safe user-facing message if session verification failed due to a transient error. */
  sessionError?: string | null
  isAuthenticated: boolean
  isFarmer: boolean
  /**
   * True when user.role === 'CONSULTANT'.
   * Per product rules, CONSULTANT accounts are only activated after admin verification.
   */
  isConsultant: boolean
  isAdmin: boolean
  login: (payload: LoginPayload, options?: LoginOptions) => Promise<AuthUser>
  registerFarmer: (payload: RegisterFarmerPayload) => Promise<AuthUser>
  submitConsultantApplication: (
    payload: ConsultantApplicationPayload,
  ) => Promise<ConsultantApplicationReceipt>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
  setUser: (user: AuthUser | null) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
