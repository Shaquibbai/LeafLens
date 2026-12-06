# LeafLens Frontend Integration & Database Alignment Reference

**Authoritative API Contract:** [`docs/API_CONTRACT.md`](API_CONTRACT.md) (Version 1.0, Stage 3.7 Reconciled)
**Database Design Guide:** [`docs/DATABASE_DESIGN.md`](DATABASE_DESIGN.md)
**Geographic Provenance:** [`docs/GEOGRAPHICAL_DATA_ATTRIBUTION.md`](GEOGRAPHICAL_DATA_ATTRIBUTION.md)

> [!NOTE]
> **Document Scope:** `docs/API_CONTRACT.md` is the single authoritative specification for all HTTP endpoints, payloads, responses, status codes, and unresolved integration decisions. This document summarizes **frontend-specific client behavior** and **database-alignment notes** without duplicating or contradicting endpoint contracts.

---

## 1. Frontend Client Architecture (`frontend/src/services/`)

### 1.1 Environment Mode Switching (`apiClient.ts`)
- `IS_MOCK_API_ENABLED` resolves strictly from `import.meta.env.VITE_USE_MOCK_API?.toString().toLowerCase() === 'true'`.
- When `VITE_USE_MOCK_API=false` (required for production builds), HTTP requests go directly to `VITE_API_BASE_URL` (default `http://localhost:5000/api`) with **zero** silent fallback to mock data.

