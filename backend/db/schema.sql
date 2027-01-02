-- LeafLens PostgreSQL Schema (database branch)
-- Fresh schema focused on:
--   1. Roles: FARMER, CONSULTANT, ADMIN
--   2. Unified Login (Email OR Phone Number + Password; NO OTP)
--   3. Registration (NO OTP; Location hierarchy + optional Email & Main Crops)
--   4. Forgot Password / Recovery (OTP required via PHONE or EMAIL + single-use reset token)
--
-- Target: PostgreSQL 16+ (compatible with PostgreSQL 18 / psql)
-- Run reset_database.sql first if rebuilding an existing database.
--
-- Usage:
--   psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/schema.sql

BEGIN;

-- Required for gen_random_uuid() on older PostgreSQL builds (built-in on PG 13+)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. ENUM TYPES
-- ============================================================================

CREATE TYPE "user_role" AS ENUM (
    'FARMER',
    'CONSULTANT',
    'ADMIN'
);

CREATE TYPE "consultant_verification_status" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);

CREATE TYPE "otp_channel" AS ENUM (
    'PHONE',
    'EMAIL'
);

CREATE TYPE "post_deletion_source" AS ENUM (
    'AUTHOR',
    'MODERATION'
);

CREATE TYPE "report_status" AS ENUM (
    'PENDING',
    'REVIEWED',
    'DISMISSED',
    'ACTION_TAKEN'
);

CREATE TYPE "moderation_target_type" AS ENUM (
    'POST',
    'USER'
);

CREATE TYPE "moderation_action_type" AS ENUM (
    'REMOVE_POST',
    'RESTORE_POST',
    'BAN_USER',
    'UNBAN_USER'
);

CREATE TYPE "verification_document_type" AS ENUM (
    'DEGREE_CERTIFICATE',
    'PROFESSIONAL_ID',
    'NATIONAL_ID',
    'LICENSE',
    'EXPERIENCE_LETTER',
    'OTHER'
);

-- ============================================================================
-- 2. LOCATION REFERENCE TABLES (Registration Dropdowns + Type-Ahead Search)
-- ============================================================================

CREATE TABLE "divisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "name_bn" VARCHAR(100),

    CONSTRAINT "divisions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "divisions_code_key" UNIQUE ("code"),
    CONSTRAINT "divisions_name_key" UNIQUE ("name"),
    CONSTRAINT "chk_divisions_code_nonempty" CHECK (LENGTH(TRIM("code")) > 0),
    CONSTRAINT "chk_divisions_name_nonempty" CHECK (LENGTH(TRIM("name")) > 0)
);

CREATE INDEX "idx_divisions_name_lower"
    ON "divisions" (LOWER("name") text_pattern_ops);

CREATE TABLE "districts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "division_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "name_bn" VARCHAR(100),

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "districts_code_key" UNIQUE ("code"),
    CONSTRAINT "uq_districts_division_name" UNIQUE ("division_id", "name"),
    CONSTRAINT "uq_districts_division_id_id" UNIQUE ("division_id", "id"),
    CONSTRAINT "fk_districts_division"
        FOREIGN KEY ("division_id") REFERENCES "divisions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_districts_code_nonempty" CHECK (LENGTH(TRIM("code")) > 0),
    CONSTRAINT "chk_districts_name_nonempty" CHECK (LENGTH(TRIM("name")) > 0)
);

CREATE INDEX "idx_districts_division_id"
    ON "districts" ("division_id");
CREATE INDEX "idx_districts_name_lower"
    ON "districts" (LOWER("name") text_pattern_ops);

CREATE TABLE "upazilas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "district_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "name_bn" VARCHAR(120),

    CONSTRAINT "upazilas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "upazilas_code_key" UNIQUE ("code"),
    CONSTRAINT "uq_upazilas_district_name" UNIQUE ("district_id", "name"),
    CONSTRAINT "uq_upazilas_district_id_id" UNIQUE ("district_id", "id"),
    CONSTRAINT "fk_upazilas_district"
        FOREIGN KEY ("district_id") REFERENCES "districts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_upazilas_code_nonempty" CHECK (LENGTH(TRIM("code")) > 0),
    CONSTRAINT "chk_upazilas_name_nonempty" CHECK (LENGTH(TRIM("name")) > 0)
);

CREATE INDEX "idx_upazilas_district_id"
    ON "upazilas" ("district_id");
CREATE INDEX "idx_upazilas_name_lower"
    ON "upazilas" (LOWER("name") text_pattern_ops);

-- ============================================================================
-- 3. CROP CATALOGUE (Optional Main Crops Dropdown on Registration)
-- ============================================================================

CREATE TABLE "crops" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "scientific_name" VARCHAR(180),
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "crops_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crops_name_key" UNIQUE ("name"),
    CONSTRAINT "chk_crops_name_nonempty" CHECK (LENGTH(TRIM("name")) > 0)
);

