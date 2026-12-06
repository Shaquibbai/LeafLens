# LeafLens Database Design

**Status:** Draft for team review\
**Version:** 0.1\
**Related document:** `docs/API_CONTRACT.md`

This document translates the current LeafLens API contract and product
decisions into a proposed relational database design. It is a design
guide for the database developer, not an instruction to create
migrations immediately. The database developer should review the design
with the backend and frontend developers before implementing the Prisma
schema.

------------------------------------------------------------------------

## 1. Design goals

The database must support:

-   Farmer and consultant accounts, with consultant verification handled
    separately from the consultant role.
-   Image-based community posts, with one to three images per post.
-   District and upazila location for every post; optional GPS
    coordinates.
-   Comments and ownership-based editing/deletion.
-   Consultant-confirmed disease assessments, including retained
    confirmation history.
-   Moderation, soft deletion, and audit records.
-   Map statistics that distinguish suspected/unconfirmed reports from
    consultant-confirmed reports.
-   PostgreSQL image storage using a separate image table and `BYTEA`
    data.

The initial release is community-first. Do not add AI/ML prediction
tables or workflows unless the team later agrees to introduce them.

## 2. Proposed entities

The following is the proposed core model. Names can be adjusted to match
the team's Prisma naming convention.

  ------------------------------------------------------------------------
  Entity                               Purpose
  ------------------------------------ -----------------------------------
  `users`                              Login identity, account role,
                                       profile basics, and account status

  `consultant_verification_requests`   Verification applications and admin
                                       decisions

  `divisions`                          Bangladesh administrative divisions

  `districts`                          Bangladesh administrative districts
                                       linked to their parent division

  `upazilas`                           Upazilas linked to their parent
                                       district

  `crops`                              Supported crop catalogue

  `diseases`                           Disease catalogue, associated with
                                       a crop where appropriate

  `posts`                              Community image posts, location,
                                       author, and current report status

  `post_images`                        Image bytes and image metadata,
                                       stored separately from post feed
                                       data

  `comments`                           Discussion and advice on posts

  `consultant_confirmations`           Each consultant
                                       assessment/confirmation event

  `post_status_history`                History of report-status
                                       transitions

  `post_reports`                       User-submitted reports/flags for
                                       moderation

  `moderation_actions`                 Admin moderation actions and
                                       reasons

  `audit_logs`                         Important administrative and
                                       security-relevant actions
  ------------------------------------------------------------------------

The database developer may add a small supporting table if required by
the implementation, but should avoid speculative tables and duplicated
data.

## 3. Relationships

-   One `users` row can author many `posts`.
-   One `users` row can author many `comments`.
-   One consultant can submit many verification requests over time, but
    the application should define whether only one request may be
    pending at once.
-   One `district` has many `upazilas`; each upazila belongs to exactly
    one district.
-   One `crop` can be referenced by many posts and many diseases.
-   One `disease` may be referenced by many consultant confirmations.
-   One post has one to three `post_images` while it is active.
-   One post has many comments over time.
-   One post can have many consultant confirmation records over time. A
    confirmation record identifies the consultant who made that
    assessment.
-   One post has many status-history records.
-   One post can receive many user reports.
-   One post or comment can have many moderation actions, as applicable.
-   An admin user can perform many moderation actions and create many
    audit-log records.

### Relationship overview

``` text
users ──< posts ──< post_images
  │         │
  │         ├──< comments
  │         ├──< consultant_confirmations >── diseases
  │         ├──< post_status_history
  │         └──< post_reports
  │
  ├──< comments
  ├──< consultant_verification_requests
  ├──< consultant_confirmations
  ├──< moderation_actions
  └──< audit_logs

divisions ──< districts ──< upazilas ──< posts
crops ──< posts
crops ──< diseases
```

## 4. Important table design notes

These are logical fields and constraints, not final SQL or Prisma
syntax. The database developer should choose exact PostgreSQL types and
naming.

### 4.1 `users`

Suggested fields:

-   `id` --- primary key; UUID is recommended.
-   `name`
-   `email` --- required and unique.
-   `password_hash` --- never store a plain-text password.
-   `role` --- `FARMER`, `CONSULTANT`, or `ADMIN`.
-   `is_active` --- account enabled/disabled state.
-   `created_at`, `updated_at`

