# LeafLens PostgreSQL Database (`database` branch)

Implements the relational database design from [DATABASE_DESIGN.md](../../docs/DATABASE_DESIGN.md) and [API_CONTRACT.md](../../docs/API_CONTRACT.md).

## Schema Files

- `backend/prisma/schema.prisma` — Prisma 7 schema matching all tables, relations, enums, and standard indexes.
- `backend/prisma/migrations/20261205000000_init_leaflens/migration.sql` — Full PostgreSQL DDL:
  - 6 enums (`user_role`, `verification_status`, `post_status`, `post_report_status`, `moderation_target_type`, `moderation_action_type`)
  - 14 tables (`users`, `consultant_verification_requests`, `divisions`, `districts`, `upazilas`, `crops`, `diseases`, `posts`, `post_images`, `comments`, `consultant_confirmations`, `post_status_history`, `post_reports`, `moderation_actions`, `audit_logs` — 15 tables total including `divisions`)
  - Composite foreign key on `posts(district_id, upazila_id) -> upazilas(district_id, id)`
  - Partial unique indexes:
    - One `PENDING` verification request per consultant
    - One `is_current = TRUE` confirmation per post
    - Case-insensitive unique normalized email (`LOWER(email)`)
  - Triggers:
    - Email normalization (`LOWER(TRIM(email))`)
    - Automatic `updated_at` timestamps
    - Role checks (`CONSULTANT` / `ADMIN` / `FARMER`) on posts, verification requests, confirmations, and moderation
    - Deferred constraint trigger enforcing `1..3` images on every active post at transaction `COMMIT`
    - Automatic confirmation invalidation + `REVIEW_REQUIRED` status transition when images on a `CONFIRMED` post change
  - Helper routine: `fn_confirm_post_disease(post_id, consultant_id, disease_id, remarks)`
  - Map aggregation views: `v_active_posts`, `v_map_statistics_by_district`, `v_map_statistics_by_upazila`
- `backend/db/setup_database.sql` — Creates `leaflens_user` and `leaflens` database (run as PostgreSQL superuser).
- `backend/db/seed.sql` — Idempotent seed data for Bangladesh's 8 divisions, 64 districts, representative upazilas, 10 crops, and 16 diseases.

## Running with `psql`

```powershell
# 1. Create role and database (as postgres superuser)
psql -h localhost -p 5432 -U postgres -f backend/db/setup_database.sql

# 2. Apply schema migration to leaflens
psql -h localhost -p 5432 -U leaflens_user -d leaflens -f backend/prisma/migrations/20261205000000_init_leaflens/migration.sql

# 3. Seed reference data
psql -h localhost -p 5432 -U leaflens_user -d leaflens -f backend/db/seed.sql
```
