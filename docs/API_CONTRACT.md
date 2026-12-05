LeafLens API Contract
Version: 0.2
Status: Draft for team agreement
Base URL: /api
Backend: Node.js, Express, TypeScript
Database: PostgreSQL

This document defines the initial API agreement between the frontend and
backend developers. The database developer owns the Prisma schema and
migrations. The backend implements these endpoints against the agreed
schema, and the frontend consumes this contract.
1. General conventions
   1.1 Authentication
   Protected endpoints require:
   Authorization: Bearer <access_token>
   The API uses JWT authentication. Passwords must be hashed with bcrypt;
   plaintext passwords must never be stored or returned.
   1.2 Response format
   Successful responses return JSON. Errors use a consistent structure:
   {
   "error": {
   "code": "VALIDATION_ERROR",
   "message": "The request contains invalid data.",
   "details": []
   }
   }
   Use appropriate HTTP status codes: 200 for successful reads/updates,
   201 for creation, 204 for successful deletion with no response body,
   400 for malformed requests, 401 for unauthenticated requests, 403
   for insufficient permissions, 404 for missing resources, 409 for
   conflicts, and 422 for semantic validation errors.

All timestamps are ISO 8601 UTC strings. IDs are opaque strings to the
client. The API must not expose password hashes, private verification
documents, internal storage paths, or stack traces.
1.3 Roles
- FARMER: ordinary farmer account.
- CONSULTANT: agricultural consultant account. This role does not
  automatically mean the consultant is verified.
- ADMIN: administrative account.
  Consultant verification is a separate property/status. Only an
  approved/verified consultant receives verified-consultant privileges.
  1.4 Image and post rules
- A post must contain at least one image and may contain at most
  three.
- Description is optional.
- Only FARMER and CONSULTANT accounts can create posts. ADMIN
  accounts cannot create image posts through the normal post endpoint.
- Accepted image formats: JPEG, PNG, and WebP.
- Maximum image size: 3 MB per image.
- The backend must validate file type using file content/signature,
  not only the supplied filename or MIME type.
- Image bytes are stored separately from post metadata. Feed responses
  must not include image binary data; use image URLs/IDs instead.
- Every post must have a district and upazila. Exact GPS coordinates
  are optional.
- The backend must verify that the selected upazila belongs to the
  selected district.
  1.5 Report status and map aggregation
  A post/report has one of these review statuses:
  Status                  Meaning                 Map category
  SUSPECTED             No verified consultant  Suspected / unconfirmed
  has confirmed the
  report.

  REVIEW_REQUIRED       A previous consultant   Suspected / unconfirmed
  confirmation was
  invalidated because the
  post's image set
  changed; a new review
  is needed.              
  CONFIRMED             A verified consultant   Consultant-confirmed
  has actively confirmed
  the disease assessment.
  Important: REVIEW_REQUIRED is not a third map category. It is a
  subtype of unconfirmed/suspected. Both SUSPECTED and REVIEW_REQUIRED
  must be included in the map's suspected/unconfirmed totals. Only an
  active CONFIRMED assessment belongs in confirmed totals.

A post must contribute only once to aggregate report counts. If a
suspected report becomes confirmed, it moves from the suspected count to
the confirmed count; it must not be counted as two separate reports.

The initial release is community-first. It does not perform AI/ML
disease prediction. Posts are published for community discussion and
consultant review.
2. Authentication
   POST /auth/register
   Create a farmer or consultant account.

Request:
{
"name": "Example User",
"email": "user@example.com",
"password": "strong-password",
"role": "FARMER"
}
role may be FARMER or CONSULTANT; clients cannot register
themselves as ADMIN or mark themselves verified.