### 1.2 In-Memory Bearer Token, `withCredentials`, & `401` Global Logout
- **Token storage:** `apiClient.ts` keeps `accessToken` exclusively in RAM (`inMemoryAccessToken`) and actively removes any legacy `leaflens_access_token` entry from `localStorage`.
- **Cross-reload restoration:** On page load, `AuthContext` calls `authService.restoreSession()` → `GET /auth/me` with `withCredentials: true` and `skipAuthFailureHandler: true`. Production persistence across browser reloads therefore depends on server-issued `HttpOnly` cookies (see `docs/API_CONTRACT.md` §9.1).
- **Global `401` interceptor:** Any HTTP `401` response clears `inMemoryAccessToken` and triggers `emitAuthFailure` (logging out the active user) **unless**:
  1. `config.skipAuthFailureHandler === true` (used by `/auth/login`, `/auth/register`, `/auth/phone-verification/*`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/password-recovery/farmer/reset`, `/auth/logout`, `/consultant-applications`, and startup `restoreSession()`), **or**
  2. The normalized request path is in `PUBLIC_AUTH_PATHS`.
- **Important backend implication:** Authenticated validation failures (such as invalid OTPs on `/users/me/phone/verification-verify`, invalid email tokens on `/users/me/email/confirm`, or incorrect `currentPassword` on `PATCH /users/me/password`) **must** return `400`/`422`/`409`/`410` rather than `401` in live HTTP mode (see `docs/API_CONTRACT.md` §9.2).

### 1.3 Error Normalization (`normalizeApiError`)
- Converts Axios responses containing `ApiErrorResponse` (`{ error: { code, message, details? } }`) into `ApiClientError(status, code, message, details)`.
- Timeouts (`ECONNABORTED`) map to `status: 0, code: 'TIMEOUT'`; unreachable servers map to `status: 0, code: 'NETWORK_ERROR'`.
- `AuthContext` treats `status === 0` or `status >= 500` during `restoreSession()` as transient errors (`sessionError`) rather than immediately wiping session UI state.

### 1.4 Client-Side Pre-Validation & Filter Normalization
- **Bangladesh phone normalization (`lib/phone.ts`):** Converts `01XXXXXXXXX`, `8801XXXXXXXXX`, and `+8801XXXXXXXXX` (`1[3-9]\d{8}`) into canonical E.164 `+8801XXXXXXXXX` before sending requests.
- **Image & avatar magic-byte validation (`lib/validators.ts`):** Validates JPEG, PNG, and WebP file signatures client-side (`<= 3 MB` per post photo, `1–3` photos/post; `<= 2 MB` non-empty for avatars; `<= 5 MB` PDF/image in consultant registration UI). Backend must re-verify file signatures server-side.
- **Admin query filter cleanup (`adminService.ts`):** `normalizeFilterParams()` strips `undefined`, `null`, empty strings, `'ALL'`, and `'all'` before transmitting query parameters.
- **Role-scoped route access (`routes/routeAuthorization.ts` & `AppRouter.tsx`):**
  - `ADMIN` users are isolated to `/admin/*` and shared read routes (`/posts/:postId`, `/users/:userId`, `/map`) inside `AdminLayout`, and are blocked from `/community`, `/posts/create`, `/profile`, `/profile/settings`, `/saved`, and `/consultant/workspace/*`.
  - `CONSULTANT` users require a valid `verifiedAt` timestamp (`isEligibleAuthenticatedUser`).

---

## 2. Static Frontend Data vs. Backend APIs

| Domain | Current Frontend Source | HTTP Service Defined? | Notes |
| --- | --- | --- | --- |
| Bangladesh locations (8 divisions, 64 districts, 495 upazilas, 12 city corps) | `frontend/src/constants/bangladeshLocationsData.ts` | Yes (`locationService.ts`) | `LocationSelector.tsx` currently uses synchronous `getLocal*()` helpers; async `/locations/*` methods exist and are tested for future live hydration. |
| Crop catalogue (7 crops) | `frontend/src/constants/crops.ts` | No | Planned `GET /crops` endpoint in `docs/API_CONTRACT.md` §8.1. |
| Disease catalogue (11 crop-scoped diseases) | `frontend/src/constants/diseases.ts` | No | Planned `GET /diseases?cropId=` endpoint in `docs/API_CONTRACT.md` §8.1. |
| Local region sidebar summary | `postService.getLocalSummary()` -> `GET /map/statistics` | Yes | Currently expects `LocalRegionSummary`; reconcile with Phase 4 `MapStatisticsResponse` (`docs/API_CONTRACT.md` §8.3). |
| Interactive crop disease map (`/map`) | Phase 4 placeholder page (`AgriculturalMapPage.tsx`) | Only `GET /map/statistics` | `GET /map/statistics/regions` and interactive Leaflet/mapping are deferred to Phase 4. |
| Reset-token pre-check (`validateEmailResetToken`) | Mock-only helper in `mockStore.ts` | No (returns `null` when `!IS_MOCK_API_ENABLED`) | Live reset token validation occurs on `POST /auth/reset-password`. |

---

## 3. Mock-Mode Storage Mechanics (`frontend/src/mocks/`)

- **Persisted state (`mockStore.ts`):** Stored under `localStorage` key `leaflens_mock_state_v6` with Web Locks + in-process FIFO mutex serialization (`withMockStateLock`). Passwords, OTPs, and verification/reset secrets are stored only as salted WebCrypto PBKDF2-SHA256 digests (`credentialDigestsByPhone`, `credentialDigestsByEmail`, plus legacy `fallback-fnv1a` verification support).
- **Session record (`mockSession.ts`):** Stored under `leaflens_mock_session_v1` with `{ userId, sessionVersion, issuedAt, expiresAt }` (`7`-day TTL) and matched against `sessionVersionByUser[userId]`.
- **Avatars (`avatarStorage.ts`):** Compacted (max `512px`) and stored as `Blob` records in browser `IndexedDB` (`leaflens_media_db` / `user_avatars`), resolved via in-memory object URLs rather than storing large base64 images in `localStorage`.
- **Consultant verification documents:** Stored in memory per session (`sessionDocumentObjectUrls`) in mock mode; seeded applications mark `isSeededMockDocument: true` with `documentPreviewUrl: null`.

---

## 4. Database Alignment Notes (Complementing `docs/DATABASE_DESIGN.md`)

When translating `docs/DATABASE_DESIGN.md` into `backend/prisma/schema.prisma`, ensure the schema also covers features added during Stages 1–3.6:

1. **`users` extensions:**
   - Nullable `phone_number` (unique normalized E.164 when present; required in practice for `FARMER` accounts).
   - Nullable `email` (unique case-insensitive when present; optional for `FARMER`, required for `CONSULTANT`/`ADMIN`).
   - Location columns `division_id`, `district_id`, nullable `upazila_id` (nullable for `ADMIN` / residential district-only consultants), `main_crop_ids` / `user_main_crops` join table, `contact_info`, `avatar_url` / avatar binary reference, `session_version` integer (default `1`) for cross-session invalidation, and verified consultant credential snapshot columns (`designation`, `organization`, `specialization`, `years_experience`, `service_district_id`, `verified_at`).
2. **Staged `consultant_applications` / `consultant_verification_requests`:**
   - Make `consultant_id` nullable until approval (do **not** create an active `users` row at submission time).
   - Store `applicant_name`, `applicant_email`, `phone_number`, `password_hash`, `district_id`, `main_crop_ids`, `designation`, `organization`, `specialization`, `years_experience`, `contact_info`, `document_data` (`BYTEA`), `document_mime_type`, `document_name`, `document_file_size`, `status` (`PENDING | APPROVED | REJECTED`), `submitted_at`, `reviewed_at`, `reviewed_by_admin_id`, `review_remarks`.
3. **Verification & Recovery Tokens:**
   - `phone_otp_challenges` (`id`, `phone_number`, `purpose`, nullable `user_id`, `code_digest`, `attempts`, `max_attempts`, `expires_at`, `resend_available_at`, `invalidated_at`, `verified_at`, `created_at`).
   - `phone_verification_tokens` (`id`, `challenge_id`, `phone_number`, `purpose`, nullable `user_id`, `token_digest`, `expires_at`, `consumed_at`, `invalidated_at`, `created_at`).
   - `email_password_reset_tokens` & `email_verification_tokens` (single-use, hashed secret, user-bound, explicit `consumed_at` and `invalidated_at`).
4. **Community & Consultant Additions:**
   - `consultant_assessments` (`id`, `post_id`, `consultant_id`, `action`: `'KEEP_SUSPECTED' | 'REQUEST_MORE_PHOTOS'`, `remarks`, `created_at`) alongside `consultant_confirmations`.
   - `post_helpful_votes`, `post_see_too_votes`, and `saved_posts` unique per `(user_id, post_id)`.
   - `content_reports` / `post_reports` supporting both `POST` and `COMMENT` targets with unique `(reporter_id, post_id)` and `(reporter_id, comment_id)` constraints and `'PENDING' | 'DISMISSED' | 'REMOVED'` statuses.
   - `audit_logs` with `actor_role`, `before_value`, `after_value`, `reason`, `outcome`, `details`, and `metadata` persisted as append-only records.
