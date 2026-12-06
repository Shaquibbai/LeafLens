import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import loginHeroImg from '../../assets/photos/login-hero.jpg'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { Separator } from '../../components/ui/separator'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { AuthLayout } from '../../layouts/AuthLayout'
import { normalizeBangladeshPhoneNumber } from '../../lib/phone'
import { cn } from '../../lib/utils'
import { isValidEmail } from '../../lib/validators'
import { DEMO_LOGIN_HINT_PASSWORD, SEED_USERS } from '../../mocks/seedUsers'
import { ApiClientError, IS_MOCK_API_ENABLED } from '../../services/apiClient'
import { resolvePostLoginDestination } from '../../routes/routeAuthorization'
import type { UserRole } from '../../types/auth'

const ROLE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  { value: 'FARMER', label: 'Farmer', hint: 'Phone number' },
  { value: 'CONSULTANT', label: 'Consultant', hint: 'Email' },
  { value: 'ADMIN', label: 'Admin', hint: 'Staff email' },
]

const DEMO_ACCOUNT_IDS_BY_ROLE: Record<UserRole, string[]> = {
  FARMER: ['user-farmer-karim', 'user-farmer-rahima'],
  CONSULTANT: ['user-consultant-nusrat', 'user-consultant-tanvir'],
  ADMIN: ['user-admin-staff'],
}

function getSafeLoginErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    return err.message
  }
  if (err instanceof Error && err.message.trim()) {
    const msg = err.message.trim()
    if (/pbkdf2|digest|stack|token|mock/i.test(msg)) {
      return 'Unable to log in right now. Please try again.'
    }
    return msg
  }
  return 'Unable to log in right now. Please try again.'
}