Consultant verification should **not** be represented by changing the
user's role. A consultant remains `CONSULTANT`; verification is a
separate state derived from the verification workflow. Do not allow
public registration to create an `ADMIN` account.

### 4.2 `consultant_verification_requests`

Suggested fields:

-   `id`
-   `consultant_id` --- foreign key to `users`.
-   `status` --- for example `PENDING`, `APPROVED`, `REJECTED`.
-   `submitted_at`
-   `reviewed_at` --- nullable until reviewed.
-   `reviewed_by_admin_id` --- nullable foreign key to `users`.
-   `review_remarks` --- optional.

Only an admin can approve or reject a request. Record who reviewed it
and when. Enforce that the applicant is a consultant in application
logic and, where practical, with database constraints or controlled
database routines.

### 4.3 `divisions`, `districts`, and `upazilas`

Authoritative source: BBS / UN OCHA COD-AB (`cod-ab-bgd` v03, see
`docs/GEOGRAPHICAL_DATA_ATTRIBUTION.md`): 8 divisions, 64 districts, and
495 upazilas.

Suggested fields:

-   `divisions`: `id` (internal UUID PK or canonical P-code), `code`
    (`VARCHAR`, `NOT NULL UNIQUE`, e.g., `'BD50'`), `name`, `name_bn`.
-   `districts`: `id` (internal UUID PK or canonical P-code),
    `division_id` (required FK to `divisions`), `code` (`VARCHAR`,
    `NOT NULL UNIQUE`, e.g., `'BD5010'`), `name`, `name_bn`.
-   `upazilas`: `id` (internal UUID PK or canonical P-code),
    `district_id` (required FK to `districts`), `code` (`VARCHAR`,
    `NOT NULL UNIQUE`, e.g., `'BD50100094'`), `name`, `name_bn`.

API vs. Database ID convention:

-   PostgreSQL may keep internal UUID primary keys (`id`) alongside
    `NOT NULL UNIQUE` canonical P-code `code` columns, OR use the P-code
    string directly as primary key.
-   In either design, the REST API exposes and accepts the canonical
    string P-codes (`BD10`, `BD1004`, `BD50100094`, preserving leading
    zeroes) rather than synthetic slugs.

Recommended constraints and urban-unit separation:

-   Administrative `code` values must be `NOT NULL UNIQUE` strings with
    leading zeroes preserved.
-   Every district must reference an existing division; every upazila
    must reference an existing district.
-   A post must reference both a valid district and a valid upazila
    belonging to that district (enforced via backend check and/or
    composite foreign key `(district_id, upazila_id)`).
-   COD-AB includes 12 City Corporations alongside the 495 Upazilas at
    Admin-3 (`bgd_admin3`, 507 total features). Do **not** seed those
    12 City Corporations into `upazilas` as ordinary upazilas; store them
    in a separate `city_corporations` table or behind an explicit
    `admin_unit_type` enum (`'UPAZILA' | 'CITY_CORPORATION'`) filtered
    to `'UPAZILA'` for all `/locations/upazilas` and post-location
    validations.
-   Do not rely on free-text district/upazila names or synthetic Sadar
    placeholders.

### 4.4 `crops` and `diseases`

Suggested fields:

-   `crops`: `id`, `name`, optional `scientific_name`, `is_active`.
-   `diseases`: `id`, `crop_id` (nullable only if the team intentionally
    supports cross-crop diseases), `name`, optional `description`,
    `is_active`.

Use catalogue IDs rather than accepting arbitrary crop and disease names
in every post. The initial catalogue can start small and expand later.

A post should identify its crop. Do not require the farmer to identify a
disease when creating a post; disease identification is part of
consultant assessment.

### 4.5 `posts`

Suggested fields:

-   `id`
-   `author_id` --- foreign key to `users`.
-   `crop_id` --- foreign key to `crops`.
-   `district_id` and `upazila_id` --- required foreign keys.
-   `latitude` and `longitude` --- optional; store only when the user
    provides GPS.
-   `description` --- optional.
-   `status` --- `SUSPECTED`, `REVIEW_REQUIRED`, or `CONFIRMED`.
-   `created_at`, `updated_at`
-   `deleted_at` --- nullable soft-delete timestamp.
-   `deleted_by` --- nullable deletion source (`'AUTHOR'` vs
    `'MODERATION'`) so admin moderation can inspect author-deleted
    content and resolve flags without overriding voluntary author
    deletion via `RESTORE`.

