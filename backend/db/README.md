# LeafLens PostgreSQL Database (`database` branch)

Fresh PostgreSQL schema implemented for `psql`, covering:

- **Roles:** `FARMER`, `CONSULTANT`, `ADMIN` (role-locked 1:1 profile tables)
- **Unified Login:** Email **or** Phone Number + Password (**no OTP required**)
- **Registration:** Account Type (`FARMER` / `CONSULTANT`), Full Name, optional Email, required Phone Number, Password (*Confirm Password* validated in UI/API only), required `Division → District → Upazila` (with type-ahead prefix indexes), and optional multi-select `Main Crops` (**no OTP required**)
- **Forgot Password Recovery:** Single-use OTP (`PHONE` or `EMAIL`) → short-lived single-use Reset Token → atomic password reset + session revocation (**OTP is required only here**)
- **Posts & Comments:** `FARMER`/`CONSULTANT` posts with **non-binary image metadata** (`1..3` images per active post), `comments`, and indexed filtering by **location**, **crop**, and **verified consultant comment**

## Files

| File | Purpose |
| --- | --- |
| `backend/db/setup_database.sql` | Creates `leaflens_user` and `leaflens` database (run as PostgreSQL superuser). |
| `backend/db/reset_database.sql` | Drops all existing tables, views, triggers, functions, and enums in `public`. |
| `backend/db/schema.sql` | Fresh PostgreSQL DDL: 4 enums, 15 tables, composite FKs, partial unique indexes, 13 functions, 13 triggers. |
| `backend/db/seed.sql` | Idempotent seed data for Bangladesh administrative hierarchy and supported crops. |
| `backend/db/verify.sql` | Rolled-back end-to-end smoke test verifying roles, constraints, login lookup, OTP reset, and type-ahead search. |
| `backend/prisma/schema.prisma` | Prisma 7 mirror matching `backend/db/schema.sql`. |

## Running with `psql`

> **Port note:** Docker Compose (`docker-compose.yml`) maps host port **`5433`** → container `5432`. A local Windows PostgreSQL 18 service typically listens on port **`5432`**. Use whichever port your server uses.

```powershell
# 1. Create role and database (as postgres superuser)
psql -h localhost -p 5433 -U postgres -v ON_ERROR_STOP=1 -f backend/db/setup_database.sql

# 2. Clear any old tables, views, triggers, functions, and enum types
psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/reset_database.sql

# 3. Create fresh schema (tables, indexes, functions, triggers)
psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/schema.sql

# 4. Seed reference data (divisions, districts, upazilas, crops)
psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/seed.sql

# 5. Run verification smoke test (rolled back cleanly)
psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/verify.sql
```