Response 201:
{
"user": {
"id": "user_id",
"name": "Example User",
"email": "user@example.com",
"role": "FARMER",
"consultantVerificationStatus": null
},
"accessToken": "jwt"
}
POST /auth/login
Request:
{
"email": "user@example.com",
"password": "strong-password"
}
Response 200: user summary and access token.
GET /auth/me
Return the authenticated user's profile and role.
POST /auth/logout
Client invalidates its local token/session. If server-side token
revocation is implemented, revoke the active token as well. Response
204.
3. Profiles and consultant verification
   GET /users/:userId
   Return public profile information, including name, role, profile image
   if available, and verified-consultant badge status. Never expose private
   verification documents.
   PATCH /users/me
   Allow the authenticated user to update permitted profile fields such as
   name, profile image, and public contact details. Users cannot change
   their role or verification status through this endpoint.
   POST /consultant-verification-requests
   Submit consultant verification information/documents. Only CONSULTANT
   accounts may submit a request.
   GET /admin/consultant-verification-requests
   Admin-only list of pending verification requests.
   PATCH /admin/consultant-verification-requests/:requestId
   Admin approves or rejects a request. The decision must be recorded with
   the reviewing admin and timestamp. Only approved consultants receive
   verified privileges.

Suggested verification statuses: NOT_SUBMITTED, PENDING, APPROVED,
REJECTED.
4. Posts and images
   POST /posts
   Create a post with one to three images. Authenticated FARMER and
   CONSULTANT roles only.

Use multipart/form-data.

Fields: - description (optional string) - cropId (required) -
districtId (required) - upazilaId (required) - latitude (optional
number) - longitude (optional number) - images (1--3 image files)

The backend validates the location hierarchy, image count, image format,
image size, and author role.

Response 201: created post metadata, image references, author summary,
location summary, and initial status SUSPECTED.
GET /posts
Return a paginated feed of non-deleted posts. Support pagination and
optional filters such as crop, district, upazila, and status. Do not
return image binary data. Return image URLs or image identifiers.
GET /posts/:postId
Return one post with metadata, images, author, location, current review
status, and active consultant confirmation if present.
GET /posts/:postId/images/:imageId
Return an authorized image response. Apply the project's image-access
policy consistently; do not expose raw storage paths.
PATCH /posts/:postId
Only the post author may edit their post. Admins may moderate/remove
posts but should not impersonate authors.

Authors may update description and location, and add/remove images,
subject to the rule that at least one image remains and no more than
three images are attached.

If the image set changes on a CONFIRMED post: 1. Invalidate the active
confirmation. 2. Change the post status to REVIEW_REQUIRED. 3.
Preserve the previous confirmation in review history. 4. Require a new
confirmation from a verified consultant before the post returns to
CONFIRMED.

Changing only the description or location does not automatically
invalidate confirmation unless the team later adopts a stricter policy.
DELETE /posts/:postId
The author may delete their own post. Admins may remove inappropriate
posts through moderation. Use soft deletion so the post is excluded from
normal feeds and map statistics while appropriate audit and
consultant-confirmation history is retained. Associated images and
comments must no longer be available through normal user access.
5. Comments
   GET /posts/:postId/comments
   Return paginated comments for a post. Include author identity and
   whether the author currently has a verified-consultant badge.
   POST /posts/:postId/comments
   Authenticated users may comment.

Request:
{
"body": "This may be a fungal infection. Please share a closer photo."
}
Response 201: created comment with author summary and timestamps.
PATCH /comments/:commentId
Only the comment author may edit their own comment. Preserve the
original author and createdAt; update updatedAt.
DELETE /comments/:commentId
The comment author may delete their own comment. Admins may remove
inappropriate comments through moderation. Keep suitable audit history.

Verified consultant comments must display a verified badge. A badge must
only be shown when the account's verification status is approved.
6. Consultant disease confirmation
   POST /posts/:postId/confirmations
   Verified consultants only. A verified consultant reviews the post
   evidence and confirms the disease assessment.

Request:
{
"diseaseId": "disease_id",
"remarks": "The visible symptoms are consistent with this disease."
}
Rules: - One verified consultant confirmation is sufficient for the
initial release. - Store the consultant ID, confirmation timestamp,
disease ID, and remarks. - A consultant may provide advice without
confirming a disease. - Other consultants may comment; there is no
multi-consultant voting system in the initial release. - A post may have
only one active confirmation at a time. Historical confirmations must be
retained. - Confirming a post changes its status to CONFIRMED. - If
the image set later changes, the active confirmation is invalidated and
the post becomes REVIEW_REQUIRED.

