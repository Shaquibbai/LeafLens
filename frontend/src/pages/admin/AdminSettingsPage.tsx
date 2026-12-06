import {
  ArrowLeft,
  Camera,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { UserAvatar } from '../../components/common/UserAvatar'
import { Alert } from '../../components/ui/alert'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import {
  isValidEmail,
  validateAuthenticatedPasswordChange,
  validateAvatarImageFile,
} from '../../lib/validators'
import { IS_MOCK_API_ENABLED } from '../../services/apiClient'
import { userService } from '../../services/userService'
import type { AuthUser } from '../../types/auth'

export function AdminSettingsPage() {
  useDocumentTitle('Admin account settings')
  const { user, setUser } = useAuth()

  if (!user || user.role !== 'ADMIN') return null

  return (
    <AdminSettingsContent key={user.id} user={user} setUser={setUser} />
  )
}

function AdminSettingsContent({
  user,
  setUser,
}: {
  user: AuthUser
  setUser: (user: AuthUser) => void
}) {
  // Profile photo state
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

  // Staff identity state
  const [nameDraft, setNameDraft] = useState<string | undefined>(undefined)
  const name = nameDraft ?? user.name
  const [nameError, setNameError] = useState<string | null>(null)
  const [nameSaved, setNameSaved] = useState(false)
  const [savingName, setSavingName] = useState(false)
  const nameSubmitLockRef = useRef(false)

  // Verified email change state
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

  // Account security (password change) state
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

  async function handleIdentitySubmit(event: FormEvent) {
    event.preventDefault()
    if (nameSubmitLockRef.current || savingName) return
    setNameError(null)
    setNameSaved(false)

    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setNameError('Display name must be at least 2 characters.')
      return
    }

    nameSubmitLockRef.current = true
    setSavingName(true)
    try {
      const updated = await userService.updateMe({ name: trimmedName })
      setUser(updated)
      setNameDraft(undefined)
      setNameSaved(true)
    } catch (err) {
      setNameError(
        err instanceof Error ? err.message : 'Unable to update staff name.',
      )
    } finally {
      nameSubmitLockRef.current = false
      setSavingName(false)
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
      setEmailChangeError('Please enter a valid staff email address.')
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
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Unable to change password.',
      )
    } finally {
      passwordSubmitLockRef.current = false
      setSavingPassword(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/admin"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-forest underline-offset-4 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to overview</span>
      </Link>

      <div>
        <h1 className="font-editorial text-3xl font-bold text-charcoal">
          Administrator account settings
        </h1>
        <p className="mt-1 text-sm text-charcoal-muted">
          Manage your profile photo, staff display name, verified email address, and password.
        </p>
      </div>

      {/* A. Profile photo */}
      <section
        data-testid="admin-avatar-settings-section"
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
          {pendingAvatarPreview && <Badge variant="neutral">Preview ready</Badge>}
        </div>

        <ErrorBanner message={avatarError} />
        {avatarSuccess && <Alert variant="success">{avatarSuccess}</Alert>}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div data-testid="admin-settings-avatar-preview">
              <UserAvatar
                name={user.name}
                avatarUrl={pendingAvatarPreview?.url ?? user.avatarUrl}
                size="lg"
                tone="solid"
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
                  ? 'Review your preview, then click Save photo to update your staff header.'
                  : 'Shown in the administration header.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={avatarFileInputRef}
              id="admin-avatar-file-input"
              data-testid="admin-avatar-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleAvatarFileChange(e)}
              className="sr-only"
              aria-label="Choose staff profile photo"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => avatarFileInputRef.current?.click()}
              disabled={savingAvatar || removingAvatar}
            >
              <Camera className="h-4 w-4" />
              <span>
                {user.avatarUrl || pendingAvatarFile
                  ? 'Replace photo'
                  : 'Choose photo'}
              </span>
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

      {/* B. Staff identity & verified email */}
      <section
        data-testid="admin-identity-section"
        className="rounded-xl border border-border-subtle bg-surface p-6 shadow-(--ll-shadow-card) space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-bold text-charcoal">
            Staff identity
          </h2>
          <Badge variant="confirmed">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Administrator</span>
          </Badge>
        </div>

        <ErrorBanner message={nameError} />
        {nameSaved && <Alert variant="success">Staff display name updated.</Alert>}
        {emailChangeSuccess && (
          <Alert variant="success">{emailChangeSuccess}</Alert>
        )}

        <form onSubmit={handleIdentitySubmit} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="admin-settings-name">Full name</Label>
            <Input
              id="admin-settings-name"
              value={name}
              onChange={(e) => {
                setNameDraft(e.target.value)
                setNameSaved(false)
                setNameError(null)
              }}
              required
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <Label htmlFor="admin-settings-email">Staff email address</Label>
              <button
                type="button"
                onClick={() => {
                  setShowEmailChange((prev) => !prev)
                  setEmailChangeError(null)
                  setEmailChangeSuccess(null)
                }}
                className="text-xs font-semibold text-forest underline-offset-4 hover:underline cursor-pointer"
              >
                {showEmailChange ? 'Cancel' : 'Change email'}
              </button>
            </div>
            <Input
              id="admin-settings-email"
              value={user.email ?? ''}
              disabled
            />
            <p className="mt-1 text-xs text-charcoal-muted">
              Used for administrator sign-in and password recovery. Changing your staff email requires verification.
            </p>
          </div>

          {showEmailChange && (
            <div
              id="admin-email-change-panel"
              data-testid="admin-email-change-panel"
              className="rounded-xl border border-border-strong bg-ivory p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-forest" />
                <span className="text-sm font-semibold text-charcoal">
                  Verify new staff email address
                </span>
              </div>

              <ErrorBanner message={emailChangeError} />
              {emailRequestNotice && (
                <Alert variant="success">{emailRequestNotice}</Alert>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label htmlFor="admin-new-email-input">New email address</Label>
                  <Input
                    id="admin-new-email-input"
                    type="email"
                    placeholder="staff@leaflens.demo"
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
                  {requestingEmailChange
                    ? 'Requesting...'
                    : 'Request verification'}
                </Button>
              </div>

              {IS_MOCK_API_ENABLED && !import.meta.env.PROD && emailSimToken && (
                <div
                  data-testid="admin-email-change-simulated-token"
                  className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-charcoal break-all"
                >
                  <span className="font-semibold">
                    Simulated verification token (dev mock mode only — email not sent):
                  </span>{' '}
                  <code className="font-mono font-bold text-forest">
                    {emailSimToken}
                  </code>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label htmlFor="admin-email-change-token">
                    Email verification token
                  </Label>
                  <Input
                    id="admin-email-change-token"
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

          <Button type="submit" disabled={savingName}>
            {savingName ? 'Saving...' : 'Save name'}
          </Button>
        </form>
      </section>

      {/* C. Account security (password change) */}
      <section
        data-testid="admin-password-section"
        className="rounded-xl border border-border-subtle bg-surface p-6 shadow-(--ll-shadow-card) space-y-4"
      >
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
            <Label htmlFor="admin-current-password">Current password</Label>
            <div className="relative">
              <Input
                id="admin-current-password"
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
            <Label htmlFor="admin-new-password">
              New password (8 characters or more)
            </Label>
            <div className="relative">
              <Input
                id="admin-new-password"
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
            <Label htmlFor="admin-confirm-new-password">
              Confirm new password
            </Label>
            <div className="relative">
              <Input
                id="admin-confirm-new-password"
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