Rules:

-   Only `FARMER` and `CONSULTANT` accounts can create posts.
-   A post must have one to three images while active.
-   A post must have a crop, district, and upazila.
-   Validate that the author is allowed to post and that the upazila
    belongs to the district.
-   Authors may edit their description and location.
-   If images on a confirmed post are changed, invalidate the active
    confirmation and move the post to `REVIEW_REQUIRED`. Preserve the
    old confirmation in history.
-   A soft-deleted post must be excluded from ordinary feeds and map
    statistics.

The one-to-three image rule spans multiple rows, so a simple row-level
`CHECK` constraint cannot enforce it by itself. Enforce it in a
transaction in the backend or with a carefully designed database
trigger/controlled routine. Avoid a design that allows concurrent
requests to leave a post with zero or more than three active images.

### 4.6 `post_images`

Suggested fields:

-   `id`
-   `post_id` --- foreign key to `posts`.
-   `image_data` --- PostgreSQL `BYTEA`.
-   `mime_type`
-   `file_size`
-   `display_order`
-   `created_at`

Keep image bytes out of feed/list queries. Feed responses should return
image metadata or image endpoint references; retrieve the actual bytes
through a dedicated authenticated endpoint.

Validate JPEG, PNG, and WebP content using file signatures, not only the
filename or client-provided MIME type. Enforce the agreed per-image size
limit in the backend. Consider indexes on `post_id` and a unique
constraint on `(post_id, display_order)`.

### 4.7 `comments`

Suggested fields:

-   `id`
-   `post_id` --- foreign key to `posts`.
-   `author_id` --- foreign key to `users`.
-   `body`
-   `created_at`, `updated_at`
-   `deleted_at` --- nullable if comment deletion is soft-deleted.
-   `deleted_by` --- nullable deletion source (`'AUTHOR'` vs
    `'MODERATION'`).

Rules:

-   Authenticated users may comment according to the API contract.
-   Authors may edit or delete their own comments.
-   Admins may remove inappropriate comments through moderation.
-   Preserve the original author and `created_at`; update `updated_at`
    on edits.
-   Show the verified-consultant badge based on the author's current
    verification status, not a client-supplied value.

### 4.8 `consultant_confirmations`

This table is an assessment history, not a vote counter.

Suggested fields:

-   `id`
-   `post_id` --- foreign key to `posts`.
-   `consultant_id` --- foreign key to `users`.
-   `disease_id` --- foreign key to `diseases`.
-   `remarks` --- optional.
-   `confirmed_at`
-   `is_current` or an equivalent validity mechanism, if needed.

Rules:

-   Only a verified consultant may create a confirmation.
-   A confirmation must identify the consultant, disease, timestamp, and
    optional remarks.
-   The initial workflow permits one verified consultant to confirm a
    report; it is not a multi-consultant voting system.
-   When a confirmed post's images change, the old confirmation must be
    retained but marked no longer current/valid, and the post becomes
    `REVIEW_REQUIRED`.
-   The database should prevent more than one active/current
    confirmation for a post if that matches the final workflow.
-   Do not delete historical confirmation rows when a new review
    replaces an old one.

The database developer and backend developer should agree on how the
active confirmation is represented. A partial unique index can be useful
if the final PostgreSQL design uses an `is_current` flag.

### 4.9 `post_status_history`

Suggested fields:

-   `id`
-   `post_id`
-   `old_status` --- nullable for the initial status.
-   `new_status`
-   `changed_by_user_id` --- nullable only for explicitly
    system-generated transitions.
-   `reason` --- optional.
-   `created_at`

Create a history row whenever a post is created or its status changes.
This preserves the transition from suspected to confirmed and the later
transition to review-required if images are changed.

### 4.10 `post_reports` (content moderation flags)

Suggested fields:

-   `id`
-   `target_type` (`'POST' | 'COMMENT'`) and nullable `post_id` /
    `comment_id` (enforced with integrity `CHECK` constraint so both
    posts and comments can be flagged).
-   `reporter_id`
-   `reason`
-   `details` --- optional.
-   `status` --- `'PENDING'`, `'DISMISSED'`, or `'REMOVED'`.
-   `reviewed_by_admin_id`, `reviewed_at`, `resolution_note` --- nullable
    until reviewed.
