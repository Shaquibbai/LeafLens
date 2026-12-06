import { CheckCircle2, ShieldCheck, Smartphone } from 'lucide-react'
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import registerHeroImg from '../../assets/photos/register-hero.jpg'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LocationSelector } from '../../components/common/LocationSelector'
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
import { AuthLayout } from '../../layouts/AuthLayout'
import { normalizeBangladeshPhoneNumber } from '../../lib/phone'
import { cn } from '../../lib/utils'
import { isValidEmail, validatePassword } from '../../lib/validators'
import { ApiClientError, IS_MOCK_API_ENABLED } from '../../services/apiClient'
import { authService } from '../../services/authService'
import type {
  ConsultantApplicationReceipt,
  PhoneVerificationPurpose,
} from '../../types/auth'

interface RegisterPageProps {
  initialMode?: 'FARMER' | 'CONSULTANT'
}

const TOKEN_INVALIDATION_CODES = new Set([
  'INVALID_VERIFICATION_TOKEN',
  'VERIFICATION_TOKEN_EXPIRED',
  'VERIFICATION_TOKEN_USED',
  'VERIFICATION_TOKEN_INVALIDATED',
  'VERIFICATION_TOKEN_MISMATCH',
])

export function RegisterPage({ initialMode = 'FARMER' }: RegisterPageProps) {
  const [role, setRole] = useState<'FARMER' | 'CONSULTANT'>(initialMode)
  useDocumentTitle(
    role === 'CONSULTANT' ? 'Apply as a consultant' : 'Create farmer account',
  )

  const { registerFarmer, submitConsultantApplication } = useAuth()
  const navigate = useNavigate()

  // Shared identity fields
  const [name, setName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // Location & agricultural preferences
  const [divisionId, setDivisionId] = useState('')
  const [districtId, setDistrictId] = useState('')
  const [upazilaId, setUpazilaId] = useState('')
  const [mainCropIds, setMainCropIds] = useState<string[]>([])

  // Phone OTP verification state (Farmer registration & Consultant applications)
  const [otpCode, setOtpCode] = useState('')
  const [otpRequestedPhone, setOtpRequestedPhone] = useState<string | null>(null)
  const [otpExpiresAtMs, setOtpExpiresAtMs] = useState<number | null>(null)
  const [resendAvailableAtMs, setResendAvailableAtMs] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [requestingOtp, setRequestingOtp] = useState(false)
  const [verifyingOtp, setVerifyingOtp] = useState(false)
  const [verifiedPhoneNumber, setVerifiedPhoneNumber] = useState<string | null>(null)
  const [verificationToken, setVerificationToken] = useState<string | null>(null)
  const [otpError, setOtpError] = useState<string | null>(null)
  const [otpNotice, setOtpNotice] = useState<string | null>(null)
  const [simulatedOtpCode, setSimulatedOtpCode] = useState<string | null>(null)

  // Consultant application fields
  const [designation, setDesignation] = useState('')
  const [organization, setOrganization] = useState('')
  const [specialization, setSpecialization] = useState('')
  const [yearsExperience, setYearsExperience] = useState('')
  const [contactInfo, setContactInfo] = useState('')
  const [documentFile, setDocumentFile] = useState<File | null>(null)

  const [applicationReceipt, setApplicationReceipt] =
    useState<ConsultantApplicationReceipt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const otpPurpose: PhoneVerificationPurpose =
    role === 'CONSULTANT' ? 'CONSULTANT_APPLICATION' : 'FARMER_REGISTRATION'
  const normalizedPhone = normalizeBangladeshPhoneNumber(phoneNumber)
  const isPhoneVerified = Boolean(
    verificationToken &&
      verifiedPhoneNumber &&
      normalizedPhone &&
      verifiedPhoneNumber === normalizedPhone,
  )
  const isOtpExpired = Boolean(
    otpRequestedPhone && !isPhoneVerified && otpExpiresAtMs && nowMs >= otpExpiresAtMs,
  )

  const cooldownSecondsRemaining =
    resendAvailableAtMs && resendAvailableAtMs > nowMs
      ? Math.ceil((resendAvailableAtMs - nowMs) / 1000)
      : 0

  useEffect(() => {
    const now = Date.now()
    const hasCooldown = Boolean(resendAvailableAtMs && resendAvailableAtMs > now)
    const hasActiveExpiry = Boolean(
      otpExpiresAtMs && !isPhoneVerified && otpExpiresAtMs > now,
    )
    if (!hasCooldown && !hasActiveExpiry) {
      return
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendAvailableAtMs, otpExpiresAtMs, isPhoneVerified])

  function resetVerificationState(noticeMessage?: string) {
    setVerifiedPhoneNumber(null)
    setVerificationToken(null)
    setOtpRequestedPhone(null)
    setOtpExpiresAtMs(null)
    setOtpCode('')
    setSimulatedOtpCode(null)
    setResendAvailableAtMs(null)
    setOtpError(null)
    setOtpNotice(noticeMessage ?? null)
  }

  function handleRoleChange(nextRole: 'FARMER' | 'CONSULTANT') {
    if (nextRole !== role) {
      setRole(nextRole)
      resetVerificationState()
    }
    setError(null)
  }

  function handlePhoneNumberChange(nextValue: string) {
    setPhoneNumber(nextValue)
    const nextNormalized = normalizeBangladeshPhoneNumber(nextValue)
    const hadVerification = Boolean(verificationToken || verifiedPhoneNumber)
    const changedVerifiedPhone =
      hadVerification && nextNormalized !== verifiedPhoneNumber
    const changedPendingPhone =
      Boolean(otpRequestedPhone) && nextNormalized !== otpRequestedPhone

    if (changedVerifiedPhone) {
      resetVerificationState(
        'Phone number changed. Please verify your new phone number before creating an account.',
      )
    } else if (changedPendingPhone) {
      resetVerificationState()
    }
  }

  function toggleCrop(cropId: string) {
    setMainCropIds((prev) =>
      prev.includes(cropId) ? prev.filter((id) => id !== cropId) : [...prev, cropId],
    )
  }

  function handleDocumentChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    if (file && file.size > 5 * 1024 * 1024) {
      setError('Supporting document must be 5 MB or smaller.')
      event.target.value = ''
      setDocumentFile(null)
      return
    }
    setError(null)
    setDocumentFile(file)
  }

  async function handleRequestOtp() {
    setOtpError(null)
    setOtpNotice(null)
    setError(null)

    const canonicalPhone = normalizeBangladeshPhoneNumber(phoneNumber)
    if (!canonicalPhone) {
      setOtpError(
        'Enter a valid Bangladeshi mobile number first (e.g. 01711000101 or +8801711000101).',
      )
      return
    }

    setRequestingOtp(true)
    try {
      const response = await authService.requestPhoneVerification({
        phoneNumber: canonicalPhone,
        purpose: otpPurpose,
      })
      setOtpRequestedPhone(response.phoneNumber)
      setOtpExpiresAtMs(new Date(response.expiresAt).getTime())
      setVerifiedPhoneNumber(null)
      setVerificationToken(null)
      setOtpCode('')
      setResendAvailableAtMs(new Date(response.resendAvailableAt).getTime())
      setNowMs(Date.now())
      setSimulatedOtpCode(
        IS_MOCK_API_ENABLED && !import.meta.env.PROD && response.simulatedCode
          ? response.simulatedCode
          : null,
      )
      setOtpNotice(
        response.simulated
          ? `A simulated verification code was prepared for ${response.phoneNumber} (valid for 5 minutes).`
          : `A 6-digit verification code was sent to ${response.phoneNumber}.`,
      )
    } catch (err) {
      setOtpError(
        err instanceof Error ? err.message : 'Unable to request a verification code.',
      )
    } finally {
      setRequestingOtp(false)
    }
  }

  async function handleVerifyOtp() {
    setOtpError(null)
    setOtpNotice(null)
    setError(null)

    const canonicalPhone = normalizeBangladeshPhoneNumber(phoneNumber)
    if (!canonicalPhone) {
      setOtpError('Please enter a valid Bangladeshi mobile number first.')
      return
    }
    if (!otpCode.trim()) {
      setOtpError('Please enter the 6-digit verification code.')
      return
    }

    setVerifyingOtp(true)
    try {
      const result = await authService.verifyPhoneOtp({
        phoneNumber: canonicalPhone,
        code: otpCode.trim(),
        purpose: otpPurpose,
      })
      setVerifiedPhoneNumber(result.phoneNumber)
      setVerificationToken(result.verificationToken)
      setOtpExpiresAtMs(null)
      setSimulatedOtpCode(null)
      setOtpError(null)
      setOtpNotice(`Phone number ${result.phoneNumber} verified.`)
    } catch (err) {
      setOtpError(
        err instanceof Error ? err.message : 'Unable to verify the entered code.',
      )
    } finally {
      setVerifyingOtp(false)
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setError(null)

    if (name.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }

    const canonicalPhone = normalizeBangladeshPhoneNumber(phoneNumber)
    if (!canonicalPhone) {
      setError(
        'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
      )
      return
    }

    if (role === 'FARMER') {
      if (!isPhoneVerified || !verificationToken) {
        setError('Please verify your phone number with an OTP before creating your account.')
        return
      }
      if (email.trim() && !isValidEmail(email)) {
        setError('Please enter a valid email address or leave email blank.')
        return
      }
      const passwordErr = validatePassword(password)
      if (passwordErr) {
        setError(passwordErr)
        return
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
      if (!divisionId || !districtId || !upazilaId) {
        setError('Please select your division, district, and upazila.')
        return
      }
      const division = getDivisionById(divisionId)
      const district = getDistrictById(districtId)
      const upazila = getUpazilaById(upazilaId)
      if (
        !division ||
        !district ||
        !upazila ||
        district.divisionId !== division.id ||
        upazila.districtId !== district.id
      ) {
        setError('Selected location hierarchy is inconsistent. Please re-select division, district, and upazila.')
        return
      }
      if (mainCropIds.length === 0) {
        setError('Please select at least one main crop.')
        return
      }

      setSubmitting(true)
      try {
        await registerFarmer({
          name: name.trim(),
          phoneNumber: canonicalPhone,
          email: email.trim() || undefined,
          password,
          divisionId: division.id,
          districtId: district.id,
          upazilaId: upazila.id,
          mainCropIds,
          verificationToken,
        })
        navigate('/community', { replace: true })
      } catch (err) {
        if (err instanceof ApiClientError && TOKEN_INVALIDATION_CODES.has(err.code)) {
          resetVerificationState('Your phone verification is no longer valid. Please verify again.')
        }
        setError(err instanceof Error ? err.message : 'Unable to create farmer account.')
      } finally {
        setSubmitting(false)
      }
      return
    }

    // Consultant verification application workflow (separate from farmer registration)
    if (!isPhoneVerified || !verificationToken) {
      setError('Please verify your phone number with an OTP before submitting your application.')
      return
    }
    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.')
      return
    }
    const passwordErr = validatePassword(password)
    if (passwordErr) {
      setError(passwordErr)
      return
    }
    if (!districtId) {
      setError('Please choose your district.')
      return
    }
    if (!designation.trim()) {
      setError('Please enter your professional designation.')
      return
    }
    if (!organization.trim()) {
      setError('Please enter your organization or institution.')
      return
    }
    if (!specialization.trim()) {
      setError('Please enter your agricultural specialization.')
      return
    }
    const parsedYears = Number(yearsExperience)
    if (
      !yearsExperience.trim() ||
      Number.isNaN(parsedYears) ||
      parsedYears < 0 ||
      parsedYears > 70
    ) {
      setError('Please enter valid years of relevant experience.')
      return
    }
    if (!contactInfo.trim()) {
      setError('Please provide contact information for verification review.')
      return
    }
    if (!documentFile) {
      setError('Please upload a supporting verification document (PDF or image).')
      return
    }

    setSubmitting(true)
    try {
      const receipt = await submitConsultantApplication({
        name: name.trim(),
        email: email.trim(),
        phoneNumber: canonicalPhone,
        password,
        districtId,
        mainCropIds,
        designation: designation.trim(),
        organization: organization.trim(),
        specialization: specialization.trim(),
        yearsExperience: Number(yearsExperience),
        contactInfo: contactInfo.trim(),
        document: documentFile,
        verificationToken,
      })
      setApplicationReceipt(receipt)
    } catch (err) {
      if (err instanceof ApiClientError && TOKEN_INVALIDATION_CODES.has(err.code)) {
        resetVerificationState('Your phone verification is no longer valid. Please verify again.')
      }
      setError(err instanceof Error ? err.message : 'Unable to complete your request.')
    } finally {
      setSubmitting(false)
    }
  }

  if (applicationReceipt) {
    return (
      <AuthLayout
        heroImageSrc={registerHeroImg}
        heroImageAlt="Lush green paddy field in rural Bangladesh"
        quoteTitle="Trusted expertise protects every harvest."
        quoteBody="Administrators review each consultant application before activating official assessment access."
      >
        <div className="space-y-5">
          <div>
            <span className="inline-flex rounded-full border border-dashed border-amber-warm bg-amber-soft px-3 py-1 text-xs font-semibold text-charcoal">
              Application status: Pending review
            </span>
            <h1 className="mt-3 font-editorial text-3xl font-bold text-charcoal">
              Application submitted
            </h1>
            <p className="mt-1.5 text-sm text-charcoal-muted">
              Thank you, {applicationReceipt.applicantName}. Your credentials have been queued for administrator review.
            </p>
          </div>

          <Alert variant="info" title="Platform access activates after approval">
            Until an administrator verifies and approves your application, you cannot log in to the community, map, or consultant workspace. Once approved, your account will be activated with the verified Consultant role.
          </Alert>

          <div className="rounded-xl border border-border-subtle bg-surface p-4 text-sm text-charcoal-muted space-y-1.5">
            <p>
              <strong className="text-charcoal">Applicant email:</strong>{' '}
              {applicationReceipt.applicantEmail}
            </p>
            {applicationReceipt.phoneNumber && (
              <p>
                <strong className="text-charcoal">Applicant phone:</strong>{' '}
                {applicationReceipt.phoneNumber}
              </p>
            )}
            <p>
              <strong className="text-charcoal">Reference ID:</strong>{' '}
              {applicationReceipt.id}
            </p>
          </div>

          <Button size="lg" className="w-full" asChild>
            <Link to="/login">Return to login</Link>
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      heroImageSrc={registerHeroImg}
      heroImageAlt="Lush green paddy field in rural Bangladesh"
      quoteTitle="Local knowledge, shared kindly."
      quoteBody="Farmers bring what they see. Verified consultants add confirmed expertise. Everyone can tell which is which."
    >
      <div className="space-y-5">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal">
            {role === 'CONSULTANT' ? 'Apply as a consultant' : 'Join the community'}
          </h1>
          <p className="mt-1.5 text-sm text-charcoal-muted">
            {role === 'CONSULTANT'
              ? 'Consultants are verified by an administrator before gaining platform access.'
              : 'Create a farmer account with verified phone access to share field observations and learn from verified experts.'}
          </p>
        </div>

        <ErrorBanner message={error} />

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-charcoal">
              Account type
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleRoleChange('FARMER')}
                aria-pressed={role === 'FARMER'}
                className={cn(
                  'rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                  role === 'FARMER'
                    ? 'border-forest bg-forest text-white'
                    : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                )}
              >
                <span className="block text-sm font-bold">Farmer</span>
                <span
                  className={cn(
                    'mt-0.5 block text-xs leading-snug',
                    role === 'FARMER' ? 'text-white/85' : 'text-charcoal-muted',
                  )}
                >
                  Share observations and ask for advice
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleRoleChange('CONSULTANT')}
                aria-pressed={role === 'CONSULTANT'}
                className={cn(
                  'rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                  role === 'CONSULTANT'
                    ? 'border-forest bg-forest text-white'
                    : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                )}
              >
                <span className="block text-sm font-bold">Consultant</span>
                <span
                  className={cn(
                    'mt-0.5 block text-xs leading-snug',
                    role === 'CONSULTANT' ? 'text-white/85' : 'text-charcoal-muted',
                  )}
                >
                  Apply with credentials for admin verification
                </span>
              </button>
            </div>

            {role === 'CONSULTANT' && (
              <p className="mt-2 rounded-lg bg-forest-soft/70 px-3 py-2 text-xs text-forest">
                Submitting a consultant application does not create an active farmer account. Platform access is granted only after administrator approval.
              </p>
            )}
          </fieldset>

          <div>
            <Label htmlFor="register-name">Full name</Label>
            <Input
              id="register-name"
              autoComplete="name"
              placeholder={role === 'CONSULTANT' ? 'e.g. Dr. Nusrat Jahan' : 'e.g. Abdul Karim'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="register-phone">Bangladeshi phone number</Label>
            <Input
              id="register-phone"
              type="tel"
              autoComplete="tel"
              placeholder="e.g. 01711-000101 or +8801711000101"
              value={phoneNumber}
              onChange={(e) => handlePhoneNumberChange(e.target.value)}
              required
            />
          </div>

          <section
            aria-label="Phone verification"
            className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-forest" />
                <span className="text-sm font-semibold text-charcoal">
                  Phone OTP verification
                </span>
              </div>

              {isPhoneVerified ? (
                <Badge variant="softGreen" data-testid="phone-verification-status">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>Verified: {verifiedPhoneNumber}</span>
                </Badge>
              ) : isOtpExpired ? (
                <Badge variant="neutral" data-testid="phone-verification-status">
                  <span>Code expired</span>
                </Badge>
              ) : otpRequestedPhone ? (
                <Badge variant="neutral" data-testid="phone-verification-status">
                  <span>Code sent</span>
                </Badge>
              ) : (
                <Badge variant="neutral" data-testid="phone-verification-status">
                  <span>Not verified</span>
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRequestOtp}
                disabled={requestingOtp || cooldownSecondsRemaining > 0}
              >
                {requestingOtp
                  ? 'Sending OTP...'
                  : cooldownSecondsRemaining > 0
                    ? `Resend in ${cooldownSecondsRemaining}s`
                    : otpRequestedPhone
                      ? 'Resend OTP'
                      : 'Send OTP'}
              </Button>
              <span className="text-xs text-charcoal-muted">
                {role === 'CONSULTANT'
                  ? 'Verify your mobile number before submitting your consultant application.'
                  : 'Verify your mobile number before creating your farmer account.'}
              </span>
            </div>

            {otpError && (
              <Alert variant="error" title="Verification error">
                {otpError}
              </Alert>
            )}

            {isOtpExpired && !otpError && (
              <Alert variant="error" title="Verification code expired">
                This verification code has expired. Please request a new OTP.
              </Alert>
            )}

            {otpNotice && !otpError && !isOtpExpired && (
              <Alert variant={isPhoneVerified ? 'success' : 'info'}>
                <div className="flex items-center gap-1.5">
                  {isPhoneVerified && <ShieldCheck className="h-4 w-4 shrink-0 text-forest" />}
                  <span>{otpNotice}</span>
                </div>
              </Alert>
            )}

            {IS_MOCK_API_ENABLED && !import.meta.env.PROD && simulatedOtpCode && (
              <Alert
                variant="info"
                title="Simulated OTP (local development only — no real SMS sent)"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Simulated code:{' '}
                    <strong className="font-mono text-charcoal" data-testid="simulated-otp-code">
                      {simulatedOtpCode}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(simulatedOtpCode)}
                    className="rounded-md border border-border-strong bg-ivory px-2.5 py-1 text-xs font-semibold text-forest hover:bg-forest-soft cursor-pointer"
                  >
                    Use simulated code
                  </button>
                </div>
              </Alert>
            )}

            {!isPhoneVerified && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label htmlFor="register-otp">6-digit verification code</Label>
                  <Input
                    id="register-otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleVerifyOtp}
                  disabled={verifyingOtp || !otpCode.trim()}
                >
                  {verifyingOtp ? 'Verifying...' : 'Verify OTP'}
                </Button>
              </div>
            )}
          </section>

          <div>
            <Label htmlFor="register-email">
              {role === 'FARMER' ? 'Email address (optional)' : 'Email'}
            </Label>
            <Input
              id="register-email"
              type="email"
              autoComplete="email"
              placeholder={
                role === 'FARMER' ? 'name@example.com (optional)' : 'name@example.com'
              }
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required={role === 'CONSULTANT'}
            />
          </div>

          <div>
            <Label htmlFor="register-password">Password (8 characters or more)</Label>
            <Input
              id="register-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {role === 'FARMER' && (
            <div>
              <Label htmlFor="register-confirm-password">Confirm password</Label>
              <Input
                id="register-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          )}

          {role === 'FARMER' ? (
            <LocationSelector
              divisionId={divisionId}
              onDivisionChange={setDivisionId}
              districtId={districtId}
              onDistrictChange={setDistrictId}
              upazilaId={upazilaId}
              onUpazilaChange={setUpazilaId}
              showDivision
              showUpazila
              divisionLabel="Division"
              districtLabel="District"
              upazilaLabel="Upazila"
              divisionRequired
              districtRequired
              upazilaRequired
              idPrefix="register"
            />
          ) : (
            <LocationSelector
              districtId={districtId}
              onDistrictChange={setDistrictId}
              showUpazila={false}
              divisionLabel="Division (optional)"
              districtLabel="District"
              districtRequired
              idPrefix="register"
            />
          )}

          {role === 'CONSULTANT' && (
            <div className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
                Consultant verification credentials
              </p>

              <div>
                <Label htmlFor="consultant-designation">Professional designation</Label>
                <Input
                  id="consultant-designation"
                  placeholder="e.g. Upazila Agriculture Officer"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="consultant-organization">Organization or institution</Label>
                <Input
                  id="consultant-organization"
                  placeholder="e.g. Department of Agricultural Extension (DAE)"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="consultant-specialization">Specialization</Label>
                  <Input
                    id="consultant-specialization"
                    placeholder="e.g. Plant pathology"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="consultant-experience">Experience (years)</Label>
                  <Input
                    id="consultant-experience"
                    type="number"
                    min={0}
                    max={70}
                    placeholder="e.g. 5"
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="consultant-contact">Contact information</Label>
                <Input
                  id="consultant-contact"
                  placeholder="Official phone number or institutional contact"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="consultant-document">
                  Supporting document (ID, certificate, or accreditation)
                </Label>
                <Input
                  id="consultant-document"
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  onChange={handleDocumentChange}
                  className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-forest-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-forest"
                  required
                />
                {documentFile && (
                  <p className="mt-1 text-xs text-charcoal-muted">
                    Selected: {documentFile.name}
                  </p>
                )}
              </div>
            </div>
          )}

          <div>
            <Label>
              {role === 'FARMER'
                ? 'Main crops (select at least one)'
                : 'Main crops (optional)'}
            </Label>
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

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={submitting || !isPhoneVerified}
          >
            {submitting
              ? role === 'CONSULTANT'
                ? 'Submitting application...'
                : 'Creating account...'
              : role === 'CONSULTANT'
                ? 'Submit consultant application'
                : 'Create farmer account'}
          </Button>
        </form>

        <p className="text-center text-sm text-charcoal-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-forest underline underline-offset-4">
            Log in
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}
