import { getCropById } from '../constants/crops'
import { DISEASES } from '../constants/diseases'
import {
  getDistrictById,
  getDivisionById,
  getUpazilaById,
} from '../constants/locations'
import { isUnconfirmedStatus } from '../constants/statuses'
import { normalizeBangladeshPhoneNumber } from '../lib/phone'
import { generatePostHeading } from '../lib/postTitle'
import {
  isValidEmail,
  validateAuthenticatedPasswordChange,
  validateAvatarImageFile,
  validatePassword,
} from '../lib/validators'
import {
  ApiClientError,
  getStoredAccessToken,
  IS_MOCK_API_ENABLED,
  setStoredAccessToken,
} from '../services/apiClient'
import type {
  AdminApplicationListFilters,
  AdminAuditLogEntry,
  AdminAuditLogFilters,
  AdminManagedUser,
  AdminModerationActionRecord,
  AdminModerationFilters,
  AdminModerationTargetDetail,
  AdminOverviewStats,
  AdminReportListFilters,
  AdminUserDetail,
  AdminUserListFilters,
  FlaggedContentItem,
  ModerationTargetActionPayload,
  ReviewConsultantApplicationPayload,
  UpdateUserStatusPayload,
} from '../types/admin'
import type {
  AuthSession,
  AuthUser,
  ChangePasswordPayload,
  ConfirmEmailChangePayload,
  ConfirmPhoneChangePayload,
  ConsultantApplicationPayload,
  ConsultantApplicationReceipt,
  ContactChangeResponse,
  ForgotPasswordResponse,
  LoginPayload,
  PhoneVerificationPurpose,
  PublicUserProfile,
  RegisterFarmerPayload,
  RequestEmailChangePayload,
  RequestEmailChangeResponse,
  RequestPhoneOtpPayload,
  RequestPhoneOtpResponse,
  ResetFarmerPasswordPayload,
  ResetPasswordResponse,
  UpdateProfilePayload,
  UserSummary,
  VerifyPhoneOtpPayload,
  VerifyPhoneOtpResponse,
} from '../types/auth'
import type { PaginatedResponse } from '../types/common'
import type {
  ActiveConsultantSummary,
  AssessPostPayload,
  ConfirmPostPayload,
  ConsultantApplication,
  ConsultantHistoryItem,
  ConsultantQueueFilters,
  ConsultantQueueItem,
  ConsultantWorkspaceOverview,
} from '../types/consultant'
import type {
  ConsultantAssessment,
  ConsultantConfirmation,
  CreatePostPayload,
  LocalRegionSummary,
  Post,
  PostComment,
  PostDetail,
  PostFilters,
  PostImage,
  PostStatusHistoryEntry,
  ReportContentPayload,
  UpdatePostPayload,
} from '../types/post'
import { avatarStorage, compactAvatarBlob } from './avatarStorage'
import {
  clearMockSession,
  MOCK_SESSION_STORAGE_KEY,
  readMockSession,
  writeMockSession,
} from './mockSession'
import {
  SEED_ASSESSMENTS,
  SEED_AUDIT_LOGS,
  SEED_COMMENTS,
  SEED_CONFIRMATIONS,
  SEED_CONTENT_FLAGS,
  SEED_POSTS,
  SEED_STATUS_HISTORY,
  type StoredCommentRecord,
  type StoredPostRecord,
  type StoredReportRecord,
} from './seedPosts'
import {
  DEMO_LOGIN_HINT_PASSWORD,
  SEED_CONSULTANT_APPLICATIONS,
  SEED_USERS,
} from './seedUsers'

export const MOCK_STATE_STORAGE_KEY = 'leaflens_mock_state_v6'
export { MOCK_SESSION_STORAGE_KEY }

interface MockPhoneOtpChallenge {
  id: string
  phoneNumber: string
  purpose: PhoneVerificationPurpose
  userId?: string | null
  codeDigest: string
  attempts: number
  maxAttempts: number
  createdAt: string
  expiresAt: string
  resendAvailableAt: string
  invalidatedAt: string | null
  verifiedAt: string | null
}

interface MockPhoneVerificationToken {
  id: string
  tokenDigest: string
  challengeId: string
  phoneNumber: string
  purpose: PhoneVerificationPurpose
  userId?: string | null
  createdAt: string
  expiresAt: string
  consumedAt: string | null
  invalidatedAt: string | null
}

interface MockEmailPasswordResetToken {
  id: string
  tokenDigest: string
  userId: string
  role: 'CONSULTANT' | 'ADMIN'
  email: string
  createdAt: string
  expiresAt: string
  consumedAt: string | null
  invalidatedAt: string | null
}

interface MockEmailVerificationToken {
  id: string
  tokenDigest: string
  userId: string
  newEmail: string
  purpose: 'EMAIL_CHANGE'
  createdAt: string
  expiresAt: string
  consumedAt: string | null
  invalidatedAt: string | null
}

interface PersistedMockState {
  users: AuthUser[]
  consultantApplications: ConsultantApplication[]
  posts: StoredPostRecord[]
  comments: StoredCommentRecord[]
  confirmations: ConsultantConfirmation[]
  assessments: ConsultantAssessment[]
  statusHistory: PostStatusHistoryEntry[]
  reports: StoredReportRecord[]
  moderationActions: AdminModerationActionRecord[]
  auditLogs: AdminAuditLogEntry[]
  activeUserId: string | null
  savedPostIdsByUser: Record<string, string[]>
  /**
   * Isolated mock-mode salted PBKDF2-SHA256 credential digests (`email -> digest`).
   * Used for CONSULTANT and ADMIN accounts (and legacy pre-phone records).
   * Never plaintext, never exposed via any user/application/admin API object,
   * and strictly unused when VITE_USE_MOCK_API=false.
   */
  credentialDigestsByEmail: Record<string, string>
  /**
   * Isolated mock-mode salted PBKDF2-SHA256 credential digests (`+8801XXXXXXXXX -> digest`).
   * Used for FARMER accounts keyed by normalized phone number.
   */
  credentialDigestsByPhone: Record<string, string>
  phoneOtpChallenges: MockPhoneOtpChallenge[]
  phoneVerificationTokens: MockPhoneVerificationToken[]
  emailPasswordResetTokens: MockEmailPasswordResetToken[]
  emailVerificationTokens: MockEmailVerificationToken[]
  sessionVersionByUser: Record<string, number>
  /**
   * Lightweight timestamp markers (`userId -> updatedAt ISO`) for binary profile
   * avatars persisted in IndexedDB (never storing large image binaries in localStorage).
   */
  avatarUpdatedAtByUser: Record<string, string>
}

/**
 * Session-scoped object URLs (`applicationId -> blob:...`) created from files uploaded
 * during the current browser session. Metadata only (no binary data URLs) is stored in localStorage.
 */
const sessionDocumentObjectUrls = new Map<string, string>()

const MOCK_PBKDF2_ITERATIONS = 15000
const MOCK_OTP_EXPIRY_MS = 5 * 60 * 1000 // 5 minutes
const MOCK_OTP_RESEND_COOLDOWN_MS = 60 * 1000 // 60 seconds
const MOCK_OTP_MAX_ATTEMPTS = 5
const MOCK_VERIFICATION_TOKEN_EXPIRY_MS = 10 * 60 * 1000 // 10 minutes
const MOCK_EMAIL_RESET_TOKEN_EXPIRY_MS = 15 * 60 * 1000 // 15 minutes
const MOCK_EMAIL_CHANGE_TOKEN_EXPIRY_MS = 15 * 60 * 1000 // 15 minutes
const MOCK_STATE_LOCK_NAME = 'leaflens_mock_state_v6_lock'

let mockStateQueue: Promise<void> = Promise.resolve()

/**
 * Serializes critical read-validate-mutate-save sections in the mock store.
 * Uses an in-process FIFO promise mutex and layers the Web Locks API when available
 * (explicitly falling back to the in-process mutex when Web Locks is unsupported).
 */
async function withInProcessMockLock<T>(operation: () => Promise<T>): Promise<T> {
  const run = mockStateQueue.then(operation, operation)
  mockStateQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function withMockStateLock<T>(operation: () => Promise<T>): Promise<T> {
  return withInProcessMockLock(async () => {
    const lockManager = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (!lockManager || typeof lockManager.request !== 'function') {
      return operation()
    }
    return lockManager.request(MOCK_STATE_LOCK_NAME, () => operation()).catch((err) => {
      if (err instanceof DOMException && err.name === 'SecurityError') {
        return operation()
      }
      throw err
    })
  })
}

function generateRandomSixDigitOtp(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    return String(100000 + (arr[0] % 900000))
  }
  return String(Math.floor(100000 + Math.random() * 900000))
}

function generateOpaqueSecret(byteLength = 16): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteLength)
    crypto.getRandomValues(bytes)
    return bytesToHex(bytes)
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBytes(hex: string): Uint8Array {
  const pairs = hex.match(/.{1,2}/g) ?? []
  return new Uint8Array(pairs.map((byte) => parseInt(byte, 16)))
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function computeFallbackFnv1aDigest(plainPassword: string): string {
  let hash = 2166136261
  for (let i = 0; i < plainPassword.length; i++) {
    hash ^= plainPassword.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `fallback$fnv1a$${plainPassword.length}$${(hash >>> 0).toString(16)}`
}

async function hashMockPassword(plainPassword: string): Promise<string> {
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const salt = new Uint8Array(16)
    crypto.getRandomValues(salt)
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(plainPassword),
      'PBKDF2',
      false,
      ['deriveBits'],
    )
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: MOCK_PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256,
    )
    return `pbkdf2$sha256$${MOCK_PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derivedBits))}`
  }

  return computeFallbackFnv1aDigest(plainPassword)
}