-- ============================================================================
-- 4. CORE USERS TABLE (Unified Login & Registration Identity)
-- ============================================================================
-- Registration fields mapped here:
--   Account Type (FARMER/CONSULTANT) -> role (ADMIN is internal only)
--   Full Name (required)             -> full_name
--   Email (optional)                 -> email (nullable, unique lowercase)
--   Phone Number (required)          -> phone_number (normalized +8801XXXXXXXXX)
--   Password (required)              -> password_hash (Confirm Password is form-only)
--   Division/District/Upazila        -> division_id, district_id, upazila_id
--                                       (required for FARMER & CONSULTANT; nullable for ADMIN)
--
-- Login fields mapped here:
--   Email or Phone Number (required) -> email OR phone_number
--   Password (required)              -> password_hash
--   No OTP required for registration or login.

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role" "user_role" NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255),
    "phone_number" VARCHAR(20) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "division_id" UUID,
    "district_id" UUID,
    "upazila_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "is_banned" BOOLEAN NOT NULL DEFAULT FALSE,
    "banned_at" TIMESTAMPTZ(6),
    "banned_by_admin_id" UUID,
    "ban_reason" TEXT,
    "report_count" INTEGER NOT NULL DEFAULT 0,
    "session_version" INTEGER NOT NULL DEFAULT 1,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_users_id_role" UNIQUE ("id", "role"),
    CONSTRAINT "users_phone_number_key" UNIQUE ("phone_number"),
    CONSTRAINT "chk_users_full_name_nonempty" CHECK (LENGTH(TRIM("full_name")) > 0),
    CONSTRAINT "chk_users_email_nonempty" CHECK ("email" IS NULL OR LENGTH(TRIM("email")) > 0),
    CONSTRAINT "chk_users_email_format" CHECK (
        "email" IS NULL OR "email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    ),
    CONSTRAINT "chk_users_bd_phone_format" CHECK ("phone_number" ~ '^\+8801[3-9][0-9]{8}$'),
    CONSTRAINT "chk_users_password_hash_nonempty" CHECK (LENGTH(TRIM("password_hash")) > 0),
    CONSTRAINT "chk_users_session_version_positive" CHECK ("session_version" >= 1),
    CONSTRAINT "chk_users_report_count_nonnegative" CHECK ("report_count" >= 0),
    CONSTRAINT "chk_users_ban_state" CHECK (
        ("is_banned" = FALSE AND "banned_at" IS NULL AND "banned_by_admin_id" IS NULL AND "ban_reason" IS NULL)
        OR ("is_banned" = TRUE AND "banned_at" IS NOT NULL AND "banned_by_admin_id" IS NOT NULL)
    ),
    CONSTRAINT "fk_users_banned_by_admin"
        FOREIGN KEY ("banned_by_admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_users_location_tuple" CHECK (
        ("division_id" IS NULL AND "district_id" IS NULL AND "upazila_id" IS NULL)
        OR ("division_id" IS NOT NULL AND "district_id" IS NOT NULL AND "upazila_id" IS NOT NULL)
    ),
    CONSTRAINT "chk_users_location_required_for_public_roles" CHECK (
        "role" = 'ADMIN'
        OR ("division_id" IS NOT NULL AND "district_id" IS NOT NULL AND "upazila_id" IS NOT NULL)
    ),
    CONSTRAINT "fk_users_division"
        FOREIGN KEY ("division_id") REFERENCES "divisions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_users_division_district"
        FOREIGN KEY ("division_id", "district_id") REFERENCES "districts"("division_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_users_district_upazila"
        FOREIGN KEY ("district_id", "upazila_id") REFERENCES "upazilas"("district_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Optional email must be unique (case-insensitive) whenever provided
CREATE UNIQUE INDEX "uq_users_email_lower"
    ON "users" (LOWER("email"))
    WHERE "email" IS NOT NULL;

CREATE INDEX "idx_users_role" ON "users" ("role");
CREATE INDEX "idx_users_location" ON "users" ("division_id", "district_id", "upazila_id");

-- ============================================================================
-- 5. ROLE-SPECIFIC TABLES (1:1 with users, strictly role-locked)
-- ============================================================================

CREATE TABLE "farmer_profiles" (
    "user_id" UUID NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'FARMER',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "farmer_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "chk_farmer_profiles_role" CHECK ("role" = 'FARMER'),
    CONSTRAINT "fk_farmer_profiles_user_role"
        FOREIGN KEY ("user_id", "role") REFERENCES "users"("id", "role")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "consultant_profiles" (
    "user_id" UUID NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'CONSULTANT',
    "verification_status" "consultant_verification_status" NOT NULL DEFAULT 'PENDING',
    "designation" VARCHAR(150),
    "organization" VARCHAR(200),
    "specialization" VARCHAR(200),
    "years_experience" SMALLINT,
    "credentials_summary" TEXT,
    "document_reference" TEXT,
    "verified_at" TIMESTAMPTZ(6),
    "verified_by_admin_id" UUID,
    "review_remarks" TEXT,
    "total_stars" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "consultant_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "chk_consultant_profiles_role" CHECK ("role" = 'CONSULTANT'),
    CONSTRAINT "chk_consultant_total_stars_nonnegative" CHECK ("total_stars" >= 0),
    CONSTRAINT "chk_consultant_years_experience" CHECK (
        "years_experience" IS NULL OR "years_experience" >= 0
    ),
    CONSTRAINT "chk_consultant_verification_state" CHECK (
        ("verification_status" = 'PENDING' AND "verified_at" IS NULL AND "verified_by_admin_id" IS NULL)
        OR ("verification_status" IN ('APPROVED', 'REJECTED') AND "verified_at" IS NOT NULL AND "verified_by_admin_id" IS NOT NULL)
    ),
    CONSTRAINT "fk_consultant_profiles_user_role"
        FOREIGN KEY ("user_id", "role") REFERENCES "users"("id", "role")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_consultant_profiles_verified_by_admin"
        FOREIGN KEY ("verified_by_admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_consultant_profiles_verification_status"
    ON "consultant_profiles" ("verification_status", "created_at");

CREATE TABLE "admin_profiles" (
    "user_id" UUID NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'ADMIN',
    "is_super_admin" BOOLEAN NOT NULL DEFAULT FALSE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "admin_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "chk_admin_profiles_role" CHECK ("role" = 'ADMIN'),
    CONSTRAINT "fk_admin_profiles_user_role"
        FOREIGN KEY ("user_id", "role") REFERENCES "users"("id", "role")
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- ============================================================================
-- 6. USER MAIN CROPS (Optional Multi-Select on Registration Page)
-- ============================================================================

CREATE TABLE "user_main_crops" (
    "user_id" UUID NOT NULL,
    "crop_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "user_main_crops_pkey" PRIMARY KEY ("user_id", "crop_id"),
    CONSTRAINT "fk_user_main_crops_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_user_main_crops_crop"
        FOREIGN KEY ("crop_id") REFERENCES "crops"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_user_main_crops_crop_id"
    ON "user_main_crops" ("crop_id");

-- ============================================================================
-- 7. LOGIN SESSIONS (Refresh-Token Tracking & Revocation)
-- ============================================================================

CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "session_version" INTEGER NOT NULL,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_reason" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_sessions_refresh_token_hash_key" UNIQUE ("refresh_token_hash"),
    CONSTRAINT "chk_user_sessions_token_nonempty" CHECK (LENGTH(TRIM("refresh_token_hash")) > 0),
    CONSTRAINT "chk_user_sessions_version_positive" CHECK ("session_version" >= 1),
    CONSTRAINT "chk_user_sessions_expiry" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "fk_user_sessions_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_user_sessions_user_active"
    ON "user_sessions" ("user_id", "expires_at")
    WHERE "revoked_at" IS NULL;

-- ============================================================================
-- 8. FORGOT PASSWORD RECOVERY (OTP Required ONLY for Password Reset)
-- ============================================================================

CREATE TABLE "password_reset_otps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "channel" "otp_channel" NOT NULL,
    "destination" VARCHAR(255) NOT NULL,
    "otp_hash" TEXT NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "max_attempts" SMALLINT NOT NULL DEFAULT 5,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "resend_available_at" TIMESTAMPTZ(6) NOT NULL,
    "verified_at" TIMESTAMPTZ(6),
    "consumed_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "password_reset_otps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_reset_otps_destination_nonempty" CHECK (LENGTH(TRIM("destination")) > 0),
    CONSTRAINT "chk_reset_otps_hash_nonempty" CHECK (LENGTH(TRIM("otp_hash")) > 0),
    CONSTRAINT "chk_reset_otps_attempts" CHECK (
        "max_attempts" >= 1 AND "attempts" >= 0 AND "attempts" <= "max_attempts"
    ),
    CONSTRAINT "chk_reset_otps_expiry" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "chk_reset_otps_resend" CHECK ("resend_available_at" >= "created_at"),
    CONSTRAINT "fk_reset_otps_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- At most one active unconsumed/uninvalidated password-reset OTP per user
CREATE UNIQUE INDEX "uq_password_reset_otps_active_user"
    ON "password_reset_otps" ("user_id")
    WHERE "consumed_at" IS NULL AND "invalidated_at" IS NULL;

CREATE INDEX "idx_password_reset_otps_lookup"
    ON "password_reset_otps" ("user_id", "created_at" DESC);

CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "otp_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "password_reset_tokens_otp_id_key" UNIQUE ("otp_id"),
    CONSTRAINT "password_reset_tokens_token_hash_key" UNIQUE ("token_hash"),
    CONSTRAINT "chk_reset_tokens_hash_nonempty" CHECK (LENGTH(TRIM("token_hash")) > 0),
    CONSTRAINT "chk_reset_tokens_expiry" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "fk_reset_tokens_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_reset_tokens_otp"
        FOREIGN KEY ("otp_id") REFERENCES "password_reset_otps"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_password_reset_tokens_user_active"
    ON "password_reset_tokens" ("user_id", "expires_at")
    WHERE "consumed_at" IS NULL AND "invalidated_at" IS NULL;

-- ============================================================================
-- 9. POSTS, POST IMAGES (NON-BINARY), & COMMENTS
-- ============================================================================
-- Rules:
--   - Only FARMER and CONSULTANT roles can create posts (enforced by trigger).
--   - Images are NOT stored as binary (BYTEA); only storage key, URL, and metadata.
--   - Active posts (deleted_at IS NULL) must have 1 to 3 images at transaction COMMIT.
--   - Posts can be filtered by location (division/district/upazila), crop, and
--     whether the post has at least one comment from an APPROVED consultant.

CREATE TABLE "posts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "author_id" UUID NOT NULL,
    "crop_id" UUID NOT NULL,
    "division_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "upazila_id" UUID NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "description" TEXT,
    "has_verified_consultant_comment" BOOLEAN NOT NULL DEFAULT FALSE,
    "report_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" "post_deletion_source",

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_posts_report_count_nonnegative" CHECK ("report_count" >= 0),
    CONSTRAINT "chk_posts_deletion_state" CHECK (
        ("deleted_at" IS NULL AND "deleted_by" IS NULL)
        OR ("deleted_at" IS NOT NULL AND "deleted_by" IS NOT NULL)
    ),
    CONSTRAINT "chk_posts_latitude_range" CHECK (
        "latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90)
    ),
    CONSTRAINT "chk_posts_longitude_range" CHECK (
        "longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180)
    ),
    CONSTRAINT "chk_posts_coordinates_pair" CHECK (
        ("latitude" IS NULL) = ("longitude" IS NULL)
    ),
    CONSTRAINT "fk_posts_author"
        FOREIGN KEY ("author_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_posts_crop"
        FOREIGN KEY ("crop_id") REFERENCES "crops"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_posts_division"
        FOREIGN KEY ("division_id") REFERENCES "divisions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_posts_division_district"
        FOREIGN KEY ("division_id", "district_id") REFERENCES "districts"("division_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_posts_district_upazila"
        FOREIGN KEY ("district_id", "upazila_id") REFERENCES "upazilas"("district_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Feed & filter indexes (active posts only)
CREATE INDEX "idx_posts_active_created_at"
    ON "posts" ("created_at" DESC)
    WHERE "deleted_at" IS NULL;
CREATE INDEX "idx_posts_active_author"
    ON "posts" ("author_id", "created_at" DESC)
    WHERE "deleted_at" IS NULL;
CREATE INDEX "idx_posts_active_crop"
    ON "posts" ("crop_id", "created_at" DESC)
    WHERE "deleted_at" IS NULL;
CREATE INDEX "idx_posts_active_location"
    ON "posts" ("division_id", "district_id", "upazila_id", "created_at" DESC)
    WHERE "deleted_at" IS NULL;
CREATE INDEX "idx_posts_active_verified_comment"
    ON "posts" ("has_verified_consultant_comment", "created_at" DESC)
    WHERE "deleted_at" IS NULL;
CREATE INDEX "idx_posts_reported"
    ON "posts" ("report_count" DESC, "created_at" DESC)
    WHERE "report_count" > 0;

CREATE TABLE "post_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "original_filename" VARCHAR(255),
    "mime_type" VARCHAR(50) NOT NULL,
    "file_size" INTEGER NOT NULL,
    "display_order" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "post_images_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "post_images_storage_key_key" UNIQUE ("storage_key"),
    CONSTRAINT "uq_post_images_post_order" UNIQUE ("post_id", "display_order"),
    CONSTRAINT "chk_post_images_storage_key_nonempty" CHECK (LENGTH(TRIM("storage_key")) > 0),
    CONSTRAINT "chk_post_images_url_nonempty" CHECK (LENGTH(TRIM("image_url")) > 0),
    CONSTRAINT "chk_post_images_mime_type" CHECK (
        "mime_type" IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT "chk_post_images_file_size" CHECK (
        "file_size" > 0 AND "file_size" <= 3145728
    ),
    CONSTRAINT "chk_post_images_display_order" CHECK (
        "display_order" BETWEEN 1 AND 3
    ),
    CONSTRAINT "fk_post_images_post"
        FOREIGN KEY ("post_id") REFERENCES "posts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_post_images_post_id"
    ON "post_images" ("post_id");

CREATE TABLE "comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "parent_comment_id" UUID,
    "body" TEXT NOT NULL,
    "is_verified_consultant" BOOLEAN NOT NULL DEFAULT FALSE,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "star_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_comments_body_nonempty" CHECK (LENGTH(TRIM("body")) > 0),
    CONSTRAINT "chk_comments_not_self_parent" CHECK (
        "parent_comment_id" IS NULL OR "parent_comment_id" <> "id"
    ),
    CONSTRAINT "chk_comments_like_count_nonnegative" CHECK ("like_count" >= 0),
    CONSTRAINT "chk_comments_star_count_nonnegative" CHECK ("star_count" >= 0),
    CONSTRAINT "fk_comments_post"
        FOREIGN KEY ("post_id") REFERENCES "posts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_comments_author"
        FOREIGN KEY ("author_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_comments_parent"
        FOREIGN KEY ("parent_comment_id") REFERENCES "comments"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- Top-level comments sorted: verified consultant comments first, then by time
CREATE INDEX "idx_comments_top_level_sort"
    ON "comments" ("post_id", "is_verified_consultant" DESC, "created_at" ASC)
    WHERE "parent_comment_id" IS NULL AND "deleted_at" IS NULL;

-- Replies nested directly under a verified consultant comment
CREATE INDEX "idx_comments_replies_sort"
    ON "comments" ("parent_comment_id", "created_at" ASC)
    WHERE "parent_comment_id" IS NOT NULL AND "deleted_at" IS NULL;

CREATE INDEX "idx_comments_author_id"
    ON "comments" ("author_id");

CREATE TABLE "comment_likes" (
    "comment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "comment_likes_pkey" PRIMARY KEY ("comment_id", "user_id"),
    CONSTRAINT "fk_comment_likes_comment"
        FOREIGN KEY ("comment_id") REFERENCES "comments"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_comment_likes_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_comment_likes_user_id"
    ON "comment_likes" ("user_id");

CREATE TABLE "comment_stars" (
    "comment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "consultant_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "comment_stars_pkey" PRIMARY KEY ("comment_id", "user_id"),
    CONSTRAINT "chk_comment_stars_no_self_star" CHECK ("user_id" <> "consultant_id"),
    CONSTRAINT "fk_comment_stars_comment"
        FOREIGN KEY ("comment_id") REFERENCES "comments"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_comment_stars_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_comment_stars_consultant"
        FOREIGN KEY ("consultant_id") REFERENCES "consultant_profiles"("user_id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_comment_stars_consultant_id"
    ON "comment_stars" ("consultant_id");

-- ============================================================================
-- 9B. REPORTING (USERS & POSTS) & ADMIN MODERATION ACTIONS
-- ============================================================================

CREATE TABLE "user_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reported_user_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" VARCHAR(150) NOT NULL,
    "details" TEXT,
    "status" "report_status" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_admin_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "user_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_user_reports_pair" UNIQUE ("reported_user_id", "reporter_id"),
    CONSTRAINT "chk_user_reports_no_self_report" CHECK ("reported_user_id" <> "reporter_id"),
    CONSTRAINT "chk_user_reports_reason_nonempty" CHECK (LENGTH(TRIM("reason")) > 0),
    CONSTRAINT "chk_user_reports_review_state" CHECK (
        ("status" = 'PENDING' AND "reviewed_at" IS NULL AND "reviewed_by_admin_id" IS NULL)
        OR ("status" <> 'PENDING' AND "reviewed_at" IS NOT NULL AND "reviewed_by_admin_id" IS NOT NULL)
    ),
    CONSTRAINT "fk_user_reports_reported_user"
        FOREIGN KEY ("reported_user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_user_reports_reporter"
        FOREIGN KEY ("reporter_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_user_reports_reviewed_by_admin"
        FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_user_reports_status_created"
    ON "user_reports" ("status", "created_at" DESC);
CREATE INDEX "idx_user_reports_reported_user"
    ON "user_reports" ("reported_user_id", "created_at" DESC);

CREATE TABLE "post_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" VARCHAR(150) NOT NULL,
    "details" TEXT,
    "status" "report_status" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_admin_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "post_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_post_reports_pair" UNIQUE ("post_id", "reporter_id"),
    CONSTRAINT "chk_post_reports_reason_nonempty" CHECK (LENGTH(TRIM("reason")) > 0),
    CONSTRAINT "chk_post_reports_review_state" CHECK (
        ("status" = 'PENDING' AND "reviewed_at" IS NULL AND "reviewed_by_admin_id" IS NULL)
        OR ("status" <> 'PENDING' AND "reviewed_at" IS NOT NULL AND "reviewed_by_admin_id" IS NOT NULL)
    ),
    CONSTRAINT "fk_post_reports_post"
        FOREIGN KEY ("post_id") REFERENCES "posts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_post_reports_reporter"
        FOREIGN KEY ("reporter_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_post_reports_reviewed_by_admin"
        FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_post_reports_status_created"
    ON "post_reports" ("status", "created_at" DESC);
CREATE INDEX "idx_post_reports_post_id"
    ON "post_reports" ("post_id", "created_at" DESC);

CREATE TABLE "admin_moderation_actions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_id" UUID NOT NULL,
    "target_type" "moderation_target_type" NOT NULL,
    "action" "moderation_action_type" NOT NULL,
    "target_post_id" UUID,
    "target_user_id" UUID,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "admin_moderation_actions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_admin_mod_reason_nonempty" CHECK (LENGTH(TRIM("reason")) > 0),
    CONSTRAINT "chk_admin_mod_target_integrity" CHECK (
        (
            "target_type" = 'POST'
            AND "action" IN ('REMOVE_POST', 'RESTORE_POST')
            AND "target_post_id" IS NOT NULL
            AND "target_user_id" IS NULL
        )
        OR (
            "target_type" = 'USER'
            AND "action" IN ('BAN_USER', 'UNBAN_USER')
            AND "target_user_id" IS NOT NULL
            AND "target_post_id" IS NULL
        )
    ),
    CONSTRAINT "fk_admin_mod_admin"
        FOREIGN KEY ("admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_admin_mod_post"
        FOREIGN KEY ("target_post_id") REFERENCES "posts"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_admin_mod_user"
        FOREIGN KEY ("target_user_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_admin_mod_admin_created"
    ON "admin_moderation_actions" ("admin_id", "created_at" DESC);
CREATE INDEX "idx_admin_mod_target_post"
    ON "admin_moderation_actions" ("target_post_id")
    WHERE "target_post_id" IS NOT NULL;
CREATE INDEX "idx_admin_mod_target_user"
    ON "admin_moderation_actions" ("target_user_id")
    WHERE "target_user_id" IS NOT NULL;

CREATE INDEX "idx_users_reported"
    ON "users" ("report_count" DESC, "created_at" DESC)
    WHERE "report_count" > 0;

-- ============================================================================
-- 9C. CONSULTANT VERIFICATION APPLICATIONS
-- ============================================================================
-- Consultants apply to become verified by submitting:
--   full_name, email, phone_number, location (division/district/upazila),
--   qualification, experience, 1+ supporting documents (non-binary metadata),
--   and 1+ crop expertise entries.

CREATE TABLE "consultant_verification_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "consultant_id" UUID NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "phone_number" VARCHAR(20) NOT NULL,
    "division_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "upazila_id" UUID NOT NULL,
    "qualification" TEXT NOT NULL,
    "designation" VARCHAR(150),
    "organization" VARCHAR(200),
    "experience_years" SMALLINT NOT NULL,
    "experience_summary" TEXT,
    "status" "consultant_verification_status" NOT NULL DEFAULT 'PENDING',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "reviewed_by_admin_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "review_remarks" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "consultant_verification_applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_cva_full_name_nonempty" CHECK (LENGTH(TRIM("full_name")) > 0),
    CONSTRAINT "chk_cva_email_format" CHECK ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    CONSTRAINT "chk_cva_bd_phone_format" CHECK ("phone_number" ~ '^\+8801[3-9][0-9]{8}$'),
    CONSTRAINT "chk_cva_qualification_nonempty" CHECK (LENGTH(TRIM("qualification")) > 0),
    CONSTRAINT "chk_cva_experience_years_nonnegative" CHECK ("experience_years" >= 0),
    CONSTRAINT "chk_cva_review_state" CHECK (
        ("status" = 'PENDING' AND "reviewed_at" IS NULL AND "reviewed_by_admin_id" IS NULL)
        OR ("status" IN ('APPROVED', 'REJECTED') AND "reviewed_at" IS NOT NULL AND "reviewed_by_admin_id" IS NOT NULL)
    ),
    CONSTRAINT "fk_cva_consultant"
        FOREIGN KEY ("consultant_id") REFERENCES "consultant_profiles"("user_id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_cva_division"
        FOREIGN KEY ("division_id") REFERENCES "divisions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_cva_division_district"
        FOREIGN KEY ("division_id", "district_id") REFERENCES "districts"("division_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_cva_district_upazila"
        FOREIGN KEY ("district_id", "upazila_id") REFERENCES "upazilas"("district_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_cva_reviewed_by_admin"
        FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Allow at most one active PENDING verification application per consultant
CREATE UNIQUE INDEX "uq_cva_one_pending_per_consultant"
    ON "consultant_verification_applications" ("consultant_id")
    WHERE "status" = 'PENDING';
CREATE INDEX "idx_cva_status_submitted"
    ON "consultant_verification_applications" ("status", "submitted_at" DESC);
CREATE INDEX "idx_cva_consultant_submitted"
    ON "consultant_verification_applications" ("consultant_id", "submitted_at" DESC);

-- Non-binary document storage metadata for verification applications
CREATE TABLE "consultant_application_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID NOT NULL,
    "document_type" "verification_document_type" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "document_url" TEXT NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "file_size" INTEGER NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "consultant_application_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "consultant_application_documents_storage_key_key" UNIQUE ("storage_key"),
    CONSTRAINT "chk_cad_storage_key_nonempty" CHECK (LENGTH(TRIM("storage_key")) > 0),
    CONSTRAINT "chk_cad_url_nonempty" CHECK (LENGTH(TRIM("document_url")) > 0),
    CONSTRAINT "chk_cad_filename_nonempty" CHECK (LENGTH(TRIM("original_filename")) > 0),
    CONSTRAINT "chk_cad_mime_type" CHECK (
        "mime_type" IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT "chk_cad_file_size" CHECK (
        "file_size" > 0 AND "file_size" <= 5242880
    ),
    CONSTRAINT "fk_cad_application"
        FOREIGN KEY ("application_id") REFERENCES "consultant_verification_applications"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_cad_application_id"
    ON "consultant_application_documents" ("application_id");

-- Crop expertise declared in a verification application
CREATE TABLE "consultant_application_crops" (
    "application_id" UUID NOT NULL,
    "crop_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "consultant_application_crops_pkey" PRIMARY KEY ("application_id", "crop_id"),
    CONSTRAINT "fk_cac_application"
        FOREIGN KEY ("application_id") REFERENCES "consultant_verification_applications"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_cac_crop"
        FOREIGN KEY ("crop_id") REFERENCES "crops"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_cac_crop_id"
    ON "consultant_application_crops" ("crop_id");

-- Active crop expertise linked to a verified consultant profile
CREATE TABLE "consultant_crop_expertise" (
    "consultant_id" UUID NOT NULL,
    "crop_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "consultant_crop_expertise_pkey" PRIMARY KEY ("consultant_id", "crop_id"),
    CONSTRAINT "fk_cce_consultant"
        FOREIGN KEY ("consultant_id") REFERENCES "consultant_profiles"("user_id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_cce_crop"
        FOREIGN KEY ("crop_id") REFERENCES "crops"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_cce_crop_id"
    ON "consultant_crop_expertise" ("crop_id");

-- Immutable admin decision log for every approved/rejected application
CREATE TABLE "consultant_application_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "decision" "consultant_verification_status" NOT NULL,
    "remarks" TEXT,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "consultant_application_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "consultant_application_reviews_application_id_key" UNIQUE ("application_id"),
    CONSTRAINT "chk_car_decision" CHECK ("decision" IN ('APPROVED', 'REJECTED')),
    CONSTRAINT "fk_car_application"
        FOREIGN KEY ("application_id") REFERENCES "consultant_verification_applications"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_car_admin"
        FOREIGN KEY ("admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_car_admin_reviewed"
    ON "consultant_application_reviews" ("admin_id", "reviewed_at" DESC);

-- Dedicated registry of APPROVED verified consultants (populated on approval)
CREATE TABLE "verified_consultants" (
    "consultant_id" UUID NOT NULL,
    "approved_application_id" UUID NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "phone_number" VARCHAR(20) NOT NULL,
    "division_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "upazila_id" UUID NOT NULL,
    "qualification" TEXT NOT NULL,
    "designation" VARCHAR(150),
    "organization" VARCHAR(200),
    "experience_years" SMALLINT NOT NULL,
    "verified_by_admin_id" UUID NOT NULL,
    "verified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "total_stars" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "verified_consultants_pkey" PRIMARY KEY ("consultant_id"),
    CONSTRAINT "verified_consultants_approved_application_id_key" UNIQUE ("approved_application_id"),
    CONSTRAINT "chk_vc_experience_nonnegative" CHECK ("experience_years" >= 0),
    CONSTRAINT "chk_vc_total_stars_nonnegative" CHECK ("total_stars" >= 0),
    CONSTRAINT "fk_vc_consultant"
        FOREIGN KEY ("consultant_id") REFERENCES "consultant_profiles"("user_id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_vc_application"
        FOREIGN KEY ("approved_application_id") REFERENCES "consultant_verification_applications"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_vc_division"
        FOREIGN KEY ("division_id") REFERENCES "divisions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_vc_division_district"
        FOREIGN KEY ("division_id", "district_id") REFERENCES "districts"("division_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_vc_district_upazila"
        FOREIGN KEY ("district_id", "upazila_id") REFERENCES "upazilas"("district_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_vc_verified_by_admin"
        FOREIGN KEY ("verified_by_admin_id") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_verified_consultants_location"
    ON "verified_consultants" ("division_id", "district_id", "upazila_id")
    WHERE "is_active" = TRUE;
CREATE INDEX "idx_verified_consultants_stars"
    ON "verified_consultants" ("total_stars" DESC)
    WHERE "is_active" = TRUE;

-- ============================================================================
-- 10. FUNCTIONS & TRIGGERS
-- ============================================================================

-- 9.1 Normalize Bangladesh phone numbers to E.164 (+8801XXXXXXXXX)
CREATE OR REPLACE FUNCTION "fn_normalize_bd_phone"(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_digits TEXT;
BEGIN
    IF p_phone IS NULL THEN
        RETURN NULL;
    END IF;

    v_digits := REGEXP_REPLACE(TRIM(p_phone), '[\s\-\(\)]', '', 'g');

    IF v_digits ~ '^01[3-9][0-9]{8}$' THEN
        RETURN '+88' || v_digits;
    ELSIF v_digits ~ '^8801[3-9][0-9]{8}$' THEN
        RETURN '+' || v_digits;
    ELSIF v_digits ~ '^\+8801[3-9][0-9]{8}$' THEN
        RETURN v_digits;
    END IF;

    RETURN v_digits;
END;
$$;

-- 9.2 Keep updated_at current on every UPDATE
CREATE OR REPLACE FUNCTION "fn_set_updated_at"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW."updated_at" := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_users_set_updated_at"
    BEFORE UPDATE ON "users"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_farmer_profiles_set_updated_at"
    BEFORE UPDATE ON "farmer_profiles"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_consultant_profiles_set_updated_at"
    BEFORE UPDATE ON "consultant_profiles"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_admin_profiles_set_updated_at"
    BEFORE UPDATE ON "admin_profiles"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

-- 9.3 Normalize user name, optional email, and required phone number
CREATE OR REPLACE FUNCTION "fn_normalize_user_identity"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW."full_name" := TRIM(NEW."full_name");

    IF NEW."email" IS NOT NULL THEN
        NEW."email" := LOWER(TRIM(NEW."email"));
        IF NEW."email" = '' THEN
            NEW."email" := NULL;
        END IF;
    END IF;

    NEW."phone_number" := "fn_normalize_bd_phone"(NEW."phone_number");

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_users_normalize_identity"
    BEFORE INSERT OR UPDATE ON "users"
    FOR EACH ROW EXECUTE FUNCTION "fn_normalize_user_identity"();

-- 9.4 Ensure only an ADMIN can approve/reject a consultant profile
CREATE OR REPLACE FUNCTION "fn_validate_consultant_reviewer"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_reviewer_role "user_role";
BEGIN
    IF NEW."verified_by_admin_id" IS NOT NULL THEN
        SELECT "role" INTO v_reviewer_role
        FROM "users"
        WHERE "id" = NEW."verified_by_admin_id";

        IF v_reviewer_role IS DISTINCT FROM 'ADMIN' THEN
            RAISE EXCEPTION 'verified_by_admin_id (%) must belong to a user with role ADMIN',
                NEW."verified_by_admin_id";
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_consultant_profiles_validate_reviewer"
    BEFORE INSERT OR UPDATE ON "consultant_profiles"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_consultant_reviewer"();

-- 9.5 Unified Login lookup by Email OR Phone Number (NO OTP required)
CREATE OR REPLACE FUNCTION "fn_find_user_for_login"(p_identifier TEXT)
RETURNS TABLE (
    "id" UUID,
    "role" "user_role",
    "full_name" VARCHAR(150),
    "email" VARCHAR(255),
    "phone_number" VARCHAR(20),
    "password_hash" TEXT,
    "is_active" BOOLEAN,
    "session_version" INTEGER,
    "division_id" UUID,
    "district_id" UUID,
    "upazila_id" UUID,
    "consultant_verification_status" "consultant_verification_status"
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_trimmed TEXT;
BEGIN
    v_trimmed := TRIM(COALESCE(p_identifier, ''));
    IF v_trimmed = '' THEN
        RETURN;
    END IF;

    IF POSITION('@' IN v_trimmed) > 0 THEN
        RETURN QUERY
        SELECT
            u."id",
            u."role",
            u."full_name",
            u."email",
            u."phone_number",
            u."password_hash",
            u."is_active",
            u."session_version",
            u."division_id",
            u."district_id",
            u."upazila_id",
            cp."verification_status"
        FROM "users" u
        LEFT JOIN "consultant_profiles" cp ON cp."user_id" = u."id"
        WHERE LOWER(u."email") = LOWER(v_trimmed);
    ELSE
        RETURN QUERY
        SELECT
            u."id",
            u."role",
            u."full_name",
            u."email",
            u."phone_number",
            u."password_hash",
            u."is_active",
            u."session_version",
            u."division_id",
            u."district_id",
            u."upazila_id",
            cp."verification_status"
        FROM "users" u
        LEFT JOIN "consultant_profiles" cp ON cp."user_id" = u."id"
        WHERE u."phone_number" = "fn_normalize_bd_phone"(v_trimmed);
    END IF;
END;
$$;

-- 9.6 Atomic Forgot-Password completion (consumes token & OTP, bumps session_version, revokes sessions)
CREATE OR REPLACE FUNCTION "fn_complete_password_reset"(
    p_token_hash TEXT,
    p_new_password_hash TEXT
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_token_id UUID;
    v_user_id UUID;
    v_otp_id UUID;
BEGIN
    IF p_token_hash IS NULL OR LENGTH(TRIM(p_token_hash)) = 0 THEN
        RAISE EXCEPTION 'Reset token hash is required';
    END IF;

    IF p_new_password_hash IS NULL OR LENGTH(TRIM(p_new_password_hash)) = 0 THEN
        RAISE EXCEPTION 'New password hash is required';
    END IF;

    SELECT "id", "user_id", "otp_id"
    INTO v_token_id, v_user_id, v_otp_id
    FROM "password_reset_tokens"
    WHERE "token_hash" = p_token_hash
      AND "consumed_at" IS NULL
      AND "invalidated_at" IS NULL
      AND "expires_at" > NOW()
    FOR UPDATE;

    IF v_token_id IS NULL THEN
        RAISE EXCEPTION 'Invalid, expired, or already used password reset token';
    END IF;

    UPDATE "users"
    SET "password_hash" = p_new_password_hash,
        "session_version" = "session_version" + 1
    WHERE "id" = v_user_id;

    UPDATE "password_reset_tokens"
    SET "consumed_at" = NOW()
    WHERE "id" = v_token_id;

    UPDATE "password_reset_tokens"
    SET "invalidated_at" = NOW()
    WHERE "user_id" = v_user_id
      AND "id" <> v_token_id
      AND "consumed_at" IS NULL
      AND "invalidated_at" IS NULL;

    UPDATE "password_reset_otps"
    SET "consumed_at" = NOW()
    WHERE "id" = v_otp_id;

    UPDATE "password_reset_otps"
    SET "invalidated_at" = NOW()
    WHERE "user_id" = v_user_id
      AND "id" <> v_otp_id
      AND "consumed_at" IS NULL
      AND "invalidated_at" IS NULL;

    UPDATE "user_sessions"
    SET "revoked_at" = NOW(),
        "revoked_reason" = 'PASSWORD_RESET'
    WHERE "user_id" = v_user_id
      AND "revoked_at" IS NULL;

    RETURN v_user_id;
END;
$$;

-- 9.7 Keep updated_at current on posts and comments
CREATE TRIGGER "trg_posts_set_updated_at"
    BEFORE UPDATE ON "posts"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_comments_set_updated_at"
    BEFORE UPDATE ON "comments"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

-- 9.8 Allow only active, non-banned FARMER and CONSULTANT users to create posts; keep author_id immutable
CREATE OR REPLACE FUNCTION "fn_validate_post_author"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role "user_role";
    v_is_active BOOLEAN;
    v_is_banned BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW."author_id" IS DISTINCT FROM OLD."author_id" THEN
        RAISE EXCEPTION 'Post author_id cannot be changed after creation (post_id=%)', OLD."id";
    END IF;

    SELECT "role", "is_active", "is_banned"
    INTO v_role, v_is_active, v_is_banned
    FROM "users"
    WHERE "id" = NEW."author_id";

    IF v_role IS NULL OR v_role NOT IN ('FARMER', 'CONSULTANT') THEN
        RAISE EXCEPTION 'Only FARMER and CONSULTANT users can create posts (author_id=%)',
            NEW."author_id";
    END IF;

    IF v_is_banned IS TRUE THEN
        RAISE EXCEPTION 'Banned user cannot create or modify posts (author_id=%)',
            NEW."author_id";
    END IF;

    IF v_is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Inactive user cannot create or modify posts (author_id=%)',
            NEW."author_id";
    END IF;

    RETURN NEW;
END;
$$;

-- 9.8b Author-only post soft-delete helper
CREATE OR REPLACE FUNCTION "fn_delete_own_post"(
    p_post_id UUID,
    p_actor_id UUID
)
RETURNS "posts"
LANGUAGE plpgsql
AS $$
DECLARE
    v_post "posts";
BEGIN
    SELECT * INTO v_post
    FROM "posts"
    WHERE "id" = p_post_id
    FOR UPDATE;

    IF NOT FOUND OR v_post."deleted_at" IS NOT NULL THEN
        RAISE EXCEPTION 'Post not found or already deleted (post_id=%)', p_post_id;
    END IF;

    IF v_post."author_id" <> p_actor_id THEN
        RAISE EXCEPTION 'Only the post author can delete this post (post_id=%)', p_post_id;
    END IF;

    UPDATE "posts"
    SET "deleted_at" = NOW(),
        "deleted_by" = 'AUTHOR'
    WHERE "id" = p_post_id
    RETURNING * INTO v_post;

    RETURN v_post;
END;
$$;

CREATE TRIGGER "trg_posts_validate_author"
    BEFORE INSERT OR UPDATE OF "author_id" ON "posts"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_post_author"();

-- 9.9 Enforce 1..3 images on every active post at transaction COMMIT
CREATE OR REPLACE FUNCTION "fn_enforce_post_image_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_post_ids UUID[];
    v_post_id UUID;
    v_deleted_at TIMESTAMPTZ;
    v_image_count INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'posts' THEN
        v_post_ids := ARRAY[NEW."id"];
    ELSIF TG_OP = 'INSERT' THEN
        v_post_ids := ARRAY[NEW."post_id"];
    ELSIF TG_OP = 'DELETE' THEN
        v_post_ids := ARRAY[OLD."post_id"];
    ELSIF OLD."post_id" IS DISTINCT FROM NEW."post_id" THEN
        v_post_ids := ARRAY[OLD."post_id", NEW."post_id"];
    ELSE
        v_post_ids := ARRAY[NEW."post_id"];
    END IF;

    FOREACH v_post_id IN ARRAY v_post_ids LOOP
        SELECT "deleted_at" INTO v_deleted_at
        FROM "posts"
        WHERE "id" = v_post_id;

        -- Skip if post was hard-deleted or soft-deleted
        IF NOT FOUND OR v_deleted_at IS NOT NULL THEN
            CONTINUE;
        END IF;

        SELECT COUNT(*) INTO v_image_count
        FROM "post_images"
        WHERE "post_id" = v_post_id;

        IF v_image_count < 1 OR v_image_count > 3 THEN
            RAISE EXCEPTION 'Active post % must have between 1 and 3 images (found %)',
                v_post_id, v_image_count;
        END IF;
    END LOOP;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "trg_posts_enforce_image_count"
    AFTER INSERT OR UPDATE OF "deleted_at" ON "posts"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "fn_enforce_post_image_count"();

CREATE CONSTRAINT TRIGGER "trg_post_images_enforce_count"
    AFTER INSERT OR UPDATE OF "post_id" OR DELETE ON "post_images"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "fn_enforce_post_image_count"();

-- 9.10 Keep posts.has_verified_consultant_comment, comments.is_verified_consultant,
--      and consultant_profiles.total_stars synced
CREATE OR REPLACE FUNCTION "fn_refresh_consultant_total_stars"(p_consultant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE "consultant_profiles" cp
    SET "total_stars" = (
        SELECT COUNT(*)
        FROM "comment_stars" cs
        JOIN "comments" c ON c."id" = cs."comment_id"
        WHERE cs."consultant_id" = p_consultant_id
          AND c."deleted_at" IS NULL
    )
    WHERE cp."user_id" = p_consultant_id;
END;
$$;

CREATE OR REPLACE FUNCTION "fn_refresh_post_verified_comment"(p_post_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE "posts" p
    SET "has_verified_consultant_comment" = EXISTS (
        SELECT 1
        FROM "comments" c
        WHERE c."post_id" = p."id"
          AND c."parent_comment_id" IS NULL
          AND c."deleted_at" IS NULL
          AND c."is_verified_consultant" = TRUE
    )
    WHERE p."id" = p_post_id;
END;
$$;

-- 9.11 Validate comments & replies:
--   - Only active, non-banned FARMER and CONSULTANT users can comment.
--   - Auto-sets is_verified_consultant on top-level comments by APPROVED consultants.
--   - Replies (parent_comment_id IS NOT NULL) are allowed ONLY by the post owner
--     directly under a top-level verified consultant comment on the same post.
CREATE OR REPLACE FUNCTION "fn_validate_comment_and_reply"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role "user_role";
    v_is_active BOOLEAN;
    v_is_banned BOOLEAN;
    v_post_author_id UUID;
    v_parent_post_id UUID;
    v_parent_parent_id UUID;
    v_parent_deleted_at TIMESTAMPTZ;
    v_parent_is_verified BOOLEAN;
    v_is_approved_consultant BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW."author_id" IS DISTINCT FROM OLD."author_id" THEN
        RAISE EXCEPTION 'Comment author_id cannot be changed (comment_id=%)', OLD."id";
    END IF;

    SELECT "role", "is_active", "is_banned"
    INTO v_role, v_is_active, v_is_banned
    FROM "users"
    WHERE "id" = NEW."author_id";

    IF v_role IS NULL OR v_role NOT IN ('FARMER', 'CONSULTANT') THEN
        RAISE EXCEPTION 'Only FARMER and CONSULTANT users can comment (author_id=%)', NEW."author_id";
    END IF;

    IF v_is_banned IS TRUE THEN
        RAISE EXCEPTION 'Banned user cannot comment (author_id=%)', NEW."author_id";
    END IF;

    IF v_is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Inactive user cannot comment (author_id=%)', NEW."author_id";
    END IF;

    SELECT "author_id" INTO v_post_author_id
    FROM "posts"
    WHERE "id" = NEW."post_id"
      AND "deleted_at" IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cannot comment on a missing or deleted post (post_id=%)', NEW."post_id";
    END IF;

    IF NEW."parent_comment_id" IS NOT NULL THEN
        SELECT "post_id", "parent_comment_id", "deleted_at", "is_verified_consultant"
        INTO v_parent_post_id, v_parent_parent_id, v_parent_deleted_at, v_parent_is_verified
        FROM "comments"
        WHERE "id" = NEW."parent_comment_id";

        IF NOT FOUND OR v_parent_deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'Parent comment not found or deleted (parent_comment_id=%)', NEW."parent_comment_id";
        END IF;

        IF v_parent_post_id <> NEW."post_id" THEN
            RAISE EXCEPTION 'Reply must belong to the same post as its parent comment';
        END IF;

        IF v_parent_parent_id IS NOT NULL THEN
            RAISE EXCEPTION 'Replies are only allowed directly under a top-level verified consultant comment';
        END IF;

        IF v_parent_is_verified IS NOT TRUE THEN
            RAISE EXCEPTION 'Replies are only allowed under verified consultant comments';
        END IF;

        IF NEW."author_id" <> v_post_author_id THEN
            RAISE EXCEPTION 'Only the post owner can reply to a verified consultant comment';
        END IF;

        NEW."is_verified_consultant" := FALSE;
    ELSE
        SELECT EXISTS (
            SELECT 1
            FROM "consultant_profiles"
            WHERE "user_id" = NEW."author_id"
              AND "verification_status" = 'APPROVED'
        ) INTO v_is_approved_consultant;

        NEW."is_verified_consultant" := v_is_approved_consultant;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_comments_validate_reply"
    BEFORE INSERT OR UPDATE OF "author_id", "parent_comment_id", "post_id" ON "comments"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_comment_and_reply"();

CREATE OR REPLACE FUNCTION "fn_sync_verified_comment_on_comment"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM "fn_refresh_post_verified_comment"(OLD."post_id");
        PERFORM "fn_refresh_consultant_total_stars"(OLD."author_id");
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD."post_id" IS DISTINCT FROM NEW."post_id" THEN
            PERFORM "fn_refresh_post_verified_comment"(OLD."post_id");
        END IF;
        PERFORM "fn_refresh_post_verified_comment"(NEW."post_id");
        IF OLD."deleted_at" IS DISTINCT FROM NEW."deleted_at" THEN
            PERFORM "fn_refresh_consultant_total_stars"(NEW."author_id");
        END IF;
    ELSE
        PERFORM "fn_refresh_post_verified_comment"(NEW."post_id");
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_comments_sync_verified_flag"
    AFTER INSERT OR UPDATE OF "post_id", "author_id", "parent_comment_id", "is_verified_consultant", "deleted_at" OR DELETE ON "comments"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_verified_comment_on_comment"();

CREATE OR REPLACE FUNCTION "fn_sync_verified_comment_on_consultant"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_user_id UUID;
    v_is_approved BOOLEAN;
    v_post_id UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_user_id := OLD."user_id";
        v_is_approved := FALSE;
    ELSE
        v_user_id := NEW."user_id";
        v_is_approved := (NEW."verification_status" = 'APPROVED');
    END IF;

    UPDATE "comments"
    SET "is_verified_consultant" = v_is_approved
    WHERE "author_id" = v_user_id
      AND "parent_comment_id" IS NULL
      AND "is_verified_consultant" IS DISTINCT FROM v_is_approved;

    FOR v_post_id IN
        SELECT DISTINCT "post_id"
        FROM "comments"
        WHERE "author_id" = v_user_id
    LOOP
        PERFORM "fn_refresh_post_verified_comment"(v_post_id);
    END LOOP;

    IF TG_OP <> 'DELETE' THEN
        PERFORM "fn_refresh_consultant_total_stars"(v_user_id);
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_consultant_profiles_sync_verified_flag"
    AFTER INSERT OR UPDATE OF "verification_status" OR DELETE ON "consultant_profiles"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_verified_comment_on_consultant"();

-- 9.12 Comment likes counter trigger
CREATE OR REPLACE FUNCTION "fn_sync_comment_like_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE "comments"
        SET "like_count" = (SELECT COUNT(*) FROM "comment_likes" WHERE "comment_id" = NEW."comment_id")
        WHERE "id" = NEW."comment_id";
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE "comments"
        SET "like_count" = (SELECT COUNT(*) FROM "comment_likes" WHERE "comment_id" = OLD."comment_id")
        WHERE "id" = OLD."comment_id";
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_comment_likes_sync_count"
    AFTER INSERT OR DELETE ON "comment_likes"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_comment_like_count"();

-- 9.13 Comment stars validation & counter triggers (verified consultant comments only)
CREATE OR REPLACE FUNCTION "fn_validate_comment_star"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_comment_author_id UUID;
    v_comment_deleted_at TIMESTAMPTZ;
    v_comment_is_verified BOOLEAN;
    v_giver_active BOOLEAN;
    v_giver_banned BOOLEAN;
BEGIN
    SELECT "is_active", "is_banned"
    INTO v_giver_active, v_giver_banned
    FROM "users"
    WHERE "id" = NEW."user_id";

    IF v_giver_banned IS TRUE OR v_giver_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Only active, non-banned users can star comments';
    END IF;

    SELECT "author_id", "deleted_at", "is_verified_consultant"
    INTO v_comment_author_id, v_comment_deleted_at, v_comment_is_verified
    FROM "comments"
    WHERE "id" = NEW."comment_id";

    IF NOT FOUND OR v_comment_deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Comment not found or deleted (comment_id=%)', NEW."comment_id";
    END IF;

    IF v_comment_is_verified IS NOT TRUE THEN
        RAISE EXCEPTION 'Stars can only be given to verified consultant comments';
    END IF;

    IF NEW."user_id" = v_comment_author_id THEN
        RAISE EXCEPTION 'Consultants cannot star their own comments';
    END IF;

    NEW."consultant_id" := v_comment_author_id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_comment_stars_validate"
    BEFORE INSERT OR UPDATE ON "comment_stars"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_comment_star"();

CREATE OR REPLACE FUNCTION "fn_sync_comment_star_counts"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE "comments"
        SET "star_count" = (SELECT COUNT(*) FROM "comment_stars" WHERE "comment_id" = NEW."comment_id")
        WHERE "id" = NEW."comment_id";
        PERFORM "fn_refresh_consultant_total_stars"(NEW."consultant_id");
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE "comments"
        SET "star_count" = (SELECT COUNT(*) FROM "comment_stars" WHERE "comment_id" = OLD."comment_id")
        WHERE "id" = OLD."comment_id";
        PERFORM "fn_refresh_consultant_total_stars"(OLD."consultant_id");
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_comment_stars_sync_counts"
    AFTER INSERT OR DELETE ON "comment_stars"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_comment_star_counts"();

-- 9.14 Reporting guards, reviewer/admin validation, and report_count sync
CREATE OR REPLACE FUNCTION "fn_prevent_self_post_report"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_author_id UUID;
BEGIN
    SELECT "author_id" INTO v_author_id
    FROM "posts"
    WHERE "id" = NEW."post_id";

    IF v_author_id = NEW."reporter_id" THEN
        RAISE EXCEPTION 'Users cannot report their own posts';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_post_reports_no_self"
    BEFORE INSERT OR UPDATE OF "post_id", "reporter_id" ON "post_reports"
    FOR EACH ROW EXECUTE FUNCTION "fn_prevent_self_post_report"();

CREATE OR REPLACE FUNCTION "fn_validate_report_reviewer"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role "user_role";
BEGIN
    IF NEW."reviewed_by_admin_id" IS NOT NULL THEN
        SELECT "role" INTO v_role FROM "users" WHERE "id" = NEW."reviewed_by_admin_id";
        IF v_role IS DISTINCT FROM 'ADMIN' THEN
            RAISE EXCEPTION 'reviewed_by_admin_id must belong to a user with role ADMIN';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_user_reports_validate_reviewer"
    BEFORE INSERT OR UPDATE OF "reviewed_by_admin_id" ON "user_reports"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_report_reviewer"();

CREATE TRIGGER "trg_post_reports_validate_reviewer"
    BEFORE INSERT OR UPDATE OF "reviewed_by_admin_id" ON "post_reports"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_report_reviewer"();

CREATE OR REPLACE FUNCTION "fn_validate_admin_actor"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role "user_role";
BEGIN
    SELECT "role" INTO v_role FROM "users" WHERE "id" = NEW."admin_id";
    IF v_role IS DISTINCT FROM 'ADMIN' THEN
        RAISE EXCEPTION 'Only ADMIN users can perform moderation actions (admin_id=%)', NEW."admin_id";
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_admin_mod_validate_actor"
    BEFORE INSERT OR UPDATE OF "admin_id" ON "admin_moderation_actions"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_admin_actor"();

CREATE OR REPLACE FUNCTION "fn_sync_user_report_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE "users"
        SET "report_count" = (SELECT COUNT(*) FROM "user_reports" WHERE "reported_user_id" = OLD."reported_user_id")
        WHERE "id" = OLD."reported_user_id";
    ELSIF TG_OP = 'UPDATE' AND OLD."reported_user_id" IS DISTINCT FROM NEW."reported_user_id" THEN
        UPDATE "users"
        SET "report_count" = (SELECT COUNT(*) FROM "user_reports" WHERE "reported_user_id" = OLD."reported_user_id")
        WHERE "id" = OLD."reported_user_id";
        UPDATE "users"
        SET "report_count" = (SELECT COUNT(*) FROM "user_reports" WHERE "reported_user_id" = NEW."reported_user_id")
        WHERE "id" = NEW."reported_user_id";
    ELSE
        UPDATE "users"
        SET "report_count" = (SELECT COUNT(*) FROM "user_reports" WHERE "reported_user_id" = NEW."reported_user_id")
        WHERE "id" = NEW."reported_user_id";
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_user_reports_sync_count"
    AFTER INSERT OR UPDATE OF "reported_user_id" OR DELETE ON "user_reports"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_user_report_count"();

CREATE OR REPLACE FUNCTION "fn_sync_post_report_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE "posts"
        SET "report_count" = (SELECT COUNT(*) FROM "post_reports" WHERE "post_id" = OLD."post_id")
        WHERE "id" = OLD."post_id";
    ELSIF TG_OP = 'UPDATE' AND OLD."post_id" IS DISTINCT FROM NEW."post_id" THEN
        UPDATE "posts"
        SET "report_count" = (SELECT COUNT(*) FROM "post_reports" WHERE "post_id" = OLD."post_id")
        WHERE "id" = OLD."post_id";
        UPDATE "posts"
        SET "report_count" = (SELECT COUNT(*) FROM "post_reports" WHERE "post_id" = NEW."post_id")
        WHERE "id" = NEW."post_id";
    ELSE
        UPDATE "posts"
        SET "report_count" = (SELECT COUNT(*) FROM "post_reports" WHERE "post_id" = NEW."post_id")
        WHERE "id" = NEW."post_id";
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_post_reports_sync_count"
    AFTER INSERT OR UPDATE OF "post_id" OR DELETE ON "post_reports"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_post_report_count"();

-- 9.15 Atomic Admin moderation helpers (remove reported post & ban reported user)
CREATE OR REPLACE FUNCTION "fn_admin_remove_reported_post"(
    p_post_id UUID,
    p_admin_id UUID,
    p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_admin_role "user_role";
    v_admin_active BOOLEAN;
    v_post_deleted_at TIMESTAMPTZ;
BEGIN
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Removal reason is required';
    END IF;

    SELECT "role", "is_active" INTO v_admin_role, v_admin_active
    FROM "users" WHERE "id" = p_admin_id;
    IF v_admin_role IS DISTINCT FROM 'ADMIN' OR v_admin_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Only an active ADMIN can remove reported posts';
    END IF;

    SELECT "deleted_at" INTO v_post_deleted_at
    FROM "posts" WHERE "id" = p_post_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Post not found (post_id=%)', p_post_id;
    END IF;
    IF v_post_deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Post is already deleted (post_id=%)', p_post_id;
    END IF;

    UPDATE "posts"
    SET "deleted_at" = NOW(),
        "deleted_by" = 'MODERATION'
    WHERE "id" = p_post_id;

    UPDATE "post_reports"
    SET "status" = 'ACTION_TAKEN',
        "reviewed_by_admin_id" = p_admin_id,
        "reviewed_at" = NOW(),
        "resolution_note" = TRIM(p_reason)
    WHERE "post_id" = p_post_id
      AND "status" = 'PENDING';

    INSERT INTO "admin_moderation_actions" (
        "admin_id", "target_type", "action", "target_post_id", "reason"
    )
    VALUES (
        p_admin_id, 'POST', 'REMOVE_POST', p_post_id, TRIM(p_reason)
    );
END;
$$;

CREATE OR REPLACE FUNCTION "fn_admin_ban_reported_user"(
    p_target_user_id UUID,
    p_admin_id UUID,
    p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_admin_role "user_role";
    v_admin_active BOOLEAN;
    v_target_role "user_role";
BEGIN
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Ban reason is required';
    END IF;

    SELECT "role", "is_active" INTO v_admin_role, v_admin_active
    FROM "users" WHERE "id" = p_admin_id;
    IF v_admin_role IS DISTINCT FROM 'ADMIN' OR v_admin_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Only an active ADMIN can ban users';
    END IF;

    SELECT "role" INTO v_target_role
    FROM "users" WHERE "id" = p_target_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target user not found (user_id=%)', p_target_user_id;
    END IF;
    IF v_target_role = 'ADMIN' THEN
        RAISE EXCEPTION 'ADMIN accounts cannot be banned via moderation';
    END IF;

    UPDATE "users"
    SET "is_banned" = TRUE,
        "is_active" = FALSE,
        "banned_at" = NOW(),
        "banned_by_admin_id" = p_admin_id,
        "ban_reason" = TRIM(p_reason),
        "session_version" = "session_version" + 1
    WHERE "id" = p_target_user_id;

    UPDATE "user_sessions"
    SET "revoked_at" = NOW(),
        "revoked_reason" = 'USER_BANNED'
    WHERE "user_id" = p_target_user_id
      AND "revoked_at" IS NULL;

    UPDATE "user_reports"
    SET "status" = 'ACTION_TAKEN',
        "reviewed_by_admin_id" = p_admin_id,
        "reviewed_at" = NOW(),
        "resolution_note" = TRIM(p_reason)
    WHERE "reported_user_id" = p_target_user_id
      AND "status" = 'PENDING';

    INSERT INTO "admin_moderation_actions" (
        "admin_id", "target_type", "action", "target_user_id", "reason"
    )
    VALUES (
        p_admin_id, 'USER', 'BAN_USER', p_target_user_id, TRIM(p_reason)
    );
END;
$$;

-- ============================================================================
-- 11. ADMIN REPORTING VIEWS (Count of Distinct Reporters per Post / User)
-- ============================================================================

CREATE OR REPLACE VIEW "v_admin_reported_posts" AS
SELECT
    p."id" AS "post_id",
    p."author_id",
    u."full_name" AS "author_name",
    u."role" AS "author_role",
    c."name" AS "crop_name",
    d."name" AS "district_name",
    up."name" AS "upazila_name",
    p."description",
    p."deleted_at",
    p."deleted_by",
    COUNT(pr."id") AS "total_reports",
    COUNT(pr."id") FILTER (WHERE pr."status" = 'PENDING') AS "pending_reports",
    MAX(pr."created_at") AS "latest_reported_at"
FROM "posts" p
JOIN "post_reports" pr ON pr."post_id" = p."id"
JOIN "users" u ON u."id" = p."author_id"
JOIN "crops" c ON c."id" = p."crop_id"
JOIN "districts" d ON d."id" = p."district_id"
JOIN "upazilas" up ON up."id" = p."upazila_id"
GROUP BY
    p."id", u."full_name", u."role", c."name", d."name", up."name";

CREATE OR REPLACE VIEW "v_admin_reported_users" AS
SELECT
    u."id" AS "user_id",
    u."full_name",
    u."role",
    u."phone_number",
    u."email",
    u."is_active",
    u."is_banned",
    u."banned_at",
    u."ban_reason",
    COUNT(ur."id") AS "total_reports",
    COUNT(ur."id") FILTER (WHERE ur."status" = 'PENDING') AS "pending_reports",
    MAX(ur."created_at") AS "latest_reported_at"
FROM "users" u
JOIN "user_reports" ur ON ur."reported_user_id" = u."id"
GROUP BY u."id";

-- 9.16 Consultant verification application triggers, review function & admin view
CREATE OR REPLACE FUNCTION "fn_normalize_consultant_application"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW."full_name" := TRIM(NEW."full_name");
    NEW."email" := LOWER(TRIM(NEW."email"));
    NEW."phone_number" := "fn_normalize_bd_phone"(NEW."phone_number");
    NEW."qualification" := TRIM(NEW."qualification");

    IF NEW."designation" IS NOT NULL THEN
        NEW."designation" := NULLIF(TRIM(NEW."designation"), '');
    END IF;

    IF NEW."organization" IS NOT NULL THEN
        NEW."organization" := NULLIF(TRIM(NEW."organization"), '');
    END IF;

    IF NEW."experience_summary" IS NOT NULL THEN
        NEW."experience_summary" := NULLIF(TRIM(NEW."experience_summary"), '');
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_cva_normalize"
    BEFORE INSERT OR UPDATE ON "consultant_verification_applications"
    FOR EACH ROW EXECUTE FUNCTION "fn_normalize_consultant_application"();

CREATE TRIGGER "trg_cva_set_updated_at"
    BEFORE UPDATE ON "consultant_verification_applications"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_cva_validate_reviewer"
    BEFORE INSERT OR UPDATE OF "reviewed_by_admin_id" ON "consultant_verification_applications"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_report_reviewer"();

CREATE OR REPLACE FUNCTION "fn_enforce_application_document_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_app_ids UUID[];
    v_app_id UUID;
    v_status "consultant_verification_status";
    v_doc_count INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'consultant_verification_applications' THEN
        v_app_ids := ARRAY[NEW."id"];
    ELSIF TG_OP = 'INSERT' THEN
        v_app_ids := ARRAY[NEW."application_id"];
    ELSIF TG_OP = 'DELETE' THEN
        v_app_ids := ARRAY[OLD."application_id"];
    ELSIF OLD."application_id" IS DISTINCT FROM NEW."application_id" THEN
        v_app_ids := ARRAY[OLD."application_id", NEW."application_id"];
    ELSE
        v_app_ids := ARRAY[NEW."application_id"];
    END IF;

    FOREACH v_app_id IN ARRAY v_app_ids LOOP
        SELECT "status" INTO v_status
        FROM "consultant_verification_applications"
        WHERE "id" = v_app_id;

        IF NOT FOUND OR v_status = 'REJECTED' THEN
            CONTINUE;
        END IF;

        SELECT COUNT(*) INTO v_doc_count
        FROM "consultant_application_documents"
        WHERE "application_id" = v_app_id;

        IF v_doc_count < 1 THEN
            RAISE EXCEPTION 'Consultant application % must include at least 1 supporting document',
                v_app_id;
        END IF;
    END LOOP;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "trg_cva_enforce_document_count"
    AFTER INSERT OR UPDATE OF "status" ON "consultant_verification_applications"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "fn_enforce_application_document_count"();

CREATE CONSTRAINT TRIGGER "trg_cad_enforce_document_count"
    AFTER INSERT OR UPDATE OF "application_id" OR DELETE ON "consultant_application_documents"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "fn_enforce_application_document_count"();

CREATE OR REPLACE FUNCTION "fn_enforce_application_crop_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_app_ids UUID[];
    v_app_id UUID;
    v_status "consultant_verification_status";
    v_crop_count INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'consultant_verification_applications' THEN
        v_app_ids := ARRAY[NEW."id"];
    ELSIF TG_OP = 'INSERT' THEN
        v_app_ids := ARRAY[NEW."application_id"];
    ELSIF TG_OP = 'DELETE' THEN
        v_app_ids := ARRAY[OLD."application_id"];
    ELSIF OLD."application_id" IS DISTINCT FROM NEW."application_id" THEN
        v_app_ids := ARRAY[OLD."application_id", NEW."application_id"];
    ELSE
        v_app_ids := ARRAY[NEW."application_id"];
    END IF;

    FOREACH v_app_id IN ARRAY v_app_ids LOOP
        SELECT "status" INTO v_status
        FROM "consultant_verification_applications"
        WHERE "id" = v_app_id;

        IF NOT FOUND OR v_status = 'REJECTED' THEN
            CONTINUE;
        END IF;

        SELECT COUNT(*) INTO v_crop_count
        FROM "consultant_application_crops"
        WHERE "application_id" = v_app_id;

        IF v_crop_count < 1 THEN
            RAISE EXCEPTION 'Consultant application % must declare expertise in at least 1 crop',
                v_app_id;
        END IF;
    END LOOP;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "trg_cva_enforce_crop_count"
    AFTER INSERT OR UPDATE OF "status" ON "consultant_verification_applications"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "fn_enforce_application_crop_count"();

CREATE CONSTRAINT TRIGGER "trg_cac_enforce_crop_count"
    AFTER INSERT OR UPDATE OF "application_id" OR DELETE ON "consultant_application_crops"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "fn_enforce_application_crop_count"();

CREATE OR REPLACE FUNCTION "fn_admin_review_consultant_application"(
    p_application_id UUID,
    p_admin_id UUID,
    p_decision "consultant_verification_status",
    p_remarks TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_admin_role "user_role";
    v_admin_active BOOLEAN;
    v_app "consultant_verification_applications";
    v_spec TEXT;
    v_total_stars INTEGER;
    v_user_active BOOLEAN;
    v_user_banned BOOLEAN;
BEGIN
    IF p_decision NOT IN ('APPROVED', 'REJECTED') THEN
        RAISE EXCEPTION 'Review decision must be APPROVED or REJECTED (got %)', p_decision;
    END IF;

    SELECT "role", "is_active" INTO v_admin_role, v_admin_active
    FROM "users" WHERE "id" = p_admin_id;
    IF v_admin_role IS DISTINCT FROM 'ADMIN' OR v_admin_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Only an active ADMIN can review consultant applications';
    END IF;

    SELECT * INTO v_app
    FROM "consultant_verification_applications"
    WHERE "id" = p_application_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Consultant application not found (application_id=%)', p_application_id;
    END IF;

    IF v_app."status" <> 'PENDING' THEN
        RAISE EXCEPTION 'Consultant application % is already %', p_application_id, v_app."status";
    END IF;

    UPDATE "consultant_verification_applications"
    SET "status" = p_decision,
        "reviewed_by_admin_id" = p_admin_id,
        "reviewed_at" = NOW(),
        "review_remarks" = NULLIF(TRIM(COALESCE(p_remarks, '')), '')
    WHERE "id" = p_application_id;

    INSERT INTO "consultant_application_reviews" (
        "application_id", "admin_id", "decision", "remarks"
    )
    VALUES (
        p_application_id, p_admin_id, p_decision, NULLIF(TRIM(COALESCE(p_remarks, '')), '')
    );

    IF p_decision = 'APPROVED' THEN
        SELECT STRING_AGG(c."name", ', ' ORDER BY c."name") INTO v_spec
        FROM "consultant_application_crops" cac
        JOIN "crops" c ON c."id" = cac."crop_id"
        WHERE cac."application_id" = p_application_id;

        UPDATE "consultant_profiles"
        SET "verification_status" = 'APPROVED',
            "designation" = COALESCE(v_app."designation", "designation"),
            "organization" = COALESCE(v_app."organization", "organization"),
            "specialization" = v_spec,
            "years_experience" = v_app."experience_years",
            "credentials_summary" = v_app."qualification",
            "verified_at" = NOW(),
            "verified_by_admin_id" = p_admin_id,
            "review_remarks" = NULLIF(TRIM(COALESCE(p_remarks, '')), '')
        WHERE "user_id" = v_app."consultant_id"
        RETURNING "total_stars" INTO v_total_stars;

        SELECT "is_active", "is_banned" INTO v_user_active, v_user_banned
        FROM "users" WHERE "id" = v_app."consultant_id";

        INSERT INTO "verified_consultants" (
            "consultant_id", "approved_application_id",
            "full_name", "email", "phone_number",
            "division_id", "district_id", "upazila_id",
            "qualification", "designation", "organization", "experience_years",
            "verified_by_admin_id", "verified_at", "total_stars", "is_active"
        )
        VALUES (
            v_app."consultant_id", p_application_id,
            v_app."full_name", v_app."email", v_app."phone_number",
            v_app."division_id", v_app."district_id", v_app."upazila_id",
            v_app."qualification", v_app."designation", v_app."organization", v_app."experience_years",
            p_admin_id, NOW(), COALESCE(v_total_stars, 0), (v_user_active AND NOT v_user_banned)
        )
        ON CONFLICT ("consultant_id") DO UPDATE SET
            "approved_application_id" = EXCLUDED."approved_application_id",
            "full_name"               = EXCLUDED."full_name",
            "email"                   = EXCLUDED."email",
            "phone_number"            = EXCLUDED."phone_number",
            "division_id"             = EXCLUDED."division_id",
            "district_id"             = EXCLUDED."district_id",
            "upazila_id"              = EXCLUDED."upazila_id",
            "qualification"           = EXCLUDED."qualification",
            "designation"             = EXCLUDED."designation",
            "organization"            = EXCLUDED."organization",
            "experience_years"        = EXCLUDED."experience_years",
            "verified_by_admin_id"    = EXCLUDED."verified_by_admin_id",
            "verified_at"             = EXCLUDED."verified_at",
            "total_stars"             = EXCLUDED."total_stars",
            "is_active"               = EXCLUDED."is_active";

        DELETE FROM "consultant_crop_expertise"
        WHERE "consultant_id" = v_app."consultant_id";

        INSERT INTO "consultant_crop_expertise" ("consultant_id", "crop_id")
        SELECT v_app."consultant_id", cac."crop_id"
        FROM "consultant_application_crops" cac
        WHERE cac."application_id" = p_application_id;
    ELSE
        UPDATE "consultant_profiles"
        SET "verification_status" = 'REJECTED',
            "verified_at" = NOW(),
            "verified_by_admin_id" = p_admin_id,
            "review_remarks" = NULLIF(TRIM(COALESCE(p_remarks, '')), '')
        WHERE "user_id" = v_app."consultant_id";
    END IF;
END;
$$;

CREATE TRIGGER "trg_car_validate_admin"
    BEFORE INSERT OR UPDATE OF "admin_id" ON "consultant_application_reviews"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_admin_actor"();

CREATE TRIGGER "trg_vc_validate_admin"
    BEFORE INSERT OR UPDATE OF "verified_by_admin_id" ON "verified_consultants"
    FOR EACH ROW EXECUTE FUNCTION "fn_validate_consultant_reviewer"();

CREATE TRIGGER "trg_vc_set_updated_at"
    BEFORE UPDATE ON "verified_consultants"
    FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

CREATE OR REPLACE FUNCTION "fn_sync_verified_consultant_stars"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE "verified_consultants"
    SET "total_stars" = NEW."total_stars"
    WHERE "consultant_id" = NEW."user_id";
    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_cp_sync_vc_stars"
    AFTER UPDATE OF "total_stars" ON "consultant_profiles"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_verified_consultant_stars"();

CREATE OR REPLACE FUNCTION "fn_sync_verified_consultant_active"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE "verified_consultants"
    SET "is_active" = (NEW."is_active" AND NOT NEW."is_banned")
    WHERE "consultant_id" = NEW."id";
    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_users_sync_vc_active"
    AFTER UPDATE OF "is_active", "is_banned" ON "users"
    FOR EACH ROW EXECUTE FUNCTION "fn_sync_verified_consultant_active"();

CREATE OR REPLACE VIEW "v_admin_consultant_applications" AS
SELECT
    a."id" AS "application_id",
    a."consultant_id",
    a."full_name",
    a."email",
    a."phone_number",
    dv."name" AS "division_name",
    dt."name" AS "district_name",
    up."name" AS "upazila_name",
    a."qualification",
    a."designation",
    a."organization",
    a."experience_years",
    a."experience_summary",
    a."status",
    a."submitted_at",
    a."reviewed_at",
    a."reviewed_by_admin_id",
    adm."full_name" AS "reviewed_by_admin_name",
    a."review_remarks",
    (SELECT COUNT(*) FROM "consultant_application_documents" d WHERE d."application_id" = a."id") AS "document_count",
    (
        SELECT COALESCE(ARRAY_AGG(c."name" ORDER BY c."name"), ARRAY[]::VARCHAR[])
        FROM "consultant_application_crops" cac
        JOIN "crops" c ON c."id" = cac."crop_id"
        WHERE cac."application_id" = a."id"
    ) AS "expertise_crops"
FROM "consultant_verification_applications" a
JOIN "divisions" dv ON dv."id" = a."division_id"
JOIN "districts" dt ON dt."id" = a."district_id"
JOIN "upazilas" up ON up."id" = a."upazila_id"
LEFT JOIN "users" adm ON adm."id" = a."reviewed_by_admin_id";

COMMIT;
