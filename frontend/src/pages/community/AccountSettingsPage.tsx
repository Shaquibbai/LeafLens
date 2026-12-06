import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LocationSelector } from '../../components/common/LocationSelector'
import { UserAvatar } from '../../components/common/UserAvatar'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { CROPS } from '../../constants/crops'
import {
  getDistrictById,
  getDivisionById,
  getUpazilaById,
} from '../../constants/locations'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { normalizeBangladeshPhoneNumber } from '../../lib/phone'
import { cn } from '../../lib/utils'
import {
  isValidEmail,
  validateAuthenticatedPasswordChange,
  validateAvatarImageFile,
} from '../../lib/validators'
import { ApiClientError, IS_MOCK_API_ENABLED } from '../../services/apiClient'
import { userService } from '../../services/userService'
import type { AuthUser } from '../../types/auth'

interface ProfileDraft {
  name?: string
  divisionId?: string
  districtId?: string
  upazilaId?: string
  contactInfo?: string
  mainCropIds?: string[]
}

const TOKEN_INVALIDATION_CODES = new Set([
  'INVALID_VERIFICATION_TOKEN',
  'VERIFICATION_TOKEN_EXPIRED',
  'VERIFICATION_TOKEN_USED',
  'VERIFICATION_TOKEN_INVALIDATED',
  'VERIFICATION_TOKEN_MISMATCH',
])

export function AccountSettingsPage() {
  useDocumentTitle('Account settings')
  const { user, isConsultant, setUser } = useAuth()

  if (!user) return null

  return (
    <AccountSettingsContent
      key={user.id}
      user={user}
      isConsultant={isConsultant}
      setUser={setUser}
    />
  )
}