export function LoginPage() {
  useDocumentTitle('Log in')
  const { login, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const rawRedirectFrom = (location.state as { from?: unknown } | null)?.from

  const [selectedRole, setSelectedRole] = useState<UserRole>('FARMER')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submitLockRef = useRef(false)

  const isFarmerRole = selectedRole === 'FARMER'

  function handleRoleSelect(nextRole: UserRole) {
    if (nextRole === selectedRole || submitLockRef.current) return
    setSelectedRole(nextRole)
    setPassword('')
    setError(null)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitLockRef.current || submitting) return
    setError(null)

    if (isFarmerRole) {
      if (!phoneNumber.trim()) {
        setError('Please enter your Bangladeshi phone number.')
        return
      }
      const normalizedPhone = normalizeBangladeshPhoneNumber(phoneNumber)
      if (!normalizedPhone) {
        setError(
          'Please enter a valid Bangladeshi phone number (e.g. 01711000101 or +8801711000101).',
        )
        return
      }
      if (!password) {
        setError('Please enter your password.')
        return
      }

      submitLockRef.current = true
      setSubmitting(true)
      try {
        const authenticatedUser = await login(
          {
            phoneNumber: normalizedPhone,
            password,
          },
          { expectedRole: 'FARMER' },
        )
        if (authenticatedUser.role !== 'FARMER') {
          await logout()
          setPassword('')
          setError('Only farmer accounts can sign in using a phone number here.')
          return
        }
        const destination = resolvePostLoginDestination(
          authenticatedUser,
          rawRedirectFrom,
        )
        navigate(destination, { replace: true })
      } catch (err) {
        setPassword('')
        setError(getSafeLoginErrorMessage(err))
      } finally {
        submitLockRef.current = false
        setSubmitting(false)
      }
      return
    }

    if (!email.trim()) {
      setError('Please enter your email address.')
      return
    }
    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.')
      return
    }
    if (!password) {
      setError('Please enter your password.')
      return
    }

    submitLockRef.current = true
    setSubmitting(true)
    try {
      const authenticatedUser = await login(
        {
          email: email.trim(),
          password,
        },
        { expectedRole: selectedRole },
      )

      if (selectedRole === 'CONSULTANT' && authenticatedUser.role !== 'CONSULTANT') {
        await logout()
        setPassword('')
        setError(
          authenticatedUser.role === 'ADMIN'
            ? 'This email belongs to an administrator account. Select Admin or use the Administrator login page.'
            : 'Only approved consultant accounts can sign in under Consultant.',
        )
        return
      }

      if (selectedRole === 'ADMIN' && authenticatedUser.role !== 'ADMIN') {
        await logout()
        setPassword('')
        setError('Access denied: only administrator accounts can sign in under Admin.')
        return
      }

      const destination = resolvePostLoginDestination(
        authenticatedUser,
        rawRedirectFrom,
      )
      navigate(destination, { replace: true })
    } catch (err) {
      setPassword('')
      setError(getSafeLoginErrorMessage(err))
    } finally {
      submitLockRef.current = false
      setSubmitting(false)
    }
  }

  const demoAccounts = DEMO_ACCOUNT_IDS_BY_ROLE[selectedRole]
    .map((id) => SEED_USERS.find((u) => u.id === id))
    .filter((u): u is (typeof SEED_USERS)[number] => Boolean(u))

  function fillDemoAccount(account: (typeof SEED_USERS)[number]) {
    if (submitLockRef.current) return
    if (account.role === 'FARMER') {
      setPhoneNumber(account.phoneNumber ?? '')
    } else {
      setEmail(account.email)
    }
    setPassword(DEMO_LOGIN_HINT_PASSWORD)
    setError(null)
  }

  return (
    <AuthLayout
      heroImageSrc={loginHeroImg}
      heroImageAlt="Bangladeshi farmers transplanting young rice seedlings in a paddy field"
      quoteTitle="One field notices. Every field learns."
      quoteBody="Share what you see on your crops, hear from other farmers, and get assessments from verified consultants."
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-charcoal">
            Welcome back, neighbour
          </h1>
          <p className="mt-1.5 text-sm text-charcoal-muted">
            {isFarmerRole
              ? 'Sign in with your Bangladeshi phone number to join field discussions.'
              : selectedRole === 'CONSULTANT'
                ? 'Approved consultants sign in with their registered email address.'
                : 'Platform administrators sign in with their staff email address.'}
          </p>
        </div>

        <ErrorBanner message={error} />

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
                    disabled={submitting}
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

          {isFarmerRole ? (
            <div>
              <Label htmlFor="login-phone">Phone number</Label>
              <Input
                id="login-phone"
                type="tel"
                autoComplete="tel"
                placeholder="01711-000101 or +8801711000101"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
              />
            </div>
          ) : (
            <div>
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          )}

          <div>
            <Label htmlFor="login-password">Password</Label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-charcoal-muted hover:text-charcoal cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Logging in...</span>
              </>
            ) : (
              <span>Log in</span>
            )}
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

        <div className="text-center">
          <p className="text-sm text-charcoal-muted">
            New to LeafLens?{' '}
            <Link
              to="/register"
              className="font-semibold text-forest underline underline-offset-4"
            >
              Create an account
            </Link>
          </p>
        </div>

        {IS_MOCK_API_ENABLED && demoAccounts.length > 0 && (
          <div className="rounded-xl border border-border-subtle bg-surface p-3.5 text-xs text-charcoal-muted">
            <p className="font-semibold text-charcoal">
              Demo mode accounts ({ROLE_OPTIONS.find((r) => r.value === selectedRole)?.label})
            </p>
            <p className="mt-0.5">
              Quick-fill a seeded sample account (password is kept in memory only):
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {demoAccounts.map((account) => (
                <button
                  key={account.id}
                  type="button"
                  onClick={() => fillDemoAccount(account)}
                  disabled={submitting}
                  className="rounded-md border border-border-strong bg-ivory px-2.5 py-1 font-medium text-charcoal hover:bg-forest-soft cursor-pointer disabled:opacity-60"
                >
                  {account.name} (
                  {account.role === 'FARMER' ? account.phoneNumber : account.email})
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </AuthLayout>
  )
}
