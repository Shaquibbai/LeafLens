# LeafLens — Frontend Sprint Handoff
## Backend and Database Requirements

### 1. Purpose

The initial frontend implementation is complete in mock/demo mode. The frontend is designed to work independently of the backend, using mock services that follow the expected API contracts.

The purpose of this handoff is to communicate the requirements the backend and database implementations must satisfy for integration.

The frontend is not asking the backend team to reproduce its implementation. It is asking for compatible API behavior, data structures, validation, and authorization.

---

## 2. Backend Requirements

### A. Authentication and account management

The backend must support:

- Farmer registration using phone number and password.
- Consultant applications using phone number, email, password, professional information, and verification documents.
- Admin and consultant login using email and password.
- Farmer login using phone number and password.
- Phone OTP verification for farmer registration and consultant applications.
- Farmer password recovery using phone OTP.
- Consultant/admin password recovery using email.
- Verified phone and email changes.
- Password changes with current-password verification.
- Avatar upload and removal.
- Session restoration, logout, and session invalidation.

**Important authentication rules:**

- A consultant application must not immediately create an active consultant account.
- An admin must approve a consultant application before the applicant receives consultant access.
- Phone verification and professional approval are separate processes.
- Pending, rejected, suspended, and inactive accounts must not receive unauthorized access.
- Contact changes and password changes must invalidate or rotate affected sessions appropriately.

### B. Role-based authorization

The backend must independently enforce permissions for:

| Role | Main responsibilities |
|---|---|
| Farmer | Create observations, comment, interact with posts, manage profile |
| Consultant | View assigned/available consultation work, submit assessments, manage professional profile |
| Admin | Manage users, approve consultants, moderate content, manage reports, inspect audit logs |

Additional restrictions:

- Consultants cannot assess their own posts.
- Farmers cannot access consultant or admin operations.
- Consultants cannot access admin operations.
- Client-side route guards are not a replacement for backend authorization.

### C. Community and observation APIs

The frontend expects backend support for:

- Community feed with pagination.
- Search and filtering by crop, status, and geographical scope.
- Creating observations with one or more images.
- Editing and deleting one's own posts.
- Retrieving post details and images.
- Comments and comment management.
- Reactions and saved posts.
- Reporting inappropriate content.
- Displaying public user profiles.
- Displaying regional summaries and active consultant information.

The backend must enforce ownership, visibility, and moderation rules.

### D. Consultant APIs

The frontend expects:

- Consultant workspace information.
- Consultation queue.
- Filtering and retrieving pending work.
- Submitting assessments.
- Viewing assessment history.
- Managing permitted professional profile information.

Verified professional credentials must remain protected from unauthorized modification.

### E. Admin APIs

The frontend expects:

- User management.
- Consultant application review and approval/rejection.
- Content moderation.
- Report management.
- Audit-log retrieval.
- Admin account settings.

Administrative actions must be authorized and important actions should be recorded.

### F. Upload and file handling

The backend must support:

- Post image uploads.
- Profile avatar uploads and removal.
- Consultant verification document uploads and authorized previews.

Frontend validation currently expects supported image formats and a 2 MB avatar limit. The backend must independently validate uploaded files rather than trusting the frontend.

Private verification documents must not be publicly accessible.

### G. API response and error conventions

The backend must follow the agreed API contract:

- Consistent JSON response structures.
- Consistent validation and error responses.
- Correct HTTP status codes.
- Pagination metadata for the community feed.
- Consistent date/time representation.
- Proper handling of authentication failures.

A wrong current password must not be treated as an expired login session.

The authoritative endpoint and payload specification is `docs/API_CONTRACT.md`.

---

## 3. Database Requirements

The database must persist all information needed by the frontend workflows.

### A. Main data areas

The database design should account for:

1. Users and role-specific account information.
2. Farmer geographical information and crop interests.
3. Consultant applications and professional verification.
4. Crops and diseases.
5. Observation posts and uploaded images.
6. Comments and reactions.
7. Saved posts and user bookmarks.
8. Consultant assessments and confirmation history.
9. Content reports and moderation actions.
10. OTP challenges and verification records.
11. User sessions and session invalidation.
12. Audit logs.
13. Geographical divisions, districts, and upazilas.

These are logical data areas, not a requirement to create exactly one table per item. The final relational structure should follow the agreed ERD.