function AccountSettingsContent({
  user,
  isConsultant,
  setUser,
}: {
  user: AuthUser
  isConsultant: boolean
  setUser: (user: AuthUser) => void
}) {
  const [draft, setDraft] = useState<ProfileDraft>({})

  const derivedInitialDivisionId =
    user.divisionId ??
    (user.districtId ? getDistrictById(user.districtId)?.divisionId : '') ??
    ''

  const name = draft.name ?? user.name
  const divisionId = draft.divisionId ?? derivedInitialDivisionId
  const districtId = draft.districtId ?? user.districtId ?? ''
  const upazilaId =
    draft.upazilaId !== undefined
      ? draft.upazilaId
      : districtId === (user.districtId ?? '')
        ? (user.upazilaId ?? '')
        : ''
  const contactInfo = draft.contactInfo ?? user.contactInfo ?? ''
  const mainCropIds = draft.mainCropIds ?? user.mainCropIds

  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileSaved, setProfileSaved] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const profileSubmitLockRef = useRef(false)

  // Avatar upload / preview / removal state
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null)
  const avatarActionLockRef = useRef(false)
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null)
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<{
    url: string
    isObjectUrl: boolean
  } | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null)
  const [savingAvatar, setSavingAvatar] = useState(false)
  const [removingAvatar, setRemovingAvatar] = useState(false)

  useEffect(() => {
    return () => {
      if (
        pendingAvatarPreview?.isObjectUrl &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(pendingAvatarPreview.url)
      }
    }
  }, [pendingAvatarPreview])

  // Phone-change workflow state
  const [showPhoneChange, setShowPhoneChange] = useState(false)
  const [newPhoneNumber, setNewPhoneNumber] = useState('')
  const [phoneOtpCode, setPhoneOtpCode] = useState('')
  const [phoneOtpTarget, setPhoneOtpTarget] = useState<string | null>(null)
  const [phoneOtpExpiresAtMs, setPhoneOtpExpiresAtMs] = useState<number | null>(null)
  const [phoneResendAtMs, setPhoneResendAtMs] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [verifiedNewPhone, setVerifiedNewPhone] = useState<string | null>(null)
  const [phoneVerificationToken, setPhoneVerificationToken] = useState<string | null>(null)
  const [phoneSimCode, setPhoneSimCode] = useState<string | null>(null)
  const [phoneChangeError, setPhoneChangeError] = useState<string | null>(null)
  const [phoneChangeNotice, setPhoneChangeNotice] = useState<string | null>(null)
  const [phoneChangeSuccess, setPhoneChangeSuccess] = useState<string | null>(null)
  const [requestingPhoneOtp, setRequestingPhoneOtp] = useState(false)
  const [verifyingPhoneOtp, setVerifyingPhoneOtp] = useState(false)
  const [confirmingPhoneChange, setConfirmingPhoneChange] = useState(false)
  const phoneRequestLockRef = useRef(false)
  const phoneVerifyLockRef = useRef(false)
  const phoneConfirmLockRef = useRef(false)

  // Email-change workflow state
  const [showEmailChange, setShowEmailChange] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [emailChangeToken, setEmailChangeToken] = useState('')
  const [emailSimToken, setEmailSimToken] = useState<string | null>(null)
  const [emailRequestNotice, setEmailRequestNotice] = useState<string | null>(null)
  const [emailChangeError, setEmailChangeError] = useState<string | null>(null)
  const [emailChangeSuccess, setEmailChangeSuccess] = useState<string | null>(null)
  const [requestingEmailChange, setRequestingEmailChange] = useState(false)
  const [confirmingEmailChange, setConfirmingEmailChange] = useState(false)
  const emailRequestLockRef = useRef(false)
  const emailConfirmLockRef = useRef(false)

  // Password-change state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const passwordSubmitLockRef = useRef(false)

  useEffect(() => {
    if (!phoneResendAtMs && !phoneOtpExpiresAtMs) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [phoneResendAtMs, phoneOtpExpiresAtMs])

  const normalizedNewPhone = normalizeBangladeshPhoneNumber(newPhoneNumber)
  const isNewPhoneVerified = Boolean(
    phoneVerificationToken &&
      verifiedNewPhone &&
      normalizedNewPhone &&
      verifiedNewPhone === normalizedNewPhone,
  )
  const phoneCooldownSeconds = phoneResendAtMs
    ? Math.max(0, Math.ceil((phoneResendAtMs - nowMs) / 1000))
    : 0
  const isPhoneOtpExpired =
    phoneOtpExpiresAtMs !== null && nowMs > phoneOtpExpiresAtMs

  function updateDraft(patch: ProfileDraft) {
    setDraft((prev) => ({ ...prev, ...patch }))
  }

  function handleDivisionChange(nextDivisionId: string) {
    updateDraft({ divisionId: nextDivisionId })
  }

  function handleDistrictChange(nextDistrictId: string) {
    const matchedDistrict = nextDistrictId
      ? getDistrictById(nextDistrictId)
      : undefined
    updateDraft({
      districtId: nextDistrictId,
      upazilaId: '',
      ...(matchedDistrict && !divisionId
        ? { divisionId: matchedDistrict.divisionId }
        : {}),
    })
  }

  function handleUpazilaChange(nextUpazilaId: string) {
    updateDraft({ upazilaId: nextUpazilaId })
  }

  function toggleCrop(cropId: string) {
    const next = mainCropIds.includes(cropId)
      ? mainCropIds.filter((id) => id !== cropId)
      : [...mainCropIds, cropId]
    updateDraft({ mainCropIds: next })
  }

  function handleNewPhoneInputChange(nextValue: string) {
    setNewPhoneNumber(nextValue)
    const nextNormalized = normalizeBangladeshPhoneNumber(nextValue)
    if (verifiedNewPhone && nextNormalized !== verifiedNewPhone) {
      setVerifiedNewPhone(null)
      setPhoneVerificationToken(null)
      setPhoneOtpCode('')
      setPhoneChangeNotice(null)
    }
    if (phoneOtpTarget && nextNormalized !== phoneOtpTarget) {
      setPhoneOtpTarget(null)
      setPhoneOtpExpiresAtMs(null)
      setPhoneResendAtMs(null)
      setPhoneSimCode(null)
      setPhoneOtpCode('')
    }
    setPhoneChangeError(null)
  }

  async function handleRequestPhoneChangeOtp() {
    if (
      phoneRequestLockRef.current ||
      requestingPhoneOtp ||
      verifyingPhoneOtp ||
      confirmingPhoneChange
    ) {
      return
    }
    setPhoneChangeError(null)
    setPhoneChangeNotice(null)
    setPhoneChangeSuccess(null)

    if (!normalizedNewPhone) {
      setPhoneChangeError(
        'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
      )
      return
    }

    phoneRequestLockRef.current = true
    setRequestingPhoneOtp(true)
    try {
      const response =
        await userService.requestPhoneChangeVerification(normalizedNewPhone)
      const currentMs = Date.now()
      setNowMs(currentMs)
      setPhoneOtpTarget(response.phoneNumber)
      setPhoneOtpExpiresAtMs(Date.parse(response.expiresAt))
      setPhoneResendAtMs(Date.parse(response.resendAvailableAt))
      setVerifiedNewPhone(null)
      setPhoneVerificationToken(null)
      setPhoneOtpCode('')
      setPhoneSimCode(
        IS_MOCK_API_ENABLED && !import.meta.env.PROD && response.simulatedCode
          ? response.simulatedCode
          : null,
      )
      setPhoneChangeNotice(
        `Enter the 6-digit verification code issued for ${response.phoneNumber}.`,
      )
    } catch (err) {
      setPhoneChangeError(
        err instanceof Error ? err.message : 'Unable to send phone verification OTP.',
      )
    } finally {
      phoneRequestLockRef.current = false
      setRequestingPhoneOtp(false)
    }
  }

  async function handleVerifyPhoneChangeOtp() {
    if (
      phoneVerifyLockRef.current ||
      verifyingPhoneOtp ||
      requestingPhoneOtp ||
      confirmingPhoneChange
    ) {
      return
    }
    setPhoneChangeError(null)

    if (!normalizedNewPhone) {
      setPhoneChangeError('Please enter a valid Bangladeshi mobile number first.')
      return
    }
    if (!/^\d{6}$/.test(phoneOtpCode.trim())) {
      setPhoneChangeError('Please enter the 6-digit verification code.')
      return
    }

    phoneVerifyLockRef.current = true
    setVerifyingPhoneOtp(true)
    try {
      const verified = await userService.verifyPhoneChangeOtp({
        newPhoneNumber: normalizedNewPhone,
        code: phoneOtpCode.trim(),
      })
      setVerifiedNewPhone(verified.phoneNumber)
      setPhoneVerificationToken(verified.verificationToken)
      setPhoneOtpCode('')
      setPhoneSimCode(null)
      setPhoneChangeNotice(
        `Phone ${verified.phoneNumber} verified. Confirm below to update your account.`,
      )
    } catch (err) {
      setPhoneChangeError(
        err instanceof Error ? err.message : 'Unable to verify OTP code.',
      )
    } finally {
      phoneVerifyLockRef.current = false
      setVerifyingPhoneOtp(false)
    }
  }

  async function handleConfirmPhoneChange() {
    if (phoneConfirmLockRef.current || confirmingPhoneChange) return
    setPhoneChangeError(null)

    if (!normalizedNewPhone || !isNewPhoneVerified || !phoneVerificationToken) {
      setPhoneChangeError('Please verify your new phone number with the 6-digit OTP first.')
      return
    }

    phoneConfirmLockRef.current = true
    setConfirmingPhoneChange(true)
    try {
      const result = await userService.confirmPhoneChange({
        newPhoneNumber: normalizedNewPhone,
        verificationToken: phoneVerificationToken,
      })
      setUser(result.user)
      setNewPhoneNumber('')
      setPhoneOtpCode('')
      setPhoneOtpTarget(null)
      setPhoneOtpExpiresAtMs(null)
      setPhoneResendAtMs(null)
      setVerifiedNewPhone(null)
      setPhoneVerificationToken(null)
      setPhoneSimCode(null)
      setPhoneChangeNotice(null)
      setShowPhoneChange(false)
      setPhoneChangeSuccess(result.message)
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        TOKEN_INVALIDATION_CODES.has(err.code)
      ) {
        setVerifiedNewPhone(null)
        setPhoneVerificationToken(null)
      }
      setPhoneChangeError(
        err instanceof Error ? err.message : 'Unable to update phone number.',
      )
    } finally {
      phoneConfirmLockRef.current = false
      setConfirmingPhoneChange(false)
    }
  }

  async function handleRequestEmailChange() {
    if (
      emailRequestLockRef.current ||
      requestingEmailChange ||
      confirmingEmailChange
    ) {
      return
    }
    setEmailChangeError(null)
    setEmailRequestNotice(null)
    setEmailChangeSuccess(null)

    const trimmedEmail = newEmail.trim()
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setEmailChangeError('Please enter a valid email address.')
      return
    }

    emailRequestLockRef.current = true
    setRequestingEmailChange(true)
    try {
      const response = await userService.requestEmailChange({
        newEmail: trimmedEmail,
      })
      setEmailRequestNotice(response.message)
      setEmailChangeToken('')
      setEmailSimToken(
        IS_MOCK_API_ENABLED &&
          !import.meta.env.PROD &&
          response.simulatedVerificationToken
          ? response.simulatedVerificationToken
          : null,
      )
    } catch (err) {
      setEmailChangeError(
        err instanceof Error
          ? err.message
          : 'Unable to request email verification.',
      )
    } finally {
      emailRequestLockRef.current = false
      setRequestingEmailChange(false)
    }
  }

  async function handleConfirmEmailChange() {
    if (
      emailConfirmLockRef.current ||
      confirmingEmailChange ||
      requestingEmailChange
    ) {
      return
    }
    setEmailChangeError(null)
    setEmailChangeSuccess(null)

    if (!emailChangeToken.trim()) {
      setEmailChangeError('Please enter the email verification token.')
      return
    }

    emailConfirmLockRef.current = true
    setConfirmingEmailChange(true)
    try {
      const result = await userService.confirmEmailChange({
        token: emailChangeToken.trim(),
      })
      setUser(result.user)
      setNewEmail('')
      setEmailChangeToken('')
      setEmailSimToken(null)
      setEmailRequestNotice(null)
      setShowEmailChange(false)
      setEmailChangeSuccess(result.message)
    } catch (err) {
      setEmailChangeError(
        err instanceof Error ? err.message : 'Unable to confirm email change.',
      )
    } finally {
      emailConfirmLockRef.current = false
      setConfirmingEmailChange(false)
    }
  }

  function clearPendingAvatarPreview() {
    setPendingAvatarFile(null)
    setPendingAvatarPreview(null)
    if (avatarFileInputRef.current) {
      avatarFileInputRef.current.value = ''
    }
  }

  async function createPreviewForFile(
    file: File,
  ): Promise<{ url: string; isObjectUrl: boolean } | null> {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return {
        url: URL.createObjectURL(file),
        isObjectUrl: true,
      }
    }
    if (typeof FileReader !== 'undefined') {
      return new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => {
          resolve(
            typeof reader.result === 'string' && reader.result
              ? { url: reader.result, isObjectUrl: false }
              : null,
          )
        }
        reader.onerror = () => resolve(null)
        reader.readAsDataURL(file)
      })
    }
    return null
  }

  async function handleAvatarFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (avatarActionLockRef.current || savingAvatar || removingAvatar) {
      return
    }
    const selectedFile = event.target.files?.[0]
    event.target.value = ''
    if (!selectedFile) return

    setAvatarError(null)
    setAvatarSuccess(null)

    const validationError = await validateAvatarImageFile(selectedFile)
    if (validationError) {
      clearPendingAvatarPreview()
      setAvatarError(validationError)
      return
    }

    const preview = await createPreviewForFile(selectedFile)
    setPendingAvatarFile(selectedFile)
    setPendingAvatarPreview(preview)
  }

  async function handleSaveAvatar() {
    if (
      avatarActionLockRef.current ||
      savingAvatar ||
      removingAvatar ||
      !pendingAvatarFile
    ) {
      return
    }
    setAvatarError(null)
    setAvatarSuccess(null)
    avatarActionLockRef.current = true
    setSavingAvatar(true)
    try {
      const updatedUser = await userService.uploadAvatar(pendingAvatarFile)
      setUser(updatedUser)
      clearPendingAvatarPreview()
      setAvatarSuccess('Profile photo updated.')
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : 'Unable to save profile photo.',
      )
    } finally {
      avatarActionLockRef.current = false
      setSavingAvatar(false)
    }
  }

  async function handleRemoveAvatar() {
    if (
      avatarActionLockRef.current ||
      savingAvatar ||
      removingAvatar ||
      !user.avatarUrl
    ) {
      return
    }
    setAvatarError(null)
    setAvatarSuccess(null)
    avatarActionLockRef.current = true
    setRemovingAvatar(true)
    try {
      const updatedUser = await userService.removeAvatar()
      setUser(updatedUser)
      clearPendingAvatarPreview()
      setAvatarSuccess('Profile photo removed. Default avatar restored.')
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : 'Unable to remove profile photo.',
      )
    } finally {
      avatarActionLockRef.current = false
      setRemovingAvatar(false)
    }
  }

  async function handleProfileSubmit(event: FormEvent) {
    event.preventDefault()
    if (profileSubmitLockRef.current || savingProfile) return
    setProfileError(null)
    setProfileSaved(false)

    if (name.trim().length < 2) {
      setProfileError('Please enter your full name.')
      return
    }
    if (!districtId) {
      setProfileError('Please select your district.')
      return
    }
    const district = getDistrictById(districtId)
    if (!district) {
      setProfileError('Please select a valid district.')
      return
    }
    if (divisionId) {
      const division = getDivisionById(divisionId)
      if (!division || district.divisionId !== division.id) {
        setProfileError('Selected district does not belong to the selected division.')
        return
      }
    }
    if (upazilaId) {
      const upazila = getUpazilaById(upazilaId)
      if (!upazila || upazila.districtId !== district.id) {
        setProfileError('Selected upazila does not belong to the selected district.')
        return
      }
    }

    const resolvedDivisionId = divisionId || district.divisionId

    profileSubmitLockRef.current = true
    setSavingProfile(true)
    try {
      const updated = await userService.updateMe({
        name: name.trim(),
        divisionId: resolvedDivisionId,
        districtId: district.id,
        upazilaId: upazilaId || null,
        mainCropIds,
        contactInfo: contactInfo.trim(),
      })
      setUser(updated)
      setDraft({})
      setProfileSaved(true)
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to update profile.')
    } finally {
      profileSubmitLockRef.current = false
      setSavingProfile(false)
    }
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault()
    if (passwordSubmitLockRef.current || savingPassword) return
    setPasswordError(null)
    setPasswordSaved(false)

    const validationError = validateAuthenticatedPasswordChange(
      currentPassword,
      newPassword,
    )
    if (validationError) {
      setPasswordError(validationError)
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.')
      return
    }

    passwordSubmitLockRef.current = true
    setSavingPassword(true)
    try {
      await userService.changePassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setShowCurrentPassword(false)
      setShowNewPassword(false)
      setShowConfirmPassword(false)
      setPasswordSaved(true)
    } catch (errObj) {
      setPasswordError(
        errObj instanceof Error ? errObj.message : 'Unable to change password.',
      )
    } finally {
      passwordSubmitLockRef.current = false
      setSavingPassword(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/profile"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-forest underline-offset-4 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to profile</span>
      </Link>

      <div>
        <h1 className="font-editorial text-3xl font-bold text-charcoal">
          Account settings
        </h1>
        <p className="mt-1 text-sm text-charcoal-muted">
          Update your display name, personal location, crop preferences, verified contacts, and password.
        </p>
      </div>

      {/* Read-only verified credentials section for consultants */}
      {isConsultant && (
        <section className="rounded-xl border border-border-subtle bg-forest-soft/55 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-forest" />
              <h2 className="font-editorial text-lg font-bold text-charcoal">
                Verified consultant credentials
              </h2>
            </div>
            <ConsultantBadge />
          </div>

          <p className="text-xs leading-relaxed text-charcoal-muted">
            These verified credentials are locked and cannot be silently edited. Changing your designation, organization, specialization, experience, or verified service district requires a future re-verification review.
          </p>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-charcoal-muted">Designation</dt>
              <dd className="font-semibold text-charcoal">
                {user.designation ?? 'Verified agricultural consultant'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-charcoal-muted">Organization</dt>
              <dd className="font-semibold text-charcoal">
                {user.organization ?? 'Registered agricultural body'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-charcoal-muted">Specialization</dt>
              <dd className="font-semibold text-charcoal">
                {user.specialization ?? 'General agronomy'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-charcoal-muted">Experience</dt>
              <dd className="font-semibold text-charcoal">
                {user.yearsExperience != null ? `${user.yearsExperience} years` : 'Verified'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-charcoal-muted">
                Verified service district
              </dt>
              <dd className="font-semibold text-charcoal">
                {user.serviceDistrictName ?? user.districtName ?? 'Bangladesh'}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Profile photo / avatar management */}
      <section
        data-testid="avatar-settings-section"
        className="rounded-xl border border-border-subtle bg-surface p-6 shadow-(--ll-shadow-card) space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-xl font-bold text-charcoal">
              Profile photo
            </h2>
            <p className="mt-0.5 text-xs text-charcoal-muted">
              Upload a JPEG, PNG, or WebP photo up to 2 MB. Removing your photo restores your default initials avatar.
            </p>
          </div>
          {pendingAvatarPreview && (
            <Badge variant="neutral">Preview ready</Badge>
          )}
        </div>

        <ErrorBanner message={avatarError} />
        {avatarSuccess && <Alert variant="success">{avatarSuccess}</Alert>}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div data-testid="settings-avatar-preview">
              <UserAvatar
                name={user.name}
                avatarUrl={pendingAvatarPreview?.url ?? user.avatarUrl}
                size="lg"
                tone={isConsultant ? 'solid' : 'soft'}
              />
            </div>
            <div className="space-y-0.5 text-xs text-charcoal-muted">
              <p className="text-sm font-semibold text-charcoal">
                {pendingAvatarFile
                  ? `Selected: ${pendingAvatarFile.name}`
                  : user.avatarUrl
                    ? 'Custom profile photo active'
                    : 'Default initials avatar active'}
              </p>
              <p>
                {pendingAvatarFile
                  ? 'Review your preview, then click Save photo to apply it across LeafLens.'
                  : 'Visible alongside your profile, observations, and comments.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={avatarFileInputRef}
              id="avatar-file-input"
              data-testid="avatar-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleAvatarFileChange(e)}
              className="sr-only"
              aria-label="Choose profile photo"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => avatarFileInputRef.current?.click()}
              disabled={savingAvatar || removingAvatar}
            >
              <Camera className="h-4 w-4" />
              <span>{user.avatarUrl || pendingAvatarFile ? 'Replace photo' : 'Choose photo'}</span>
            </Button>

            {pendingAvatarFile && (
              <>
                <Button
                  type="button"
                  onClick={() => void handleSaveAvatar()}
                  disabled={savingAvatar || removingAvatar}
                >
                  <Upload className="h-4 w-4" />
                  <span>{savingAvatar ? 'Saving...' : 'Save photo'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    clearPendingAvatarPreview()
                    setAvatarError(null)
                  }}
                  disabled={savingAvatar || removingAvatar}
                >
                  Cancel
                </Button>
              </>
            )}

            {user.avatarUrl && !pendingAvatarFile && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleRemoveAvatar()}
                disabled={savingAvatar || removingAvatar}
              >
                <Trash2 className="h-4 w-4" />
                <span>{removingAvatar ? 'Removing...' : 'Remove photo'}</span>
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Editable personal profile settings */}
      <section className="rounded-xl border border-border-subtle bg-surface p-6 shadow-(--ll-shadow-card) space-y-4">
        <h2 className="font-editorial text-xl font-bold text-charcoal">
          Personal details & crop preferences
        </h2>

        <ErrorBanner message={profileError} />
        {profileSaved && <Alert variant="success">Profile settings updated.</Alert>}

        <form onSubmit={handleProfileSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <Label htmlFor="settings-phone">Registered phone number</Label>
                <button
                  type="button"
                  onClick={() => {
                    setShowPhoneChange((prev) => !prev)
                    setPhoneChangeError(null)
                    setPhoneChangeSuccess(null)
                  }}
                  className="text-xs font-semibold text-forest underline-offset-4 hover:underline cursor-pointer"
                >
                  {showPhoneChange ? 'Cancel' : 'Change phone'}
                </button>
              </div>
              <Input
                id="settings-phone"
                value={user.phoneNumber ?? ''}
                placeholder="No phone number registered"
                disabled
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <Label htmlFor="settings-email">Registered email address</Label>
                <button
                  type="button"
                  onClick={() => {
                    setShowEmailChange((prev) => !prev)
                    setEmailChangeError(null)
                    setEmailChangeSuccess(null)
                  }}
                  className="text-xs font-semibold text-forest underline-offset-4 hover:underline cursor-pointer"
                >
                  {showEmailChange
                    ? 'Cancel'
                    : user.email
                      ? 'Change email'
                      : 'Add email'}
                </button>
              </div>
              <Input
                id="settings-email"
                value={user.email ?? ''}
                placeholder="No email registered"
                disabled
              />
            </div>
          </div>
          <p className="text-xs text-charcoal-muted">
            Changing your registered phone number or email requires verification.{' '}
            {user.role === 'FARMER' &&
              'For farmers, email is optional and is not used for login; your phone number remains your login identifier.'}
          </p>

          {phoneChangeSuccess && (
            <Alert variant="success">{phoneChangeSuccess}</Alert>
          )}
          {emailChangeSuccess && (
            <Alert variant="success">{emailChangeSuccess}</Alert>
          )}

          {showPhoneChange && (
            <div
              id="phone-change-panel"
              data-testid="phone-change-panel"
              className="rounded-xl border border-border-strong bg-ivory p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-forest" />
                  <span className="text-sm font-semibold text-charcoal">
                    Verify new Bangladeshi phone number
                  </span>
                </div>
                <span data-testid="phone-change-status">
                  {isNewPhoneVerified ? (
                    <Badge variant="confirmed">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Verified</span>
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Not verified</Badge>
                  )}
                </span>
              </div>

              <ErrorBanner message={phoneChangeError} />
              {phoneChangeNotice && !phoneChangeError && (
                <p className="text-xs font-medium text-forest">{phoneChangeNotice}</p>
              )}
              {isPhoneOtpExpired && !isNewPhoneVerified && (
                <p className="text-xs text-amber-800">
                  The current OTP has expired. Please request a new code.
                </p>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label htmlFor="new-phone-input">New phone number</Label>
                  <Input
                    id="new-phone-input"
                    type="tel"
                    placeholder="01711-000101 or +8801711000101"
                    value={newPhoneNumber}
                    onChange={(e) => handleNewPhoneInputChange(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleRequestPhoneChangeOtp()}
                  disabled={
                    requestingPhoneOtp ||
                    verifyingPhoneOtp ||
                    confirmingPhoneChange ||
                    phoneCooldownSeconds > 0 ||
                    !normalizedNewPhone
                  }
                  className="shrink-0"
                >
                  {requestingPhoneOtp
                    ? 'Sending...'
                    : phoneCooldownSeconds > 0
                      ? `Resend in ${phoneCooldownSeconds}s`
                      : phoneOtpTarget
                        ? 'Resend OTP'
                        : 'Send OTP'}
                </Button>
              </div>

              {IS_MOCK_API_ENABLED && !import.meta.env.PROD && phoneSimCode && (
                <div
                  data-testid="phone-change-simulated-otp"
                  className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-charcoal"
                >
                  <span className="font-semibold">
                    Simulated OTP (dev mock mode only — SMS not sent):
                  </span>{' '}
                  <code className="font-mono font-bold text-forest">{phoneSimCode}</code>
                </div>
              )}

              {phoneOtpTarget && !isNewPhoneVerified && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Label htmlFor="phone-change-otp">6-digit OTP code</Label>
                    <Input
                      id="phone-change-otp"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={phoneOtpCode}
                      onChange={(e) => setPhoneOtpCode(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={() => void handleVerifyPhoneChangeOtp()}
                    disabled={
                      verifyingPhoneOtp ||
                      requestingPhoneOtp ||
                      confirmingPhoneChange ||
                      !/^\d{6}$/.test(phoneOtpCode.trim())
                    }
                    className="shrink-0"
                  >
                    {verifyingPhoneOtp ? 'Verifying...' : 'Verify OTP'}
                  </Button>
                </div>
              )}

              {isNewPhoneVerified && (
                <Button
                  type="button"
                  onClick={() => void handleConfirmPhoneChange()}
                  disabled={confirmingPhoneChange}
                >
                  {confirmingPhoneChange ? 'Updating phone...' : 'Confirm phone change'}
                </Button>
              )}
            </div>
          )}

          {showEmailChange && (
            <div
              id="email-change-panel"
              data-testid="email-change-panel"
              className="rounded-xl border border-border-strong bg-ivory p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-forest" />
                <span className="text-sm font-semibold text-charcoal">
                  {user.email ? 'Verify new email address' : 'Add & verify email address'}
                </span>
              </div>

              <ErrorBanner message={emailChangeError} />
              {emailRequestNotice && (
                <Alert variant="success">{emailRequestNotice}</Alert>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label htmlFor="new-email-input">New email address</Label>
                  <Input
                    id="new-email-input"
                    type="email"
                    placeholder="name@example.com"
                    value={newEmail}
                    onChange={(e) => {
                      setNewEmail(e.target.value)
                      setEmailChangeError(null)
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleRequestEmailChange()}
                  disabled={requestingEmailChange || confirmingEmailChange}
                  className="shrink-0"
                >
                  {requestingEmailChange ? 'Requesting...' : 'Request verification'}
                </Button>
              </div>

              {IS_MOCK_API_ENABLED && !import.meta.env.PROD && emailSimToken && (
                <div
                  data-testid="email-change-simulated-token"
                  className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-charcoal break-all"
                >
                  <span className="font-semibold">
                    Simulated verification token (dev mock mode only — email not sent):
                  </span>{' '}
                  <code className="font-mono font-bold text-forest">{emailSimToken}</code>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label htmlFor="email-change-token">Email verification token</Label>
                  <Input
                    id="email-change-token"
                    placeholder="Paste verification token"
                    value={emailChangeToken}
                    onChange={(e) => setEmailChangeToken(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => void handleConfirmEmailChange()}
                  disabled={
                    confirmingEmailChange ||
                    requestingEmailChange ||
                    !emailChangeToken.trim()
                  }
                  className="shrink-0"
                >
                  {confirmingEmailChange ? 'Verifying...' : 'Verify & save email'}
                </Button>
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="settings-name">Full name</Label>
            <Input
              id="settings-name"
              value={name}
              onChange={(e) => updateDraft({ name: e.target.value })}
              required
            />
          </div>

          <LocationSelector
            divisionId={divisionId}
            onDivisionChange={handleDivisionChange}
            districtId={districtId}
            onDistrictChange={handleDistrictChange}
            upazilaId={upazilaId}
            onUpazilaChange={handleUpazilaChange}
            showDivision
            showUpazila
            divisionLabel={
              isConsultant ? 'Residential division' : 'Division'
            }
            districtLabel={
              isConsultant ? 'Personal / residential district' : 'District'
            }
            upazilaLabel={
              isConsultant ? 'Residential upazila (optional)' : 'Upazila (optional)'
            }
            districtRequired
            idPrefix="settings"
          />

          <div>
            <Label htmlFor="settings-contact">Personal contact information (optional)</Label>
            <Input
              id="settings-contact"
              value={contactInfo}
              onChange={(e) => updateDraft({ contactInfo: e.target.value })}
              placeholder="Phone number or preferred contact"
            />
          </div>

          <div>
            <Label>Main crop preferences</Label>
            <div className="flex flex-wrap gap-2">
              {CROPS.map((crop) => {
                const selected = mainCropIds.includes(crop.id)
                return (
                  <button
                    key={crop.id}
                    type="button"
                    onClick={() => toggleCrop(crop.id)}
                    aria-pressed={selected}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                      selected
                        ? 'border-forest bg-forest-soft text-forest font-semibold'
                        : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                    )}
                  >
                    {crop.name}
                  </button>
                )
              })}
            </div>
          </div>

          <Button type="submit" disabled={savingProfile}>
            {savingProfile ? 'Saving...' : 'Save profile changes'}
          </Button>
        </form>
      </section>

      {/* Password change form */}
      <section className="rounded-xl border border-border-subtle bg-surface p-6 shadow-(--ll-shadow-card) space-y-4">
        <div>
          <h2 className="font-editorial text-xl font-bold text-charcoal">
            Change password
          </h2>
          <p className="mt-1 text-xs text-charcoal-muted">
            Changing your password invalidates all previous sessions and rotates your current active session.
          </p>
        </div>

        <ErrorBanner message={passwordError} />
        {passwordSaved && (
          <Alert variant="success">
            Password updated. Previous sessions have been invalidated and your current session has been refreshed.
          </Alert>
        )}

        <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="current-password">Current password</Label>
            <div className="relative">
              <Input
                id="current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={
                  showCurrentPassword
                    ? 'Hide current password'
                    : 'Show current password'
                }
                aria-pressed={showCurrentPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-charcoal-muted hover:text-charcoal cursor-pointer"
              >
                {showCurrentPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <Label htmlFor="new-password">New password (8 characters or more)</Label>
            <div className="relative">
              <Input
                id="new-password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={
                  showNewPassword ? 'Hide new password' : 'Show new password'
                }
                aria-pressed={showNewPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-charcoal-muted hover:text-charcoal cursor-pointer"
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <Label htmlFor="confirm-new-password">Confirm new password</Label>
            <div className="relative">
              <Input
                id="confirm-new-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? 'Hide confirmation password'
                    : 'Show confirmation password'
                }
                aria-pressed={showConfirmPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-charcoal-muted hover:text-charcoal cursor-pointer"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" variant="outline" disabled={savingPassword}>
            {savingPassword ? 'Updating...' : 'Update password'}
          </Button>
        </form>
      </section>
    </div>
  )
}
