import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Smartphone,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import loginHeroImg from '../../assets/photos/login-hero.jpg'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { AuthLayout } from '../../layouts/AuthLayout'
import { normalizeBangladeshPhoneNumber } from '../../lib/phone'
import { cn } from '../../lib/utils'
import { isValidEmail, validatePassword } from '../../lib/validators'
import { ApiClientError, IS_MOCK_API_ENABLED } from '../../services/apiClient'
import { authService } from '../../services/authService'
import type { ForgotPasswordResponse, UserRole } from '../../types/auth'

const ROLE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  { value: 'FARMER', label: 'Farmer', hint: 'Phone OTP' },
  { value: 'CONSULTANT', label: 'Consultant', hint: 'Email link' },
  { value: 'ADMIN', label: 'Admin', hint: 'Staff email' },
]

const TOKEN_INVALIDATION_CODES = new Set([
  'INVALID_VERIFICATION_TOKEN',
  'VERIFICATION_TOKEN_EXPIRED',
  'VERIFICATION_TOKEN_USED',
  'VERIFICATION_TOKEN_INVALIDATED',
  'VERIFICATION_TOKEN_MISMATCH',
])

export function ForgotPasswordPage() {
  useDocumentTitle('Forgot password')
  const [searchParams] = useSearchParams()
  const initialRoleParam = searchParams.get('role')?.toUpperCase()
  const initialRole: UserRole =
    initialRoleParam === 'ADMIN'
      ? 'ADMIN'
      : initialRoleParam === 'CONSULTANT'
        ? 'CONSULTANT'
        : 'FARMER'

  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole)

  // Farmer phone OTP recovery state
  const [phoneNumber, setPhoneNumber] = useState('')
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
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [farmerCompleted, setFarmerCompleted] = useState(false)

  // Consultant / Admin email recovery state
  const [email, setEmail] = useState('')
  const [emailResponse, setEmailResponse] = useState<ForgotPasswordResponse | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submitLockRef = useRef(false)

  const isFarmerRole = selectedRole === 'FARMER'
  const normalizedPhone = normalizeBangladeshPhoneNumber(phoneNumber)
  const isPhoneVerified = Boolean(
    verificationToken &&
      verifiedPhoneNumber &&
      normalizedPhone &&
      verifiedPhoneNumber === normalizedPhone,
  )

  useEffect(() => {
    if (!resendAvailableAtMs && !otpExpiresAtMs) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendAvailableAtMs, otpExpiresAtMs])

  const resendCooldownSeconds = resendAvailableAtMs
    ? Math.max(0, Math.ceil((resendAvailableAtMs - nowMs) / 1000))
    : 0
  const isOtpExpired = otpExpiresAtMs !== null && nowMs > otpExpiresAtMs
  const returnLoginPath = selectedRole === 'ADMIN' ? '/admin/login' : '/login'

  function handleRoleSelect(nextRole: UserRole) {
    if (nextRole === selectedRole || submitLockRef.current) return
    setSelectedRole(nextRole)
    setError(null)
    setOtpError(null)
    setEmailResponse(null)
    setFarmerCompleted(false)
  }

  function handlePhoneChange(nextValue: string) {
    setPhoneNumber(nextValue)
    const nextNormalized = normalizeBangladeshPhoneNumber(nextValue)
    if (verifiedPhoneNumber && nextNormalized !== verifiedPhoneNumber) {
      setVerifiedPhoneNumber(null)
      setVerificationToken(null)
      setOtpCode('')
      setOtpNotice(null)
    }
    if (otpRequestedPhone && nextNormalized !== otpRequestedPhone) {
      setOtpRequestedPhone(null)
      setOtpExpiresAtMs(null)
      setResendAvailableAtMs(null)
      setSimulatedOtpCode(null)
      setOtpCode('')
    }
    setOtpError(null)
  }

  async function handleRequestOtp() {
    if (requestingOtp || verifyingOtp || submitting) return
    setOtpError(null)
    setError(null)
    setOtpNotice(null)

    if (!normalizedPhone) {
      setOtpError(
        'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
      )
      return
    }

    setRequestingOtp(true)
    try {
      const response = await authService.requestPhoneVerification({
        phoneNumber: normalizedPhone,
        purpose: 'FARMER_PASSWORD_RESET',
      })
      const currentMs = Date.now()
      setNowMs(currentMs)
      setOtpRequestedPhone(response.phoneNumber)
      setOtpExpiresAtMs(Date.parse(response.expiresAt))
      setResendAvailableAtMs(Date.parse(response.resendAvailableAt))
      setVerifiedPhoneNumber(null)
      setVerificationToken(null)
      setOtpCode('')
      setSimulatedOtpCode(
        IS_MOCK_API_ENABLED && !import.meta.env.PROD && response.simulatedCode
          ? response.simulatedCode
          : null,
      )
      setOtpNotice(
        `Enter the 6-digit recovery code issued for ${response.phoneNumber}.`,
      )
    } catch (err) {
      setOtpError(
        err instanceof Error ? err.message : 'Unable to send recovery OTP.',
      )
    } finally {
      setRequestingOtp(false)
    }
  }

  async function handleVerifyOtp() {
    if (verifyingOtp || requestingOtp || submitting) return
    setOtpError(null)
    setError(null)

    if (!normalizedPhone) {
      setOtpError('Please enter a valid Bangladeshi mobile number first.')
      return
    }
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setOtpError('Please enter the 6-digit verification code.')
      return
    }

    setVerifyingOtp(true)
    try {
      const verified = await authService.verifyPhoneOtp({
        phoneNumber: normalizedPhone,
        code: otpCode.trim(),
        purpose: 'FARMER_PASSWORD_RESET',
      })
      setVerifiedPhoneNumber(verified.phoneNumber)
      setVerificationToken(verified.verificationToken)
      setSimulatedOtpCode(null)
      setOtpNotice('Phone verified. You can now set a new password.')
    } catch (err) {
      setOtpError(
        err instanceof Error ? err.message : 'Unable to verify OTP code.',
      )
    } finally {
      setVerifyingOtp(false)
    }
  }

  async function handleFarmerResetSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitLockRef.current || submitting) return
    setError(null)

    if (!normalizedPhone) {
      setError('Please enter a valid Bangladeshi mobile number.')
      return
    }
    if (!isPhoneVerified || !verificationToken) {
      setError('Please verify your phone number with the 6-digit OTP first.')
      return
    }
    const passwordErr = validatePassword(newPassword)
    if (passwordErr) {
      setError(passwordErr)
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    submitLockRef.current = true
    setSubmitting(true)
    try {
      await authService.resetFarmerPassword({
        phoneNumber: normalizedPhone,
        verificationToken,
        newPassword,
      })
      setNewPassword('')
      setConfirmPassword('')
      setVerificationToken(null)
      setVerifiedPhoneNumber(null)
      setFarmerCompleted(true)
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        TOKEN_INVALIDATION_CODES.has(err.code)
      ) {
        setVerificationToken(null)
        setVerifiedPhoneNumber(null)
      }
      setError(err instanceof Error ? err.message : 'Unable to reset password.')
    } finally {
      submitLockRef.current = false
      setSubmitting(false)
    }
  }

  async function handleEmailSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitLockRef.current || submitting) return
    setError(null)

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.')
      return
    }

    submitLockRef.current = true
    setSubmitting(true)
    try {
      const response = await authService.forgotPassword({ email: email.trim() })
      setEmailResponse(response)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to process recovery request.',
      )
    } finally {
      submitLockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      heroImageSrc={loginHeroImg}
      heroImageAlt="Bangladeshi farmers working in a rice paddy field"
      quoteTitle="Back to the field without friction."
      quoteBody="Reset your password securely using the recovery method for your account type."
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal">
            Reset your password
          </h1>
          <p className="mt-1.5 text-sm text-charcoal-muted">
            {isFarmerRole
              ? 'Verify your registered Bangladeshi phone number with a 6-digit OTP to set a new password.'
              : selectedRole === 'CONSULTANT'
                ? 'Approved consultants receive a single-use password reset link via email.'
                : 'Administrators receive a single-use password reset link via staff email.'}
          </p>
        </div>

        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium text-charcoal">
            Account type
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {ROLE_OPTIONS.map((option) => {
              const active = selectedRole === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleRoleSelect(option.value)}
                  aria-pressed={active}
                  disabled={submitting || requestingOtp || verifyingOtp}
                  className={cn(
                    'rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-60',
                    active
                      ? 'border-forest bg-forest text-white'
                      : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
                  )}
                >
                  <span className="block text-sm font-bold">{option.label}</span>
                  <span
                    className={cn(
                      'mt-0.5 block text-[11px] leading-tight',
                      active ? 'text-white/85' : 'text-charcoal-muted',
                    )}
                  >
                    {option.hint}
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <ErrorBanner message={error} />

        {isFarmerRole ? (
          farmerCompleted ? (
            <div className="space-y-4">
              <Alert variant="success" title="Password updated">
                Your farmer account password has been updated. Please sign in
                with your new password.
              </Alert>
              <Button size="lg" className="w-full" asChild>
                <Link to="/login">Go to login</Link>
              </Button>
            </div>
          ) : (
            <form
              onSubmit={handleFarmerResetSubmit}
              className="space-y-4"
              noValidate
            >
              <div className="rounded-xl border border-border-subtle bg-surface p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-forest" />
                    <span className="text-sm font-semibold text-charcoal">
                      1. Verify registered phone number
                    </span>
                  </div>
                  <span data-testid="recovery-phone-status">
                    {isPhoneVerified ? (
                      <Badge variant="confirmed">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Verified</span>
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Not verified</Badge>
                    )}
                  </span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Label htmlFor="forgot-phone">Bangladeshi phone number</Label>
                    <Input
                      id="forgot-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="01711-000101 or +8801711000101"
                      value={phoneNumber}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      required
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleRequestOtp()}
                    disabled={
                      requestingOtp ||
                      verifyingOtp ||
                      resendCooldownSeconds > 0 ||
                      !normalizedPhone
                    }
                    className="shrink-0"
                  >
                    {requestingOtp
                      ? 'Sending...'
                      : resendCooldownSeconds > 0
                        ? `Resend in ${resendCooldownSeconds}s`
                        : otpRequestedPhone
                          ? 'Resend OTP'
                          : 'Send recovery OTP'}
                  </Button>
                </div>

                {otpError && <ErrorBanner message={otpError} />}
                {otpNotice && !otpError && (
                  <p className="text-xs text-forest font-medium">{otpNotice}</p>
                )}
                {isOtpExpired && !isPhoneVerified && (
                  <p className="text-xs text-amber-800">
                    The current OTP has expired. Please request a new code.
                  </p>
                )}

                {IS_MOCK_API_ENABLED &&
                  !import.meta.env.PROD &&
                  simulatedOtpCode && (
                    <div
                      data-testid="simulated-recovery-otp"
                      className="rounded-lg border border-border-strong bg-ivory px-3 py-2 text-xs text-charcoal"
                    >
                      <span className="font-semibold">
                        Simulated OTP (dev mock mode only — SMS not sent):
                      </span>{' '}
                      <code className="font-mono font-bold text-forest">
                        {simulatedOtpCode}
                      </code>
                    </div>
                  )}

                {otpRequestedPhone && !isPhoneVerified && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <Label htmlFor="forgot-otp">6-digit OTP code</Label>
                      <Input
                        id="forgot-otp"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="123456"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      onClick={() => void handleVerifyOtp()}
                      disabled={
                        verifyingOtp ||
                        requestingOtp ||
                        !/^\d{6}$/.test(otpCode.trim())
                      }
                      className="shrink-0"
                    >
                      {verifyingOtp ? 'Verifying...' : 'Verify OTP'}
                    </Button>
                  </div>
                )}
              </div>

              {isPhoneVerified && (
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="forgot-new-password">
                      New password (8 characters or more)
                    </Label>
                    <div className="relative">
                      <Input
                        id="forgot-new-password"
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
                          showNewPassword ? 'Hide password' : 'Show password'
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
                    <Label htmlFor="forgot-confirm-password">
                      Confirm new password
                    </Label>
                    <div className="relative">
                      <Input
                        id="forgot-confirm-password"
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

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    disabled={submitting}
                  >
                    {submitting ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Updating password...</span>
                      </>
                    ) : (
                      <span>Update password</span>
                    )}
                  </Button>
                </div>
              )}

              <p className="text-center text-sm text-charcoal-muted">
                Remembered your password?{' '}
                <Link
                  to="/login"
                  className="font-semibold text-forest underline underline-offset-4"
                >
                  Back to login
                </Link>
              </p>
            </form>
          )
        ) : emailResponse ? (
          <div className="space-y-4">
            <Alert variant="success" title="Reset instructions requested">
              {emailResponse.message}
            </Alert>
            {IS_MOCK_API_ENABLED &&
              !import.meta.env.PROD &&
              emailResponse.simulatedResetToken && (
                <div
                  data-testid="simulated-email-reset-box"
                  className="rounded-xl border border-border-strong bg-surface p-3.5 text-xs text-charcoal space-y-2"
                >
                  <p className="font-semibold">
                    Mock development preview (no real email was sent)
                  </p>
                  <p className="text-charcoal-muted">
                    Use this single-use reset link for local testing:
                  </p>
                  <Link
                    to={`/reset-password?token=${encodeURIComponent(
                      emailResponse.simulatedResetToken,
                    )}`}
                    className="inline-block font-semibold text-forest underline underline-offset-4"
                  >
                    Open reset password form
                  </Link>
                </div>
              )}
            <Button variant="outline" className="w-full" asChild>
              <Link to={returnLoginPath}>Back to login</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="forgot-email">
                {selectedRole === 'ADMIN' ? 'Staff email' : 'Email'}
              </Label>
              <Input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <p className="mt-1.5 text-xs text-charcoal-muted">
                Email recovery applies to consultant and administrator accounts.
                Farmers recover access using the Farmer phone OTP tab above.
              </p>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={submitting}
            >
              {submitting ? 'Sending instructions...' : 'Send reset instructions'}
            </Button>

            <p className="text-center text-sm text-charcoal-muted">
              Remembered your password?{' '}
              <Link
                to={returnLoginPath}
                className="font-semibold text-forest underline underline-offset-4"
              >
                Back to login
              </Link>
            </p>
          </form>
        )}
      </div>
    </AuthLayout>
  )
}
