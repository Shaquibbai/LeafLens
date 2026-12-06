export type UserRole = 'FARMER' | 'CONSULTANT' | 'ADMIN'

export type VerificationApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface UserSummary {
  id: string
  name: string
  role: UserRole
  avatarUrl?: string | null
  divisionId?: string | null
  divisionName?: string | null
  districtId?: string | null
  districtName?: string | null
  upazilaId?: string | null
  upazilaName?: string | null
  specialization?: string | null
  designation?: string | null
  organization?: string | null
  yearsExperience?: number | null
  serviceDistrictId?: string | null
  serviceDistrictName?: string | null
  verifiedAt?: string | null
}

export interface BaseAuthUser extends UserSummary {
  isActive: boolean
  mainCropIds: string[]
  contactInfo?: string | null
  createdAt: string
}

export interface FarmerAuthUser extends BaseAuthUser {
  role: 'FARMER'
  phoneNumber?: string | null
  email?: string | null
}

export interface StaffOrConsultantAuthUser extends BaseAuthUser {
  role: 'CONSULTANT' | 'ADMIN'
  email: string
  phoneNumber?: string | null
}

export type AuthUser = FarmerAuthUser | StaffOrConsultantAuthUser

export interface PublicUserProfile extends UserSummary {
  mainCropIds: string[]
  createdAt: string
}

export interface AuthSession {
  user: AuthUser
  accessToken: string
}

export interface FarmerLoginPayload {
  phoneNumber: string
  password: string
  email?: never
}

export interface EmailLoginPayload {
  email: string
  password: string
  phoneNumber?: never
}

export type LoginPayload = FarmerLoginPayload | EmailLoginPayload

export type PhoneVerificationPurpose =
  | 'FARMER_REGISTRATION'
  | 'CONSULTANT_APPLICATION'
  | 'FARMER_PASSWORD_RESET'
  | 'PHONE_CHANGE'

export interface RequestPhoneOtpPayload {
  phoneNumber: string
  purpose: PhoneVerificationPurpose
}

export interface RequestPhoneOtpResponse {
  challengeId: string
  phoneNumber: string
  purpose: PhoneVerificationPurpose
  expiresAt: string
  resendAvailableAt: string
  simulated?: boolean
  /**
   * Present ONLY in local/mock development mode (never returned in production).
   */
  simulatedCode?: string
}

export interface VerifyPhoneOtpPayload {
  phoneNumber: string
  code: string
  purpose: PhoneVerificationPurpose
}

export interface VerifyPhoneOtpResponse {
  verified: true
  phoneNumber: string
  purpose: PhoneVerificationPurpose
  verificationToken: string
  expiresAt: string
}

export interface RegisterFarmerPayload {
  name: string
  phoneNumber: string
  email?: string
  password: string
  divisionId: string
  districtId: string
  upazilaId: string
  mainCropIds: string[]
  verificationToken: string
}

export interface ConsultantApplicationPayload {
  name: string
  email: string
  phoneNumber: string
  password: string
  districtId: string
  mainCropIds?: string[]
  designation: string
  organization: string
  specialization: string
  yearsExperience: number
  contactInfo: string
  document?: File | null
  verificationToken: string
}

export interface ConsultantApplicationReceipt {
  id: string
  applicantName: string
  applicantEmail: string
  phoneNumber?: string | null
  status: 'PENDING'
  submittedAt: string
  message: string
}

export interface ForgotPasswordPayload {
  email: string
}

export interface ForgotPasswordResponse {
  message: string
  simulated?: boolean
  /**
   * Present ONLY in local/mock development mode (never returned in production).
   */
  simulatedResetToken?: string
  simulatedTargetLoginPath?: '/login' | '/admin/login'
  expiresAt?: string
}

export interface ResetPasswordPayload {
  token: string
  newPassword: string
}

export interface ResetPasswordResponse {
  message: string
  targetLoginPath?: '/login' | '/admin/login'
}

export interface ResetFarmerPasswordPayload {
  phoneNumber: string
  verificationToken: string
  newPassword: string
}

/**
 * Editable personal profile fields.
 * Verified consultant credentials (designation, organization, specialization,
 * yearsExperience, serviceDistrictId) are intentionally excluded and require
 * a separate re-verification workflow.
 */
export interface UpdateProfilePayload {
  name?: string
  divisionId?: string
  districtId?: string
  upazilaId?: string | null
  mainCropIds?: string[]
  contactInfo?: string
  avatarUrl?: string | null
}

export interface ChangePasswordPayload {
  currentPassword: string
  newPassword: string
}

export interface ConfirmPhoneChangePayload {
  newPhoneNumber: string
  verificationToken: string
}

export interface RequestEmailChangePayload {
  newEmail: string
}

export interface RequestEmailChangeResponse {
  message: string
  newEmail: string
  simulated?: boolean
  /**
   * Present ONLY in local/mock development mode (never returned in production).
   */
  simulatedVerificationToken?: string
  expiresAt?: string
}

export interface ConfirmEmailChangePayload {
  token: string
}

export interface ContactChangeResponse {
  user: AuthUser
  accessToken?: string
  message: string
}