Response 201: confirmation details and updated post status.
GET /posts/:postId/confirmations
Return confirmation history where the requesting user is permitted to
view it. Clearly distinguish the active confirmation from invalidated
historical confirmations.
7. Geographic and map data
   GET /locations/divisions
   Return the available divisions.
   GET /locations/districts?divisionId=:divisionId
   Return districts, optionally filtered by division.
   GET /locations/upazilas?districtId=:districtId
   Return upazilas belonging to the specified district.
   GET /map/statistics
   Return aggregated report statistics for the requested geographic level.
   Supported filters: - cropId - diseaseId - status (SUSPECTED,
   REVIEW_REQUIRED, or CONFIRMED) - from - to - geographic
   identifiers such as division, district, or upazila

The response should distinguish: - suspected/unconfirmed report count
(SUSPECTED plus REVIEW_REQUIRED) - consultant-confirmed report count
(CONFIRMED) - total unique non-deleted reports - optional time-series
counts/trends

Do not count a report twice when its status changes from suspected to
confirmed.
GET /map/statistics/regions
Return statistics grouped by the requested administrative level so the
frontend can render national, district, and upazila views. Each region
should include its identifier, name, report totals, suspected count, and
confirmed count.

The map must support crop, disease, status, and time-period filters.
Suspected and consultant-confirmed reports must use distinct visual
indicators.
8. Administration and moderation
   GET /admin/reports
   Admin-only list of posts reported by users or flagged for moderation.
   PATCH /admin/posts/:postId/moderation
   Admin-only moderation action, such as hiding or restoring a post. Record
   the admin, action, reason, and timestamp.
   PATCH /admin/comments/:commentId/moderation
   Admin-only moderation action for comments. Record the admin, action,
   reason, and timestamp.

Admins manage consultant verification and moderation. Admins do not
create ordinary farmer/consultant image posts through POST /posts.
9. Authorization summary
   Action                 Public       Farmer     Consultant   Consultant        Admin
   (unverified)   (verified)
   Register as               Yes          ---            ---          ---           No
   account

View public               Yes          Yes            Yes          Yes          Yes
profiles

Create image               No          Yes            Yes          Yes           No
posts

View feed and             Yes          Yes            Yes          Yes          Yes
public posts

Edit own post              No          Yes            Yes          Yes           No

Delete own post            No          Yes            Yes          Yes           No

Comment                    No          Yes            Yes          Yes           No

Edit/delete own            No          Yes            Yes          Yes           No
comment

Submit                     No           No            Yes          Yes           No
consultant
verification

Confirm disease            No           No             No          Yes           No
assessment

Moderate                   No           No             No           No          Yes
posts/comments

Approve/reject             No           No             No           No          Yes
consultant
verification                                                           
View map                  Yes          Yes            Yes          Yes          Yes
statistics
The Admin column refers to normal product actions. Admin moderation is
handled by the dedicated admin endpoints.
10. Data and implementation responsibilities
- Database developer: owns the Prisma schema, PostgreSQL
  constraints, indexes, migrations, and seed/reference data. The
  schema must represent users/roles, consultant verification, posts,
  post images, comments, crops, administrative locations, diseases,
  consultant confirmations/history, moderation, and audit records.
- Backend developer: implements authentication, authorization,
  validation, business rules, image handling, API endpoints, and
  consistent error responses against the agreed schema.
- Frontend developer: implements the user interface and calls the
  endpoints defined here. The frontend must not assume that a
  consultant is verified merely because their role is CONSULTANT.
  The database schema is the source of truth for persisted fields and
  relationships. If an endpoint requires a schema change, the backend and
  database developers must agree on it before implementation.
11. Decisions intentionally deferred
    The following are outside the initial implementation unless the team
    explicitly adds them: - AI/ML disease prediction. - Multi-consultant
    voting or consensus confirmation. - Real-time notifications and chat. -
    Advanced analytics beyond the agreed map counts and trends. - Complex
    recommendation ranking. - Public access to private consultant
    verification documents.

Any change to endpoint paths, request fields, response fields,
authorization, or status semantics must be reflected in this document
and communicated to all three developers before implementation.