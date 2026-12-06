import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import loginHeroImg from '../../assets/photos/login-hero.jpg'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { Alert } from '../../components/ui/alert'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { AuthLayout } from '../../layouts/AuthLayout'
import { validatePassword } from '../../lib/validators'
import { IS_MOCK_API_ENABLED } from '../../services/apiClient'
import { authService } from '../../services/authService'

export function ResetPasswordPage() {
  useDocumentTitle('Set new password')
  const [searchParams] = useSearchParams()
  const initialUrlToken = searchParams.get('token') ?? ''

  const [token, setToken] = useState(initialUrlToken)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [completedLoginPath, setCompletedLoginPath] = useState<
    '/login' | '/admin/login' | null
  >(null)
  const [completedMessage, setCompletedMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submitLockRef = useRef(false)

  useEffect(() => {
    const trimmed = initialUrlToken.trim()
    if (!IS_MOCK_API_ENABLED || !trimmed) {
      return
    }

    let cancelled = false
    authService
      .validateEmailResetToken(trimmed)
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'This password reset link is invalid or has expired.',
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [initialUrlToken])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitLockRef.current || submitting) return
    setError(null)

    if (!token.trim()) {
      setError('Please enter the reset token from your email.')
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
      const response = await authService.resetPassword({
        token: token.trim(),
        newPassword,
      })
      setNewPassword('')
      setConfirmPassword('')
      setCompletedMessage(response.message)
      setCompletedLoginPath(response.targetLoginPath ?? '/login')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.')
    } finally {
      submitLockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      heroImageSrc={loginHeroImg}
      heroImageAlt="Bangladeshi farmers working in a rice paddy field"
      quoteTitle="Choose a strong new password."
      quoteBody="Protect your account with at least 8 characters and avoid reusing old passwords."
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal">
            Set a new password
          </h1>
          <p className="mt-1.5 text-sm text-charcoal-muted">
            Enter your single-use reset token and choose a new password.
          </p>
        </div>

        <ErrorBanner message={error} />

        {completedLoginPath ? (
          <div className="space-y-4">
            <Alert variant="success" title="Password updated">
              {completedMessage ??
                'Your password has been reset. You can now log in with your new password.'}
            </Alert>
            <Button size="lg" className="w-full" asChild>
              <Link to={completedLoginPath}>
                {completedLoginPath === '/admin/login'
                  ? 'Go to administrator login'
                  : 'Go to login'}
              </Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="reset-token">Reset token</Label>
              <Input
                id="reset-token"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value)
                  if (error) setError(null)
                }}
                placeholder="Paste your reset token"
                required
              />
            </div>

            <div>
              <Label htmlFor="reset-password">
                New password (8 characters or more)
              </Label>
              <div className="relative">
                <Input
                  id="reset-password"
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
              <Label htmlFor="reset-confirm">Confirm new password</Label>
              <div className="relative">
                <Input
                  id="reset-confirm"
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

            <div className="flex items-center justify-between text-sm text-charcoal-muted">
              <Link
                to="/forgot-password"
                className="font-medium text-forest underline underline-offset-4"
              >
                Request a new reset link
              </Link>
              <Link
                to="/login"
                className="font-semibold text-forest underline underline-offset-4"
              >
                Back to login
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  )
}
