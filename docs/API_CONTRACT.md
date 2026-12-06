# LeafLens API Contract

**Version:** 1.0 (Stage 3.7 Reconciled)
**Status:** Authoritative Frontend–Backend API Specification (Draft pending unresolved team decisions in Section 9)
**Base URL:** `/api` (default local frontend configuration: `VITE_API_BASE_URL=http://localhost:5000/api`)
**Stack:** React / TypeScript (`frontend/src/services/`) ↔ Node.js, Express, TypeScript (`backend/src/`) + PostgreSQL (`docs/DATABASE_DESIGN.md`)
**Related Documents:** [docs/FRONTEND_API_REQUIREMENTS.md](FRONTEND_API_REQUIREMENTS.md), [docs/DATABASE_DESIGN.md](DATABASE_DESIGN.md), [docs/GEOGRAPHICAL_DATA_ATTRIBUTION.md](GEOGRAPHICAL_DATA_ATTRIBUTION.md)

> [!IMPORTANT]
> **Implementation Status Notice:** As of Stage 3.7, `backend/src/app.ts` implements **only** `GET /api/health` and `backend/prisma/schema.prisma` defines only the Prisma `generator` and `datasource` blocks. All other endpoints below document the exact HTTP paths, parameters, payloads, and response contracts implemented by `frontend/src/services/` and `frontend/src/types/`, plus unresolved backend architecture decisions required before live integration.

---

## 1. General Conventions & Cross-Cutting Rules

### 1.1 Transport, CORS & Credentials
- `frontend/src/services/apiClient.ts` creates an Axios instance with:
  - `baseURL`: `VITE_API_BASE_URL?.trim() || 'http://localhost:5000/api'`
  - `timeout`: `15000` ms
  - `withCredentials`: `true`
  - `Accept`: `application/json`
- Request interceptor attaches `Authorization: Bearer <accessToken>` whenever an in-memory access token is set (`setStoredAccessToken`). Tokens are **never** stored in `localStorage`.
- Response interceptor treats any HTTP `401` as global session expiration (`emitAuthFailure`, clearing the in-memory token and logging the user out) **unless** `config.skipAuthFailureHandler === true` or the normalized path is in `PUBLIC_AUTH_PATHS`.
- **Critical CORS requirement:** Because `withCredentials: true` is always enabled on `apiClient`, the Express backend must configure `cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true })`. Wildcard `Access-Control-Allow-Origin: *` is invalid with credentials.

### 1.2 Health Check
| Method & Path | Auth | Status | Frontend Calls? | Response (`200 OK`) |
| --- | --- | --- | --- | --- |
| `GET /api/health` | Public | Implemented in `backend/src/app.ts` | No (operational health probe) | `{ "status": "ok", "message": "LeafLens API is running" }` |