### B. Important relationships

The database must support:

- One user creating multiple observation posts.
- One post containing multiple images.
- One user creating multiple comments.
- Users reacting to and saving multiple posts.
- Consultant applications being reviewed by administrators.
- Approved consultants submitting assessments for eligible posts.
- Posts having distinct suspected and consultant-confirmed states.
- Reports being submitted by users and reviewed by administrators.
- Audit records being associated with the responsible actor and action.
- Users and posts being associated with valid geographical locations.

### C. Database integrity and business rules

Important rules should be enforced in the database or backend transaction layer, not only in the frontend.

Examples:

- Unique normalized phone numbers and appropriate email uniqueness.
- Valid division → district → upazila relationships.
- No duplicate user reactions or bookmarks where the product rules prohibit them.
- Only approved consultants can submit official assessments.
- A consultant cannot assess their own post.
- Verification tokens must be single-use and expire.
- A meaningful edit to a confirmed post must invalidate its active confirmation.
- Session version changes must invalidate older sessions.
- Important administrative and moderation operations must be auditable.

Use database transactions for operations that modify multiple related records.

### D. Geographic data

LeafLens requires Bangladesh administrative geography:

- 8 divisions.
- 64 districts.
- 495 upazilas.
- Canonical COD-AB geographical identifiers.
- City Corporations represented separately from upazilas.

Geographical IDs and parent-child relationships must remain consistent across registration, post creation, filtering, and future mapping.

### E. Database performance and reliability

Consider:

- Indexes for phone/email lookup and user IDs.
- Indexes for post creation dates, crop, disease, status, and geographical filters.
- Efficient pagination queries.
- Foreign keys and appropriate deletion behavior.
- Transactions for consultant approval, assessment, and confirmation invalidation.
- Auditability of important state changes.

Post images and other binary files should use an appropriate file-storage strategy rather than unnecessarily storing large image binaries in ordinary relational columns.

**Image-storage clarification:** Both PostgreSQL `BYTEA` (as currently drafted in `docs/DATABASE_DESIGN.md`) and external object/disk storage are viable options, and either satisfies the frontend contract provided feed/list responses omit raw binary bytes and image/document URLs are delivered securely. The backend and database team must agree on the chosen approach before creating migrations, with **external object/disk storage plus metadata (storage key/URL, MIME type, file size, display order) persisted in PostgreSQL** preferred as the initial recommendation.

---

## 4. Integration Decisions Requiring Team Agreement

The following decisions should be finalized before live integration:

1. Session persistence: HttpOnly refresh cookie with in-memory access token, or another agreed strategy.
2. Cookie security, CORS configuration, and CSRF protection.
3. Canonical `/auth/me` response structure.
4. Authentication requirements for read endpoints.
5. Consistent response formats for lists and pagination.
6. Binary image and private document delivery strategy.
7. Community summary versus Phase 4 map-statistics response structure.
8. Exact status codes and error formats for authentication and validation failures.

The frontend's current expectations and known discrepancies are documented in `docs/API_CONTRACT.md`.

---

## 5. Current Scope Boundaries

### Implemented in the frontend

- Authentication and registration interfaces.
- Farmer and consultant OTP workflows in mock mode.
- Role-based routing and UI authorization.
- Community feed and pagination.
- Observation creation and management.
- Comments, reactions, bookmarks, and reporting.
- Consultant workspace and assessments.
- Admin management interfaces.
- Profile and account settings.
- Avatar management.
- Mock data and service implementations.

### Not yet integrated or implemented

- Live Express API integration.
- PostgreSQL persistence.
- Real SMS/email OTP delivery.
- Production session handling.
- Production file storage.
- Interactive Bangladesh agricultural heat map.

The interactive agricultural map remains a Phase 4 feature.

---

## 6. Handoff References

- [docs/API_CONTRACT.md](API_CONTRACT.md) — Authoritative frontend/backend API specification.
- [docs/FRONTEND_API_REQUIREMENTS.md](FRONTEND_API_REQUIREMENTS.md) — Frontend integration and database-alignment reference.
- [docs/DATABASE_DESIGN.md](DATABASE_DESIGN.md) — Existing database design and ERD documentation.

**Expected outcome:** Backend and database development can proceed independently while maintaining compatibility with the existing frontend. Integration should happen against the agreed API contract rather than relying on assumptions about frontend behavior.