-   `created_at`

Enforce uniqueness per `(reporter_id, post_id)` and
`(reporter_id, comment_id)` to prevent duplicate flags from the same user
against the same target. A report submitted by a user is a moderation
flag; it is not a disease confirmation. Dismissing one flag does not
affect sibling flags on the same target; hiding a target resolves all
outstanding `PENDING` flags to `REMOVED` while keeping prior `DISMISSED`
flags as `DISMISSED`. Restoring moderation-hidden content must not reopen
resolved flags.

### 4.11 `moderation_actions`

Suggested fields:

-   `id`
-   `admin_id`
-   `target_type` --- for example `POST` or `COMMENT`.
-   `target_id`
-   `action` --- for example `HIDE`, `RESTORE`, or `REMOVE`.
-   `reason`
-   `created_at`

Because a polymorphic `target_id` cannot have a normal foreign key to
both posts and comments, the team should choose a safe implementation:
separate nullable foreign keys with a constraint, separate action
tables, or another explicitly validated approach. Do not leave target
integrity ambiguous.

### 4.12 `audit_logs`

Suggested fields:

-   `id`
-   `actor_user_id` --- nullable only for system events; preserve actor
    identity snapshot (`actor_name`).
-   `action`
-   `entity_type`
-   `entity_id`
-   `target_label` --- denormalized snapshot string so audit logs remain
    readable if target users/content are suspended or deleted.
-   `details` --- structured text or JSON where useful.
-   `created_at`

Use audit logs for important actions such as consultant verification
decisions, user suspension/reactivation, flag dismissals, and moderation
hide/restore actions. Store actor/target snapshots alongside IDs, reject
any update or deletion on audit rows, and never store passwords, JWTs,
or secrets in audit details.

------------------------------------------------------------------------

## 5. Report status and map aggregation

The post status values have the following meaning:

  -----------------------------------------------------------------------
  Status                  Meaning                 Map category
  ----------------------- ----------------------- -----------------------
  `SUSPECTED`             No verified consultant  Suspected / unconfirmed
                          has confirmed the       
                          report yet              

  `REVIEW_REQUIRED`       A previous confirmation Suspected / unconfirmed
                          was invalidated, for    
                          example because the     
                          post images changed     

  `CONFIRMED`             An active               Consultant-confirmed
                          verified-consultant     
                          confirmation exists     
  -----------------------------------------------------------------------

**Important:** `REVIEW_REQUIRED` is not a third map category. Both
`SUSPECTED` and `REVIEW_REQUIRED` are included in the unconfirmed
category.

Map statistics should:

1.  Exclude soft-deleted posts.
2.  Count each post once in the total report count.
3.  Count a post in exactly one current status category.
4.  Group by crop, disease (where confirmed/known), district, upazila,
    and requested time period as appropriate.
5.  Keep suspected/unconfirmed and consultant-confirmed counts separate.
6.  Avoid counting a post twice when its status changes from suspected
    to confirmed.
7.  Use the current valid confirmation for confirmed-disease grouping;
    do not use invalidated historical confirmations as current map data.

Prefer database views or carefully written aggregate queries for map
statistics. Do not store redundant counters unless the team has a clear
consistency strategy.

## 6. Important constraints and indexes

The database developer should consider at least these constraints and
indexes:

-   Unique index on normalized user email.
-   Foreign keys for every relationship described above.
-   Indexes on `posts(author_id)`, `posts(crop_id)`,
    `posts(district_id, upazila_id)`, and `posts(status, created_at)`.
-   Indexes on `post_images(post_id)`, `comments(post_id, created_at)`,
    and `consultant_confirmations(post_id)`.
-   Indexes supporting regional and time-filtered map aggregation.
-   Check constraints for valid latitude/longitude ranges and positive
    image file size.
-   A constraint or controlled write path ensuring the upazila belongs
    to the selected district.
-   A constraint or controlled write path enforcing one to three active
    images per post.
-   A constraint ensuring only one current confirmation per post, if the
    final workflow uses a current flag.
-   Appropriate `ON DELETE` behavior. Prefer soft deletion for user
    posts and avoid cascading away confirmation history or audit
    history.

Do not add every possible index automatically. Confirm query patterns
and inspect query plans as the implementation develops.

## 7. Transaction-sensitive operations