async function verifyMockPasswordDigest(
  plainPassword: string,
  storedDigest: string,
): Promise<boolean> {
  const parts = storedDigest.split('$')
  if (
    parts.length === 5 &&
    parts[0] === 'pbkdf2' &&
    parts[1] === 'sha256' &&
    typeof crypto !== 'undefined' &&
    crypto.subtle
  ) {
    const iterations = Number(parts[2])
    const salt = hexToBytes(parts[3])
    const expectedHex = parts[4]
    if (!Number.isFinite(iterations) || iterations < 1 || salt.length === 0) return false
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(plainPassword),
      'PBKDF2',
      false,
      ['deriveBits'],
    )
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256,
    )
    return constantTimeEqual(bytesToHex(new Uint8Array(derivedBits)), expectedHex)
  }
  if (parts.length === 4 && parts[0] === 'fallback' && parts[1] === 'fnv1a') {
    return constantTimeEqual(computeFallbackFnv1aDigest(plainPassword), storedDigest)
  }
  return false
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Unable to read image "${file.name}".`))
    reader.readAsDataURL(file)
  })
}

/**
 * Downscales large browser-selected photographs to a compact JPEG preview
 * so multi-megabyte uploads persist reliably across page reloads within
 * localStorage's ~5 MB origin quota. Falls back cleanly in non-canvas environments.
 */
async function fileToCompactDataUrl(file: File): Promise<string> {
  const rawDataUrl = await fileToDataUrl(file)
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    file.size <= 150 * 1024
  ) {
    return rawDataUrl
  }

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const maxDim = 1024
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(rawDataUrl)
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const compressed = canvas.toDataURL('image/jpeg', 0.8)
        resolve(compressed && compressed.length < rawDataUrl.length ? compressed : rawDataUrl)
      } catch {
        resolve(rawDataUrl)
      }
    }
    img.onerror = () => resolve(rawDataUrl)
    img.src = rawDataUrl
  })
}

function resolveUserAvatarUrl(
  state: PersistedMockState,
  user: AuthUser,
): string | null {
  const avatarUpdatedAt = state.avatarUpdatedAtByUser[user.id]
  if (avatarUpdatedAt) {
    return avatarStorage.getCachedAvatarUrl(user.id, avatarUpdatedAt)
  }
  const raw = typeof user.avatarUrl === 'string' ? user.avatarUrl.trim() : ''
  return raw || null
}

function hydrateAuthUser(state: PersistedMockState, user: AuthUser): AuthUser {
  return {
    ...user,
    avatarUrl: resolveUserAvatarUrl(state, user),
  }
}

function hydrateUserSummaryAvatar(
  state: PersistedMockState,
  summary: UserSummary,
): UserSummary {
  const liveUser = state.users.find((u) => u.id === summary.id)
  return {
    ...summary,
    avatarUrl: liveUser ? resolveUserAvatarUrl(state, liveUser) : summary.avatarUrl ?? null,
  }
}

async function ensureAvatarsHydrated(state: PersistedMockState): Promise<void> {
  if (Object.keys(state.avatarUpdatedAtByUser).length > 0) {
    await avatarStorage.hydrateAvatars(state.avatarUpdatedAtByUser)
  }
}

function toUserSummary(user: AuthUser, state?: PersistedMockState): UserSummary {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    avatarUrl: state ? resolveUserAvatarUrl(state, user) : user.avatarUrl,
    districtId: user.districtId,
    districtName: user.districtName,
    specialization: user.specialization,
    designation: user.designation,
    organization: user.organization,
    yearsExperience: user.yearsExperience,
    serviceDistrictId: user.serviceDistrictId,
    serviceDistrictName: user.serviceDistrictName,
    verifiedAt: user.verifiedAt,
  }
}

function createInitialState(): PersistedMockState {
  return {
    users: SEED_USERS.map((u) => ({ ...u })),
    consultantApplications: SEED_CONSULTANT_APPLICATIONS.map((a) => ({ ...a })),
    posts: SEED_POSTS.map((p) => ({
      ...p,
      images: p.images.map((img) => ({ ...img })),
      helpfulUserIds: [...p.helpfulUserIds],
      seeTooUserIds: [...p.seeTooUserIds],
    })),
    comments: SEED_COMMENTS.map((c) => ({ ...c })),
    confirmations: SEED_CONFIRMATIONS.map((c) => ({ ...c })),
    assessments: SEED_ASSESSMENTS.map((a) => ({ ...a })),
    statusHistory: SEED_STATUS_HISTORY.map((h) => ({ ...h })),
    reports: SEED_CONTENT_FLAGS.map((r) => ({ ...r })),
    moderationActions: [],
    auditLogs: SEED_AUDIT_LOGS.map((entry) => ({ ...entry })),
    activeUserId: null,
    savedPostIdsByUser: {
      'user-farmer-karim': ['LL-2476'],
    },
    credentialDigestsByEmail: {},
    credentialDigestsByPhone: {},
    phoneOtpChallenges: [],
    phoneVerificationTokens: [],
    emailPasswordResetTokens: [],
    emailVerificationTokens: [],
    sessionVersionByUser: {},
    avatarUpdatedAtByUser: {},
  }
}

function reconcileSeedUsers(
  persistedUsers: AuthUser[],
  excludedMissingIds?: ReadonlySet<string>,
): AuthUser[] {
  const seedById = new Map(SEED_USERS.map((seed) => [seed.id, seed]))

  const occupiedPhones = new Set<string>()
  for (const user of persistedUsers) {
    const normalized = user.phoneNumber
      ? normalizeBangladeshPhoneNumber(user.phoneNumber)
      : null
    if (normalized) {
      occupiedPhones.add(normalized)
    }
  }

  const reconciled = persistedUsers.map((user) => {
    const seedUser = seedById.get(user.id)
    if (!seedUser || user.role !== 'FARMER' || seedUser.role !== 'FARMER') {
      return user
    }
    const existingNormalized = user.phoneNumber
      ? normalizeBangladeshPhoneNumber(user.phoneNumber)
      : null
    if (existingNormalized) {
      return user
    }
    const seedPhone = seedUser.phoneNumber
      ? normalizeBangladeshPhoneNumber(seedUser.phoneNumber)
      : null
    if (!seedPhone || occupiedPhones.has(seedPhone)) {
      return user
    }
    occupiedPhones.add(seedPhone)
    return {
      ...user,
      phoneNumber: seedPhone,
    }
  })

  const existingIds = new Set(reconciled.map((u) => u.id))
  const existingEmails = new Set(
    reconciled
      .map((u) => u.email?.trim().toLowerCase())
      .filter((email): email is string => Boolean(email)),
  )

  for (const seedUser of SEED_USERS) {
    if (existingIds.has(seedUser.id) || excludedMissingIds?.has(seedUser.id)) {
      continue
    }
    const seedPhone = seedUser.phoneNumber
      ? normalizeBangladeshPhoneNumber(seedUser.phoneNumber)
      : null
    const seedEmail = seedUser.email?.trim().toLowerCase() || null
    if ((seedPhone && occupiedPhones.has(seedPhone)) || (seedEmail && existingEmails.has(seedEmail))) {
      continue
    }
    reconciled.push({ ...seedUser })
    existingIds.add(seedUser.id)
    if (seedPhone) occupiedPhones.add(seedPhone)
    if (seedEmail) existingEmails.add(seedEmail)
  }

  return reconciled
}

function loadState(): PersistedMockState {
  try {
    const raw = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY)
    if (!raw) return createInitialState()
    const parsed = JSON.parse(raw) as Partial<PersistedMockState>
    if (
      !Array.isArray(parsed.users) ||
      !Array.isArray(parsed.consultantApplications) ||
      !Array.isArray(parsed.posts)
    ) {
      return createInitialState()
    }
    const activeUserId =
      typeof parsed.activeUserId === 'string' ? parsed.activeUserId : null
    const persistedSession = readMockSession()
    const excludedMissingSeedIds = new Set<string>()
    if (activeUserId) excludedMissingSeedIds.add(activeUserId)
    if (persistedSession?.userId) excludedMissingSeedIds.add(persistedSession.userId)
    return {
      users: reconcileSeedUsers(parsed.users, excludedMissingSeedIds),
      consultantApplications: parsed.consultantApplications,
      posts: parsed.posts.map((p) => ({
        ...p,
        deletedBy: p.deletedBy ?? (p.deletedAt ? 'AUTHOR' : null),
      })),
      comments: Array.isArray(parsed.comments)
        ? parsed.comments.map((c) => ({
            ...c,
            deletedBy: c.deletedBy ?? (c.deletedAt ? 'AUTHOR' : null),
          }))
        : [],
      confirmations: Array.isArray(parsed.confirmations) ? parsed.confirmations : [],
      assessments: Array.isArray(parsed.assessments) ? parsed.assessments : [],
      statusHistory: Array.isArray(parsed.statusHistory) ? parsed.statusHistory : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      moderationActions: Array.isArray(parsed.moderationActions) ? parsed.moderationActions : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      activeUserId: typeof parsed.activeUserId === 'string' ? parsed.activeUserId : null,
      savedPostIdsByUser: parsed.savedPostIdsByUser ?? {},
      credentialDigestsByEmail:
        parsed.credentialDigestsByEmail && typeof parsed.credentialDigestsByEmail === 'object'
          ? parsed.credentialDigestsByEmail
          : {},
      credentialDigestsByPhone:
        parsed.credentialDigestsByPhone && typeof parsed.credentialDigestsByPhone === 'object'
          ? parsed.credentialDigestsByPhone
          : {},
      phoneOtpChallenges: Array.isArray(parsed.phoneOtpChallenges)
        ? parsed.phoneOtpChallenges
        : [],
      phoneVerificationTokens: Array.isArray(parsed.phoneVerificationTokens)
        ? parsed.phoneVerificationTokens
        : [],
      emailPasswordResetTokens: Array.isArray(parsed.emailPasswordResetTokens)
        ? parsed.emailPasswordResetTokens
        : [],
      emailVerificationTokens: Array.isArray(parsed.emailVerificationTokens)
        ? parsed.emailVerificationTokens
        : [],
      sessionVersionByUser:
        parsed.sessionVersionByUser && typeof parsed.sessionVersionByUser === 'object'
          ? (parsed.sessionVersionByUser as Record<string, number>)
          : {},
      avatarUpdatedAtByUser:
        parsed.avatarUpdatedAtByUser && typeof parsed.avatarUpdatedAtByUser === 'object'
          ? Object.fromEntries(
              Object.entries(parsed.avatarUpdatedAtByUser).filter(
                (entry): entry is [string, string] =>
                  typeof entry[0] === 'string' &&
                  Boolean(entry[0]) &&
                  typeof entry[1] === 'string' &&
                  Boolean(entry[1]),
              ),
            )
          : {},
    }
  } catch {
    return createInitialState()
  }
}

function saveState(state: PersistedMockState): void {
  try {
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(state))
  } catch (err) {
    throw new ApiClientError({
      status: 507,
      code: 'STORAGE_QUOTA_EXCEEDED',
      message:
        'Browser storage limit reached while saving demo data. Try removing old demo posts or using smaller photos.',
      details: err instanceof Error ? [{ message: err.message }] : undefined,
    })
  }
}

function getUserSessionVersion(state: PersistedMockState, userId: string): number {
  const version = state.sessionVersionByUser[userId]
  return typeof version === 'number' && Number.isInteger(version) && version >= 1
    ? version
    : 1
}

function createMockToken(userId: string, sessionVersion = 1): string {
  return `mock-jwt.${userId}.v${sessionVersion}.${Date.now()}`
}

function extractMockTokenSessionVersion(
  token: string | null,
  userId: string,
): number | null {
  if (!token) return null
  const prefix = `mock-jwt.${userId}.v`
  if (!token.startsWith(prefix)) return null
  const rest = token.slice(prefix.length)
  const dotIdx = rest.indexOf('.')
  if (dotIdx <= 0) return null
  const parsed = Number(rest.slice(0, dotIdx))
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null
}

function isUserEligibleForSession(state: PersistedMockState, user: AuthUser): boolean {
  if (!user || !user.isActive) {
    return false
  }

  if (user.role === 'FARMER') {
    return Boolean(
      user.phoneNumber && normalizeBangladeshPhoneNumber(user.phoneNumber),
    )
  }

  if (user.role === 'CONSULTANT') {
    const email = user.email?.trim().toLowerCase()
    if (!email || !isValidEmail(email)) {
      return false
    }
    if (!user.verifiedAt || Number.isNaN(Date.parse(user.verifiedAt))) {
      return false
    }

    const matchingEmailApps = state.consultantApplications
      .filter((app) => app.applicantEmail.toLowerCase() === email)
      .sort(
        (a, b) =>
          new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
      )
    if (matchingEmailApps.length > 0 && matchingEmailApps[0].status !== 'APPROVED') {
      return false
    }

    return true
  }

  if (user.role === 'ADMIN') {
    return Boolean(user.email && isValidEmail(user.email))
  }

  return false
}

function requireActiveUser(state: PersistedMockState): AuthUser {
  const user = state.users.find((u) => u.id === state.activeUserId)
  if (!user) {
    if (state.activeUserId !== null) {
      state.activeUserId = null
      saveState(state)
    }
    clearMockSession()
    setStoredAccessToken(null)
    throw new ApiClientError({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Please log in to continue.',
    })
  }
  if (!user.isActive) {
    state.activeUserId = null
    saveState(state)
    clearMockSession()
    setStoredAccessToken(null)
    throw new ApiClientError({
      status: 403,
      code: 'ACCOUNT_SUSPENDED',
      message: 'This account has been suspended. Please contact an administrator.',
    })
  }
  if (!isUserEligibleForSession(state, user)) {
    state.activeUserId = null
    saveState(state)
    clearMockSession()
    setStoredAccessToken(null)
    throw new ApiClientError({
      status: 403,
      code: 'SESSION_INVALID',
      message: 'Your session is no longer valid. Please log in again.',
    })
  }
  const currentVersion = getUserSessionVersion(state, user.id)
  const tokenVersion = extractMockTokenSessionVersion(
    getStoredAccessToken(),
    user.id,
  )
  const persistedSession = readMockSession()
  if (
    (tokenVersion !== null && tokenVersion !== currentVersion) ||
    (persistedSession &&
      persistedSession.userId === user.id &&
      (persistedSession.sessionVersion ?? 1) !== currentVersion)
  ) {
    state.activeUserId = null
    saveState(state)
    clearMockSession()
    setStoredAccessToken(null)
    throw new ApiClientError({
      status: 401,
      code: 'SESSION_INVALIDATED',
      message: 'Your session has expired after a password update. Please log in again.',
    })
  }
  return user
}

function resolveActiveViewerId(state: PersistedMockState): string | null {
  if (!state.activeUserId) return null
  const viewer = state.users.find((u) => u.id === state.activeUserId)
  if (!viewer || !isUserEligibleForSession(state, viewer)) return null
  return viewer.id
}

function requireAdminUser(state: PersistedMockState): AuthUser {
  const user = requireActiveUser(state)
  if (user.role !== 'ADMIN') {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'This operation is restricted to administrator accounts.',
    })
  }
  return user
}

function appendAuditLog(
  state: PersistedMockState,
  actor: AuthUser,
  params: {
    action: AdminAuditLogEntry['action']
    entityType: AdminAuditLogEntry['entityType']
    entityId: string
    targetLabel?: string | null
    beforeValue?: string | null
    afterValue?: string | null
    reason?: string | null
    outcome?: string | null
    details: string
    createdAt?: string
  },
): AdminAuditLogEntry {
  const entry: AdminAuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorUserId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    targetLabel: params.targetLabel ?? null,
    beforeValue: params.beforeValue ?? null,
    afterValue: params.afterValue ?? null,
    reason: params.reason ?? null,
    outcome: params.outcome ?? 'Succeeded',
    details: params.details,
    createdAt: params.createdAt ?? new Date().toISOString(),
  }
  state.auditLogs.push(entry)
  return entry
}

function hydrateConsultantApplication(app: ConsultantApplication): ConsultantApplication {
  return {
    ...app,
    documentPreviewUrl: sessionDocumentObjectUrls.get(app.id) ?? null,
  }
}

function hydrateFlaggedContentItem(
  state: PersistedMockState,
  flag: StoredReportRecord,
): FlaggedContentItem {
  const reporter = state.users.find((u) => u.id === flag.reporterId)
  const flagsOnTarget = state.reports.filter(
    (r) => r.targetType === flag.targetType && r.targetId === flag.targetId,
  ).length

  if (flag.targetType === 'POST') {
    const post = state.posts.find((p) => p.id === flag.targetId)
    const author = post ? state.users.find((u) => u.id === post.authorId) : undefined
    return {
      id: flag.id,
      targetType: 'POST',
      targetId: flag.targetId,
      postId: flag.postId,
      previewText: post
        ? generatePostHeading({
            description: post.description,
            cropName: post.cropName,
            upazilaName: post.location.upazilaName,
            districtName: post.location.districtName,
          })
        : `Observation ${flag.postId}`,
      cropName: post?.cropName ?? null,
      locationLabel: post
        ? `${post.location.upazilaName}, ${post.location.districtName}`
        : null,
      authorName: author?.name ?? 'Unknown member',
      targetAuthorId: post?.authorId ?? '',
      targetDeletedAt: post?.deletedAt ?? null,
      targetDeletedBy: post?.deletedBy ?? null,
      reporterName: reporter?.name ?? 'Community member',
      reason: flag.reason,
      details: flag.details ?? null,
      status: flag.status,
      reviewedByAdminName: flag.reviewedByAdminName ?? null,
      reviewedAt: flag.reviewedAt ?? null,
      resolutionNote: flag.resolutionNote ?? null,
      flagCountForTarget: flagsOnTarget,
      createdAt: flag.createdAt,
    }
  }

  const comment = state.comments.find((c) => c.id === flag.targetId)
  const parentPost = state.posts.find((p) => p.id === flag.postId)
  return {
    id: flag.id,
    targetType: 'COMMENT',
    targetId: flag.targetId,
    postId: flag.postId,
    previewText: comment?.body ?? `Comment ${flag.targetId}`,
    cropName: parentPost?.cropName ?? null,
    locationLabel: parentPost
      ? `${parentPost.location.upazilaName}, ${parentPost.location.districtName}`
      : null,
    authorName: comment?.author.name ?? 'Unknown member',
    targetAuthorId: comment?.author.id ?? '',
    targetDeletedAt: comment?.deletedAt ?? null,
    targetDeletedBy: comment?.deletedBy ?? null,
    reporterName: reporter?.name ?? 'Community member',
    reason: flag.reason,
    details: flag.details ?? null,
    status: flag.status,
    reviewedByAdminName: flag.reviewedByAdminName ?? null,
    reviewedAt: flag.reviewedAt ?? null,
    resolutionNote: flag.resolutionNote ?? null,
    flagCountForTarget: flagsOnTarget,
    createdAt: flag.createdAt,
  }
}

function buildAdminManagedUser(state: PersistedMockState, user: AuthUser): AdminManagedUser {
  const postCount = state.posts.filter((p) => p.authorId === user.id && p.deletedAt === null).length
  const commentCount = state.comments.filter(
    (c) => c.author.id === user.id && c.deletedAt === null,
  ).length
  const assessmentCount =
    state.confirmations.filter((c) => c.consultant.id === user.id).length +
    state.assessments.filter((a) => a.consultant.id === user.id).length
  return {
    ...hydrateAuthUser(state, user),
    postCount,
    commentCount,
    assessmentCount,
  }
}

function normalizeOptionalEmail(email?: string | null): string | null {
  const trimmed = email?.trim().toLowerCase()
  return trimmed ? trimmed : null
}

function findUserByNormalizedPhone(
  users: AuthUser[],
  normalizedPhone: string,
): AuthUser | undefined {
  return users.find((u) => {
    if (!u.phoneNumber) return false
    return normalizeBangladeshPhoneNumber(u.phoneNumber) === normalizedPhone
  })
}

function hasPendingApplicationForEmail(
  applications: ConsultantApplication[],
  normalizedEmail: string,
): boolean {
  return applications.some(
    (a) =>
      a.status === 'PENDING' && a.applicantEmail.trim().toLowerCase() === normalizedEmail,
  )
}

function hasPendingApplicationForPhone(
  applications: ConsultantApplication[],
  normalizedPhone: string,
): boolean {
  return applications.some(
    (a) =>
      a.status === 'PENDING' &&
      Boolean(a.phoneNumber && normalizeBangladeshPhoneNumber(a.phoneNumber) === normalizedPhone),
  )
}

async function verifyUserPassword(
  state: PersistedMockState,
  user: AuthUser,
  plainPassword: string,
): Promise<boolean> {
  if (user.role === 'FARMER') {
    const normalizedPhone = user.phoneNumber
      ? normalizeBangladeshPhoneNumber(user.phoneNumber)
      : null
    if (normalizedPhone) {
      const phoneDigest = state.credentialDigestsByPhone[normalizedPhone]
      if (phoneDigest) {
        return verifyMockPasswordDigest(plainPassword, phoneDigest)
      }
    }

    // Conservative fallback for older persisted farmer records without a phone credential entry
    const normalizedEmail = normalizeOptionalEmail(user.email)
    if (normalizedEmail) {
      const emailDigest = state.credentialDigestsByEmail[normalizedEmail]
      if (emailDigest) {
        return verifyMockPasswordDigest(plainPassword, emailDigest)
      }
    }

    if (SEED_USERS.some((s) => s.id === user.id)) {
      return constantTimeEqual(plainPassword, DEMO_LOGIN_HINT_PASSWORD)
    }
    return false
  }

  const normalizedEmail = user.email.trim().toLowerCase()
  const storedDigest = state.credentialDigestsByEmail[normalizedEmail]
  if (storedDigest) {
    return verifyMockPasswordDigest(plainPassword, storedDigest)
  }
  const isSeedAccount = SEED_USERS.some((s) => s.id === user.id)
  const isSeedApplicant = SEED_CONSULTANT_APPLICATIONS.some(
    (a) => a.applicantEmail.toLowerCase() === normalizedEmail,
  )
  if (isSeedAccount || isSeedApplicant) {
    return constantTimeEqual(plainPassword, DEMO_LOGIN_HINT_PASSWORD)
  }
  return false
}

function sanitizePublicLocation(location: StoredPostRecord['location']): Post['location'] {
  return {
    divisionId: location.divisionId,
    divisionName: location.divisionName,
    districtId: location.districtId,
    districtName: location.districtName,
    upazilaId: location.upazilaId,
    upazilaName: location.upazilaName,
  }
}

function validateOptionalCoordinates(
  latitude?: number | null,
  longitude?: number | null,
): { latitude: number | null; longitude: number | null } {
  const lat = latitude ?? null
  const lng = longitude ?? null
  if (lat === null && lng === null) {
    return { latitude: null, longitude: null }
  }
  if (
    lat === null ||
    lng === null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new ApiClientError({
      status: 422,
      code: 'INVALID_COORDINATES',
      message:
        'GPS coordinates must include both a valid latitude (-90 to 90) and longitude (-180 to 180).',
    })
  }
  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  }
}

function hydratePost(state: PersistedMockState, record: StoredPostRecord, viewerId?: string | null): Post {
  const author = state.users.find((u) => u.id === record.authorId) ?? state.users[0]
  const rawActiveConfirmation =
    state.confirmations.find((c) => c.postId === record.id && c.isCurrent) ?? null
  const activeConfirmation = rawActiveConfirmation
    ? {
        ...rawActiveConfirmation,
        consultant: hydrateUserSummaryAvatar(state, rawActiveConfirmation.consultant),
      }
    : null
  const postAssessments = state.assessments
    .filter((a) => a.postId === record.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((a) => ({
      ...a,
      consultant: hydrateUserSummaryAvatar(state, a.consultant),
    }))
  const commentCount = state.comments.filter(
    (c) => c.postId === record.id && c.deletedAt === null,
  ).length
  const savedSet = new Set(viewerId ? state.savedPostIdsByUser[viewerId] ?? [] : [])

  return {
    id: record.id,
    author: toUserSummary(author, state),
    cropId: record.cropId,
    cropName: record.cropName,
    location: sanitizePublicLocation(record.location),
    description: record.description,
    status: record.status,
    images: [...record.images].sort((a, b) => a.displayOrder - b.displayOrder),
    activeConfirmation,
    latestAssessment: postAssessments[0] ?? null,
    helpfulCount: record.baseHelpfulCount + record.helpfulUserIds.length,
    seeTooCount: record.baseSeeTooCount + record.seeTooUserIds.length,
    commentCount,
    viewerHasMarkedHelpful: Boolean(viewerId && record.helpfulUserIds.includes(viewerId)),
    viewerSeesToo: Boolean(viewerId && record.seeTooUserIds.includes(viewerId)),
    viewerHasSaved: savedSet.has(record.id),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function hydratePostDetail(
  state: PersistedMockState,
  record: StoredPostRecord,
  viewerId?: string | null,
): PostDetail {
  const base = hydratePost(state, record, viewerId)
  const isAuthorViewer = Boolean(viewerId && viewerId === record.authorId)
  const location = isAuthorViewer
    ? {
        ...base.location,
        latitude: record.location.latitude ?? null,
        longitude: record.location.longitude ?? null,
      }
    : base.location
  const confirmationHistory = state.confirmations
    .filter((c) => c.postId === record.id)
    .sort((a, b) => new Date(b.confirmedAt).getTime() - new Date(a.confirmedAt).getTime())
    .map((c) => ({
      ...c,
      consultant: hydrateUserSummaryAvatar(state, c.consultant),
    }))
  const assessments = state.assessments
    .filter((a) => a.postId === record.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((a) => ({
      ...a,
      consultant: hydrateUserSummaryAvatar(state, a.consultant),
    }))
  const statusHistory = state.statusHistory
    .filter((h) => h.postId === record.id)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

  return {
    ...base,
    location,
    confirmationHistory,
    assessments,
    statusHistory,
  }
}

function invalidateActivePhoneVerificationState(
  state: PersistedMockState,
  normalizedPhone: string,
  purpose: PhoneVerificationPurpose,
  nowIso: string,
  userId?: string,
): void {
  for (const challenge of state.phoneOtpChallenges) {
    const matchesTarget = userId
      ? challenge.userId === userId && challenge.purpose === purpose
      : challenge.phoneNumber === normalizedPhone && challenge.purpose === purpose
    if (matchesTarget && challenge.invalidatedAt === null) {
      challenge.invalidatedAt = nowIso
    }
  }
  for (const token of state.phoneVerificationTokens) {
    const matchesTarget = userId
      ? token.userId === userId && token.purpose === purpose
      : token.phoneNumber === normalizedPhone && token.purpose === purpose
    if (
      matchesTarget &&
      token.consumedAt === null &&
      token.invalidatedAt === null
    ) {
      token.invalidatedAt = nowIso
    }
  }
}

async function validateVerificationTokenRecord(
  state: PersistedMockState,
  rawToken: string,
  normalizedPhone: string,
  expectedPurpose: PhoneVerificationPurpose,
  nowMs: number,
  options?: {
    expectedUserId?: string
    invalidTokenStatus?: number
  },
): Promise<MockPhoneVerificationToken> {
  const invalidStatus = options?.invalidTokenStatus ?? 401
  const trimmed = rawToken?.trim() ?? ''
  const dotIdx = trimmed.indexOf('.')
  if (!trimmed || dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    throw new ApiClientError({
      status: invalidStatus,
      code: 'INVALID_VERIFICATION_TOKEN',
      message:
        expectedPurpose === 'PHONE_CHANGE'
          ? 'Please enter a valid phone verification token.'
          : 'Phone verification is required before registration.',
    })
  }

  const tokenId = trimmed.slice(0, dotIdx)
  const secret = trimmed.slice(dotIdx + 1)
  const tokenRecord = state.phoneVerificationTokens.find((t) => t.id === tokenId)
  if (!tokenRecord) {
    throw new ApiClientError({
      status: invalidStatus,
      code: 'INVALID_VERIFICATION_TOKEN',
      message: 'Invalid phone verification token. Please verify your phone number again.',
    })
  }

  const secretMatches = await verifyMockPasswordDigest(secret, tokenRecord.tokenDigest)
  if (!secretMatches) {
    throw new ApiClientError({
      status: invalidStatus,
      code: 'INVALID_VERIFICATION_TOKEN',
      message: 'Invalid phone verification token. Please verify your phone number again.',
    })
  }

  if (
    tokenRecord.purpose !== expectedPurpose ||
    tokenRecord.phoneNumber !== normalizedPhone ||
    (options?.expectedUserId && tokenRecord.userId !== options.expectedUserId)
  ) {
    throw new ApiClientError({
      status: 403,
      code: 'VERIFICATION_TOKEN_MISMATCH',
      message:
        'Verification token does not match the current user or phone number. Please verify again.',
    })
  }

  if (tokenRecord.invalidatedAt !== null) {
    throw new ApiClientError({
      status: 400,
      code: 'VERIFICATION_TOKEN_INVALIDATED',
      message:
        'This phone verification token was superseded by a newer code request. Please verify the latest code.',
    })
  }

  if (tokenRecord.consumedAt !== null) {
    throw new ApiClientError({
      status: 409,
      code: 'VERIFICATION_TOKEN_USED',
      message: 'This phone verification token has already been used. Please request a new code.',
    })
  }

  if (nowMs > new Date(tokenRecord.expiresAt).getTime()) {
    throw new ApiClientError({
      status: 410,
      code: 'VERIFICATION_TOKEN_EXPIRED',
      message: 'Phone verification has expired. Please request and verify a new OTP.',
    })
  }

  return tokenRecord
}

function invalidateSessionsForUser(
  state: PersistedMockState,
  userId: string,
  nowMs: number,
): void {
  state.sessionVersionByUser[userId] = getUserSessionVersion(state, userId) + 1
  const activePersisted = readMockSession(nowMs)
  if (state.activeUserId === userId || activePersisted?.userId === userId) {
    state.activeUserId = null
    clearMockSession()
    setStoredAccessToken(null)
  }
}

async function validateEmailResetTokenRecord(
  state: PersistedMockState,
  rawToken: string,
  nowMs: number,
): Promise<{
  tokenRecord: MockEmailPasswordResetToken
  user: AuthUser
}> {
  const trimmed = rawToken?.trim() ?? ''
  const dotIdx = trimmed.indexOf('.')
  if (!trimmed || dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    throw new ApiClientError({
      status: 400,
      code: 'INVALID_RESET_TOKEN',
      message: 'This password reset link is invalid. Please request a new reset link.',
    })
  }

  const tokenId = trimmed.slice(0, dotIdx)
  const secret = trimmed.slice(dotIdx + 1)
  const tokenRecord = state.emailPasswordResetTokens.find((t) => t.id === tokenId)
  if (!tokenRecord) {
    throw new ApiClientError({
      status: 400,
      code: 'INVALID_RESET_TOKEN',
      message: 'This password reset link is invalid. Please request a new reset link.',
    })
  }

  const secretMatches = await verifyMockPasswordDigest(secret, tokenRecord.tokenDigest)
  if (!secretMatches) {
    throw new ApiClientError({
      status: 400,
      code: 'INVALID_RESET_TOKEN',
      message: 'This password reset link is invalid. Please request a new reset link.',
    })
  }

  if (tokenRecord.invalidatedAt !== null) {
    throw new ApiClientError({
      status: 400,
      code: 'RESET_TOKEN_INVALIDATED',
      message: 'This reset token has been superseded by a newer request. Please use the latest reset link.',
    })
  }

  if (tokenRecord.consumedAt !== null) {
    throw new ApiClientError({
      status: 409,
      code: 'RESET_TOKEN_USED',
      message: 'This password reset token has already been used. Please request a new reset link.',
    })
  }

  if (nowMs > new Date(tokenRecord.expiresAt).getTime()) {
    throw new ApiClientError({
      status: 410,
      code: 'RESET_TOKEN_EXPIRED',
      message: 'This password reset token has expired. Please request a new reset link.',
    })
  }

  const user = state.users.find((u) => u.id === tokenRecord.userId)
  if (
    !user ||
    (user.role !== 'CONSULTANT' && user.role !== 'ADMIN') ||
    !isUserEligibleForSession(state, user)
  ) {
    throw new ApiClientError({
      status: 403,
      code: 'ACCOUNT_INELIGIBLE',
      message: 'This account is not eligible for email password recovery.',
    })
  }

  return { tokenRecord, user }
}

export const mockStore = {
  async requestPhoneVerification(
    payload: RequestPhoneOtpPayload,
  ): Promise<RequestPhoneOtpResponse> {
    return withMockStateLock(async () => {
      const state = loadState()
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()

      let boundUserId: string | null = null
      let activePhoneChangeUser: AuthUser | null = null
      if (payload.purpose === 'PHONE_CHANGE') {
        const activeUser = requireActiveUser(state)
        if (activeUser.role !== 'FARMER' && activeUser.role !== 'CONSULTANT') {
          throw new ApiClientError({
            status: 403,
            code: 'FORBIDDEN',
            message:
              'Phone number updates are only available for farmer and consultant accounts.',
          })
        }
        boundUserId = activeUser.id
        activePhoneChangeUser = activeUser
      }

      const normalizedPhone = normalizeBangladeshPhoneNumber(payload.phoneNumber)
      if (!normalizedPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_PHONE_NUMBER',
          message:
            'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
        })
      }

      if (activePhoneChangeUser) {
        const currentNormalizedPhone = activePhoneChangeUser.phoneNumber
          ? normalizeBangladeshPhoneNumber(activePhoneChangeUser.phoneNumber)
          : null
        if (currentNormalizedPhone === normalizedPhone) {
          throw new ApiClientError({
            status: 422,
            code: 'SAME_PHONE_NUMBER',
            message: 'Please enter a new phone number different from your current number.',
          })
        }

        const conflictingUser = findUserByNormalizedPhone(state.users, normalizedPhone)
        if (
          (conflictingUser && conflictingUser.id !== activePhoneChangeUser.id) ||
          hasPendingApplicationForPhone(state.consultantApplications, normalizedPhone)
        ) {
          throw new ApiClientError({
            status: 409,
            code: 'PHONE_EXISTS',
            message:
              'An account or pending application with this phone number already exists.',
          })
        }
      }

      const latestChallenge = state.phoneOtpChallenges
        .filter(
          (c) =>
            c.phoneNumber === normalizedPhone &&
            c.purpose === payload.purpose &&
            (!boundUserId || c.userId === boundUserId),
        )
        .sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )[0]

      if (latestChallenge) {
        const resendAvailableMs = new Date(latestChallenge.resendAvailableAt).getTime()
        if (nowMs < resendAvailableMs) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((resendAvailableMs - nowMs) / 1000),
          )
          throw new ApiClientError({
            status: 429,
            code: 'OTP_RESEND_COOLDOWN',
            message: `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
          })
        }
      }

      // Invalidate all previous unconsumed challenges (including verified-but-unconsumed ones) and unconsumed tokens
      invalidateActivePhoneVerificationState(
        state,
        normalizedPhone,
        payload.purpose,
        nowIso,
        boundUserId ?? undefined,
      )

      const rawCode = generateRandomSixDigitOtp()
      const challengeId = `otp_${nowMs}_${Math.random().toString(36).slice(2, 8)}`
      const expiresAt = new Date(nowMs + MOCK_OTP_EXPIRY_MS).toISOString()
      const resendAvailableAt = new Date(nowMs + MOCK_OTP_RESEND_COOLDOWN_MS).toISOString()

      const challenge: MockPhoneOtpChallenge = {
        id: challengeId,
        phoneNumber: normalizedPhone,
        purpose: payload.purpose,
        userId: boundUserId,
        codeDigest: await hashMockPassword(rawCode),
        attempts: 0,
        maxAttempts: MOCK_OTP_MAX_ATTEMPTS,
        createdAt: nowIso,
        expiresAt,
        resendAvailableAt,
        invalidatedAt: null,
        verifiedAt: null,
      }

      state.phoneOtpChallenges.push(challenge)
      saveState(state)

      const response: RequestPhoneOtpResponse = {
        challengeId,
        phoneNumber: normalizedPhone,
        purpose: payload.purpose,
        expiresAt,
        resendAvailableAt,
      }

      if (IS_MOCK_API_ENABLED && !import.meta.env.PROD) {
        response.simulated = true
        response.simulatedCode = rawCode
      }

      return response
    })
  },

  async verifyPhoneOtp(payload: VerifyPhoneOtpPayload): Promise<VerifyPhoneOtpResponse> {
    return withMockStateLock(async () => {
      const state = loadState()
      const normalizedPhone = normalizeBangladeshPhoneNumber(payload.phoneNumber)
      if (!normalizedPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_PHONE_NUMBER',
          message:
            'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
        })
      }

      const code = payload.code?.trim() ?? ''
      if (!code) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please enter the 6-digit verification code.',
        })
      }

      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()

      let boundUserId: string | null = null
      if (payload.purpose === 'PHONE_CHANGE') {
        boundUserId = requireActiveUser(state).id
      }

      const activeChallenge = state.phoneOtpChallenges
        .filter(
          (c) =>
            c.phoneNumber === normalizedPhone &&
            c.purpose === payload.purpose &&
            c.invalidatedAt === null &&
            (!boundUserId || c.userId === boundUserId),
        )
        .sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )[0]

      if (!activeChallenge) {
        throw new ApiClientError({
          status: 400,
          code: 'OTP_INVALIDATED',
          message:
            'No active verification code was found for this phone number. Please request a new code.',
        })
      }

      if (activeChallenge.verifiedAt !== null) {
        throw new ApiClientError({
          status: 409,
          code: 'OTP_ALREADY_VERIFIED',
          message: 'This verification code has already been verified.',
        })
      }

      if (nowMs > new Date(activeChallenge.expiresAt).getTime()) {
        throw new ApiClientError({
          status: 410,
          code: 'OTP_EXPIRED',
          message: 'Verification code has expired. Please request a new code.',
        })
      }

      if (activeChallenge.attempts >= activeChallenge.maxAttempts) {
        throw new ApiClientError({
          status: 429,
          code: 'OTP_MAX_ATTEMPTS',
          message:
            'Maximum verification attempts reached for this code. Please request a new code.',
        })
      }

      activeChallenge.attempts += 1
      const matches = await verifyMockPasswordDigest(code, activeChallenge.codeDigest)
      if (!matches) {
        saveState(state)
        const remaining = activeChallenge.maxAttempts - activeChallenge.attempts
        if (remaining <= 0) {
          throw new ApiClientError({
            status: 429,
            code: 'OTP_MAX_ATTEMPTS',
            message:
              'Incorrect code. Maximum verification attempts reached; please request a new code.',
          })
        }
        throw new ApiClientError({
          status: 400,
          code: 'INVALID_OTP',
          message: `Incorrect verification code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
        })
      }

      activeChallenge.verifiedAt = nowIso

      // Invalidate any prior unconsumed tokens for the same phone & purpose (and user if PHONE_CHANGE)
      for (const existingToken of state.phoneVerificationTokens) {
        if (
          existingToken.phoneNumber === normalizedPhone &&
          existingToken.purpose === payload.purpose &&
          (!boundUserId || existingToken.userId === boundUserId) &&
          existingToken.consumedAt === null &&
          existingToken.invalidatedAt === null
        ) {
          existingToken.invalidatedAt = nowIso
        }
      }

      const tokenId = `vtok_${nowMs}_${Math.random().toString(36).slice(2, 8)}`
      const secret = generateOpaqueSecret(16)
      const verificationToken = `${tokenId}.${secret}`
      const expiresAt = new Date(nowMs + MOCK_VERIFICATION_TOKEN_EXPIRY_MS).toISOString()

      state.phoneVerificationTokens.push({
        id: tokenId,
        tokenDigest: await hashMockPassword(secret),
        challengeId: activeChallenge.id,
        phoneNumber: normalizedPhone,
        purpose: payload.purpose,
        userId: boundUserId,
        createdAt: nowIso,
        expiresAt,
        consumedAt: null,
        invalidatedAt: null,
      })

      saveState(state)

      return {
        verified: true,
        phoneNumber: normalizedPhone,
        purpose: payload.purpose,
        verificationToken,
        expiresAt,
      }
    })
  },
  async login(payload: LoginPayload): Promise<AuthSession> {
    const state = loadState()

    if ('phoneNumber' in payload && payload.phoneNumber !== undefined) {
      const normalizedPhone = normalizeBangladeshPhoneNumber(payload.phoneNumber)
      if (!normalizedPhone) {
        throw new ApiClientError({
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid phone number or password.',
        })
      }

      const farmer = state.users.find(
        (u) =>
          u.role === 'FARMER' &&
          Boolean(
            u.phoneNumber && normalizeBangladeshPhoneNumber(u.phoneNumber) === normalizedPhone,
          ),
      )

      if (!farmer) {
        throw new ApiClientError({
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid phone number or password.',
        })
      }

      if (!farmer.isActive) {
        throw new ApiClientError({
          status: 403,
          code: 'ACCOUNT_SUSPENDED',
          message: 'This account has been suspended. Please contact an administrator.',
        })
      }

      const validPassword = await verifyUserPassword(state, farmer, payload.password)
      if (!validPassword) {
        throw new ApiClientError({
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid phone number or password.',
        })
      }

      const sessionVersion = getUserSessionVersion(state, farmer.id)
      state.activeUserId = farmer.id
      saveState(state)
      writeMockSession(farmer.id, sessionVersion)
      await ensureAvatarsHydrated(state)

      return {
        user: hydrateAuthUser(state, farmer),
        accessToken: createMockToken(farmer.id, sessionVersion),
      }
    }

    const normalizedEmail = payload.email.trim().toLowerCase()
    const user = state.users.find(
      (u) => u.role !== 'FARMER' && u.email.toLowerCase() === normalizedEmail,
    )

    if (!user) {
      const latestApplication = state.consultantApplications
        .filter((app) => app.applicantEmail.toLowerCase() === normalizedEmail)
        .sort(
          (a, b) =>
            new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
        )[0]

      if (latestApplication?.status === 'PENDING') {
        throw new ApiClientError({
          status: 403,
          code: 'CONSULTANT_APPLICATION_PENDING',
          message:
            'Your consultant application is currently under administrator review. You will gain access after approval.',
        })
      }
      if (latestApplication?.status === 'REJECTED') {
        throw new ApiClientError({
          status: 403,
          code: 'CONSULTANT_APPLICATION_REJECTED',
          message:
            'Your consultant application was not approved and cannot access the platform.',
        })
      }

      throw new ApiClientError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      })
    }

    if (!user.isActive) {
      throw new ApiClientError({
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
        message: 'This account has been suspended. Please contact an administrator.',
      })
    }

    if (!isUserEligibleForSession(state, user)) {
      const latestApp = state.consultantApplications
        .filter((app) => app.applicantEmail.toLowerCase() === normalizedEmail)
        .sort(
          (a, b) =>
            new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
        )[0]

      if (latestApp?.status === 'REJECTED') {
        throw new ApiClientError({
          status: 403,
          code: 'CONSULTANT_APPLICATION_REJECTED',
          message:
            'Your consultant application was not approved and cannot access the platform.',
        })
      }

      throw new ApiClientError({
        status: 403,
        code: 'CONSULTANT_APPLICATION_PENDING',
        message:
          'Your consultant application is currently under administrator review. You will gain access after approval.',
      })
    }

    const validPassword = await verifyUserPassword(state, user, payload.password)

    if (!validPassword) {
      throw new ApiClientError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      })
    }

    const sessionVersion = getUserSessionVersion(state, user.id)
    state.activeUserId = user.id
    saveState(state)
    writeMockSession(user.id, sessionVersion)
    await ensureAvatarsHydrated(state)

    return {
      user: hydrateAuthUser(state, user),
      accessToken: createMockToken(user.id, sessionVersion),
    }
  },

  async registerFarmer(payload: RegisterFarmerPayload): Promise<AuthSession> {
    return withMockStateLock(async () => {
      const state = loadState()
      const normalizedPhone = normalizeBangladeshPhoneNumber(payload.phoneNumber)
      if (!normalizedPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_PHONE_NUMBER',
          message:
            'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
        })
      }

      if (payload.name.trim().length < 2) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please enter your full name (at least 2 characters).',
        })
      }

      if (payload.password.length < 8) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Password must be at least 8 characters long.',
        })
      }

      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const tokenRecord = await validateVerificationTokenRecord(
        state,
        payload.verificationToken,
        normalizedPhone,
        'FARMER_REGISTRATION',
        nowMs,
      )

      const division = getDivisionById(payload.divisionId)
      const district = getDistrictById(payload.districtId)
      const upazila = getUpazilaById(payload.upazilaId)
      if (
        !division ||
        !district ||
        !upazila ||
        district.divisionId !== division.id ||
        upazila.districtId !== district.id
      ) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_LOCATION',
          message: 'Please select a valid matching division, district, and upazila.',
        })
      }

      const uniqueCropIds = Array.from(
        new Set((payload.mainCropIds ?? []).map((id) => id.trim()).filter(Boolean)),
      )
      if (uniqueCropIds.length === 0 || uniqueCropIds.some((id) => !getCropById(id))) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_CROPS',
          message: 'Please select at least one valid main crop.',
        })
      }

      if (
        findUserByNormalizedPhone(state.users, normalizedPhone) ||
        hasPendingApplicationForPhone(state.consultantApplications, normalizedPhone)
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'PHONE_EXISTS',
          message: 'An account or pending application with this phone number already exists.',
        })
      }

      const normalizedEmail = normalizeOptionalEmail(payload.email)
      if (normalizedEmail) {
        if (!isValidEmail(normalizedEmail)) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Please enter a valid email address.',
          })
        }
        if (
          state.users.some((u) => u.email?.toLowerCase() === normalizedEmail) ||
          hasPendingApplicationForEmail(state.consultantApplications, normalizedEmail)
        ) {
          throw new ApiClientError({
            status: 409,
            code: 'EMAIL_EXISTS',
            message: 'An account or pending application with this email address already exists.',
          })
        }
      }

      // Consume single-use verification token atomically with farmer account creation
      tokenRecord.consumedAt = nowIso

      const newUser: AuthUser = {
        id: `user-${nowMs}`,
        name: payload.name.trim(),
        phoneNumber: normalizedPhone,
        email: normalizedEmail,
        role: 'FARMER',
        divisionId: division.id,
        divisionName: division.name,
        districtId: district.id,
        districtName: district.name,
        upazilaId: upazila.id,
        upazilaName: upazila.name,
        mainCropIds: uniqueCropIds,
        isActive: true,
        createdAt: nowIso,
      }

      const sessionVersion = getUserSessionVersion(state, newUser.id)
      state.credentialDigestsByPhone[normalizedPhone] = await hashMockPassword(payload.password)
      state.users.push(newUser)
      state.activeUserId = newUser.id
      saveState(state)
      writeMockSession(newUser.id, sessionVersion)

      return {
        user: newUser,
        accessToken: createMockToken(newUser.id, sessionVersion),
      }
    })
  },

  async submitConsultantApplication(
    payload: ConsultantApplicationPayload,
  ): Promise<ConsultantApplicationReceipt> {
    return withMockStateLock(async () => {
      const state = loadState()
      const normalizedEmail = payload.email.trim().toLowerCase()
      const normalizedPhone = normalizeBangladeshPhoneNumber(payload.phoneNumber)

      if (!isValidEmail(normalizedEmail)) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please enter a valid email address.',
        })
      }

      if (!normalizedPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_PHONE_NUMBER',
          message:
            'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
        })
      }

      if (payload.name.trim().length < 2) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please enter your full name (at least 2 characters).',
        })
      }

      if (payload.password.length < 8) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Password must be at least 8 characters long.',
        })
      }

      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const tokenRecord = await validateVerificationTokenRecord(
        state,
        payload.verificationToken,
        normalizedPhone,
        'CONSULTANT_APPLICATION',
        nowMs,
      )

      if (
        !payload.designation.trim() ||
        !payload.organization.trim() ||
        !payload.specialization.trim() ||
        !payload.contactInfo.trim() ||
        Number.isNaN(payload.yearsExperience) ||
        payload.yearsExperience < 0 ||
        payload.yearsExperience > 70
      ) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please complete all required consultant credential fields.',
        })
      }

      if (state.users.some((u) => u.email?.toLowerCase() === normalizedEmail)) {
        throw new ApiClientError({
          status: 409,
          code: 'EMAIL_EXISTS',
          message: 'An account with this email address already exists.',
        })
      }

      if (findUserByNormalizedPhone(state.users, normalizedPhone)) {
        throw new ApiClientError({
          status: 409,
          code: 'PHONE_EXISTS',
          message: 'An account with this phone number already exists.',
        })
      }

      if (
        hasPendingApplicationForEmail(state.consultantApplications, normalizedEmail) ||
        hasPendingApplicationForPhone(state.consultantApplications, normalizedPhone)
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'APPLICATION_PENDING',
          message:
            'A consultant verification application for this email or phone number is already under review.',
        })
      }

      const district = getDistrictById(payload.districtId)
      if (!district) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_DISTRICT',
          message: 'Please select a valid district.',
        })
      }

      // Consume single-use verification token atomically with application creation
      tokenRecord.consumedAt = nowIso

      const submittedAt = nowIso
      const applicationId = `app-${nowMs}-${Math.random().toString(36).slice(2, 6)}`
      const newApplication: ConsultantApplication = {
        id: applicationId,
        applicantName: payload.name.trim(),
        applicantEmail: normalizedEmail,
        phoneNumber: normalizedPhone,
        districtId: district.id,
        districtName: district.name,
        mainCropIds: payload.mainCropIds ?? [],
        designation: payload.designation.trim(),
        organization: payload.organization.trim(),
        specialization: payload.specialization.trim(),
        yearsExperience: payload.yearsExperience,
        contactInfo: payload.contactInfo.trim(),
        documentName: payload.document?.name ?? null,
        documentMimeType: payload.document?.type || null,
        documentFileSize: payload.document?.size ?? null,
        isSeededMockDocument: false,
        status: 'PENDING',
        submittedAt,
      }

      if (
        payload.document &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        sessionDocumentObjectUrls.set(applicationId, URL.createObjectURL(payload.document))
      }

      state.credentialDigestsByEmail[normalizedEmail] = await hashMockPassword(payload.password)
      state.consultantApplications.push(newApplication)
      saveState(state)

      return {
        id: newApplication.id,
        applicantName: newApplication.applicantName,
        applicantEmail: newApplication.applicantEmail,
        phoneNumber: newApplication.phoneNumber,
        status: 'PENDING',
        submittedAt,
        message:
          'Your consultant application has been submitted for administrator verification. You can log in once approved.',
      }
    })
  },

  async getCurrentUser(): Promise<AuthUser> {
    const state = loadState()
    const user = requireActiveUser(state)
    await ensureAvatarsHydrated(state)
    return hydrateAuthUser(state, user)
  },

  async restoreSession(): Promise<AuthSession | null> {
    const state = loadState()
    const persistedSession = readMockSession()

    if (!persistedSession) {
      if (state.activeUserId !== null) {
        state.activeUserId = null
        saveState(state)
      }
      setStoredAccessToken(null)
      return null
    }

    const user = state.users.find((u) => u.id === persistedSession.userId)
    if (
      !user ||
      !isUserEligibleForSession(state, user) ||
      (persistedSession.sessionVersion ?? 1) !== getUserSessionVersion(state, user.id)
    ) {
      clearMockSession()
      if (state.activeUserId !== null) {
        state.activeUserId = null
        saveState(state)
      }
      setStoredAccessToken(null)
      return null
    }

    if (state.activeUserId !== user.id) {
      state.activeUserId = user.id
      saveState(state)
    }

    await ensureAvatarsHydrated(state)

    return {
      user: hydrateAuthUser(state, user),
      accessToken: createMockToken(user.id, getUserSessionVersion(state, user.id)),
    }
  },

  async logout(): Promise<void> {
    const state = loadState()
    state.activeUserId = null
    saveState(state)
    clearMockSession()
  },

  async requestPasswordReset(email: string): Promise<ForgotPasswordResponse> {
    return withMockStateLock(async () => {
      const state = loadState()
      const normalizedEmail = email.trim().toLowerCase()
      if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please enter a valid email address.',
        })
      }

      const genericMessage =
        'If an eligible consultant or administrator account exists for that email address, password reset instructions have been prepared.'

      const user = state.users.find(
        (u) =>
          (u.role === 'CONSULTANT' || u.role === 'ADMIN') &&
          u.email.toLowerCase() === normalizedEmail &&
          isUserEligibleForSession(state, u),
      )

      if (!user) {
        return { message: genericMessage }
      }

      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()

      for (const existing of state.emailPasswordResetTokens) {
        if (
          existing.userId === user.id &&
          existing.consumedAt === null &&
          existing.invalidatedAt === null
        ) {
          existing.invalidatedAt = nowIso
        }
      }

      const tokenId = `rtok_${nowMs}_${Math.random().toString(36).slice(2, 8)}`
      const secret = generateOpaqueSecret(16)
      const rawToken = `${tokenId}.${secret}`
      const expiresAt = new Date(nowMs + MOCK_EMAIL_RESET_TOKEN_EXPIRY_MS).toISOString()

      state.emailPasswordResetTokens.push({
        id: tokenId,
        tokenDigest: await hashMockPassword(secret),
        userId: user.id,
        role: user.role === 'ADMIN' ? 'ADMIN' : 'CONSULTANT',
        email: normalizedEmail,
        createdAt: nowIso,
        expiresAt,
        consumedAt: null,
        invalidatedAt: null,
      })

      saveState(state)

      const response: ForgotPasswordResponse = {
        message: genericMessage,
      }

      if (IS_MOCK_API_ENABLED && !import.meta.env.PROD) {
        response.simulated = true
        response.simulatedResetToken = rawToken
        response.simulatedTargetLoginPath =
          user.role === 'ADMIN' ? '/admin/login' : '/login'
        response.expiresAt = expiresAt
      }

      return response
    })
  },

  async validateEmailResetToken(
    token: string,
  ): Promise<{ valid: true; targetLoginPath: '/login' | '/admin/login' }> {
    const state = loadState()
    const { user } = await validateEmailResetTokenRecord(state, token, Date.now())
    return {
      valid: true,
      targetLoginPath: user.role === 'ADMIN' ? '/admin/login' : '/login',
    }
  },

  async resetPassword(token: string, newPassword: string): Promise<ResetPasswordResponse> {
    return withMockStateLock(async () => {
      const passwordErr = validatePassword(newPassword)
      if (passwordErr) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: passwordErr,
        })
      }

      const state = loadState()
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const { tokenRecord, user } = await validateEmailResetTokenRecord(
        state,
        token,
        nowMs,
      )

      if (user.role === 'FARMER') {
        throw new ApiClientError({
          status: 403,
          code: 'ACCOUNT_INELIGIBLE',
          message: 'Farmers must reset passwords using phone OTP verification.',
        })
      }

      state.credentialDigestsByEmail[user.email.toLowerCase()] =
        await hashMockPassword(newPassword)
      tokenRecord.consumedAt = nowIso
      invalidateSessionsForUser(state, user.id, nowMs)
      saveState(state)

      return {
        message:
          'Your password has been updated. You can now log in with your new password.',
        targetLoginPath: user.role === 'ADMIN' ? '/admin/login' : '/login',
      }
    })
  },

  async resetFarmerPassword(
    payload: ResetFarmerPasswordPayload,
  ): Promise<ResetPasswordResponse> {
    return withMockStateLock(async () => {
      const normalizedPhone = normalizeBangladeshPhoneNumber(payload.phoneNumber)
      if (!normalizedPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_PHONE_NUMBER',
          message:
            'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
        })
      }

      const passwordErr = validatePassword(payload.newPassword)
      if (passwordErr) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: passwordErr,
        })
      }

      const state = loadState()
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()

      const tokenRecord = await validateVerificationTokenRecord(
        state,
        payload.verificationToken,
        normalizedPhone,
        'FARMER_PASSWORD_RESET',
        nowMs,
      )

      const farmer = state.users.find(
        (u) =>
          u.role === 'FARMER' &&
          Boolean(
            u.phoneNumber &&
              normalizeBangladeshPhoneNumber(u.phoneNumber) === normalizedPhone,
          ),
      )

      if (!farmer) {
        throw new ApiClientError({
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'No active farmer account was found for this verified phone number.',
        })
      }

      if (!farmer.isActive) {
        throw new ApiClientError({
          status: 403,
          code: 'ACCOUNT_SUSPENDED',
          message:
            'This account has been suspended. Please contact an administrator.',
        })
      }

      state.credentialDigestsByPhone[normalizedPhone] = await hashMockPassword(
        payload.newPassword,
      )
      tokenRecord.consumedAt = nowIso
      invalidateSessionsForUser(state, farmer.id, nowMs)
      saveState(state)

      return {
        message:
          'Your password has been updated. You can now log in with your new password.',
        targetLoginPath: '/login',
      }
    })
  },

  async updateMe(payload: UpdateProfilePayload): Promise<AuthUser> {
    const state = loadState()
    const current = requireActiveUser(state)
    const idx = state.users.findIndex((u) => u.id === current.id)

    let requestedDivision =
      payload.divisionId !== undefined
        ? payload.divisionId
          ? getDivisionById(payload.divisionId)
          : undefined
        : undefined
    if (payload.divisionId && !requestedDivision) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_DIVISION',
        message: 'Please select a valid division.',
      })
    }

    const district = payload.districtId
      ? getDistrictById(payload.districtId)
      : current.districtId
        ? getDistrictById(current.districtId)
        : undefined
    if (payload.districtId && !district) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_DISTRICT',
        message: 'Please select a valid district.',
      })
    }

    if (requestedDivision && district && district.divisionId !== requestedDivision.id) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_DISTRICT',
        message: 'Selected district does not belong to the selected division.',
      })
    }

    if (!requestedDivision && district) {
      requestedDivision = getDivisionById(district.divisionId)
    }

    let resolvedUpazila: ReturnType<typeof getUpazilaById> | null = null
    if (payload.upazilaId !== undefined) {
      if (payload.upazilaId) {
        const upazila = getUpazilaById(payload.upazilaId)
        if (!upazila || !district || upazila.districtId !== district.id) {
          throw new ApiClientError({
            status: 422,
            code: 'INVALID_UPAZILA',
            message: 'Selected upazila does not belong to the selected district.',
          })
        }
        resolvedUpazila = upazila
      } else {
        resolvedUpazila = null
      }
    } else if (current.upazilaId && district) {
      const existingUpazila = getUpazilaById(current.upazilaId)
      resolvedUpazila =
        existingUpazila && existingUpazila.districtId === district.id
          ? existingUpazila
          : null
    }

    const updated: AuthUser = {
      ...current,
      name: payload.name?.trim() || current.name,
      divisionId: requestedDivision ? requestedDivision.id : null,
      divisionName: requestedDivision ? requestedDivision.name : null,
      districtId: district ? district.id : current.districtId,
      districtName: district ? district.name : current.districtName,
      upazilaId: resolvedUpazila ? resolvedUpazila.id : null,
      upazilaName: resolvedUpazila ? resolvedUpazila.name : null,
      mainCropIds: payload.mainCropIds ?? current.mainCropIds,
      contactInfo:
        payload.contactInfo !== undefined
          ? payload.contactInfo.trim() || null
          : current.contactInfo,
      avatarUrl: payload.avatarUrl !== undefined ? payload.avatarUrl : current.avatarUrl,
      // Verified consultant credentials remain immutable outside re-verification
      designation: current.designation,
      organization: current.organization,
      specialization: current.specialization,
      yearsExperience: current.yearsExperience,
      serviceDistrictId: current.serviceDistrictId,
      serviceDistrictName: current.serviceDistrictName,
      verifiedAt: current.verifiedAt,
    }

    state.users[idx] = updated
    saveState(state)
    await ensureAvatarsHydrated(state)
    return hydrateAuthUser(state, updated)
  },

  async uploadMyAvatar(file: File): Promise<AuthUser> {
    return withMockStateLock(async () => {
      const state = loadState()
      const current = requireActiveUser(state)
      const validationError = await validateAvatarImageFile(file)
      if (validationError) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_AVATAR_IMAGE',
          message: validationError,
        })
      }

      const idx = state.users.findIndex((u) => u.id === current.id)
      const nowIso = new Date().toISOString()
      const compactedBlob = await compactAvatarBlob(file)
      await avatarStorage.saveUserAvatar(current.id, compactedBlob, nowIso)

      state.avatarUpdatedAtByUser[current.id] = nowIso
      const updated: AuthUser = {
        ...current,
        avatarUrl: null,
      }
      state.users[idx] = updated
      saveState(state)

      return hydrateAuthUser(state, updated)
    })
  },

  async removeMyAvatar(): Promise<AuthUser> {
    return withMockStateLock(async () => {
      const state = loadState()
      const current = requireActiveUser(state)
      const idx = state.users.findIndex((u) => u.id === current.id)

      await avatarStorage.deleteUserAvatar(current.id)
      delete state.avatarUpdatedAtByUser[current.id]

      const updated: AuthUser = {
        ...current,
        avatarUrl: null,
      }
      state.users[idx] = updated
      saveState(state)

      return {
        ...updated,
        avatarUrl: null,
      }
    })
  },

  async changePassword(payload: ChangePasswordPayload): Promise<void> {
    const state = loadState()
    const nowMs = Date.now()
    const user = requireActiveUser(state)
    if (!payload.currentPassword) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Current password is required.',
      })
    }
    const validCurrent = await verifyUserPassword(state, user, payload.currentPassword)
    if (!validCurrent) {
      throw new ApiClientError({
        status: 401,
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect.',
      })
    }

    const changeError = validateAuthenticatedPasswordChange(
      payload.currentPassword,
      payload.newPassword,
    )
    if (changeError) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: changeError,
      })
    }

    const nextDigest = await hashMockPassword(payload.newPassword)
    if (user.role === 'FARMER') {
      const normalizedPhone = user.phoneNumber
        ? normalizeBangladeshPhoneNumber(user.phoneNumber)
        : null
      if (normalizedPhone) {
        state.credentialDigestsByPhone[normalizedPhone] = nextDigest
      } else {
        const legacyEmail = normalizeOptionalEmail(user.email)
        if (!legacyEmail) {
          throw new ApiClientError({
            status: 422,
            code: 'PHONE_NUMBER_REQUIRED',
            message: 'Cannot update password for a farmer account without a registered phone number.',
          })
        }
        state.credentialDigestsByEmail[legacyEmail] = nextDigest
      }
    } else {
      state.credentialDigestsByEmail[user.email.toLowerCase()] = nextDigest
    }

    const nextVersion = getUserSessionVersion(state, user.id) + 1
    state.sessionVersionByUser[user.id] = nextVersion
    state.activeUserId = user.id
    saveState(state)
    writeMockSession(user.id, nextVersion, nowMs)
    setStoredAccessToken(createMockToken(user.id, nextVersion))
  },

  async confirmPhoneChange(
    payload: ConfirmPhoneChangePayload,
  ): Promise<ContactChangeResponse> {
    return withMockStateLock(async () => {
      const state = loadState()
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const activeUser = requireActiveUser(state)

      if (activeUser.role !== 'FARMER' && activeUser.role !== 'CONSULTANT') {
        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Phone number updates are only available for farmer and consultant accounts.',
        })
      }

      const normalizedNewPhone = normalizeBangladeshPhoneNumber(payload.newPhoneNumber)
      if (!normalizedNewPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_PHONE_NUMBER',
          message:
            'Please enter a valid Bangladeshi mobile number (e.g. 01711000101 or +8801711000101).',
        })
      }

      const tokenRecord = await validateVerificationTokenRecord(
        state,
        payload.verificationToken,
        normalizedNewPhone,
        'PHONE_CHANGE',
        nowMs,
        { expectedUserId: activeUser.id, invalidTokenStatus: 400 },
      )

      const oldNormalizedPhone = activeUser.phoneNumber
        ? normalizeBangladeshPhoneNumber(activeUser.phoneNumber)
        : null
      if (oldNormalizedPhone === normalizedNewPhone) {
        throw new ApiClientError({
          status: 422,
          code: 'SAME_PHONE_NUMBER',
          message: 'Please enter a new phone number different from your current number.',
        })
      }

      const conflictingUser = findUserByNormalizedPhone(state.users, normalizedNewPhone)
      if (
        (conflictingUser && conflictingUser.id !== activeUser.id) ||
        hasPendingApplicationForPhone(state.consultantApplications, normalizedNewPhone)
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'PHONE_EXISTS',
          message:
            'An account or pending application with this phone number already exists.',
        })
      }

      if (activeUser.role === 'FARMER') {
        let migratedDigest = oldNormalizedPhone
          ? state.credentialDigestsByPhone[oldNormalizedPhone]
          : undefined
        if (!migratedDigest) {
          const legacyEmail = normalizeOptionalEmail(activeUser.email)
          if (legacyEmail && state.credentialDigestsByEmail[legacyEmail]) {
            migratedDigest = state.credentialDigestsByEmail[legacyEmail]
          }
        }
        if (!migratedDigest && SEED_USERS.some((s) => s.id === activeUser.id)) {
          migratedDigest = await hashMockPassword(DEMO_LOGIN_HINT_PASSWORD)
        }
        if (!migratedDigest) {
          throw new ApiClientError({
            status: 422,
            code: 'CREDENTIALS_UNAVAILABLE',
            message: 'Unable to migrate farmer login credentials to the new phone number.',
          })
        }

        state.credentialDigestsByPhone[normalizedNewPhone] = migratedDigest
        if (oldNormalizedPhone && oldNormalizedPhone !== normalizedNewPhone) {
          delete state.credentialDigestsByPhone[oldNormalizedPhone]
        }
      }

      const userIdx = state.users.findIndex((u) => u.id === activeUser.id)
      const updatedUser: AuthUser = {
        ...activeUser,
        phoneNumber: normalizedNewPhone,
      }
      state.users[userIdx] = updatedUser

      // Consume phone-change token after credential and profile updates succeed
      tokenRecord.consumedAt = nowIso

      // Invalidate any password-reset OTP state tied to the superseded phone and other active PHONE_CHANGE tokens for this user
      if (oldNormalizedPhone) {
        invalidateActivePhoneVerificationState(
          state,
          oldNormalizedPhone,
          'FARMER_PASSWORD_RESET',
          nowIso,
        )
      }
      invalidateActivePhoneVerificationState(
        state,
        normalizedNewPhone,
        'PHONE_CHANGE',
        nowIso,
        activeUser.id,
      )

      const nextVersion = getUserSessionVersion(state, activeUser.id) + 1
      state.sessionVersionByUser[activeUser.id] = nextVersion
      state.activeUserId = activeUser.id
      saveState(state)
      writeMockSession(activeUser.id, nextVersion, nowMs)
      const nextToken = createMockToken(activeUser.id, nextVersion)
      setStoredAccessToken(nextToken)

      await ensureAvatarsHydrated(state)

      return {
        user: hydrateAuthUser(state, updatedUser),
        accessToken: nextToken,
        message: 'Your phone number has been verified and updated.',
      }
    })
  },

  async requestEmailChange(
    payload: RequestEmailChangePayload,
  ): Promise<RequestEmailChangeResponse> {
    return withMockStateLock(async () => {
      const state = loadState()
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const activeUser = requireActiveUser(state)

      const normalizedNewEmail = payload.newEmail?.trim().toLowerCase() ?? ''
      if (!normalizedNewEmail || !isValidEmail(normalizedNewEmail)) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Please enter a valid email address.',
        })
      }

      const currentEmail = activeUser.email?.trim().toLowerCase() ?? null
      if (currentEmail === normalizedNewEmail) {
        throw new ApiClientError({
          status: 422,
          code: 'SAME_EMAIL',
          message: 'This email address is already registered to your account.',
        })
      }

      // Invalidate older unused email verification tokens for this user
      for (const existing of state.emailVerificationTokens) {
        if (
          existing.userId === activeUser.id &&
          existing.consumedAt === null &&
          existing.invalidatedAt === null
        ) {
          existing.invalidatedAt = nowIso
        }
      }

      const conflictingUser = state.users.find(
        (u) =>
          u.id !== activeUser.id &&
          u.email?.trim().toLowerCase() === normalizedNewEmail,
      )
      const hasConflict =
        Boolean(conflictingUser) ||
        hasPendingApplicationForEmail(state.consultantApplications, normalizedNewEmail)

      const genericMessage = `If ${normalizedNewEmail} is eligible and available, an email verification token has been prepared.`

      if (hasConflict) {
        saveState(state)
        return {
          message: genericMessage,
          newEmail: normalizedNewEmail,
        }
      }

      const tokenId = `etok_${nowMs}_${Math.random().toString(36).slice(2, 8)}`
      const secret = generateOpaqueSecret(16)
      const rawToken = `${tokenId}.${secret}`
      const expiresAt = new Date(nowMs + MOCK_EMAIL_CHANGE_TOKEN_EXPIRY_MS).toISOString()

      state.emailVerificationTokens.push({
        id: tokenId,
        tokenDigest: await hashMockPassword(secret),
        userId: activeUser.id,
        newEmail: normalizedNewEmail,
        purpose: 'EMAIL_CHANGE',
        createdAt: nowIso,
        expiresAt,
        consumedAt: null,
        invalidatedAt: null,
      })

      saveState(state)

      const response: RequestEmailChangeResponse = {
        message: genericMessage,
        newEmail: normalizedNewEmail,
      }

      if (IS_MOCK_API_ENABLED && !import.meta.env.PROD) {
        response.simulated = true
        response.simulatedVerificationToken = rawToken
        response.expiresAt = expiresAt
      }

      return response
    })
  },

  async confirmEmailChange(
    payload: ConfirmEmailChangePayload,
  ): Promise<ContactChangeResponse> {
    return withMockStateLock(async () => {
      const state = loadState()
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const activeUser = requireActiveUser(state)

      const trimmed = payload.token?.trim() ?? ''
      const dotIdx = trimmed.indexOf('.')
      if (!trimmed || dotIdx <= 0 || dotIdx === trimmed.length - 1) {
        throw new ApiClientError({
          status: 400,
          code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
          message: 'Please enter a valid email verification token.',
        })
      }

      const tokenId = trimmed.slice(0, dotIdx)
      const secret = trimmed.slice(dotIdx + 1)
      const tokenRecord = state.emailVerificationTokens.find((t) => t.id === tokenId)
      if (!tokenRecord) {
        throw new ApiClientError({
          status: 400,
          code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
          message: 'Invalid email verification token. Please request a new token.',
        })
      }

      const secretMatches = await verifyMockPasswordDigest(secret, tokenRecord.tokenDigest)
      if (!secretMatches) {
        throw new ApiClientError({
          status: 400,
          code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
          message: 'Invalid email verification token. Please request a new token.',
        })
      }

      if (tokenRecord.purpose !== 'EMAIL_CHANGE' || tokenRecord.userId !== activeUser.id) {
        throw new ApiClientError({
          status: 403,
          code: 'EMAIL_VERIFICATION_TOKEN_MISMATCH',
          message: 'This email verification token does not belong to your account.',
        })
      }

      if (tokenRecord.invalidatedAt !== null) {
        throw new ApiClientError({
          status: 400,
          code: 'EMAIL_VERIFICATION_TOKEN_INVALIDATED',
          message:
            'This email verification token has been superseded by a newer request.',
        })
      }

      if (tokenRecord.consumedAt !== null) {
        throw new ApiClientError({
          status: 409,
          code: 'EMAIL_VERIFICATION_TOKEN_USED',
          message: 'This email verification token has already been used.',
        })
      }

      if (nowMs > new Date(tokenRecord.expiresAt).getTime()) {
        throw new ApiClientError({
          status: 410,
          code: 'EMAIL_VERIFICATION_TOKEN_EXPIRED',
          message: 'This email verification token has expired. Please request a new token.',
        })
      }

      const oldNormalizedEmail = activeUser.email?.trim().toLowerCase() ?? null
      if (oldNormalizedEmail === tokenRecord.newEmail) {
        throw new ApiClientError({
          status: 422,
          code: 'SAME_EMAIL',
          message: 'This email address is already registered to your account.',
        })
      }

      const conflictingUser = state.users.find(
        (u) =>
          u.id !== activeUser.id &&
          u.email?.trim().toLowerCase() === tokenRecord.newEmail,
      )
      if (
        conflictingUser ||
        hasPendingApplicationForEmail(state.consultantApplications, tokenRecord.newEmail)
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'EMAIL_EXISTS',
          message:
            'An account or pending application with this email address already exists.',
        })
      }

      if (activeUser.role === 'CONSULTANT' || activeUser.role === 'ADMIN') {
        let migratedDigest = oldNormalizedEmail
          ? state.credentialDigestsByEmail[oldNormalizedEmail]
          : undefined
        if (!migratedDigest && SEED_USERS.some((s) => s.id === activeUser.id)) {
          migratedDigest = await hashMockPassword(DEMO_LOGIN_HINT_PASSWORD)
        }
        if (!migratedDigest) {
          throw new ApiClientError({
            status: 422,
            code: 'CREDENTIALS_UNAVAILABLE',
            message: 'Unable to migrate account credentials to the new email address.',
          })
        }
        state.credentialDigestsByEmail[tokenRecord.newEmail] = migratedDigest
        if (oldNormalizedEmail && oldNormalizedEmail !== tokenRecord.newEmail) {
          delete state.credentialDigestsByEmail[oldNormalizedEmail]
        }
      }

      const userIdx = state.users.findIndex((u) => u.id === activeUser.id)
      const updatedUser: AuthUser = {
        ...activeUser,
        email: tokenRecord.newEmail,
      }
      state.users[userIdx] = updatedUser

      tokenRecord.consumedAt = nowIso

      // Invalidate outstanding password-reset tokens tied to superseded email / this user
      for (const resetToken of state.emailPasswordResetTokens) {
        if (
          (resetToken.userId === activeUser.id ||
            (oldNormalizedEmail && resetToken.email === oldNormalizedEmail)) &&
          resetToken.consumedAt === null &&
          resetToken.invalidatedAt === null
        ) {
          resetToken.invalidatedAt = nowIso
        }
      }
      for (const otherEmailToken of state.emailVerificationTokens) {
        if (
          otherEmailToken.id !== tokenRecord.id &&
          otherEmailToken.userId === activeUser.id &&
          otherEmailToken.consumedAt === null &&
          otherEmailToken.invalidatedAt === null
        ) {
          otherEmailToken.invalidatedAt = nowIso
        }
      }

      const nextVersion = getUserSessionVersion(state, activeUser.id) + 1
      state.sessionVersionByUser[activeUser.id] = nextVersion
      state.activeUserId = activeUser.id
      saveState(state)
      writeMockSession(activeUser.id, nextVersion, nowMs)
      const nextToken = createMockToken(activeUser.id, nextVersion)
      setStoredAccessToken(nextToken)

      await ensureAvatarsHydrated(state)

      return {
        user: hydrateAuthUser(state, updatedUser),
        accessToken: nextToken,
        message: 'Your email address has been verified and updated.',
      }
    })
  },

  async getPublicProfile(userId: string): Promise<PublicUserProfile> {
    const state = loadState()
    const user = state.users.find((u) => u.id === userId && u.isActive)
    if (!user) {
      throw new ApiClientError({
        status: 404,
        code: 'USER_NOT_FOUND',
        message: 'Member profile not found.',
      })
    }
    await ensureAvatarsHydrated(state)
    return {
      ...toUserSummary(user, state),
      mainCropIds: user.mainCropIds,
      createdAt: user.createdAt,
    }
  },

  async getPosts(filters: PostFilters = {}): Promise<PaginatedResponse<Post>> {
    const state = loadState()
    await ensureAvatarsHydrated(state)
    const viewerId = resolveActiveViewerId(state)
    const search = filters.search?.trim().toLowerCase() ?? ''

    const activePosts = state.posts
      .filter((p) => p.deletedAt === null)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((record) => hydratePost(state, record, viewerId))

    const filtered = activePosts.filter((post) => {
      if (filters.authorId && post.author.id !== filters.authorId) return false
      if (filters.cropId && post.cropId !== filters.cropId) return false
      if (filters.districtId && post.location.districtId !== filters.districtId) return false
      if (filters.upazilaId && post.location.upazilaId !== filters.upazilaId) return false

      if (filters.status && filters.status !== 'ALL') {
        if (filters.status === 'NEEDS_ADVICE') {
          if (
            post.status !== 'SUSPECTED' ||
            post.latestAssessment !== null ||
            post.activeConfirmation !== null
          ) {
            return false
          }
        } else if (filters.status === 'SUSPECTED') {
          if (!isUnconfirmedStatus(post.status)) return false
        } else if (filters.status === 'CONFIRMED') {
          if (post.status !== 'CONFIRMED') return false
        }
      }

      if (search) {
        const haystack = [
          post.description ?? '',
          post.cropName,
          post.location.districtName,
          post.location.upazilaName,
          post.author.name,
          post.activeConfirmation?.diseaseName ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(search)) return false
      }

      return true
    })

    const page = filters.page ?? 1
    const limit = filters.limit ?? 20
    const start = (page - 1) * limit
    const items = filtered.slice(start, start + limit)

    return {
      items,
      page,
      limit,
      total: filtered.length,
      hasMore: start + items.length < filtered.length,
    }
  },

  async getPostById(postId: string): Promise<PostDetail> {
    const state = loadState()
    await ensureAvatarsHydrated(state)
    const record = state.posts.find((p) => p.id === postId && p.deletedAt === null)
    if (!record) {
      throw new ApiClientError({
        status: 404,
        code: 'POST_NOT_FOUND',
        message: 'This observation could not be found or has been removed.',
      })
    }
    return hydratePostDetail(state, record, resolveActiveViewerId(state))
  },

  async createPost(payload: CreatePostPayload): Promise<PostDetail> {
    const state = loadState()
    const actor = requireActiveUser(state)

    if (actor.role === 'ADMIN') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Administrator accounts cannot publish community crop posts.',
      })
    }

    const crop = getCropById(payload.cropId)
    const district = getDistrictById(payload.districtId)
    const upazila = getUpazilaById(payload.upazilaId)
    if (!crop || !district || !upazila || upazila.districtId !== district.id) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_POST_DATA',
        message: 'Please provide a valid crop, district, and matching upazila.',
      })
    }

    if (payload.images.length < 1 || payload.images.length > 3) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_IMAGE_COUNT',
        message: 'A post must include between 1 and 3 photographs.',
      })
    }

    const coordinates = validateOptionalCoordinates(payload.latitude, payload.longitude)
    const division = getDivisionById(district.divisionId)
    const now = new Date().toISOString()
    const postId = `LL-${Math.floor(2500 + Math.random() * 7400)}`

    const images: PostImage[] = await Promise.all(
      payload.images.map(async (file, index) => ({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${index + 1}`,
        url: await fileToCompactDataUrl(file),
        mimeType: file.type || 'image/jpeg',
        fileSize: file.size,
        displayOrder: index + 1,
        altText: `${crop.name} observation photo ${index + 1}`,
      })),
    )

    const record: StoredPostRecord = {
      id: postId,
      authorId: actor.id,
      cropId: crop.id,
      cropName: crop.name,
      location: {
        divisionId: district.divisionId,
        divisionName: division?.name ?? 'Bangladesh',
        districtId: district.id,
        districtName: district.name,
        upazilaId: upazila.id,
        upazilaName: upazila.name,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      },
      description: payload.description?.trim() || null,
      status: 'SUSPECTED',
      images,
      helpfulUserIds: [],
      seeTooUserIds: [],
      baseHelpfulCount: 0,
      baseSeeTooCount: 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    }

    state.posts.unshift(record)
    state.statusHistory.push({
      id: `hist-${Date.now()}`,
      postId,
      oldStatus: null,
      newStatus: 'SUSPECTED',
      changedByUserId: actor.id,
      changedByName: actor.name,
      reason: 'Farmer published observation',
      createdAt: now,
    })

    saveState(state)
    return hydratePostDetail(state, record, actor.id)
  },

  async updatePost(postId: string, payload: UpdatePostPayload): Promise<PostDetail> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const idx = state.posts.findIndex((p) => p.id === postId && p.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'POST_NOT_FOUND',
        message: 'Post not found.',
      })
    }

    const current = state.posts[idx]
    if (current.authorId !== actor.id) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only the post author can edit this observation.',
      })
    }

    const nextCrop = payload.cropId
      ? getCropById(payload.cropId)
      : getCropById(current.cropId)
    const nextDistrict = payload.districtId
      ? getDistrictById(payload.districtId)
      : getDistrictById(current.location.districtId)
    const nextUpazila = payload.upazilaId
      ? getUpazilaById(payload.upazilaId)
      : getUpazilaById(current.location.upazilaId)

    if (!nextCrop || !nextDistrict || !nextUpazila || nextUpazila.districtId !== nextDistrict.id) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_POST_DATA',
        message: 'Crop, district, and matching upazila must be valid.',
      })
    }

    const keepIds = payload.keepImageIds ?? current.images.map((i) => i.id)
    const keptImages = keepIds
      .map((id) => current.images.find((i) => i.id === id))
      .filter((img): img is PostImage => Boolean(img))
    const newFiles = payload.newImages ?? []
    const totalImages = keptImages.length + newFiles.length

    if (totalImages < 1 || totalImages > 3) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_IMAGE_COUNT',
        message: 'A post must retain between 1 and 3 photographs.',
      })
    }

    const uploadedImages: PostImage[] = await Promise.all(
      newFiles.map(async (file, offset) => ({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${offset + 1}`,
        url: await fileToCompactDataUrl(file),
        mimeType: file.type || 'image/jpeg',
        fileSize: file.size,
        displayOrder: keptImages.length + offset + 1,
        altText: `${nextCrop.name} observation photo`,
      })),
    )

    const nextImages = [...keptImages, ...uploadedImages].map((img, i) => ({
      ...img,
      displayOrder: i + 1,
    }))

    const previousImageIds = current.images.map((i) => i.id).join(',')
    const nextImageIds = nextImages.map((i) => i.id).join(',')
    const imagesChanged = previousImageIds !== nextImageIds

    const nextDescription =
      payload.description !== undefined
        ? payload.description.trim() || null
        : current.description ?? null
    const descriptionChanged = nextDescription !== (current.description ?? null)

    const cropChanged = nextCrop.id !== current.cropId

    const locationChanged =
      nextDistrict.id !== current.location.districtId ||
      nextUpazila.id !== current.location.upazilaId

    const { latitude: nextLatitude, longitude: nextLongitude } = validateOptionalCoordinates(
      payload.latitude !== undefined ? payload.latitude : current.location.latitude ?? null,
      payload.longitude !== undefined ? payload.longitude : current.location.longitude ?? null,
    )
    const gpsChanged =
      nextLatitude !== (current.location.latitude ?? null) ||
      nextLongitude !== (current.location.longitude ?? null)

    const changedFields: string[] = []
    if (imagesChanged) changedFields.push('photos')
    if (cropChanged) changedFields.push('crop')
    if (locationChanged) changedFields.push('location')
    if (gpsChanged) changedFields.push('coordinates')
    if (descriptionChanged) changedFields.push('description')

    const hasMeaningfulEdit = changedFields.length > 0

    const now = new Date().toISOString()
    let nextStatus = current.status

    if (hasMeaningfulEdit && current.status === 'CONFIRMED') {
      // Invalidate active confirmation while retaining all historical confirmations & assessments
      state.confirmations = state.confirmations.map((c) =>
        c.postId === current.id && c.isCurrent ? { ...c, isCurrent: false } : c,
      )
      nextStatus = 'REVIEW_REQUIRED'
      state.statusHistory.push({
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        postId: current.id,
        oldStatus: 'CONFIRMED',
        newStatus: 'REVIEW_REQUIRED',
        changedByUserId: actor.id,
        changedByName: actor.name,
        reason: `Report content edited by author (${changedFields.join(', ')}); active confirmation invalidated for re-review`,
        createdAt: now,
      })
    }

    const division = getDivisionById(nextDistrict.divisionId)
    const updated: StoredPostRecord = {
      ...current,
      cropId: nextCrop.id,
      cropName: nextCrop.name,
      description: nextDescription,
      location: {
        divisionId: nextDistrict.divisionId,
        divisionName: division?.name ?? current.location.divisionName,
        districtId: nextDistrict.id,
        districtName: nextDistrict.name,
        upazilaId: nextUpazila.id,
        upazilaName: nextUpazila.name,
        latitude: nextLatitude,
        longitude: nextLongitude,
      },
      images: nextImages,
      status: nextStatus,
      updatedAt: now,
    }

    state.posts[idx] = updated
    saveState(state)
    return hydratePostDetail(state, updated, actor.id)
  },

  async deletePost(postId: string): Promise<void> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const idx = state.posts.findIndex((p) => p.id === postId && p.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'POST_NOT_FOUND',
        message: 'Post not found.',
      })
    }
    if (state.posts[idx].authorId !== actor.id) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only the post author can delete this post.',
      })
    }

    state.posts[idx] = {
      ...state.posts[idx],
      deletedAt: new Date().toISOString(),
      deletedBy: 'AUTHOR',
    }
    saveState(state)
  },

  async toggleHelpful(postId: string): Promise<Post> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const idx = state.posts.findIndex((p) => p.id === postId && p.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({ status: 404, code: 'POST_NOT_FOUND', message: 'Post not found.' })
    }
    const post = state.posts[idx]
    const exists = post.helpfulUserIds.includes(actor.id)
    post.helpfulUserIds = exists
      ? post.helpfulUserIds.filter((id) => id !== actor.id)
      : [...post.helpfulUserIds, actor.id]
    saveState(state)
    return hydratePost(state, post, actor.id)
  },

  async toggleSeeToo(postId: string): Promise<Post> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const idx = state.posts.findIndex((p) => p.id === postId && p.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({ status: 404, code: 'POST_NOT_FOUND', message: 'Post not found.' })
    }
    const post = state.posts[idx]
    const exists = post.seeTooUserIds.includes(actor.id)
    post.seeTooUserIds = exists
      ? post.seeTooUserIds.filter((id) => id !== actor.id)
      : [...post.seeTooUserIds, actor.id]
    saveState(state)
    return hydratePost(state, post, actor.id)
  },

  async toggleSavePost(postId: string): Promise<{ saved: boolean }> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const postExists = state.posts.some((p) => p.id === postId && p.deletedAt === null)
    if (!postExists) {
      throw new ApiClientError({
        status: 404,
        code: 'POST_NOT_FOUND',
        message: 'Post not found.',
      })
    }
    const currentSaved = new Set(state.savedPostIdsByUser[actor.id] ?? [])
    let saved: boolean
    if (currentSaved.has(postId)) {
      currentSaved.delete(postId)
      saved = false
    } else {
      currentSaved.add(postId)
      saved = true
    }
    state.savedPostIdsByUser[actor.id] = Array.from(currentSaved)
    saveState(state)
    return { saved }
  },

  async getSavedPosts(): Promise<Post[]> {
    const state = loadState()
    const actor = requireActiveUser(state)
    await ensureAvatarsHydrated(state)
    const savedIds = new Set(state.savedPostIdsByUser[actor.id] ?? [])
    return state.posts
      .filter((p) => p.deletedAt === null && savedIds.has(p.id))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((p) => hydratePost(state, p, actor.id))
  },

  async getComments(postId: string): Promise<PostComment[]> {
    const state = loadState()
    await ensureAvatarsHydrated(state)
    return state.comments
      .filter((c) => c.postId === postId && c.deletedAt === null)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((c) => ({
        ...c,
        author: hydrateUserSummaryAvatar(state, c.author),
      }))
  },

  async addComment(postId: string, body: string): Promise<PostComment> {
    const state = loadState()
    const actor = requireActiveUser(state)
    await ensureAvatarsHydrated(state)
    if (actor.role === 'ADMIN') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Administrator accounts cannot post ordinary community comments.',
      })
    }
    const postExists = state.posts.some((p) => p.id === postId && p.deletedAt === null)
    if (!postExists) {
      throw new ApiClientError({ status: 404, code: 'POST_NOT_FOUND', message: 'Post not found.' })
    }
    const trimmed = body.trim()
    if (!trimmed) {
      throw new ApiClientError({
        status: 422,
        code: 'EMPTY_COMMENT',
        message: 'Comment cannot be empty.',
      })
    }
    const now = new Date().toISOString()
    const record: StoredCommentRecord = {
      id: `comm-${Date.now()}`,
      postId,
      author: toUserSummary(actor, state),
      body: trimmed,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    }
    state.comments.push(record)
    saveState(state)
    return record
  },

  async updateComment(commentId: string, body: string): Promise<PostComment> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const idx = state.comments.findIndex((c) => c.id === commentId && c.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
        message: 'Comment not found.',
      })
    }
    if (state.comments[idx].author.id !== actor.id) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'You can only edit your own comments.',
      })
    }
    const trimmed = body.trim()
    if (!trimmed) {
      throw new ApiClientError({
        status: 422,
        code: 'EMPTY_COMMENT',
        message: 'Comment cannot be empty.',
      })
    }
    state.comments[idx] = {
      ...state.comments[idx],
      body: trimmed,
      updatedAt: new Date().toISOString(),
    }
    saveState(state)
    return state.comments[idx]
  },

  async deleteComment(commentId: string): Promise<void> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const idx = state.comments.findIndex((c) => c.id === commentId && c.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
        message: 'Comment not found.',
      })
    }
    if (state.comments[idx].author.id !== actor.id) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'You can only delete your own comments.',
      })
    }
    state.comments[idx] = {
      ...state.comments[idx],
      deletedAt: new Date().toISOString(),
      deletedBy: 'AUTHOR',
    }
    saveState(state)
  },

  async reportPost(postId: string, payload: ReportContentPayload): Promise<void> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const postExists = state.posts.some((p) => p.id === postId && p.deletedAt === null)
    if (!postExists) {
      throw new ApiClientError({
        status: 404,
        code: 'POST_NOT_FOUND',
        message: 'Post not found.',
      })
    }
    const alreadyReported = state.reports.some(
      (r) =>
        r.reporterId === actor.id &&
        r.targetType === 'POST' &&
        r.targetId === postId,
    )
    if (alreadyReported) {
      throw new ApiClientError({
        status: 409,
        code: 'DUPLICATE_REPORT',
        message: 'You have already reported this observation.',
      })
    }
    state.reports.push({
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetType: 'POST',
      targetId: postId,
      postId,
      reporterId: actor.id,
      reason: payload.reason,
      details: payload.details?.trim() || null,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    })
    saveState(state)
  },

  async reportComment(
    postId: string,
    commentId: string,
    payload: ReportContentPayload,
  ): Promise<void> {
    const state = loadState()
    const actor = requireActiveUser(state)
    const commentExists = state.comments.some(
      (c) => c.id === commentId && c.postId === postId && c.deletedAt === null,
    )
    if (!commentExists) {
      throw new ApiClientError({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
        message: 'Comment not found.',
      })
    }
    const alreadyReported = state.reports.some(
      (r) =>
        r.reporterId === actor.id &&
        r.targetType === 'COMMENT' &&
        r.targetId === commentId,
    )
    if (alreadyReported) {
      throw new ApiClientError({
        status: 409,
        code: 'DUPLICATE_REPORT',
        message: 'You have already reported this comment.',
      })
    }
    state.reports.push({
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetType: 'COMMENT',
      targetId: commentId,
      postId,
      reporterId: actor.id,
      reason: payload.reason,
      details: payload.details?.trim() || null,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    })
    saveState(state)
  },

  async confirmPost(postId: string, payload: ConfirmPostPayload): Promise<PostDetail> {
    const state = loadState()
    const actor = requireActiveUser(state)
    if (actor.role !== 'CONSULTANT') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only approved consultants can confirm a crop disease report.',
      })
    }
    const idx = state.posts.findIndex((p) => p.id === postId && p.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({ status: 404, code: 'POST_NOT_FOUND', message: 'Post not found.' })
    }
    const disease = DISEASES.find((d) => d.id === payload.diseaseId)
    if (!disease) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_DISEASE',
        message: 'Please select a valid disease for confirmation.',
      })
    }

    const current = state.posts[idx]
    if (current.authorId === actor.id) {
      throw new ApiClientError({
        status: 403,
        code: 'SELF_ASSESSMENT_FORBIDDEN',
        message: 'Consultants cannot officially confirm their own observations.',
      })
    }
    const now = new Date().toISOString()

    // Retire any previous active confirmation while keeping history intact
    state.confirmations = state.confirmations.map((c) =>
      c.postId === postId && c.isCurrent ? { ...c, isCurrent: false } : c,
    )

    state.confirmations.push({
      id: `conf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      postId,
      consultant: toUserSummary(actor),
      diseaseId: disease.id,
      diseaseName: disease.name,
      remarks: payload.remarks?.trim() || null,
      confirmedAt: now,
      isCurrent: true,
    })

    if (current.status !== 'CONFIRMED') {
      state.statusHistory.push({
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        postId,
        oldStatus: current.status,
        newStatus: 'CONFIRMED',
        changedByUserId: actor.id,
        changedByName: actor.name,
        reason: `Confirmed by verified consultant as ${disease.name}`,
        createdAt: now,
      })
    }

    state.posts[idx] = {
      ...current,
      status: 'CONFIRMED',
      updatedAt: now,
    }

    saveState(state)
    return hydratePostDetail(state, state.posts[idx], actor.id)
  },

  async assessPost(postId: string, payload: AssessPostPayload): Promise<PostDetail> {
    const state = loadState()
    const actor = requireActiveUser(state)
    if (actor.role !== 'CONSULTANT') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only approved consultants can submit official assessments.',
      })
    }
    const idx = state.posts.findIndex((p) => p.id === postId && p.deletedAt === null)
    if (idx === -1) {
      throw new ApiClientError({ status: 404, code: 'POST_NOT_FOUND', message: 'Post not found.' })
    }
    if (!payload.remarks.trim()) {
      throw new ApiClientError({
        status: 422,
        code: 'REMARKS_REQUIRED',
        message: 'Please include an explanatory note for the farmer.',
      })
    }

    const current = state.posts[idx]
    if (current.authorId === actor.id) {
      throw new ApiClientError({
        status: 403,
        code: 'SELF_ASSESSMENT_FORBIDDEN',
        message: 'Consultants cannot officially confirm their own observations.',
      })
    }
    const now = new Date().toISOString()

    state.assessments.push({
      id: `assess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      postId,
      consultant: toUserSummary(actor),
      action: payload.action,
      remarks: payload.remarks.trim(),
      createdAt: now,
    })

    if (payload.action === 'KEEP_SUSPECTED') {
      if (current.status === 'REVIEW_REQUIRED') {
        state.statusHistory.push({
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          postId,
          oldStatus: 'REVIEW_REQUIRED',
          newStatus: 'SUSPECTED',
          changedByUserId: actor.id,
          changedByName: actor.name,
          reason: 'Verified consultant reviewed updated report and marked as suspected',
          createdAt: now,
        })
      }
      // When current.status === 'SUSPECTED', status remains unchanged so no status-history entry is created
      state.posts[idx] = {
        ...current,
        status: 'SUSPECTED',
        updatedAt: now,
      }
    } else if (payload.action === 'REQUEST_MORE_PHOTOS') {
      if (current.status === 'CONFIRMED') {
        state.confirmations = state.confirmations.map((c) =>
          c.postId === postId && c.isCurrent ? { ...c, isCurrent: false } : c,
        )
      }
      if (current.status !== 'REVIEW_REQUIRED') {
        state.statusHistory.push({
          id: `hist-${Date.now()}`,
          postId,
          oldStatus: current.status,
          newStatus: 'REVIEW_REQUIRED',
          changedByUserId: actor.id,
          changedByName: actor.name,
          reason: 'Verified consultant requested additional photographs',
          createdAt: now,
        })
      }
      state.posts[idx] = {
        ...current,
        status: 'REVIEW_REQUIRED',
        updatedAt: now,
      }
    }

    saveState(state)
    return hydratePostDetail(state, state.posts[idx], actor.id)
  },

  async getConsultantAssessmentHistory(): Promise<ConsultantHistoryItem[]> {
    const state = loadState()
    const actor = requireActiveUser(state)
    if (actor.role !== 'CONSULTANT') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Consultant workspace is restricted to approved consultants.',
      })
    }

    const postMap = new Map(state.posts.map((p) => [p.id, p]))

    const confirmationItems: ConsultantHistoryItem[] = state.confirmations
      .filter((c) => c.consultant.id === actor.id)
      .map((c) => {
        const post = postMap.get(c.postId)
        const cropName = post?.cropName ?? 'Crop'
        const upazilaName = post?.location.upazilaName ?? 'Unknown upazila'
        const districtName = post?.location.districtName ?? 'Bangladesh'
        return {
          id: c.id,
          kind: 'CONFIRMATION',
          postId: c.postId,
          postHeading: post
            ? generatePostHeading({
                description: post.description,
                cropName: post.cropName,
                upazilaName: post.location.upazilaName,
                districtName: post.location.districtName,
              })
            : `Observation ${c.postId}`,
          cropId: post?.cropId ?? '',
          cropName,
          locationLabel: `${upazilaName}, ${districtName}`,
          currentPostStatus: post?.status ?? 'CONFIRMED',
          postDeleted: post ? post.deletedAt !== null : true,
          diseaseName: c.diseaseName,
          isCurrentConfirmation: c.isCurrent,
          remarks: c.remarks,
          createdAt: c.confirmedAt,
        }
      })

    const assessmentItems: ConsultantHistoryItem[] = state.assessments
      .filter((a) => a.consultant.id === actor.id)
      .map((a) => {
        const post = postMap.get(a.postId)
        const cropName = post?.cropName ?? 'Crop'
        const upazilaName = post?.location.upazilaName ?? 'Unknown upazila'
        const districtName = post?.location.districtName ?? 'Bangladesh'
        return {
          id: a.id,
          kind: 'ASSESSMENT',
          postId: a.postId,
          postHeading: post
            ? generatePostHeading({
                description: post.description,
                cropName: post.cropName,
                upazilaName: post.location.upazilaName,
                districtName: post.location.districtName,
              })
            : `Observation ${a.postId}`,
          cropId: post?.cropId ?? '',
          cropName,
          locationLabel: `${upazilaName}, ${districtName}`,
          currentPostStatus: post?.status ?? 'SUSPECTED',
          postDeleted: post ? post.deletedAt !== null : true,
          assessmentAction: a.action,
          remarks: a.remarks,
          createdAt: a.createdAt,
        }
      })

    return [...confirmationItems, ...assessmentItems].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  },

  async getConsultantReviewQueue(
    filters: ConsultantQueueFilters = {},
  ): Promise<ConsultantQueueItem[]> {
    const state = loadState()
    const actor = requireActiveUser(state)
    if (actor.role !== 'CONSULTANT') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Consultant workspace is restricted to approved consultants.',
      })
    }

    const search = filters.search?.trim().toLowerCase() ?? ''
    const priorityDistrictId = actor.serviceDistrictId ?? actor.districtId
    const nowMs = Date.now()
    const cutoffMs =
      filters.dateRange === '7d'
        ? nowMs - 7 * 86400000
        : filters.dateRange === '30d'
          ? nowMs - 30 * 86400000
          : filters.dateRange === '90d'
            ? nowMs - 90 * 86400000
            : null

    const openPosts = state.posts
      .filter((p) => p.deletedAt === null && isUnconfirmedStatus(p.status))
      .map((record) => {
        const hydrated = hydratePost(state, record, actor.id)
        const hasAnyAssessment =
          state.assessments.some((a) => a.postId === record.id) ||
          state.confirmations.some((c) => c.postId === record.id)
        const matchesServiceDistrict =
          Boolean(priorityDistrictId) && hydrated.location.districtId === priorityDistrictId
        const matchesCrop = actor.mainCropIds.includes(hydrated.cropId)
        const priorityScore =
          (matchesServiceDistrict ? 2 : 0) + (matchesCrop ? 1 : 0)

        return {
          ...hydrated,
          matchesServiceDistrict,
          matchesCrop,
          priorityScore,
          hasAnyAssessment,
          isOwnPost: hydrated.author.id === actor.id,
        } satisfies ConsultantQueueItem
      })

    const filtered = openPosts.filter((item) => {
      if (filters.cropId && item.cropId !== filters.cropId) return false
      if (filters.divisionId && item.location.divisionId !== filters.divisionId) return false
      if (filters.districtId && item.location.districtId !== filters.districtId) return false
      if (filters.upazilaId && item.location.upazilaId !== filters.upazilaId) return false

      if (cutoffMs !== null && new Date(item.createdAt).getTime() < cutoffMs) {
        return false
      }

      if (filters.status && filters.status !== 'ALL_OPEN') {
        if (filters.status === 'NEEDS_INITIAL_REVIEW') {
          if (item.status !== 'SUSPECTED' || item.hasAnyAssessment) return false
        } else if (item.status !== filters.status) {
          return false
        }
      }

      if (search) {
        const haystack = [
          item.id,
          item.description ?? '',
          item.cropName,
          item.location.districtName,
          item.location.upazilaName,
          item.author.name,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(search)) return false
      }

      return true
    })

    const prioritize = filters.prioritizeMatches !== false
    return filtered.sort((a, b) => {
      if (prioritize && b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })
  },

  async getConsultantOverview(): Promise<ConsultantWorkspaceOverview> {
    const state = loadState()
    const actor = requireActiveUser(state)
    if (actor.role !== 'CONSULTANT') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Consultant workspace is restricted to approved consultants.',
      })
    }

    const activePosts = state.posts.filter((p) => p.deletedAt === null)
    const queue = await this.getConsultantReviewQueue({ prioritizeMatches: true })
    const history = await this.getConsultantAssessmentHistory()

    const awaitingInitialReview = queue.filter(
      (item) => item.status === 'SUSPECTED' && !item.hasAnyAssessment,
    ).length
    const suspectedWithNote = queue.filter(
      (item) => item.status === 'SUSPECTED' && item.hasAnyAssessment,
    ).length
    const needsMorePhotos = queue.filter(
      (item) => item.status === 'REVIEW_REQUIRED',
    ).length
    const confirmedTotal = activePosts.filter((p) => p.status === 'CONFIRMED').length
    const matchingPriorityCount = queue.filter((item) => item.priorityScore > 0).length
    const myActiveConfirmationsCount = history.filter(
      (h) => h.kind === 'CONFIRMATION' && h.isCurrentConfirmation && !h.postDeleted,
    ).length

    return {
      awaitingInitialReview,
      suspectedWithNote,
      needsMorePhotos,
      confirmedTotal,
      myAssessmentsCount: history.length,
      myActiveConfirmationsCount,
      matchingPriorityCount,
      recentActivity: history.slice(0, 6),
    }
  },

  async getActiveConsultantsThisWeek(): Promise<ActiveConsultantSummary[]> {
    const state = loadState()
    await ensureAvatarsHydrated(state)
    const consultants = state.users.filter((u) => u.role === 'CONSULTANT' && u.isActive)
    return consultants.map((consultant) => ({
      consultant: toUserSummary(consultant, state),
      districtName: consultant.districtName ?? 'Bangladesh',
      specialization: consultant.specialization ?? 'Agricultural extension',
      assessmentsThisWeek:
        state.confirmations.filter((c) => c.consultant.id === consultant.id).length +
        state.assessments.filter((a) => a.consultant.id === consultant.id).length,
    }))
  },

  async getLocalSummary(districtId?: string | null): Promise<LocalRegionSummary> {
    const state = loadState()
    const activePosts = state.posts.filter((p) => p.deletedAt === null)
    const districtPosts = districtId
      ? activePosts.filter((p) => p.location.districtId === districtId)
      : []

    const targetPosts = districtPosts.length > 0 ? districtPosts : activePosts
    const district = districtId && districtPosts.length > 0 ? getDistrictById(districtId) : null

    const confirmedCount = targetPosts.filter((p) => p.status === 'CONFIRMED').length
    const unconfirmedCount = targetPosts.filter((p) => isUnconfirmedStatus(p.status)).length

    const cropCounts = new Map<string, number>()
    targetPosts.forEach((p) => {
      cropCounts.set(p.cropName, (cropCounts.get(p.cropName) ?? 0) + 1)
    })
    const topCropName =
      Array.from(cropCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

    return {
      regionName: district ? `${district.name} district` : 'Across Bangladesh',
      districtId: district?.id ?? null,
      confirmedCount,
      unconfirmedCount,
      totalCount: targetPosts.length,
      topCropName,
    }
  },

  getPendingApplicationsCount(): number {
    return loadState().consultantApplications.filter((a) => a.status === 'PENDING').length
  },

  async getAdminOverview(): Promise<AdminOverviewStats> {
    const state = loadState()
    requireAdminUser(state)

    const farmersCount = state.users.filter((u) => u.role === 'FARMER').length
    const consultantsCount = state.users.filter((u) => u.role === 'CONSULTANT').length
    const adminsCount = state.users.filter((u) => u.role === 'ADMIN').length
    const suspendedUsersCount = state.users.filter((u) => !u.isActive).length
    const pendingVerifications = state.consultantApplications.filter(
      (a) => a.status === 'PENDING',
    ).length

    const activePosts = state.posts.filter((p) => p.deletedAt === null)
    const suspectedReports = activePosts.filter((p) => p.status === 'SUSPECTED').length
    const reviewRequiredReports = activePosts.filter(
      (p) => p.status === 'REVIEW_REQUIRED',
    ).length
    const confirmedReports = activePosts.filter((p) => p.status === 'CONFIRMED').length
    const unresolvedFlags = state.reports.filter((r) => r.status === 'PENDING').length

    const weekCutoffMs = Date.now() - 7 * 86400000
    const cropMap = new Map<string, { cropId: string; cropName: string; count: number }>()
    for (const post of activePosts) {
      if (new Date(post.createdAt).getTime() >= weekCutoffMs) {
        const existing = cropMap.get(post.cropId)
        if (existing) {
          existing.count += 1
        } else {
          cropMap.set(post.cropId, {
            cropId: post.cropId,
            cropName: post.cropName,
            count: 1,
          })
        }
      }
    }

    const recentActivity = [...state.auditLogs]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8)
      .map((entry) => ({ ...entry }))

    return {
      totalUsers: state.users.length,
      farmersCount,
      consultantsCount,
      adminsCount,
      suspendedUsersCount,
      pendingVerifications,
      totalPosts: activePosts.length,
      suspectedReports,
      reviewRequiredReports,
      confirmedReports,
      unresolvedFlags,
      reportsByCropThisWeek: Array.from(cropMap.values()).sort((a, b) => b.count - a.count),
      recentActivity,
    }
  },

  async getConsultantApplications(
    filters: AdminApplicationListFilters = {},
  ): Promise<ConsultantApplication[]> {
    const state = loadState()
    requireAdminUser(state)

    const search = filters.search?.trim().toLowerCase() ?? ''
    return state.consultantApplications
      .filter((app) => {
        if (filters.status && filters.status !== 'ALL' && app.status !== filters.status) {
          return false
        }
        if (search) {
          const haystack = [
            app.applicantName,
            app.applicantEmail,
            app.organization,
            app.designation,
            app.specialization,
            app.districtName,
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(search)) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
      .map(hydrateConsultantApplication)
  },

  async reviewConsultantApplication(
    applicationId: string,
    payload: ReviewConsultantApplicationPayload,
  ): Promise<ConsultantApplication> {
    const state = loadState()
    const actor = requireAdminUser(state)

    const idx = state.consultantApplications.findIndex((a) => a.id === applicationId)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'APPLICATION_NOT_FOUND',
        message: 'Consultant application not found.',
      })
    }

    const current = state.consultantApplications[idx]
    if (current.status !== 'PENDING') {
      throw new ApiClientError({
        status: 409,
        code: 'APPLICATION_ALREADY_REVIEWED',
        message: 'Only pending consultant applications can be approved or rejected.',
      })
    }

    const now = new Date().toISOString()
    const normalizedEmail = current.applicantEmail.trim().toLowerCase()
    const remarks = payload.reviewRemarks?.trim() || null

    if (payload.decision === 'REJECTED') {
      const updatedApp: ConsultantApplication = {
        ...current,
        status: 'REJECTED',
        reviewedAt: now,
        reviewedByAdminName: actor.name,
        reviewRemarks: remarks,
      }
      state.consultantApplications[idx] = updatedApp
      appendAuditLog(state, actor, {
        action: 'CONSULTANT_APPLICATION_REJECTED',
        entityType: 'CONSULTANT_APPLICATION',
        entityId: updatedApp.id,
        targetLabel: `${updatedApp.applicantName} (${updatedApp.applicantEmail})`,
        beforeValue: 'PENDING',
        afterValue: 'REJECTED',
        reason: remarks,
        outcome: 'Succeeded',
        details: remarks ? `Rejected application: ${remarks}` : 'Rejected consultant application.',
        createdAt: now,
      })
      saveState(state)
      return hydrateConsultantApplication(updatedApp)
    }

    if (state.users.some((u) => u.email?.toLowerCase() === normalizedEmail)) {
      throw new ApiClientError({
        status: 409,
        code: 'EMAIL_EXISTS',
        message: 'An account with this email address already exists.',
      })
    }

    const normalizedPhone = current.phoneNumber
      ? normalizeBangladeshPhoneNumber(current.phoneNumber)
      : null
    if (normalizedPhone && findUserByNormalizedPhone(state.users, normalizedPhone)) {
      throw new ApiClientError({
        status: 409,
        code: 'PHONE_EXISTS',
        message: 'An account with this phone number already exists.',
      })
    }

    const district = getDistrictById(current.districtId)
    if (!district) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_DISTRICT',
        message: 'Application references an invalid district code.',
      })
    }

    // Preserve applicant's submitted password digest; seed pending applications initialize from demo hint
    if (!state.credentialDigestsByEmail[normalizedEmail]) {
      const isSeedApp = SEED_CONSULTANT_APPLICATIONS.some((a) => a.id === current.id)
      if (!isSeedApp) {
        throw new ApiClientError({
          status: 422,
          code: 'MISSING_APPLICANT_CREDENTIAL',
          message: 'Applicant credential digest could not be located for account activation.',
        })
      }
      state.credentialDigestsByEmail[normalizedEmail] = await hashMockPassword(
        DEMO_LOGIN_HINT_PASSWORD,
      )
    }

    const createdUser: AuthUser = {
      id: `user-consultant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: current.applicantName,
      email: normalizedEmail,
      phoneNumber: normalizedPhone,
      role: 'CONSULTANT',
      districtId: district.id,
      districtName: district.name,
      serviceDistrictId: district.id,
      serviceDistrictName: district.name,
      designation: current.designation,
      organization: current.organization,
      specialization: current.specialization,
      yearsExperience: current.yearsExperience,
      contactInfo: current.contactInfo,
      mainCropIds: [...current.mainCropIds],
      verifiedAt: now,
      isActive: true,
      createdAt: now,
    }

    const updatedApp: ConsultantApplication = {
      ...current,
      status: 'APPROVED',
      reviewedAt: now,
      reviewedByAdminName: actor.name,
      reviewRemarks: remarks,
    }

    state.users.push(createdUser)
    state.consultantApplications[idx] = updatedApp
    appendAuditLog(state, actor, {
      action: 'CONSULTANT_APPLICATION_APPROVED',
      entityType: 'CONSULTANT_APPLICATION',
      entityId: updatedApp.id,
      targetLabel: `${createdUser.name} (${createdUser.email})`,
      beforeValue: 'PENDING',
      afterValue: 'APPROVED (CONSULTANT)',
      reason: remarks,
      outcome: 'Succeeded',
      details: remarks
        ? `Approved consultant verification for ${district.name}: ${remarks}`
        : `Approved consultant verification and activated verified service district ${district.name}.`,
      createdAt: now,
    })
    saveState(state)
    return hydrateConsultantApplication(updatedApp)
  },

  async getAdminUsers(filters: AdminUserListFilters = {}): Promise<AdminManagedUser[]> {
    const state = loadState()
    requireAdminUser(state)
    await ensureAvatarsHydrated(state)

    const search = filters.search?.trim().toLowerCase() ?? ''
    return state.users
      .filter((u) => {
        if (filters.role && filters.role !== 'ALL' && u.role !== filters.role) return false
        if (filters.isActive === 'ACTIVE' && !u.isActive) return false
        if (filters.isActive === 'SUSPENDED' && u.isActive) return false
        if (search) {
          const haystack = [
            u.name,
            u.email ?? '',
            u.phoneNumber ?? '',
            u.districtName ?? '',
            u.specialization ?? '',
            u.organization ?? '',
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(search)) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((u) => buildAdminManagedUser(state, u))
  },

  async getAdminUserDetail(userId: string): Promise<AdminUserDetail> {
    const state = loadState()
    requireAdminUser(state)
    await ensureAvatarsHydrated(state)

    const user = state.users.find((u) => u.id === userId)
    if (!user) {
      throw new ApiClientError({
        status: 404,
        code: 'USER_NOT_FOUND',
        message: 'Member account not found.',
      })
    }

    const normalizedUserEmail = normalizeOptionalEmail(user.email)
    const normalizedUserPhone = user.phoneNumber
      ? normalizeBangladeshPhoneNumber(user.phoneNumber)
      : null

    const applicationHistory = state.consultantApplications
      .filter((a) => {
        if (normalizedUserEmail && a.applicantEmail.toLowerCase() === normalizedUserEmail) {
          return true
        }
        if (normalizedUserPhone && a.phoneNumber) {
          return normalizeBangladeshPhoneNumber(a.phoneNumber) === normalizedUserPhone
        }
        return false
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
      .map(hydrateConsultantApplication)

    return {
      ...buildAdminManagedUser(state, user),
      applicationHistory,
    }
  },

  async updateAdminUserStatus(
    userId: string,
    payload: UpdateUserStatusPayload,
  ): Promise<AdminManagedUser> {
    const state = loadState()
    const actor = requireAdminUser(state)

    const idx = state.users.findIndex((u) => u.id === userId)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'USER_NOT_FOUND',
        message: 'Member account not found.',
      })
    }

    if (userId === actor.id && !payload.isActive) {
      throw new ApiClientError({
        status: 422,
        code: 'SELF_SUSPENSION_FORBIDDEN',
        message: 'Administrators cannot suspend their own active account.',
      })
    }

    const current = state.users[idx]
    if (current.isActive === payload.isActive) {
      return buildAdminManagedUser(state, current)
    }

    const updated: AuthUser = {
      ...current,
      isActive: payload.isActive,
    }
    state.users[idx] = updated

    const reason = payload.reason?.trim()
    appendAuditLog(state, actor, {
      action: payload.isActive ? 'USER_REACTIVATED' : 'USER_SUSPENDED',
      entityType: 'USER',
      entityId: updated.id,
      targetLabel: `${updated.name} (${updated.email ?? updated.phoneNumber ?? updated.id})`,
      beforeValue: current.isActive ? 'Active' : 'Suspended',
      afterValue: payload.isActive ? 'Active' : 'Suspended',
      reason: reason || null,
      outcome: 'Succeeded',
      details: reason
        ? `${payload.isActive ? 'Reactivated' : 'Suspended'} ${updated.role.toLowerCase()} account: ${reason}`
        : `${payload.isActive ? 'Reactivated' : 'Suspended'} ${updated.role.toLowerCase()} account.`,
    })
    saveState(state)
    return buildAdminManagedUser(state, updated)
  },

  async getModerationQueue(
    filters: AdminModerationFilters = {},
  ): Promise<FlaggedContentItem[]> {
    const state = loadState()
    requireAdminUser(state)

    const search = filters.search?.trim().toLowerCase() ?? ''
    return state.reports
      .map((flag) => hydrateFlaggedContentItem(state, flag))
      .filter((item) => {
        if (filters.status && filters.status !== 'ALL' && item.status !== filters.status) {
          return false
        }
        if (
          filters.targetType &&
          filters.targetType !== 'ALL' &&
          item.targetType !== filters.targetType
        ) {
          return false
        }
        if (search) {
          const haystack = [
            item.id,
            item.postId,
            item.previewText,
            item.authorName,
            item.reporterName,
            item.reason,
            item.details ?? '',
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(search)) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  },

  async getModerationTargetDetail(
    targetType: 'POST' | 'COMMENT',
    targetId: string,
  ): Promise<AdminModerationTargetDetail> {
    const state = loadState()
    requireAdminUser(state)

    const flags = state.reports
      .filter((r) => r.targetType === targetType && r.targetId === targetId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => hydrateFlaggedContentItem(state, r))

    const moderationHistory = state.moderationActions
      .filter((m) => m.targetType === targetType && m.targetId === targetId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((m) => ({ ...m }))

    if (targetType === 'POST') {
      const postRecord = state.posts.find((p) => p.id === targetId)
      if (!postRecord) {
        throw new ApiClientError({
          status: 404,
          code: 'POST_NOT_FOUND',
          message: 'Observation not found.',
        })
      }
      return {
        targetType: 'POST',
        targetId,
        postId: postRecord.id,
        post: hydratePostDetail(state, postRecord, null),
        parentPostDeleted: postRecord.deletedAt !== null,
        comment: null,
        isDeleted: postRecord.deletedAt !== null,
        deletedAt: postRecord.deletedAt,
        deletedBy: postRecord.deletedBy ?? null,
        flags,
        moderationHistory,
      }
    }

    const commentRecord = state.comments.find((c) => c.id === targetId)
    if (!commentRecord) {
      throw new ApiClientError({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
        message: 'Comment not found.',
      })
    }
    const parentPost = state.posts.find((p) => p.id === commentRecord.postId)
    return {
      targetType: 'COMMENT',
      targetId,
      postId: commentRecord.postId,
      post: parentPost ? hydratePostDetail(state, parentPost, null) : null,
      parentPostDeleted: parentPost ? parentPost.deletedAt !== null : true,
      comment: {
        ...commentRecord,
        deletedBy: commentRecord.deletedBy ?? null,
      },
      isDeleted: commentRecord.deletedAt !== null,
      deletedAt: commentRecord.deletedAt,
      deletedBy: commentRecord.deletedBy ?? null,
      flags,
      moderationHistory,
    }
  },

  async dismissModerationFlag(flagId: string, reason?: string): Promise<FlaggedContentItem> {
    const state = loadState()
    const actor = requireAdminUser(state)

    const idx = state.reports.findIndex((r) => r.id === flagId)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'FLAG_NOT_FOUND',
        message: 'Moderation flag not found.',
      })
    }

    const current = state.reports[idx]
    if (current.status !== 'PENDING') {
      throw new ApiClientError({
        status: 409,
        code: 'FLAG_ALREADY_RESOLVED',
        message: 'Only pending moderation flags can be dismissed.',
      })
    }

    const now = new Date().toISOString()
    const note = reason?.trim() || null
    state.reports[idx] = {
      ...current,
      status: 'DISMISSED',
      reviewedByAdminId: actor.id,
      reviewedByAdminName: actor.name,
      reviewedAt: now,
      resolutionNote: note,
    }

    state.moderationActions.push({
      id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      adminId: actor.id,
      adminName: actor.name,
      targetType: current.targetType,
      targetId: current.targetId,
      postId: current.postId,
      flagId: current.id,
      action: 'DISMISS',
      reason: note,
      createdAt: now,
    })

    appendAuditLog(state, actor, {
      action: 'MODERATION_FLAG_DISMISSED',
      entityType: 'CONTENT_FLAG',
      entityId: current.id,
      targetLabel:
        current.targetType === 'POST'
          ? `Observation ${current.postId}`
          : `Comment ${current.targetId} on ${current.postId}`,
      beforeValue: 'PENDING',
      afterValue: 'DISMISSED',
      reason: note,
      outcome: 'Succeeded',
      details: note ? `Dismissed moderation flag: ${note}` : 'Dismissed moderation flag.',
      createdAt: now,
    })

    saveState(state)
    return hydrateFlaggedContentItem(state, state.reports[idx])
  },

  async moderateContentTarget(
    targetType: 'POST' | 'COMMENT',
    targetId: string,
    payload: ModerationTargetActionPayload,
  ): Promise<AdminModerationTargetDetail> {
    const state = loadState()
    const actor = requireAdminUser(state)

    const now = new Date().toISOString()
    const note = payload.reason?.trim() || null

    if (targetType === 'POST') {
      const idx = state.posts.findIndex((p) => p.id === targetId)
      if (idx === -1) {
        throw new ApiClientError({
          status: 404,
          code: 'POST_NOT_FOUND',
          message: 'Observation not found.',
        })
      }
      const target = state.posts[idx]

      if (payload.action === 'HIDE') {
        if (target.deletedAt !== null && target.deletedBy === 'MODERATION') {
          throw new ApiClientError({
            status: 409,
            code: 'ALREADY_HIDDEN',
            message: 'This observation is already hidden by moderation.',
          })
        }
        if (target.deletedAt !== null) {
          throw new ApiClientError({
            status: 409,
            code: 'TARGET_ALREADY_DELETED',
            message: 'Content deleted by its author cannot be hidden via moderation.',
          })
        }
        state.posts[idx] = {
          ...target,
          deletedAt: now,
          deletedBy: 'MODERATION',
        }
        // Resolve outstanding PENDING flags for this target without touching previously DISMISSED flags
        state.reports = state.reports.map((r) =>
          r.targetType === 'POST' && r.targetId === targetId && r.status === 'PENDING'
            ? {
                ...r,
                status: 'REMOVED',
                reviewedByAdminId: actor.id,
                reviewedByAdminName: actor.name,
                reviewedAt: now,
                resolutionNote: note,
              }
            : r,
        )
        state.moderationActions.push({
          id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          adminId: actor.id,
          adminName: actor.name,
          targetType: 'POST',
          targetId,
          postId: targetId,
          action: 'HIDE',
          reason: note,
          createdAt: now,
        })
        appendAuditLog(state, actor, {
          action: 'MODERATION_POST_HIDDEN',
          entityType: 'POST',
          entityId: targetId,
          targetLabel: `Observation ${targetId}`,
          beforeValue: 'Active (Visible)',
          afterValue: 'Hidden by moderation',
          reason: note,
          outcome: 'Succeeded',
          details: note
            ? `Hidden observation via moderation: ${note}`
            : 'Hidden observation via moderation and resolved pending flags.',
          createdAt: now,
        })
      } else {
        if (target.deletedAt === null) {
          throw new ApiClientError({
            status: 409,
            code: 'TARGET_NOT_DELETED',
            message: 'This observation is currently active.',
          })
        }
        if (target.deletedBy !== 'MODERATION') {
          throw new ApiClientError({
            status: 403,
            code: 'AUTHOR_DELETED_CANNOT_RESTORE',
            message: 'Content deleted by its author cannot be restored through moderation.',
          })
        }
        state.posts[idx] = {
          ...target,
          deletedAt: null,
          deletedBy: null,
        }
        state.moderationActions.push({
          id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          adminId: actor.id,
          adminName: actor.name,
          targetType: 'POST',
          targetId,
          postId: targetId,
          action: 'RESTORE',
          reason: note,
          createdAt: now,
        })
        appendAuditLog(state, actor, {
          action: 'MODERATION_POST_RESTORED',
          entityType: 'POST',
          entityId: targetId,
          targetLabel: `Observation ${targetId}`,
          beforeValue: 'Hidden by moderation',
          afterValue: 'Active (Restored)',
          reason: note,
          outcome: 'Succeeded',
          details: note
            ? `Restored observation via moderation: ${note}`
            : 'Restored observation via moderation.',
          createdAt: now,
        })
      }

      saveState(state)
      return this.getModerationTargetDetail('POST', targetId)
    }

    const idx = state.comments.findIndex((c) => c.id === targetId)
    if (idx === -1) {
      throw new ApiClientError({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
        message: 'Comment not found.',
      })
    }
    const target = state.comments[idx]

    if (payload.action === 'HIDE') {
      if (target.deletedAt !== null && target.deletedBy === 'MODERATION') {
        throw new ApiClientError({
          status: 409,
          code: 'ALREADY_HIDDEN',
          message: 'This comment is already hidden by moderation.',
        })
      }
      if (target.deletedAt !== null) {
        throw new ApiClientError({
          status: 409,
          code: 'TARGET_ALREADY_DELETED',
          message: 'Comments deleted by their author cannot be hidden via moderation.',
        })
      }
      state.comments[idx] = {
        ...target,
        deletedAt: now,
        deletedBy: 'MODERATION',
      }
      state.reports = state.reports.map((r) =>
        r.targetType === 'COMMENT' && r.targetId === targetId && r.status === 'PENDING'
          ? {
              ...r,
              status: 'REMOVED',
              reviewedByAdminId: actor.id,
              reviewedByAdminName: actor.name,
              reviewedAt: now,
              resolutionNote: note,
            }
          : r,
      )
      state.moderationActions.push({
        id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        adminId: actor.id,
        adminName: actor.name,
        targetType: 'COMMENT',
        targetId,
        postId: target.postId,
        action: 'HIDE',
        reason: note,
        createdAt: now,
      })
      appendAuditLog(state, actor, {
        action: 'MODERATION_COMMENT_HIDDEN',
        entityType: 'COMMENT',
        entityId: targetId,
        targetLabel: `Comment ${targetId} on ${target.postId}`,
        beforeValue: 'Active (Visible)',
        afterValue: 'Hidden by moderation',
        reason: note,
        outcome: 'Succeeded',
        details: note
          ? `Hidden comment via moderation: ${note}`
          : 'Hidden comment via moderation and resolved pending flags.',
        createdAt: now,
      })
    } else {
      if (target.deletedAt === null) {
        throw new ApiClientError({
          status: 409,
          code: 'TARGET_NOT_DELETED',
          message: 'This comment is currently active.',
        })
      }
      if (target.deletedBy !== 'MODERATION') {
        throw new ApiClientError({
          status: 403,
          code: 'AUTHOR_DELETED_CANNOT_RESTORE',
          message: 'Comments deleted by their author cannot be restored through moderation.',
        })
      }
      state.comments[idx] = {
        ...target,
        deletedAt: null,
        deletedBy: null,
      }
      state.moderationActions.push({
        id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        adminId: actor.id,
        adminName: actor.name,
        targetType: 'COMMENT',
        targetId,
        postId: target.postId,
        action: 'RESTORE',
        reason: note,
        createdAt: now,
      })
      appendAuditLog(state, actor, {
        action: 'MODERATION_COMMENT_RESTORED',
        entityType: 'COMMENT',
        entityId: targetId,
        targetLabel: `Comment ${targetId} on ${target.postId}`,
        beforeValue: 'Hidden by moderation',
        afterValue: 'Active (Restored)',
        reason: note,
        outcome: 'Succeeded',
        details: note
          ? `Restored comment via moderation: ${note}`
          : 'Restored comment via moderation.',
        createdAt: now,
      })
    }

    saveState(state)
    return this.getModerationTargetDetail('COMMENT', targetId)
  },

  async getAdminReports(filters: AdminReportListFilters = {}): Promise<Post[]> {
    const state = loadState()
    requireAdminUser(state)
    await ensureAvatarsHydrated(state)

    const search = filters.search?.trim().toLowerCase() ?? ''
    const nowMs = Date.now()
    const cutoffMs =
      filters.dateRange === '7d'
        ? nowMs - 7 * 86400000
        : filters.dateRange === '30d'
          ? nowMs - 30 * 86400000
          : filters.dateRange === '90d'
            ? nowMs - 90 * 86400000
            : null

    return state.posts
      .filter((p) => p.deletedAt === null)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((record) => hydratePost(state, record, null))
      .filter((post) => {
        if (filters.status && filters.status !== 'ALL' && post.status !== filters.status) {
          return false
        }
        if (filters.cropId && post.cropId !== filters.cropId) return false
        if (filters.divisionId && post.location.divisionId !== filters.divisionId) return false
        if (filters.districtId && post.location.districtId !== filters.districtId) return false
        if (filters.upazilaId && post.location.upazilaId !== filters.upazilaId) return false
        if (cutoffMs !== null && new Date(post.createdAt).getTime() < cutoffMs) {
          return false
        }
        if (search) {
          const haystack = [
            post.id,
            post.description ?? '',
            post.cropName,
            post.location.divisionName,
            post.location.districtName,
            post.location.upazilaName,
            post.author.name,
            post.activeConfirmation?.diseaseName ?? '',
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(search)) return false
        }
        return true
      })
  },

  async getAdminReportById(postId: string): Promise<PostDetail> {
    const state = loadState()
    requireAdminUser(state)
    await ensureAvatarsHydrated(state)

    const record = state.posts.find((p) => p.id === postId && p.deletedAt === null)
    if (!record) {
      throw new ApiClientError({
        status: 404,
        code: 'POST_NOT_FOUND',
        message: 'Agricultural report not found or removed.',
      })
    }
    return hydratePostDetail(state, record, null)
  },

  async getAdminAuditLogs(filters: AdminAuditLogFilters = {}): Promise<AdminAuditLogEntry[]> {
    const state = loadState()
    requireAdminUser(state)

    const search = filters.search?.trim().toLowerCase() ?? ''
    const nowMs = Date.now()
    const cutoffMs =
      filters.dateRange === '7d'
        ? nowMs - 7 * 86400000
        : filters.dateRange === '30d'
          ? nowMs - 30 * 86400000
          : filters.dateRange === '90d'
            ? nowMs - 90 * 86400000
            : null

    return state.auditLogs
      .filter((entry) => {
        if (filters.actorRole && filters.actorRole !== 'ALL') {
          if (entry.actorRole !== filters.actorRole) return false
        }
        if (filters.action && filters.action !== 'ALL' && entry.action !== filters.action) {
          return false
        }
        if (
          filters.entityType &&
          filters.entityType !== 'ALL' &&
          entry.entityType !== filters.entityType
        ) {
          return false
        }
        if (cutoffMs !== null && new Date(entry.createdAt).getTime() < cutoffMs) {
          return false
        }
        if (search) {
          const haystack = [
            entry.actorName,
            entry.actorRole ?? '',
            entry.action,
            entry.entityType,
            entry.entityId,
            entry.targetLabel ?? '',
            entry.beforeValue ?? '',
            entry.afterValue ?? '',
            entry.reason ?? '',
            entry.details,
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(search)) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((entry) => ({ ...entry }))
  },

  resetDemoData(): void {
    for (const objectUrl of sessionDocumentObjectUrls.values()) {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl)
      }
    }
    sessionDocumentObjectUrls.clear()
    void avatarStorage.resetAll()
    clearMockSession()
    setStoredAccessToken(null)
    saveState(createInitialState())
  },
}
