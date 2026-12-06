import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Separator } from '../../components/ui/separator'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { AuthLayout } from '../../layouts/AuthLayout'
import { isValidEmail } from '../../lib/validators'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../mocks/seedUsers'
import { resolvePostLoginDestination } from '../../routes/routeAuthorization'
import { ApiClientError, IS_MOCK_API_ENABLED } from '../../services/apiClient'

export function AdminLoginPage() {
  useDocumentTitle('Administrator login')
  const { login, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const rawRedirectFrom = (location.state as { from?: unknown } | null)?.from

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    if (!isValidEmail(email)) {
      setError('Please enter a valid staff email address.')
      return
    }
    if (!password) {
      setError('Please enter your password.')
      return
    }

    setSubmitting(true)
    try {
      const authenticatedUser = await login(
        { email: email.trim(), password },
        { expectedRole: 'ADMIN' },
      )
      if (authenticatedUser.role !== 'ADMIN') {
        await logout()
        setPassword('')
        setError(
          'Access denied: only administrator accounts can sign in here. Farmers and consultants should use the community login.',
        )
        return
      }
      navigate(resolvePostLoginDestination(authenticatedUser, rawRedirectFrom), {
        replace: true,
      })
    } catch (err) {
      setPassword('')
      if (err instanceof ApiClientError && err.code === 'ROLE_MISMATCH') {
        setError(
          'Access denied: only administrator accounts can sign in here. Farmers and consultants should use the community login.',
        )
      } else {
        setError(
          err instanceof Error ? err.message : 'Unable to sign in as administrator.',
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout mode="admin">
      <div className="space-y-5">
        <div>
          <h1 className="font-editorial text-2xl font-bold text-charcoal">
            Administrator login
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            For platform staff only. Farmers and consultants use the community login.
          </p>
        </div>

        <ErrorBanner message={error} />

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="admin-email">Email</Label>
            <Input
              id="admin-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="admin-password">Password</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Log in as administrator'}
          </Button>
        </form>

        <div className="text-center">
          <Link
            to="/forgot-password"
            className="text-sm font-medium text-forest underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Separator />

        <div className="flex items-center justify-between gap-2 text-sm">
          <Link
            to="/login"
            className="font-medium text-forest underline underline-offset-4"
          >
            Back to community login
          </Link>

          {IS_MOCK_API_ENABLED && (
            <button
              type="button"
              onClick={() => {
                setEmail('admin@leaflens.demo')
                setPassword(DEMO_LOGIN_HINT_PASSWORD)
                setError(null)
              }}
              className="rounded-md border border-border-strong bg-ivory px-2.5 py-1 text-xs font-medium text-charcoal hover:bg-forest-soft cursor-pointer"
            >
              Fill demo admin
            </button>
          )}
        </div>
      </div>
    </AuthLayout>
  )
}