The following operations should be atomic. The backend and database
developer should decide whether to implement them using Prisma
transactions, PostgreSQL functions/triggers, or a combination.

### Create a post

1.  Validate author role, crop, district, and upazila.
2.  Insert the post with `SUSPECTED` status.
3.  Insert one to three image rows.
4.  Insert the initial status-history row.
5.  Commit all changes together.

If any step fails, roll back the complete operation.

### Confirm a post

1.  Verify that the actor is a currently verified consultant.
2.  Verify that the post is active and eligible for review.
3.  Insert the consultant confirmation.
4.  Set the post status to `CONFIRMED`.
5.  Insert a status-history row.
6.  Commit together.

### Change images on a confirmed post

1.  Lock or otherwise safely coordinate the post update.
2.  Replace/add/remove image rows while preserving the one-to-three
    rule.
3.  Mark the previous active confirmation as no longer current/valid.
4.  Change status to `REVIEW_REQUIRED`.
5.  Insert a status-history row.
6.  Commit together.

### Soft-delete a post

1.  Set `deleted_at`.
2.  Exclude the post from normal feed and map queries.
3.  Preserve consultant confirmation history, status history, and
    relevant audit records.
4.  Ensure comments and images are no longer exposed through normal
    application endpoints.

## 8. Image storage and privacy

-   Store image binary data in `post_images.image_data` (`BYTEA`), not
    directly in the `posts` table.
-   Never select image bytes in ordinary feed queries.
-   Enforce the agreed maximum image size and maximum of three images
    per post.
-   Validate the actual file signature and allowed format.
-   Require authentication for image upload and retrieval according to
    the API contract.
-   GPS is optional. District and upazila are required.
-   Do not expose exact GPS coordinates in public feed/map responses
    unless the product team explicitly approves that behavior. Regional
    aggregation should normally use district/upazila.
-   Do not store unnecessary personal information or secrets.

## 9. Ownership and implementation workflow

-   **Database developer:** owns the final ERD, Prisma schema,
    migrations, constraints, indexes, seed data, and database-level
    routines.
-   **Backend developer:** owns API implementation, authorization,
    validation, transaction boundaries, and response shape. Coordinates
    schema needs with the database developer.
-   **Frontend developer:** consumes the API contract and reports any
    missing fields or workflow needs. Does not depend on direct database
    access.

Recommended sequence:

1.  Review this document and `docs/API_CONTRACT.md` together.
2.  Finalize the ERD and table/field names.
3.  Confirm constraints and transaction-sensitive operations.
4.  Implement the Prisma schema and initial migration on a feature
    branch.
5.  Review the migration and test it against a clean PostgreSQL
    database.
6.  Merge the approved database work into `develop`.
7.  Backend developer implements APIs against the agreed schema.

Do not run `prisma db pull` to invent the schema from an empty or
manually modified database. Do not create production tables before the
ERD and schema are reviewed by the team.

## 10. Open decisions for the team

Resolve these before the database schema is considered final:

1.  **Crop scope:** which crop catalogue entries are included in the
    first release?
2.  **Disease catalogue:** are diseases strictly crop-specific, or can
    one disease be linked to multiple crops?
3.  **Consultant verification:** can a consultant submit a new request
    after rejection, and can an approved consultant later be
    suspended/revoked?
4.  **Confirmation replacement:** can a consultant revise their own
    confirmation, or must a new confirmation event be created?
5.  **Image changes:** does changing any image always invalidate
    confirmation? The current product rule says yes.
6.  **Comment deletion:** should deleted comments be soft-deleted to
    preserve discussion context, or hard-deleted with only audit
    metadata retained?
7.  **Post/report retention:** how long should user-deleted or
    admin-removed content remain recoverable?
8.  **GPS visibility:** should exact coordinates ever be visible to
    other users, or remain private and be used only for internal
    analysis?
9.  **Moderation target design:** should post and comment moderation use
    separate tables or one action table with explicit integrity
    constraints?
10. **Authentication logout:** does the initial release use short-lived
    JWTs only, or a refresh-token/session table to support revocation
    and logout?

These decisions should be recorded in the team discussion and reflected
in the final ERD/API contract before implementation.

------------------------------------------------------------------------

**Reminder:** This is a proposed design, not a finalized schema. The
database developer should validate it against the complete API contract
and the team's PostgreSQL/DBMS course requirements before writing
migrations.