### 1.3 Response Envelopes, Timestamps & IDs
- **Timestamps:** All timestamps are ISO 8601 UTC strings (e.g. `2026-12-06T12:00:00.000Z`).
- **IDs:** All entity IDs are opaque strings (`string`) to the frontend. Administrative division/district/upazila IDs use canonical BBS/OCHA string P-codes preserving leading zeroes (see Section 1.7).
- **Success Payloads:** Successful endpoints currently return raw resource JSON directly (`AuthSession`, `AuthUser`, `PostDetail`, `Post[]`, etc.) or `PaginatedResponse<T>` for paginated feeds (see Section 8.7 regarding envelope standardization).
- **Error Envelope (`ApiErrorResponse`):**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error summary.",
    "details": [
      { "field": "upazilaId", "message": "Selected upazila does not belong to the selected district." }
    ]
  }
}
```
- **HTTP Status Codes:**
  - `200` OK (reads, updates, non-creation actions)
  - `201` Created (new users, applications, posts, comments, confirmations, assessments)
  - `202` Accepted / `200` OK (generic reset/change request acknowledgment)
  - `204` No Content (logout, deletion, password change without rotated bearer token)
  - `400` Bad Request (malformed request, invalid OTP/reset/verification token format or superseded token)
  - `401` Unauthorized (missing/invalid login credentials or expired/invalidated session — triggers global logout on protected endpoints)
  - `403` Forbidden (insufficient role permissions, suspended account, pending/rejected consultant login, self-assessment, author-deleted restore, admin phone change)
  - `404` Not Found (missing resource or soft-deleted post/comment on normal endpoints)
  - `409` Conflict (duplicate email/phone/report, already reviewed/resolved/consumed token or moderation state)
  - `410` Gone (expired OTP challenge or verification/reset token)
  - `422` Unprocessable Entity (semantic validation failure: location mismatch, password policy, invalid image count/signature/size, invalid coordinates, self-suspension)
  - `429` Too Many Requests (OTP resend cooldown or max OTP verification attempts reached)
- **Security Hygiene:** Never store plaintext passwords, OTPs, or raw reset/verification secrets; hash passwords with `bcrypt` (`bcryptjs` is installed in `backend/package.json`) and hash OTPs/tokens server-side. Never return password hashes, verification secrets, internal filesystem paths, or stack traces in JSON responses.

### 1.4 Roles & Account Eligibility
- **Roles (`UserRole`):** `'FARMER' | 'CONSULTANT' | 'ADMIN'`
- **Consultant Verification Rule:** `role === 'CONSULTANT'` **always** means administrator-approved and verified (`verifiedAt` is a valid non-null timestamp). Pending/rejected applicants do **not** have an active `users` session or role access; `PENDING`, `APPROVED`, and `REJECTED` belong exclusively to `ConsultantApplication.status`.
- **Account Eligibility (`isEligibleAuthenticatedUser`):**
  - `isActive` must be `true` (suspended accounts `isActive === false` are blocked from login, session restoration, and all protected mutations/reads with `403 ACCOUNT_SUSPENDED`).
  - `CONSULTANT` accounts additionally require a valid `verifiedAt` timestamp.
- **Authorization Matrix (Summary):**
  - **Public / Guest:** Auth onboarding routes (`POST /auth/*`, `POST /consultant-applications`) and optionally reference catalogues (`GET /locations/*`). Note Section 8.3 on read-route authentication.
  - **`FARMER`:** Create/edit/delete own posts, comment, edit/delete own comments, helpful/see-too/save reactions, report posts/comments, edit own profile/location/crops/avatar/password/phone/optional email. Cannot access consultant workspace or admin routes.
  - **`CONSULTANT`:** All `FARMER` community actions (except confirming/assessing their own posts) + confirm diseases & submit non-confirming assessments on other users' posts + consultant workspace (`/consultant/workspace/*`) + edit personal profile/residential location/main crop preferences/avatar/password/phone/login email (cannot self-edit verified credentials: `designation`, `organization`, `specialization`, `yearsExperience`, `serviceDistrictId`).
  - **`ADMIN`:** Admin dashboard, overview metrics, consultant application approval/rejection, user management & suspend/reactivate, moderation queue/actions, read-only report oversight, audit logs, and admin account settings (`name`, avatar, verified email change, password change). Admins **cannot** create ordinary community posts (`POST /posts`), publish ordinary comments (`POST /posts/:postId/comments`), assess/confirm diseases, or use farmer/consultant phone-change endpoints.

### 1.5 Image, Avatar & Document Rules
- **Post Images (`CreatePostPayload`, `UpdatePostPayload`):**
  - Count: `1` to `3` active images per post (`422 INVALID_IMAGE_COUNT`).
  - Allowed formats: `image/jpeg`, `image/png`, `image/webp` — **must** be validated by file magic bytes/content on the backend, not only filename or MIME header.
  - Size limit: **3 MB** (`3 * 1024 * 1024` bytes) per image.
  - Feed/detail endpoints return `PostImage[]` metadata with `url`, never raw binary bytes.
- **Profile Avatars (`PUT /users/me/avatar`):**
  - Multipart field name: `avatar` (single file).
  - Allowed formats: `image/jpeg`, `image/png`, `image/webp` verified by magic bytes; non-empty (`size > 0`).
  - Size limit: **2 MB** (`2 * 1024 * 1024` bytes) (`422 INVALID_AVATAR_IMAGE`).
- **Consultant Verification Document (`POST /consultant-applications`):**
  - Multipart field name: `document` (required by current registration UI; optional in TypeScript payload type).
  - Accepted UI formats: `.pdf, image/jpeg, image/png, image/webp`; client UI enforces **5 MB** (`5 * 1024 * 1024` bytes) max. Backend should validate PDF/image signatures and size limit consistently.

### 1.6 Post Statuses & Map Categories
- `SUSPECTED`: Initial status on creation; no verified consultant confirmation yet. Treated as **Suspected / Unconfirmed** in map/local summaries.
- `REVIEW_REQUIRED`: Set when an author makes a meaningful edit to a `CONFIRMED` post (`images`, `cropId`, `districtId`, `upazilaId`, `latitude`/`longitude`, or `description`) OR when a verified consultant triggers `REQUEST_MORE_PHOTOS`. Treated as **Suspected / Unconfirmed** (not a separate third map category).
- `CONFIRMED`: Active verified consultant disease confirmation (`isCurrent === true`). Counted under **Consultant-Confirmed**.
- **Single-counting rule:** Each non-deleted post contributes at most once to aggregate counts; moving `SUSPECTED` → `CONFIRMED` moves it between buckets without double-counting.

### 1.7 Bangladesh Geographic Identifiers
- Reference source: BBS / UN OCHA COD-AB `cod-ab-bgd` v03 (`docs/GEOGRAPHICAL_DATA_ATTRIBUTION.md`): **8** divisions, **64** districts, **495** upazilas (plus **12** separate City Corporations).
- Canonical external IDs are string P-codes preserving leading zeroes (e.g., division `BD50`, district `BD5010`, upazila `BD50100094`).
- City corporations (e.g. `BD30262500`) must **never** be mixed into `/locations/upazilas` or accepted as `upazilaId`.
- Every location write (`register`, `updateMe`, `createPost`, `updatePost`) must verify `district.divisionId === divisionId` and `upazila.districtId === districtId` (`422 INVALID_LOCATION` / `INVALID_POST_DATA` / `INVALID_UPAZILA`).

---

## 2. Canonical Shared Types

### 2.1 `UserSummary`, `AuthUser` & `PublicUserProfile`
```ts
type UserRole = 'FARMER' | 'CONSULTANT' | 'ADMIN'

interface UserSummary {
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
  // Verified consultant credential summary fields (null/omitted for non-consultants):
  specialization?: string | null
  designation?: string | null
  organization?: string | null
  yearsExperience?: number | null
  serviceDistrictId?: string | null
  serviceDistrictName?: string | null
  verifiedAt?: string | null
}

// Returned by /auth/login, /auth/register, /auth/me, /users/me, /users/me/avatar, contact change confirmation:
interface AuthUser extends UserSummary {
  isActive: boolean
  mainCropIds: string[]
  contactInfo?: string | null
  phoneNumber?: string | null // Required in practice for FARMER; optional for CONSULTANT/ADMIN
  email?: string | null       // Required string for CONSULTANT/ADMIN; optional/nullable for FARMER
  createdAt: string
}

// Returned by GET /users/:userId (NEVER includes email, phoneNumber, contactInfo, or isActive):
interface PublicUserProfile extends UserSummary {
  mainCropIds: string[]
  createdAt: string
}
```
> **Note:** `consultantVerificationStatus` from draft `v0.2` has been **removed** from `AuthUser` and `PublicUserProfile`. Active users with `role === 'CONSULTANT'` are always verified (`verifiedAt` set).

### 2.2 Paginated Envelope
```ts
interface PaginatedResponse<T> {
  items: T[]
  page: number
  limit: number
  total: number
  hasMore: boolean
}
```

---

## 3. Authentication, Onboarding & Password Recovery

### 3.1 `POST /auth/phone-verification/request`
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`). Used for farmer registration, consultant application, and farmer password recovery. *(Authenticated phone change uses `/users/me/phone/verification-request`.)*
- **Frontend Status:** Called (`authService.requestPhoneVerification`).
- **Request Body:**
```json
{
  "phoneNumber": "+8801711000101",
  "purpose": "FARMER_REGISTRATION"
}
```
  - `phoneNumber`: Bangladeshi mobile number; frontend normalizes `01XXXXXXXXX` / `8801XXXXXXXXX` / `+8801XXXXXXXXX` to E.164 `+8801XXXXXXXXX` (operator prefix `1[3-9]`, 11 local digits).
  - `purpose`: `'FARMER_REGISTRATION' | 'CONSULTANT_APPLICATION' | 'FARMER_PASSWORD_RESET'` *(Note: `'PHONE_CHANGE'` belongs on `/users/me/phone/verification-request`; if sent here without auth it must be rejected `401`/`403`)*.
- **Response (`200 OK` / `201 Created`):**
```json
{
  "challengeId": "otp_...",
  "phoneNumber": "+8801711000101",
  "purpose": "FARMER_REGISTRATION",
  "expiresAt": "2026-12-06T12:05:00.000Z",
  "resendAvailableAt": "2026-12-06T12:01:00.000Z"
}
```
  - Development mock mode (`IS_MOCK_API_ENABLED && !PROD`) additionally returns `simulated: true` and `simulatedCode: "123456"`. **Production must never return `simulatedCode`.**
- **Validation & Business Rules:**
  - `422 INVALID_PHONE_NUMBER` if phone fails Bangladeshi mobile normalization.
  - `429 OTP_RESEND_COOLDOWN` if requested before `resendAvailableAt` (`60` seconds in mock mode).
  - Issuing a new challenge invalidates prior unconsumed challenges and unconsumed verification tokens for the same `(phoneNumber, purpose)`.
  - Challenge expiry: `5` minutes in mock mode.

### 3.2 `POST /auth/phone-verification/verify`
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`).
- **Frontend Status:** Called (`authService.verifyPhoneOtp`).
- **Request Body:**
```json
{
  "phoneNumber": "+8801711000101",
  "code": "123456",
  "purpose": "FARMER_REGISTRATION"
}
```
- **Response (`200 OK`):**
```json
{
  "verified": true,
  "phoneNumber": "+8801711000101",
  "purpose": "FARMER_REGISTRATION",
  "verificationToken": "vtok_...",
  "expiresAt": "2026-12-06T12:15:00.000Z"
}
```
- **Validation & Error Rules:**
  - `422 INVALID_PHONE_NUMBER` on invalid phone; `422 VALIDATION_ERROR` on empty code.
  - `400 OTP_INVALIDATED` if no active/non-invalidated challenge exists.
  - `409 OTP_ALREADY_VERIFIED` if challenge was already verified.
  - `410 OTP_EXPIRED` if past `expiresAt`.
  - `429 OTP_MAX_ATTEMPTS` if attempts exhausted (`5` max attempts in mock mode; reaching max on wrong guess also returns `429`).
  - `400 INVALID_OTP` if code mismatches with attempts remaining.
  - Verification token expiry: `10` minutes in mock mode; issuing a token invalidates any previous unconsumed token for the same `(phoneNumber, purpose)`.

### 3.3 `POST /auth/register` (Farmer Registration Only)
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`). Creates `FARMER` accounts only.
- **Frontend Status:** Called (`authService.registerFarmer`).
- **Request Body:**
```json
{
  "name": "Karim Uddin",
  "phoneNumber": "+8801711000101",
  "email": "karim@example.com",
  "password": "password123",
  "divisionId": "BD50",
  "districtId": "BD5010",
  "upazilaId": "BD50100094",
  "mainCropIds": ["rice", "potato"],
  "verificationToken": "vtok_...",
  "role": "FARMER"
}
```
  - `email` is optional (`undefined`/omitted if empty).
- **Response (`201 Created`):** `{ "user": AuthUser, "accessToken": string }` (+ optional `Set-Cookie` HttpOnly session cookie; see Section 8.1).
- **Validation & Restrictions:**
  - Server must force `role = 'FARMER'` regardless of input (never allow `CONSULTANT` or `ADMIN` registration here).
  - Verify `verificationToken` is valid, unconsumed, unexpired, not invalidated, and bound to `(normalizedPhone, 'FARMER_REGISTRATION')`; consume token atomically with user creation (`400`/`401 INVALID_VERIFICATION_TOKEN`, `403 VERIFICATION_TOKEN_MISMATCH`, `400 VERIFICATION_TOKEN_INVALIDATED`, `409 VERIFICATION_TOKEN_USED`, `410 VERIFICATION_TOKEN_EXPIRED`).
  - `name.trim().length >= 2`, `password.length >= 8` (`422 VALIDATION_ERROR`).
  - `divisionId`/`districtId`/`upazilaId` hierarchy valid (`422 INVALID_LOCATION`).
  - `mainCropIds` non-empty and all valid active crop IDs (`422 INVALID_CROPS`).
  - Enforce uniqueness across both active `users` and `PENDING` `consultant_applications`: `409 PHONE_EXISTS` and (if email supplied) `409 EMAIL_EXISTS`.

### 3.4 `POST /consultant-applications` (Public Consultant Application)
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`). **Replaces deprecated `POST /consultant-verification-requests`.** Does **not** create an active user or session (`AuthSession`) until administrator approval.
- **Frontend Status:** Called (`authService.submitConsultantApplication`).
- **Content-Type:** `multipart/form-data`
  - Fields:
    - `name` (required, `>= 2` chars)
    - `email` (required, valid email)
    - `phoneNumber` (required, valid BD E.164 phone)
    - `password` (required, `>= 8` chars — hashed server-side with bcrypt and staged until approval)
    - `districtId` (required, valid district P-code — becomes `serviceDistrictId` upon approval)
    - `mainCropIds` (optional, repeated form-data field for `string[]`)
    - `designation` (required)
    - `organization` (required)
    - `specialization` (required)
    - `yearsExperience` (required integer `0–70`)
    - `contactInfo` (required public/office contact summary)
    - `verificationToken` (required, from `CONSULTANT_APPLICATION` phone OTP)
    - `document` (optional in payload type, required by registration UI; `.pdf`/JPEG/PNG/WebP `<= 5 MB`)
- **Response (`201 Created`):**
```json
{
  "id": "app-...",
  "applicantName": "Dr. Fatema Begum",
  "applicantEmail": "fatema@dae.gov.bd",
  "phoneNumber": "+8801711000202",
  "status": "PENDING",
  "submittedAt": "2026-12-06T12:00:00.000Z",
  "message": "..."
}
```
  - Must **never** return `accessToken` or set a session cookie.
- **Validation & Business Rules:**
  - Verify `verificationToken` bound to `(normalizedPhone, 'CONSULTANT_APPLICATION')` and consume atomically.
  - `409 EMAIL_EXISTS` / `409 PHONE_EXISTS` if an existing user already owns the email or phone.
  - `409 APPLICATION_PENDING` if a `PENDING` application exists for the email or phone.
  - Rejected applicants may reapply (previous `REJECTED` records remain in history for admin review) or register as a `FARMER` if no active user or `PENDING` application exists.

### 3.5 `POST /auth/login`
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`).
- **Frontend Status:** Called (`authService.login`).
- **Request Body (Discriminated Union):**
  - **Farmer login:** `{ "phoneNumber": "+8801711000101", "password": "..." }`
  - **Consultant / Admin login:** `{ "email": "user@example.com", "password": "..." }`
- **Response (`200 OK`):** `{ "user": AuthUser, "accessToken": string }` (+ optional `Set-Cookie` HttpOnly cookie).
- **Authorization & Error Rules:**
  - `401 INVALID_CREDENTIALS` for unknown identifier or wrong password (or farmer attempting email login / consultant attempting phone login).
  - `403 ACCOUNT_SUSPENDED` if `user.isActive === false`.
  - If email matches no active `users` row (or unverified consultant), check latest application by `submittedAt`:
    - `403 CONSULTANT_APPLICATION_PENDING` if latest status is `'PENDING'`.
    - `403 CONSULTANT_APPLICATION_REJECTED` if latest status is `'REJECTED'`.
  - **Frontend role-tab guard (`AuthContext`):** Login UI passes `expectedRole` (`FARMER`, `CONSULTANT`, `ADMIN`); if `session.user.role !== expectedRole`, frontend immediately calls `POST /auth/logout` and displays a client `403 ROLE_MISMATCH` error. Backend still accepts valid credentials per identifier type.

### 3.6 `GET /auth/me`
- **Auth / Roles:** Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`). Note: `authService.restoreSession()` passes `{ skipAuthFailureHandler: true }` on startup, whereas `authService.getMe()` does not.
- **Frontend Status:** Called (`authService.restoreSession`, `authService.getMe`).
- **Response (`200 OK`):** Currently accepts either `{ "user": AuthUser }` or `AuthUser`. **Recommended canonical shape:** `AuthUser` (or `{ user: AuthUser }` — pick one; see Section 8.7).
- **Validation & Auth Rules:**
  - `401 UNAUTHENTICATED` / `401 SESSION_INVALIDATED` if no valid token/cookie or `sessionVersion` mismatches.
  - `403 ACCOUNT_SUSPENDED` if `isActive === false`.
  - `403 SESSION_INVALID` if `role === 'CONSULTANT'` without valid `verifiedAt`.
  - `restoreSession()` treats `401`, `403`, and `404` as logged out (`null`), whereas status `0` or `>= 500` throws a transient session error (`sessionError`) without destroying local state.

### 3.7 `POST /auth/logout`
- **Auth / Roles:** Public / Authenticated (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`).
- **Frontend Status:** Called (`authService.logout`).
- **Request Body:** None.
- **Response:** `204 No Content` (or `200 OK`). Clears HttpOnly session/refresh cookies and revokes server-side session/refresh record if present.

### 3.8 `POST /auth/forgot-password` (Consultant & Admin Email Recovery)
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`).
- **Frontend Status:** Called (`authService.forgotPassword`).
- **Request Body:** `{ "email": "consultant@example.com" }`
- **Response (`200 OK` / `202 Accepted`):**
```json
{
  "message": "If an eligible consultant or administrator account exists for that email address, password reset instructions have been prepared."
}
```
  - Always returns the generic non-enumerating success response even when the email does not exist, belongs to a farmer, or is suspended/unverified.
  - In local dev mock mode (`IS_MOCK_API_ENABLED && !PROD`), also includes `simulated: true`, `simulatedResetToken`, `simulatedTargetLoginPath: '/login' | '/admin/login'`, `expiresAt` (`15` min). **Production must omit all `simulated*` fields and deliver via email.**
- **Validation & Rules:**
  - `422 VALIDATION_ERROR` only if email syntax is invalid.
  - Invalidates prior unused `emailPasswordResetTokens` for that user.

### 3.9 `POST /auth/reset-password` (Consultant & Admin Email Reset Confirmation)
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`).
- **Frontend Status:** Called (`authService.resetPassword`).
  - *(Note: `ResetPasswordPage.tsx` calls `authService.validateEmailResetToken(token)` on mount, which is mock-only and returns `null` when `VITE_USE_MOCK_API=false`. Token validation in production happens on submit here.)*
- **Request Body:** `{ "token": "rtok_...", "newPassword": "newStrongPassword" }`
- **Response (`200 OK` / `204 No Content`):**
```json
{
  "message": "Your password has been updated. You can now log in with your new password.",
  "targetLoginPath": "/login"
}
```
- **Validation & Error Rules:**
  - `422 VALIDATION_ERROR` if `newPassword.length < 8`.
  - `400 INVALID_RESET_TOKEN`, `400 RESET_TOKEN_INVALIDATED`, `409 RESET_TOKEN_USED`, `410 RESET_TOKEN_EXPIRED` (`15` min TTL).
  - `403 ACCOUNT_INELIGIBLE` if account is `FARMER`, suspended, or non-verified consultant.
  - Atomically updates `password_hash`, marks reset token consumed, and increments/rotates `sessionVersion` so all active sessions for that user are invalidated. Does **not** auto-log the user in.

### 3.10 `POST /auth/password-recovery/farmer/reset`
- **Auth / Roles:** Public (`skipAuthFailureHandler: true`, in `PUBLIC_AUTH_PATHS`).
- **Frontend Status:** Called (`authService.resetFarmerPassword`).
- **Request Body:**
```json
{
  "phoneNumber": "+8801711000101",
  "verificationToken": "vtok_...",
  "newPassword": "newStrongPassword"
}
```
- **Response (`200 OK` / `204 No Content`):**
```json
{
  "message": "Your password has been updated. You can now log in with your new password.",
  "targetLoginPath": "/login"
}
```
- **Validation & Error Rules:**
  - `422 INVALID_PHONE_NUMBER` / `422 VALIDATION_ERROR` (`password < 8`).
  - Validates and consumes `(normalizedPhone, 'FARMER_PASSWORD_RESET')` `verificationToken`.
  - `404 ACCOUNT_NOT_FOUND` if no `FARMER` owns that normalized phone; `403 ACCOUNT_SUSPENDED` if suspended.
  - Updates `password_hash`, consumes token, invalidates active sessions for that farmer. Does **not** auto-log the user in.

---

## 4. User Profile, Account Settings & Verified Contact Changes

### 4.1 `GET /users/:userId`
- **Auth / Roles:** Called via authenticated `apiClient` (`PublicProfilePage` is behind `<ProtectedRoute />`; accessible to `FARMER`, `CONSULTANT`, `ADMIN`). See Section 8.3 regarding guest vs authenticated read policy.
- **Frontend Status:** Called (`userService.getPublicProfile`).
- **Response (`200 OK`):** `PublicUserProfile` (see Section 2.1).
- **Restrictions:** `404 USER_NOT_FOUND` for unknown or suspended (`isActive === false`) accounts. Must **never** return `email`, `phoneNumber`, `contactInfo`, password digests, or verification documents.

### 4.2 `PATCH /users/me`
- **Auth / Roles:** Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`).
- **Frontend Status:** Called (`userService.updateMe`).
- **Request Body (`UpdateProfilePayload`):**
```json
{
  "name": "Updated Name",
  "divisionId": "BD50",
  "districtId": "BD5010",
  "upazilaId": "BD50100094",
  "mainCropIds": ["rice", "potato"],
  "contactInfo": "Office hours 9am-4pm"
}
```
  - All fields optional (`AdminSettingsPage` sends `{ name }`; `AccountSettingsPage` sends `name`, `divisionId`, `districtId`, `upazilaId`, `mainCropIds`, and for consultants `contactInfo`).
  - `upazilaId: null` clears upazila when omitted/unselected at district level.
- **Response (`200 OK`):** Updated `AuthUser`.
- **Validation & Restrictions:**
  - Location hierarchy checked (`422 INVALID_DIVISION`, `INVALID_DISTRICT`, `INVALID_UPAZILA`).
  - `ADMIN` updates to `{ name }` must succeed without requiring location or `mainCropIds`.
  - **Must reject or ignore** attempts to mutate `role`, `isActive`, `verifiedAt`, `designation`, `organization`, `specialization`, `yearsExperience`, `serviceDistrictId`, `phoneNumber`, or `email`.

### 4.3 `PUT /users/me/avatar`
- **Auth / Roles:** Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`). Not in `PUBLIC_AUTH_PATHS`.
- **Frontend Status:** Called (`userService.uploadAvatar`).
- **Content-Type:** `multipart/form-data` with single file field **`avatar`**.
- **Response (`200 OK`):** Updated `AuthUser` with updated `avatarUrl`.
- **Validation:** Magic-byte check for JPEG/PNG/WebP, `size > 0`, `size <= 2 MB` (`422 INVALID_AVATAR_IMAGE`). Must never return `401` for file validation failures.

### 4.4 `DELETE /users/me/avatar`
- **Auth / Roles:** Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`). Not in `PUBLIC_AUTH_PATHS`.
- **Frontend Status:** Called (`userService.removeAvatar`).
- **Response (`200 OK`):** Updated `AuthUser` with `avatarUrl: null`.

### 4.5 `PATCH /users/me/password`
- **Auth / Roles:** Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`). Not in `PUBLIC_AUTH_PATHS`.
- **Frontend Status:** Called (`userService.changePassword`).
- **Request Body:** `{ "currentPassword": "...", "newPassword": "..." }`
- **Response (`200 OK` or `204 No Content`):**
  - If bearer access tokens are used: `200 OK` with `{ "accessToken": string }` (frontend calls `setStoredAccessToken(data.accessToken)` when returned so the current session stays logged in across session version rotation!).
  - If cookie-only session: `204 No Content` after rotating session cookie.
- **Validation & Auth Rules:**
  - Verify `currentPassword` matches stored `password_hash`, `newPassword.length >= 8`, and `newPassword !== currentPassword`.
  - Increment `sessionVersion` so **all other/prior sessions** are invalidated while keeping the active rotated session valid.
  - **Important error code reconciliation (see Section 8.2):** Mock mode throws `401 INVALID_CURRENT_PASSWORD`, whereas live HTTP responses returning `401` on `/users/me/password` would trigger `apiClient`'s global logout interceptor! Live backend should return **`422 INVALID_CURRENT_PASSWORD`** (or `400`) unless the frontend adds explicit exclusion for `INVALID_CURRENT_PASSWORD`.

### 4.6 Authenticated Phone Number Change (`FARMER` & `CONSULTANT` only)
All three endpoints require authentication, are **excluded** from `PUBLIC_AUTH_PATHS`, and are **`403 FORBIDDEN` for `ADMIN`**.

1. **`POST /users/me/phone/verification-request`**
   - **Frontend Status:** Called (`userService.requestPhoneChangeVerification`).
   - **Body:** `{ "newPhoneNumber": "+8801711000999" }`
   - **Response (`200 OK`):** `RequestPhoneOtpResponse` (`purpose: "PHONE_CHANGE"`).
   - **Rules:** Validates BD mobile (`422 INVALID_PHONE_NUMBER`), rejects same phone (`422 SAME_PHONE_NUMBER`), checks uniqueness across users and pending consultant applications (`409 PHONE_EXISTS`), enforces resend cooldown (`429 OTP_RESEND_COOLDOWN`), invalidates prior active `PHONE_CHANGE` challenges/tokens for `currentUser.id`, and binds challenge to `(currentUser.id, newPhoneNumber, 'PHONE_CHANGE')`.

2. **`POST /users/me/phone/verification-verify`**
   - **Frontend Status:** Called (`userService.verifyPhoneChangeOtp`).
   - **Body:** `{ "newPhoneNumber": "+8801711000999", "code": "123456" }`
   - **Response (`200 OK`):** `VerifyPhoneOtpResponse` (`purpose: "PHONE_CHANGE"`, single-use user-bound `verificationToken`).
   - **Rules:** Enforces expiry (`410 OTP_EXPIRED`), max attempts (`429 OTP_MAX_ATTEMPTS`), already verified (`409 OTP_ALREADY_VERIFIED`), invalid OTP (`400 INVALID_OTP` — **must not** return `401`).

3. **`PATCH /users/me/phone`**
   - **Frontend Status:** Called (`userService.confirmPhoneChange`).
   - **Body:** `{ "newPhoneNumber": "+8801711000999", "verificationToken": "vtok_..." }`
   - **Response (`200 OK`):** `{ "user": AuthUser, "accessToken"?: string, "message": string }` (`ContactChangeResponse`).
   - **Rules:** Validates `(currentUser.id, normalizedNewPhone, 'PHONE_CHANGE')` token (`400`/`403`/`409`/`410`, never `401` on bad verification token), re-checks uniqueness inside transaction (`409 PHONE_EXISTS`), updates `users.phone_number` (atomically migrating farmer login identity without altering password or enabling farmer email login; consultant keeps email login), invalidates old `FARMER_PASSWORD_RESET` challenges on superseded phone, rotates `sessionVersion`, and returns rotated `accessToken` (or sets rotated cookie).

### 4.7 Authenticated Email Change (`FARMER`, `CONSULTANT`, & `ADMIN`)
Both endpoints require authentication and are **excluded** from `PUBLIC_AUTH_PATHS`.

1. **`POST /users/me/email/change-request`**
   - **Frontend Status:** Called (`userService.requestEmailChange`).
   - **Body:** `{ "newEmail": "new@example.com" }`
   - **Response (`200 OK` / `202 Accepted`):** `{ "message": string, "newEmail": string, "simulated"?: boolean, "simulatedVerificationToken"?: string, "expiresAt"?: string }`
   - **Rules:** Validates email syntax (`422 VALIDATION_ERROR`) and unchanged email (`422 SAME_EMAIL`). Invalidates prior unused `EMAIL_CHANGE` tokens for `currentUser.id`. Does **not** leak whether `newEmail` conflicts with another user/pending application (returns generic success without creating a usable token if conflicted). Mock dev only exposes `simulatedVerificationToken` (`15` min TTL).

2. **`PATCH /users/me/email/confirm`**
   - **Frontend Status:** Called (`userService.confirmEmailChange`).
   - **Body:** `{ "token": "etok_..." }`
   - **Response (`200 OK`):** `{ "user": AuthUser, "accessToken"?: string, "message": string }` (`ContactChangeResponse`).
   - **Rules:** Validates token bound to `(currentUser.id, 'EMAIL_CHANGE')` (`400 INVALID_EMAIL_VERIFICATION_TOKEN` / `EMAIL_VERIFICATION_TOKEN_INVALIDATED`, `403 EMAIL_VERIFICATION_TOKEN_MISMATCH`, `409 EMAIL_VERIFICATION_TOKEN_USED`, `410 EMAIL_VERIFICATION_TOKEN_EXPIRED`), re-checks uniqueness in transaction (`409 EMAIL_EXISTS`), updates `users.email` (migrating login email for `CONSULTANT`/`ADMIN`; keeping `FARMER` login strictly phone-only), invalidates outstanding `emailPasswordResetTokens` on old email/user, consumes token, rotates `sessionVersion`, and returns rotated `accessToken` / sets rotated cookie.

---

## 5. Community Feed, Posts, Comments, Reactions & Bookmarks

### 5.1 Canonical `Post` & `PostDetail` Shapes
```ts
type PostStatus = 'SUSPECTED' | 'REVIEW_REQUIRED' | 'CONFIRMED'

interface Post {
  id: string
  author: UserSummary
  cropId: string
  cropName: string
  location: {
    divisionId: string
    divisionName: string
    districtId: string
    districtName: string
    upazilaId: string
    upazilaName: string
    latitude?: number | null   // ONLY returned on GET /posts/:postId when viewer === author; OMITTED everywhere else
    longitude?: number | null  // ONLY returned on GET /posts/:postId when viewer === author; OMITTED everywhere else
  }
  description?: string | null
  status: PostStatus
  images: { id: string; url: string; mimeType: string; fileSize: number; displayOrder: number; altText?: string }[]
  activeConfirmation?: ConsultantConfirmation | null
  latestAssessment?: ConsultantAssessment | null
  helpfulCount: number
  seeTooCount: number
  commentCount: number
  viewerHasMarkedHelpful?: boolean
  viewerSeesToo?: boolean
  viewerHasSaved?: boolean
  createdAt: string
  updatedAt: string
}

interface PostDetail extends Post {
  confirmationHistory: ConsultantConfirmation[]
  assessments: ConsultantAssessment[]
  statusHistory: PostStatusHistoryEntry[]
}
```

### 5.2 `GET /posts` (Paginated Community Feed)
- **Auth / Roles:** Called inside `<RoleRoute allowedRoles={['FARMER', 'CONSULTANT']} />` and profile/public-profile pages via authenticated `apiClient`.
- **Frontend Status:** Called (`postService.getPosts`).
- **Query Params (`PostFilters`):**
  - `page` (integer, 1-based; `CommunityFeedPage` sends `1, 2, ...`, mock default `1`)
  - `limit` (integer; `CommunityFeedPage` sends `10`, mock default `20`)
  - `search` (optional substring search across description, crop, district, upazila, author, confirmed disease)
  - `status` (`'ALL' | 'NEEDS_ADVICE' | 'SUSPECTED' | 'CONFIRMED'`):
    - `NEEDS_ADVICE`: `status === 'SUSPECTED' && latestAssessment === null && activeConfirmation === null`
    - `SUSPECTED`: `status === 'SUSPECTED' || status === 'REVIEW_REQUIRED'`
    - `CONFIRMED`: `status === 'CONFIRMED'`
  - `cropId`, `districtId`, `upazilaId`, `authorId` (optional filters)
- **Response (`200 OK`):** `PaginatedResponse<Post>` (`{ items, page, limit, total, hasMore }`), sorted newest first (`createdAt DESC`), non-deleted posts only, GPS `latitude`/`longitude` excluded.

### 5.3 `POST /posts`
- **Auth / Roles:** Authenticated `FARMER` and `CONSULTANT` only (`403 FORBIDDEN` for `ADMIN`).
- **Frontend Status:** Called (`postService.createPost`).
- **Content-Type:** `multipart/form-data`
  - Fields: `cropId` (required), `districtId` (required), `upazilaId` (required), `description` (optional), `latitude` (optional number `[-90, 90]`), `longitude` (optional number `[-180, 180]`), `images` (repeated file field, `1–3` files).
- **Response (`201 Created`):** `PostDetail` with `status: 'SUSPECTED'`, initial `statusHistory` row, and `images` sorted by `displayOrder`.
- **Validation:** Crop/district/upazila hierarchy (`422 INVALID_POST_DATA`), image count `1–3` (`422 INVALID_IMAGE_COUNT`), file signatures/size `<= 3 MB`, paired coordinates (`422 INVALID_COORDINATES`).

### 5.4 `GET /posts/:postId`
- **Auth / Roles:** Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`).
- **Frontend Status:** Called (`postService.getPostById`).
- **Response (`200 OK`):** `PostDetail` (includes `confirmationHistory`, `assessments`, `statusHistory`; GPS `latitude`/`longitude` included **only** if `currentUser.id === post.authorId`).
- **Errors:** `404 POST_NOT_FOUND` if missing or soft-deleted.

### 5.5 `PATCH /posts/:postId`
- **Auth / Roles:** Post author only (`403 FORBIDDEN` otherwise, including admins).
- **Frontend Status:** Called (`postService.updatePost`).
- **Content-Type:** `multipart/form-data`
  - Optional fields: `cropId`, `districtId`, `upazilaId`, `description`, `latitude` (`''` clears to `null`), `longitude` (`''` clears to `null`), `keepImageIds` (repeated `string`), `images` (repeated `File`).
- **Response (`200 OK`):** Updated `PostDetail`.
- **Confirmation Invalidation Rule:** Any meaningful edit (`images`, `cropId`, `districtId`, `upazilaId`, `latitude`/`longitude`, or `description`) on a `CONFIRMED` post **must** atomically set existing active confirmation `isCurrent = false`, transition post `status` from `CONFIRMED` → `REVIEW_REQUIRED`, and insert a `post_status_history` row while retaining historical confirmations/assessments. Resulting image count must remain `1–3` (`422 INVALID_IMAGE_COUNT`).

### 5.6 `DELETE /posts/:postId`
- **Auth / Roles:** Post author only (`403 FORBIDDEN` for non-author; admin removal uses moderation endpoint).
- **Frontend Status:** Called (`postService.deletePost`).
- **Response:** `204 No Content`. Soft-deletes post (`deleted_at = NOW()`, `deleted_by = 'AUTHOR'`), excluding it from feed, saved lists, and statistics while preserving audit/confirmation/moderation history.

### 5.7 Reactions, Bookmarks & Reporting
| Method & Path | Auth & Roles | Request Body | Response | Notes / Errors |
| --- | --- | --- | --- | --- |
| `POST /posts/:postId/helpful` | Authenticated (`FARMER`, `CONSULTANT`) | None | `200 OK` (`Post`) | Marks helpful idempotently (`viewerHasMarkedHelpful: true`); `404 POST_NOT_FOUND` |
| `DELETE /posts/:postId/helpful` | Authenticated (`FARMER`, `CONSULTANT`) | None | `200 OK` (`Post`) | Unmarks helpful (`viewerHasMarkedHelpful: false`) |
| `POST /posts/:postId/see-too` | Authenticated (`FARMER`, `CONSULTANT`) | None | `200 OK` (`Post`) | Marks "I see this too" (`viewerSeesToo: true`) |
| `DELETE /posts/:postId/see-too` | Authenticated (`FARMER`, `CONSULTANT`) | None | `200 OK` (`Post`) | Unmarks "I see this too" (`viewerSeesToo: false`) |
| `POST /posts/:postId/save` | Authenticated (`FARMER`, `CONSULTANT`) | None | `200`/`204` (frontend synthesizes `{ saved: true }`) | Bookmarks post for user; `404 POST_NOT_FOUND` |
| `DELETE /posts/:postId/save` | Authenticated (`FARMER`, `CONSULTANT`) | None | `200`/`204` (frontend synthesizes `{ saved: false }`) | Removes bookmark |
| `GET /saved-posts` | Authenticated (`FARMER`, `CONSULTANT`) | — | `200 OK` (`Post[]`) | Reverse chronological non-deleted saved posts; no GPS coords |
| `POST /posts/:postId/report` | Authenticated (`FARMER`, `CONSULTANT`, `ADMIN`*) | `{ "reason": string, "details"?: string }` | `201`/`204` | Creates `PENDING` content flag; `409 DUPLICATE_REPORT` per `(reporter_id, post_id)` |

*\*Note: `ReportContentPayload` is invoked from `PostDetailPage` (`postService.reportPost` / `commentService.reportComment`).*

### 5.8 Comments
| Method & Path | Auth & Roles | Request Body | Response | Rules & Errors |
| --- | --- | --- | --- | --- |
| `GET /posts/:postId/comments` | Authenticated | — | `200 OK` (`PostComment[]` or `{ items: PostComment[] }`) | Non-deleted comments sorted oldest first (`createdAt ASC`); author includes `UserSummary` (`verifiedAt` badge status) |
| `POST /posts/:postId/comments` | Authenticated `FARMER`, `CONSULTANT` (`403` for `ADMIN`) | `{ "body": string }` | `201 Created` (`PostComment`) | Rejects blank body (`422 EMPTY_COMMENT`); `404 POST_NOT_FOUND` |
| `PATCH /comments/:commentId` | Comment author only (`403` otherwise) | `{ "body": string }` | `200 OK` (`PostComment`) | Updates `body` and `updatedAt`; `422 EMPTY_COMMENT`, `404 COMMENT_NOT_FOUND` |
| `DELETE /comments/:commentId` | Comment author only (`403` otherwise) | None | `204 No Content` | Soft-deletes (`deleted_by = 'AUTHOR'`) |
| `POST /comments/:commentId/report` | Authenticated | `{ "reason": string, "details"?: string }` | `201`/`204` | Creates `PENDING` flag; `409 DUPLICATE_REPORT` per `(reporter_id, comment_id)`, `404 COMMENT_NOT_FOUND` |

### 5.9 `GET /consultants/active-weekly`
- **Auth / Roles:** Called from `CommunityFeedPage` sidebar (authenticated `FARMER`, `CONSULTANT`).
- **Frontend Status:** Called (`consultantService.getActiveWeekly`).
- **Response (`200 OK`):** `ActiveConsultantSummary[]`:
```json
[
  {
    "consultant": { "...UserSummary" },
    "districtName": "Bogura",
    "specialization": "Plant Pathology",
    "assessmentsThisWeek": 4
  }
]
```

### 5.10 Post Image Binary Endpoint (Planned / Referenced by Image URLs)
- **`GET /posts/:postId/images/:imageId`** — Planned backend route from v0.2, **not called directly via Axios by `postService`**. Instead, `GET /posts` and `GET /posts/:postId` supply `images[].url`, which `<img src={image.url}>` loads natively in browser tags. See Section 8.6 for image URL authentication requirements (`HttpOnly` cookie or signed URLs, since `<img>` tags cannot attach `Authorization: Bearer` headers).

---

## 6. Consultant Assessments & Workspace

All endpoints below require an active, verified `CONSULTANT` account (`403 FORBIDDEN` for `FARMER` and `ADMIN`).

### 6.1 `POST /posts/:postId/confirmations`
- **Frontend Status:** Called (`consultantService.confirmPost`).
- **Request Body (`ConfirmPostPayload`):** `{ "diseaseId": string, "remarks"?: string }`
- **Response (`201 Created` / `200 OK`):** Updated `PostDetail`.
- **Rules:**
  - Rejects `post.authorId === currentUser.id` (`403 SELF_ASSESSMENT_FORBIDDEN`).
  - Validates `diseaseId` against disease catalogue (`422 INVALID_DISEASE`), `404 POST_NOT_FOUND`.
  - Atomically marks prior `isCurrent` confirmation `false`, inserts new active `ConsultantConfirmation`, sets `status = 'CONFIRMED'`, and inserts `post_status_history` if status changed.

### 6.2 `POST /posts/:postId/assessments`
- **Frontend Status:** Called (`consultantService.assessPost`).
- **Request Body (`AssessPostPayload`):**
```json
{
  "action": "KEEP_SUSPECTED",
  "remarks": "Visible lesions resemble late blight; share underside close-up."
}
```
  - `action`: `'KEEP_SUSPECTED' | 'REQUEST_MORE_PHOTOS'`
  - `remarks`: required non-empty string (`422 REMARKS_REQUIRED`).
- **Response (`201 Created` / `200 OK`):** Updated `PostDetail`.
- **Rules:**
  - Rejects `post.authorId === currentUser.id` (`403 SELF_ASSESSMENT_FORBIDDEN`).
  - `KEEP_SUSPECTED`: keeps `SUSPECTED` (without creating a redundant `post_status_history` row if already `SUSPECTED`; transitions `REVIEW_REQUIRED` → `SUSPECTED` with status history if previously `REVIEW_REQUIRED`).
  - `REQUEST_MORE_PHOTOS`: retires active confirmation if post was `CONFIRMED`, updates status to `REVIEW_REQUIRED`, and appends `post_status_history`.

### 6.3 Consultant Workspace Endpoints
| Method & Path | Query Params | Response (`200 OK`) | Notes |
| --- | --- | --- | --- |
| `GET /consultant/workspace/overview` | — | `ConsultantWorkspaceOverview`: `{ awaitingInitialReview, suspectedWithNote, needsMorePhotos, confirmedTotal, myAssessmentsCount, myActiveConfirmationsCount, matchingPriorityCount, recentActivity }` | Nationwide counts; `recentActivity` capped (e.g. latest 6 `ConsultantHistoryItem`) |
| `GET /consultant/workspace/queue` | `search`, `status` (`ALL_OPEN \| NEEDS_INITIAL_REVIEW \| SUSPECTED \| REVIEW_REQUIRED`), `cropId`, `divisionId`, `districtId`, `upazilaId`, `dateRange` (`7d \| 30d \| 90d \| all`), `prioritizeMatches` (`boolean`) | `ConsultantQueueItem[]` (`Post` + `matchesServiceDistrict`, `matchesCrop`, `priorityScore`, `hasAnyAssessment`, `isOwnPost`) | Open non-confirmed, non-deleted posts nationwide; no GPS coords |
| `GET /consultant/workspace/history` | — | `ConsultantHistoryItem[]` | All confirmations (`kind: 'CONFIRMATION'`, `isCurrentConfirmation`) & assessments (`kind: 'ASSESSMENT'`) by current consultant, including `postDeleted` flag |

### 6.4 Unwired Reference Endpoint
- **`GET /posts/:postId/confirmations`** (from draft v0.2) — **Not called by frontend**; `GET /posts/:postId` (`PostDetail`) already returns `confirmationHistory`.

---

## 7. Administration, Verification, Moderation & Audit Logs

All `/admin/*` endpoints require an active `ADMIN` account (`403 FORBIDDEN` for `FARMER` and `CONSULTANT`). `adminService.ts` strips empty strings and UI sentinel values (`'ALL'`, `'all'`) from query strings before transmission.

### 7.1 Overview & Consultant Verifications
| Method & Path | Query / Body | Response (`200 OK`) | Notes & Error Codes |
| --- | --- | --- | --- |
| `GET /admin/overview` | — | `AdminOverviewStats`: `{ totalUsers, farmersCount, consultantsCount, adminsCount, suspendedUsersCount, pendingVerifications, totalPosts, suspectedReports, reviewRequiredReports, confirmedReports, unresolvedFlags, reportsByCropThisWeek, recentActivity }` | Excludes soft-deleted posts from report counts; redacts sensitive fields from `recentActivity` |
| `GET /admin/consultant-verification-requests` | `?status=(PENDING\|APPROVED\|REJECTED)&search=` | `ConsultantApplication[]` | Sorted `submittedAt DESC`; includes `documentName`, `documentMimeType`, `documentFileSize`, `documentPreviewUrl` (authorized preview URL — see Section 8.6), never embedded base64 |
| `PATCH /admin/consultant-verification-requests/:requestId` | `{ "decision": "APPROVED" \| "REJECTED", "reviewRemarks"?: string }` | `ConsultantApplication` | `404 APPLICATION_NOT_FOUND`, `409 APPLICATION_ALREADY_REVIEWED`. `APPROVED` atomically creates active `CONSULTANT` user (`verifiedAt`, `serviceDistrictId = districtId`) and logs `CONSULTANT_APPLICATION_APPROVED`. `REJECTED` logs `CONSULTANT_APPLICATION_REJECTED`. Checks `409 EMAIL_EXISTS` / `PHONE_EXISTS` before activation |

### 7.2 User Management
| Method & Path | Query / Body | Response (`200 OK`) | Notes & Error Codes |
| --- | --- | --- | --- |
| `GET /admin/users` | `?search=&role=(FARMER\|CONSULTANT\|ADMIN)&isActive=(ACTIVE\|SUSPENDED)` | `AdminManagedUser[]` (`AuthUser & { postCount, commentCount, assessmentCount }`) | Reverse chronological (`createdAt DESC`) |
| `GET /admin/users/:userId` | — | `AdminUserDetail` (`AdminManagedUser & { applicationHistory: ConsultantApplication[] }`) | `404 USER_NOT_FOUND` |
| `PATCH /admin/users/:userId/status` | `{ "isActive": boolean, "reason"?: string }` | `AdminManagedUser` | Rejects self-suspension (`422 SELF_SUSPENSION_FORBIDDEN`); `404 USER_NOT_FOUND`. Writes immutable audit log (`USER_SUSPENDED` / `USER_REACTIVATED`). Preserves all historical posts, comments, assessments, and audit records |

### 7.3 Moderation Queue & Actions
| Method & Path | Query / Body | Response (`200 OK`) | Rules & Error Codes |
| --- | --- | --- | --- |
| `GET /admin/moderation` | `?status=(PENDING\|DISMISSED\|REMOVED)&targetType=(POST\|COMMENT)&search=` | `FlaggedContentItem[]` | Includes `targetDeletedAt`, `targetDeletedBy`, `flagCountForTarget`, `cropName`, `locationLabel` |
| `GET /admin/moderation/targets/:targetType/:targetId` | Path params: `targetType` (`POST \| COMMENT`), `targetId` | `AdminModerationTargetDetail` | Returns target post/comment even if soft-deleted, `parentPostDeleted`, `flags`, `moderationHistory`; `404 POST_NOT_FOUND \| COMMENT_NOT_FOUND` |
| `PATCH /admin/moderation/flags/:flagId` | `{ "reason"?: string }` | `FlaggedContentItem` | Dismisses a single `PENDING` flag (`status = 'DISMISSED'`) without altering sibling flags or hiding content; writes `DISMISS` moderation record + `MODERATION_FLAG_DISMISSED` audit log. `404 FLAG_NOT_FOUND`, `409 FLAG_ALREADY_RESOLVED` |
| `PATCH /admin/posts/:postId/moderation` | `{ "action": "HIDE" \| "RESTORE", "reason"?: string }` | `AdminModerationTargetDetail` | `HIDE` soft-deletes (`deletedBy = 'MODERATION'`), marks outstanding `PENDING` flags `REMOVED` (leaves `DISMISSED` intact), logs `MODERATION_POST_HIDDEN`. `RESTORE` clears `deletedAt` **only** if `deletedBy === 'MODERATION'` without reopening flags (`403 AUTHOR_DELETED_CANNOT_RESTORE`, `409 ALREADY_HIDDEN`, `409 TARGET_ALREADY_DELETED`, `409 TARGET_NOT_DELETED`) |
| `PATCH /admin/comments/:commentId/moderation` | `{ "action": "HIDE" \| "RESTORE", "reason"?: string }` | `AdminModerationTargetDetail` | Same rules as post moderation (`404 COMMENT_NOT_FOUND`, logs `MODERATION_COMMENT_HIDDEN` / `MODERATION_COMMENT_RESTORED`) |

### 7.4 Read-Only Reports & Audit Logs
| Method & Path | Query Params | Response (`200 OK`) | Notes |
| --- | --- | --- | --- |
| `GET /admin/reports` | `?search=&status=(SUSPECTED\|REVIEW_REQUIRED\|CONFIRMED)&cropId=&divisionId=&districtId=&upazilaId=&dateRange=(7d\|30d\|90d)` | `Post[]` | Read-only oversight distinct from moderation |
| `GET /admin/reports/:postId` | — | `PostDetail` | `404 POST_NOT_FOUND` |
| `GET /admin/audit-logs` | `?search=&actorRole=&action=&entityType=&dateRange=(7d\|30d\|90d)` | `AdminAuditLogEntry[]` | Reverse-chronological append-only trail (`beforeValue`, `afterValue`, `reason`, `outcome`, `details`, `metadata`, `targetLabel`). Must never expose tokens/passwords/secrets and must allow zero edit/delete endpoints |

---

## 8. Catalogues, Locations & Map Statistics (Phase 3.6 vs Phase 4)

### 8.1 Static Frontend Catalogues vs Planned API Endpoints
Currently, **UI components import static crop & disease catalogues locally** (`frontend/src/constants/crops.ts` — 7 crops; `frontend/src/constants/diseases.ts` — 11 diseases). No frontend service makes HTTP calls to `/crops` or `/diseases`.

| Method & Path | Auth | Frontend Status | Contract Shape |
| --- | --- | --- | --- |
| `GET /crops` | Public / Auth | **Planned** (frontend reads static `CROPS`) | `Crop[]`: `{ id, name, scientificName?, isActive }[]` |
| `GET /diseases` | Public / Auth | **Planned** (frontend reads static `DISEASES`; optional `?cropId=`) | `Disease[]`: `{ id, cropId, name, description?, isActive }[]` |

### 8.2 Bangladesh Locations (`locationService.ts`)
`locationService.ts` implements **both** HTTP methods and synchronous local helpers (`getLocalDivisions()`, `getLocalDistricts()`, `getLocalUpazilas()`, `getLocalCityCorporations()`). Currently, `LocationSelector.tsx` calls the synchronous local helpers (reading bundled `bangladeshLocationsData.ts`), while unit tests also verify the async HTTP service methods:

| Method & Path | Auth | Frontend Status | Response (`200 OK`) |
| --- | --- | --- | --- |
| `GET /locations/divisions` | Public / Auth | Implemented in `locationService.ts` (UI uses local bundle) | `Division[]` (8 items) |
| `GET /locations/districts` | Public / Auth | Implemented in `locationService.ts` (`?divisionId=`) | `District[]` (64 total) |
| `GET /locations/upazilas` | Public / Auth | Implemented in `locationService.ts` (`?districtId=`) | `Upazila[]` (495 total; excludes City Corporations) |
| `GET /locations/city-corporations` | Public / Auth | Implemented in `locationService.ts` (`?districtId=`) | `CityCorporation[]` (12 total) |

### 8.3 Map Statistics (Stage 3.6 Inconsistency & Phase 4 Scope)
`AgriculturalMapPage.tsx` (`/map`) is a **Phase 4 placeholder** ("Bangladesh crop disease map — Planned for Phase 4"). However, `CommunityFeedPage.tsx` sidebar **already calls** `postService.getLocalSummary(userDistrictId)` -> `GET /map/statistics`, which exposes a contract mismatch between Stage 3.6 and `frontend/src/types/map.ts`:

| Method & Path | Status | Current Frontend Consumer (`postService.getLocalSummary`) | Phase 4 Type (`frontend/src/types/map.ts`) |
| --- | --- | --- | --- |
| `GET /map/statistics` | **Called today** by `CommunityFeedPage` sidebar (`?districtId=`) | Expects `LocalRegionSummary`: `{ regionName, districtId?: string \| null, confirmedCount, unconfirmedCount, totalCount, topCropName?: string \| null }` | Defines `MapStatisticsResponse`: `{ regionName, totalReports, confirmedReports, unconfirmedReports, weeklyTrend: MapWeeklyPoint[], topDiseases: MapDiseaseCount[], recentPostId?: string \| null }` (with `MapFilters`: `cropId, diseaseId, status, timePeriod, divisionId, districtId, upazilaId`) |
| `GET /map/statistics/regions` | **Phase 4 / Not yet called** | None | `MapRegionStat[]`: `{ regionId, regionName, level, parentId?, totalReports, confirmedReports, unconfirmedReports }` |

> **Resolution:** For Stage 3.x / initial backend delivery, either `GET /map/statistics` must return `LocalRegionSummary` (including `confirmedCount`, `unconfirmedCount`, `totalCount`, `topCropName`) or `postService.getLocalSummary` and `GET /map/statistics` must be unified onto one schema when Phase 4 is built.

---

## 9. Integration Decisions & Architectural Gaps Requiring Agreement

### 9.1 Session Strategy, Browser Refresh Persistence & CSRF/CORS
- **Current Frontend Behavior:** `apiClient.ts` stores `accessToken` strictly in RAM (`inMemoryAccessToken`) and configures `withCredentials: true`. On browser reload, `inMemoryAccessToken` is `null`, so `AuthContext` calls `authService.restoreSession()` → `GET /auth/me` with `withCredentials: true`.
- **Consequence:** Browser refreshes in production **will log every user out** unless the backend issues an `HttpOnly`, `Secure` (in HTTPS production), `SameSite` cookie on `/auth/login`, `/auth/register`, and session-rotating endpoints (`/users/me/password`, `/users/me/phone`, `/users/me/email/confirm`) and authenticates `GET /auth/me` (and all protected routes) from that cookie!
- **Unresolved Decisions Needed:**
  1. **Cookie-only session vs Dual Cookie + Short-lived Bearer Access Token + Refresh Endpoint:** If `accessToken` is kept as a short-lived Bearer JWT, an `HttpOnly` refresh cookie + `POST /auth/refresh` (and 401-retry queue in `apiClient.ts`) is needed — OR the backend can rely purely on an `HttpOnly` signed/JWT session cookie (making `Authorization` header optional and avoiding silent refresh complexity).
  2. **CSRF Protection:** Because `withCredentials: true` relies on cookies, the backend team must agree on CSRF mitigation (`SameSite=Lax` + CORS origin allowlist + custom header / double-submit CSRF token if cross-site).
  3. **`backend/src/app.ts` CORS fix:** Add `credentials: true` to `cors(...)` and `cookie-parser` (if using cookies).

### 9.2 Global `401` Interceptor vs `INVALID_CURRENT_PASSWORD` (`PATCH /users/me/password`)
- `apiClient.ts` triggers global logout on **any** HTTP `401` unless `skipAuthFailureHandler: true` or the path is in `PUBLIC_AUTH_PATHS`.
- `PATCH /users/me/password` is **not** in `PUBLIC_AUTH_PATHS`. In mock mode (`mockStore.ts`), a wrong `currentPassword` throws `ApiClientError(401, 'INVALID_CURRENT_PASSWORD')` without going through Axios, so the user stays logged in. In **live HTTP mode**, returning HTTP `401` would log the user out!
- **Decision Needed:** Backend should return **`422 INVALID_CURRENT_PASSWORD`** (recommended, matching OTP/token validation rules) or `400`, OR frontend must inspect `error.code !== 'INVALID_CURRENT_PASSWORD'` before emitting auth failure.

### 9.3 Public vs Authenticated Read Access (`/posts`, `/users/:userId`, `/map/statistics`, `/consultants/active-weekly`)
- Draft `v0.2` marked feed, post detail, public profiles, and map statistics as `Public: Yes`.
- In the implemented frontend (`AppRouter.tsx`), `/community`, `/posts/:postId`, `/users/:userId`, and `/map` are all behind `<ProtectedRoute />` / `<RoleRoute />`, and `PUBLIC_AUTH_PATHS` does not exempt `/posts`, `/users/:userId`, `/map/statistics`, or `/consultants/active-weekly` from `401` global logout.
- **Decision Needed:** Confirm whether backend read endpoints require authentication (`401` when logged out, matching frontend routes) or allow anonymous public reads (matching draft v0.2). Note `GET /posts/:postId` still needs optional viewer context if public, to compute `viewerHasMarkedHelpful`, `viewerSeesToo`, `viewerHasSaved`, and author-only coordinates.

### 9.4 List & Pagination Envelope Consistency
- `GET /posts` expects `{ items, page, limit, total, hasMore }` (`PaginatedResponse<Post>`).
- `GET /posts/:postId/comments` tolerates either `PostComment[]` or `{ items: PostComment[] }`.
- `GET /saved-posts`, `GET /consultants/active-weekly`, `GET /consultant/workspace/queue`, `GET /consultant/workspace/history`, `GET /admin/consultant-verification-requests`, `GET /admin/users`, `GET /admin/moderation`, `GET /admin/reports`, and `GET /admin/audit-logs` all expect raw JSON arrays (`T[]`).
- **Decision Needed:** Either keep raw arrays for those list endpoints on v1.0 to avoid breaking existing frontend services, or standardize all list endpoints onto `{ items, page, limit, total, hasMore }` in a coordinated frontend+backend PR (and add backend pagination for admin/consultant queues before scale grows).

### 9.5 Binary Media & Verification Document Access
- **Post images (`PostImage.url`) & Avatars (`AuthUser.avatarUrl`):** Loaded directly via browser `<img src>` tags, which **cannot** send custom `Authorization: Bearer` headers. If stored in PostgreSQL `BYTEA` and served via `GET /api/posts/:postId/images/:imageId` (and e.g. `GET /api/users/:userId/avatar`), the backend must either authorize those endpoints via `HttpOnly` session cookies or return short-lived signed URLs.
- **Consultant Verification Documents (`documentPreviewUrl`):** Admin review UI renders `<a href={documentPreviewUrl}>Open preview</a>` and inline `<img>` for image credentials. Backend should serve private verification documents through an **admin-only** cookie-authorized or signed endpoint (`GET /api/admin/consultant-verification-requests/:requestId/document` -> `403` for non-admin), never via unauthenticated static links.

---

## 10. Concise Hand-Off Summary

### Confirmed Frontend Expectations
- Phone+password auth for `FARMER` (BD E.164 `+8801XXXXXXXXX`) and email+password auth for `CONSULTANT`/`ADMIN`.
- Phone OTP verification (`FARMER_REGISTRATION`, `CONSULTANT_APPLICATION`, `FARMER_PASSWORD_RESET`, `PHONE_CHANGE`) + email verification flows (`forgot-password` / `reset-password`, `EMAIL_CHANGE`).
- Public `POST /consultant-applications` (`multipart/form-data`) staging credentials with `PENDING` status and no token until admin approval.
- Strict `AuthUser` / `PublicUserProfile` separation, coordinate privacy (`latitude`/`longitude` hidden outside author's `GET /posts/:postId`), confirmation invalidation on any meaningful edit to `CONFIRMED` posts, and duplicate-report prevention (`409 DUPLICATE_REPORT`).
- Multipart uploads (`POST /posts`, `PATCH /posts/:postId`, `PUT /users/me/avatar`, `POST /consultant-applications`) with magic-byte image checks.
- Complete consultant workspace (`/consultant/workspace/*`) and admin suite (`/admin/*`) matching exact TS interfaces under `frontend/src/types/`.

### Backend Implementation Requirements
- Implement Prisma schema (`docs/DATABASE_DESIGN.md` + `FRONTEND_API_REQUIREMENTS.md` database notes: OTP challenges, verification/reset/email-change tokens, session versions, avatars, bookmarks, consultant assessments, moderation flags/actions, audit logs) and Express routes/controllers under `backend/src/`.
- Update `backend/src/app.ts` CORS middleware to set `credentials: true` (plus cookie/CSRF support).
- Enforce server-side authorization (`isActive`, `role === 'CONSULTANT'` with `verifiedAt`, self-assessment/self-suspension bans, author-only post/comment edits, admin-only routes), magic-byte validation, P-code hierarchy validation, and atomic transactions for approvals, edits, confirmations, contact changes, and moderation.

### Unresolved Integration Decisions
1. Cookie-only `HttpOnly` session vs `HttpOnly` refresh cookie + `POST /auth/refresh` + in-memory access token.
2. CSRF protection strategy for `withCredentials: true` requests.
3. Status code for wrong `currentPassword` on `PATCH /users/me/password` (`422` recommended vs `401` which logs out live `apiClient`).
4. Canonical response shape for `GET /auth/me` (`AuthUser` vs `{ user: AuthUser }`).
5. Whether `GET /posts`, `GET /posts/:postId`, `GET /users/:userId`, `GET /map/statistics`, and `GET /consultants/active-weekly` require auth or allow anonymous access.
6. Standardizing `GET /map/statistics` (`LocalRegionSummary` vs Phase 4 `MapStatisticsResponse`).
7. Long-term alignment of raw array list endpoints (`admin/*`, `consultant/*`, `/saved-posts`) vs paginated `{ items, page, limit, total, hasMore }`.
8. Secure binary delivery mechanism for `PostImage.url`, `AuthUser.avatarUrl`, and `ConsultantApplication.documentPreviewUrl` (`HttpOnly` cookie-gated `/api/...` routes vs signed object URLs).

### Phase 4 Endpoints & Features (Not Implemented in UI)
- Interactive Bangladesh geographic map visualization (`/map` is an explicit Phase 4 placeholder).
- Full `MapStatisticsResponse` time-series/disease breakdown on `GET /map/statistics` and `GET /map/statistics/regions` (`MapRegionStat[]`).
- API-backed crop/disease catalogue endpoints `GET /crops` and `GET /diseases` (currently static frontend constants).
- Client-side `validateEmailResetToken` live endpoint (currently mock-only helper).

### Known Limitations of Mock Mode (`VITE_USE_MOCK_API=true`)
- Persists state in browser `localStorage` (`leaflens_mock_state_v6`, `leaflens_mock_session_v1`) and avatars in `IndexedDB` (`leaflens_media_db`); subject to browser quota and reset across origins/devices.
- Uploaded consultant application document previews use transient session `blob:` URLs (`sessionDocumentObjectUrls`) that become unavailable after page reload; seeded apps have `isSeededMockDocument` metadata only.
- Exposes `simulatedCode`, `simulatedResetToken`, and `simulatedVerificationToken` inline in development UI because there is no SMS or email gateway.
- Post images are compacted into inline `data:` URLs rather than served via `GET /posts/:postId/images/:imageId` from PostgreSQL `BYTEA`.
- Uses client-side WebCrypto PBKDF2-SHA256 digests (`fallback-fnv1a` legacy support) instead of backend `bcrypt` + PostgreSQL transactions.
