-- LeafLens Initial PostgreSQL Migration
-- Implements docs/DATABASE_DESIGN.md and docs/API_CONTRACT.md
-- Target: PostgreSQL 16+ (tested on PostgreSQL 18)

-- ============================================================================
-- 1. ENUMS
-- ============================================================================

CREATE TYPE "user_role" AS ENUM ('FARMER', 'CONSULTANT', 'ADMIN');
CREATE TYPE "verification_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "post_status" AS ENUM ('SUSPECTED', 'REVIEW_REQUIRED', 'CONFIRMED');
CREATE TYPE "post_report_status" AS ENUM ('PENDING', 'REVIEWED', 'DISMISSED');
CREATE TYPE "moderation_target_type" AS ENUM ('POST', 'COMMENT');
CREATE TYPE "moderation_action_type" AS ENUM ('HIDE', 'RESTORE', 'REMOVE');

-- ============================================================================
-- 2. TABLES
-- ============================================================================

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "profile_image_url" TEXT,
    "contact_details" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_email_key" UNIQUE ("email"),
    CONSTRAINT "chk_users_name_nonempty" CHECK (LENGTH(TRIM("name")) > 0),
    CONSTRAINT "chk_users_email_nonempty" CHECK (LENGTH(TRIM("email")) > 0)
);

CREATE UNIQUE INDEX "uq_users_email_lower" ON "users" (LOWER("email"));
CREATE INDEX "idx_users_role" ON "users" ("role");

CREATE TABLE "consultant_verification_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "consultant_id" UUID NOT NULL,
    "status" "verification_status" NOT NULL DEFAULT 'PENDING',
    "credentials_summary" TEXT,
    "document_reference" TEXT,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "reviewed_at" TIMESTAMPTZ(6),
    "reviewed_by_admin_id" UUID,
    "review_remarks" TEXT,

    CONSTRAINT "consultant_verification_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_cvr_consultant" FOREIGN KEY ("consultant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_cvr_reviewed_by_admin" FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_cvr_review_state" CHECK (
        ("status" = 'PENDING' AND "reviewed_at" IS NULL AND "reviewed_by_admin_id" IS NULL)
        OR ("status" IN ('APPROVED', 'REJECTED') AND "reviewed_at" IS NOT NULL AND "reviewed_by_admin_id" IS NOT NULL)
    )
);

-- Allow at most one active PENDING verification request per consultant
CREATE UNIQUE INDEX "uq_cvr_one_pending_per_consultant"
    ON "consultant_verification_requests" ("consultant_id")
    WHERE "status" = 'PENDING';
CREATE INDEX "idx_cvr_consultant_submitted"
    ON "consultant_verification_requests" ("consultant_id", "submitted_at" DESC);
CREATE INDEX "idx_cvr_status_submitted"
    ON "consultant_verification_requests" ("status", "submitted_at");

CREATE TABLE "divisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(20),

    CONSTRAINT "divisions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "divisions_name_key" UNIQUE ("name"),
    CONSTRAINT "divisions_code_key" UNIQUE ("code")
);

CREATE TABLE "districts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "division_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(20),

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "districts_name_key" UNIQUE ("name"),
    CONSTRAINT "districts_code_key" UNIQUE ("code"),
    CONSTRAINT "fk_districts_division" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_districts_division_id" ON "districts" ("division_id");

CREATE TABLE "upazilas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "district_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(20),

    CONSTRAINT "upazilas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "upazilas_code_key" UNIQUE ("code"),
    CONSTRAINT "uq_upazilas_district_name" UNIQUE ("district_id", "name"),
    CONSTRAINT "uq_upazilas_district_id_id" UNIQUE ("district_id", "id"),
    CONSTRAINT "fk_upazilas_district" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_upazilas_district_id" ON "upazilas" ("district_id");

CREATE TABLE "crops" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "scientific_name" VARCHAR(180),
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "crops_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crops_name_key" UNIQUE ("name")
);

CREATE UNIQUE INDEX "uq_crops_name_lower" ON "crops" (LOWER("name"));

CREATE TABLE "diseases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "crop_id" UUID,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "diseases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_diseases_crop" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_diseases_crop_id" ON "diseases" ("crop_id");
CREATE UNIQUE INDEX "uq_diseases_crop_name_lower"
    ON "diseases" ("crop_id", LOWER("name"))
    WHERE "crop_id" IS NOT NULL;
CREATE UNIQUE INDEX "uq_diseases_global_name_lower"
    ON "diseases" (LOWER("name"))
    WHERE "crop_id" IS NULL;

CREATE TABLE "posts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "author_id" UUID NOT NULL,
    "crop_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "upazila_id" UUID NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "description" TEXT,
    "status" "post_status" NOT NULL DEFAULT 'SUSPECTED',
    "is_hidden" BOOLEAN NOT NULL DEFAULT FALSE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_posts_author" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_posts_crop" FOREIGN KEY ("crop_id") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_posts_district" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- Guarantees the selected upazila belongs to the selected district
    CONSTRAINT "fk_posts_district_upazila" FOREIGN KEY ("district_id", "upazila_id") REFERENCES "upazilas"("district_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_posts_coordinates_pair" CHECK (("latitude" IS NULL) = ("longitude" IS NULL)),
    CONSTRAINT "chk_posts_latitude_range" CHECK ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90)),
    CONSTRAINT "chk_posts_longitude_range" CHECK ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180))
);

CREATE INDEX "idx_posts_author_id" ON "posts" ("author_id");
CREATE INDEX "idx_posts_crop_id" ON "posts" ("crop_id");
CREATE INDEX "idx_posts_district_upazila" ON "posts" ("district_id", "upazila_id");
CREATE INDEX "idx_posts_status_created_at" ON "posts" ("status", "created_at" DESC);
CREATE INDEX "idx_posts_created_at" ON "posts" ("created_at" DESC);
CREATE INDEX "idx_posts_active_map" ON "posts" ("district_id", "upazila_id", "crop_id", "status", "created_at")
    WHERE "deleted_at" IS NULL AND "is_hidden" = FALSE;

CREATE TABLE "post_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "image_data" BYTEA NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "file_size" INTEGER NOT NULL,
    "display_order" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "post_images_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_post_images_post_order" UNIQUE ("post_id", "display_order"),
    CONSTRAINT "fk_post_images_post" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_post_images_mime_type" CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT "chk_post_images_file_size" CHECK ("file_size" > 0 AND "file_size" <= 3145728),
    CONSTRAINT "chk_post_images_display_order" CHECK ("display_order" BETWEEN 1 AND 3),
    CONSTRAINT "chk_post_images_nonempty_bytes" CHECK (OCTET_LENGTH("image_data") > 0 AND OCTET_LENGTH("image_data") <= 3145728)
);

CREATE INDEX "idx_post_images_post_id" ON "post_images" ("post_id");

CREATE TABLE "comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "is_hidden" BOOLEAN NOT NULL DEFAULT FALSE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_comments_post" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_comments_author" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_comments_body_nonempty" CHECK (LENGTH(TRIM("body")) > 0)
);

CREATE INDEX "idx_comments_post_created" ON "comments" ("post_id", "created_at");
CREATE INDEX "idx_comments_author_id" ON "comments" ("author_id");

CREATE TABLE "consultant_confirmations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "consultant_id" UUID NOT NULL,
    "disease_id" UUID NOT NULL,
    "remarks" TEXT,
    "is_current" BOOLEAN NOT NULL DEFAULT TRUE,
    "confirmed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "invalidated_at" TIMESTAMPTZ(6),
    "invalidation_reason" TEXT,

    CONSTRAINT "consultant_confirmations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_confirmations_post" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_confirmations_consultant" FOREIGN KEY ("consultant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_confirmations_disease" FOREIGN KEY ("disease_id") REFERENCES "diseases"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_confirmations_validity_state" CHECK (
        ("is_current" = TRUE AND "invalidated_at" IS NULL)
        OR ("is_current" = FALSE AND "invalidated_at" IS NOT NULL)
    )
);

-- At most one active confirmation per post; historical rows are preserved
CREATE UNIQUE INDEX "uq_one_current_confirmation_per_post"
    ON "consultant_confirmations" ("post_id")
    WHERE "is_current" = TRUE;
CREATE INDEX "idx_confirmations_post_confirmed"
    ON "consultant_confirmations" ("post_id", "confirmed_at" DESC);
CREATE INDEX "idx_confirmations_consultant_id"
    ON "consultant_confirmations" ("consultant_id");
CREATE INDEX "idx_confirmations_disease_id"
    ON "consultant_confirmations" ("disease_id");

CREATE TABLE "post_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "old_status" "post_status",
    "new_status" "post_status" NOT NULL,
    "changed_by_user_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "post_status_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_post_status_history_post" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_post_status_history_user" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_post_status_history_post_created"
    ON "post_status_history" ("post_id", "created_at");

CREATE TABLE "post_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "post_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" VARCHAR(150) NOT NULL,
    "details" TEXT,
    "status" "post_report_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
    "reviewed_at" TIMESTAMPTZ(6),
    "reviewed_by_admin_id" UUID,

    CONSTRAINT "post_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "uq_post_reports_post_reporter" UNIQUE ("post_id", "reporter_id"),
    CONSTRAINT "fk_post_reports_post" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_post_reports_reporter" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_post_reports_reviewed_by_admin" FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_post_reports_reason_nonempty" CHECK (LENGTH(TRIM("reason")) > 0),
    CONSTRAINT "chk_post_reports_review_state" CHECK (
        ("status" = 'PENDING' AND "reviewed_at" IS NULL AND "reviewed_by_admin_id" IS NULL)
        OR ("status" IN ('REVIEWED', 'DISMISSED') AND "reviewed_at" IS NOT NULL AND "reviewed_by_admin_id" IS NOT NULL)
    )
);

CREATE INDEX "idx_post_reports_status_created"
    ON "post_reports" ("status", "created_at");

CREATE TABLE "moderation_actions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_id" UUID NOT NULL,
    "target_type" "moderation_target_type" NOT NULL,
    "target_post_id" UUID,
    "target_comment_id" UUID,
    "action" "moderation_action_type" NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_moderation_admin" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_moderation_target_post" FOREIGN KEY ("target_post_id") REFERENCES "posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_moderation_target_comment" FOREIGN KEY ("target_comment_id") REFERENCES "comments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_moderation_reason_nonempty" CHECK (LENGTH(TRIM("reason")) > 0),
    CONSTRAINT "chk_moderation_single_target" CHECK (
        ("target_type" = 'POST' AND "target_post_id" IS NOT NULL AND "target_comment_id" IS NULL)
        OR ("target_type" = 'COMMENT' AND "target_comment_id" IS NOT NULL AND "target_post_id" IS NULL)
    )
);

CREATE INDEX "idx_moderation_admin_created" ON "moderation_actions" ("admin_id", "created_at" DESC);
CREATE INDEX "idx_moderation_target_post" ON "moderation_actions" ("target_post_id");
CREATE INDEX "idx_moderation_target_comment" ON "moderation_actions" ("target_comment_id");

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(100) NOT NULL,
    "entity_id" UUID,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_audit_actor" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "chk_audit_action_nonempty" CHECK (LENGTH(TRIM("action")) > 0),
    CONSTRAINT "chk_audit_entity_type_nonempty" CHECK (LENGTH(TRIM("entity_type")) > 0)
);

CREATE INDEX "idx_audit_entity" ON "audit_logs" ("entity_type", "entity_id");
CREATE INDEX "idx_audit_actor_created" ON "audit_logs" ("actor_user_id", "created_at" DESC);
CREATE INDEX "idx_audit_created_at" ON "audit_logs" ("created_at" DESC);

-- ============================================================================
-- 3. FUNCTIONS & TRIGGERS
-- ============================================================================

-- Normalize user email to lowercase and trim whitespace
CREATE OR REPLACE FUNCTION "fn_normalize_user_email"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.email := LOWER(TRIM(NEW.email));
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_users_normalize_email"
BEFORE INSERT OR UPDATE OF "email" ON "users"
FOR EACH ROW
EXECUTE FUNCTION "fn_normalize_user_email"();

-- Automatically maintain updated_at timestamps
CREATE OR REPLACE FUNCTION "fn_set_updated_at"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_users_set_updated_at"
BEFORE UPDATE ON "users"
FOR EACH ROW
EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_posts_set_updated_at"
BEFORE UPDATE ON "posts"
FOR EACH ROW
EXECUTE FUNCTION "fn_set_updated_at"();

CREATE TRIGGER "trg_comments_set_updated_at"
BEFORE UPDATE ON "comments"
FOR EACH ROW
EXECUTE FUNCTION "fn_set_updated_at"();

-- Validate applicant is CONSULTANT and reviewer is ADMIN
CREATE OR REPLACE FUNCTION "fn_validate_verification_request_roles"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_consultant_role "user_role";
    v_admin_role "user_role";
BEGIN
    SELECT "role" INTO v_consultant_role FROM "users" WHERE "id" = NEW.consultant_id;
    IF v_consultant_role IS DISTINCT FROM 'CONSULTANT' THEN
        RAISE EXCEPTION 'Only CONSULTANT accounts can submit verification requests (user_id=%)', NEW.consultant_id
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.reviewed_by_admin_id IS NOT NULL THEN
        SELECT "role" INTO v_admin_role FROM "users" WHERE "id" = NEW.reviewed_by_admin_id;
        IF v_admin_role IS DISTINCT FROM 'ADMIN' THEN
            RAISE EXCEPTION 'Only ADMIN accounts can review verification requests (user_id=%)', NEW.reviewed_by_admin_id
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_cvr_validate_roles"
BEFORE INSERT OR UPDATE ON "consultant_verification_requests"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_verification_request_roles"();

-- Validate post author is an active FARMER or CONSULTANT (ADMIN cannot post)
CREATE OR REPLACE FUNCTION "fn_validate_post_author"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role "user_role";
    v_active BOOLEAN;
BEGIN
    SELECT "role", "is_active" INTO v_role, v_active FROM "users" WHERE "id" = NEW.author_id;
    IF NOT FOUND OR v_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Post author must be an active user (user_id=%)', NEW.author_id
            USING ERRCODE = 'check_violation';
    END IF;

    IF v_role NOT IN ('FARMER', 'CONSULTANT') THEN
        RAISE EXCEPTION 'Only FARMER and CONSULTANT accounts can create posts (user_id=%, role=%)', NEW.author_id, v_role
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_posts_validate_author"
BEFORE INSERT OR UPDATE OF "author_id" ON "posts"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_post_author"();

-- Deferred constraint trigger enforcing 1 to 3 images for every active post
CREATE OR REPLACE FUNCTION "fn_enforce_post_image_count"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_post_id UUID;
    v_deleted_at TIMESTAMPTZ;
    v_count INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'posts' THEN
        v_post_id := NEW.id;
        IF NEW.deleted_at IS NULL THEN
            SELECT COUNT(*) INTO v_count FROM "post_images" WHERE "post_id" = v_post_id;
            IF v_count < 1 OR v_count > 3 THEN
                RAISE EXCEPTION 'Active post % must have between 1 and 3 images (found %)', v_post_id, v_count
                    USING ERRCODE = 'check_violation';
            END IF;
        END IF;
        RETURN NULL;
    END IF;

    -- TG_TABLE_NAME = 'post_images'
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        SELECT "deleted_at" INTO v_deleted_at FROM "posts" WHERE "id" = NEW.post_id;
        IF FOUND AND v_deleted_at IS NULL THEN
            SELECT COUNT(*) INTO v_count FROM "post_images" WHERE "post_id" = NEW.post_id;
            IF v_count < 1 OR v_count > 3 THEN
                RAISE EXCEPTION 'Active post % must have between 1 and 3 images (found %)', NEW.post_id, v_count
                    USING ERRCODE = 'check_violation';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.post_id IS DISTINCT FROM NEW.post_id) THEN
        SELECT "deleted_at" INTO v_deleted_at FROM "posts" WHERE "id" = OLD.post_id;
        IF FOUND AND v_deleted_at IS NULL THEN
            SELECT COUNT(*) INTO v_count FROM "post_images" WHERE "post_id" = OLD.post_id;
            IF v_count < 1 OR v_count > 3 THEN
                RAISE EXCEPTION 'Active post % must have between 1 and 3 images (found %)', OLD.post_id, v_count
                    USING ERRCODE = 'check_violation';
            END IF;
        END IF;
    END IF;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "trg_posts_image_count"
AFTER INSERT OR UPDATE OF "deleted_at" ON "posts"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION "fn_enforce_post_image_count"();

CREATE CONSTRAINT TRIGGER "trg_post_images_count"
AFTER INSERT OR UPDATE OR DELETE ON "post_images"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION "fn_enforce_post_image_count"();

-- Automatically invalidate active confirmation & mark REVIEW_REQUIRED when images change on a CONFIRMED post
CREATE OR REPLACE FUNCTION "fn_invalidate_confirmation_on_image_change"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_post_id UUID;
    v_status "post_status";
    v_author_id UUID;
    v_deleted_at TIMESTAMPTZ;
BEGIN
    v_post_id := COALESCE(NEW.post_id, OLD.post_id);

    SELECT "status", "author_id", "deleted_at"
    INTO v_status, v_author_id, v_deleted_at
    FROM "posts"
    WHERE "id" = v_post_id
    FOR UPDATE;

    IF FOUND AND v_deleted_at IS NULL AND v_status = 'CONFIRMED' THEN
        UPDATE "consultant_confirmations"
        SET "is_current" = FALSE,
            "invalidated_at" = NOW(),
            "invalidation_reason" = 'Post images modified'
        WHERE "post_id" = v_post_id
          AND "is_current" = TRUE;

        UPDATE "posts"
        SET "status" = 'REVIEW_REQUIRED',
            "updated_at" = NOW()
        WHERE "id" = v_post_id;

        INSERT INTO "post_status_history" ("post_id", "old_status", "new_status", "changed_by_user_id", "reason")
        VALUES (v_post_id, 'CONFIRMED', 'REVIEW_REQUIRED', v_author_id, 'Post images modified');
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_post_images_invalidate_confirmation"
AFTER INSERT OR UPDATE OR DELETE ON "post_images"
FOR EACH ROW
EXECUTE FUNCTION "fn_invalidate_confirmation_on_image_change"();

-- Validate verified consultant and active post before inserting a confirmation
CREATE OR REPLACE FUNCTION "fn_validate_consultant_confirmation"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role "user_role";
    v_active BOOLEAN;
    v_latest_status "verification_status";
    v_post_deleted TIMESTAMPTZ;
BEGIN
    SELECT "role", "is_active" INTO v_role, v_active FROM "users" WHERE "id" = NEW.consultant_id;
    IF NOT FOUND OR v_active IS NOT TRUE OR v_role <> 'CONSULTANT' THEN
        RAISE EXCEPTION 'Only an active CONSULTANT account can confirm a disease (user_id=%)', NEW.consultant_id
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT "status"
    INTO v_latest_status
    FROM "consultant_verification_requests"
    WHERE "consultant_id" = NEW.consultant_id
    ORDER BY "submitted_at" DESC
    LIMIT 1;

    IF v_latest_status IS DISTINCT FROM 'APPROVED' THEN
        RAISE EXCEPTION 'Consultant % is not currently verified (status=%)', NEW.consultant_id, COALESCE(v_latest_status::TEXT, 'NOT_SUBMITTED')
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT "deleted_at" INTO v_post_deleted FROM "posts" WHERE "id" = NEW.post_id;
    IF NOT FOUND OR v_post_deleted IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot confirm a missing or soft-deleted post (post_id=%)', NEW.post_id
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_confirmations_validate_consultant"
BEFORE INSERT ON "consultant_confirmations"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_consultant_confirmation"();

-- Validate ADMIN role on moderation_actions and post_reports review
CREATE OR REPLACE FUNCTION "fn_validate_admin_actor"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_admin_id UUID;
    v_role "user_role";
BEGIN
    IF TG_TABLE_NAME = 'moderation_actions' THEN
        v_admin_id := NEW.admin_id;
    ELSE
        v_admin_id := NEW.reviewed_by_admin_id;
        IF v_admin_id IS NULL THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT "role" INTO v_role FROM "users" WHERE "id" = v_admin_id;
    IF v_role IS DISTINCT FROM 'ADMIN' THEN
        RAISE EXCEPTION 'Only ADMIN accounts can perform moderation or report review (user_id=%)', v_admin_id
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_moderation_validate_admin"
BEFORE INSERT ON "moderation_actions"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_admin_actor"();

CREATE TRIGGER "trg_post_reports_validate_admin"
BEFORE INSERT OR UPDATE OF "reviewed_by_admin_id" ON "post_reports"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_admin_actor"();

-- Helper function for atomic consultant confirmation workflow
CREATE OR REPLACE FUNCTION "fn_confirm_post_disease"(
    "p_post_id" UUID,
    "p_consultant_id" UUID,
    "p_disease_id" UUID,
    "p_remarks" TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_old_status "post_status";
    v_confirmation_id UUID;
BEGIN
    SELECT "status"
    INTO v_old_status
    FROM "posts"
    WHERE "id" = p_post_id
      AND "deleted_at" IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active post % not found', p_post_id
            USING ERRCODE = 'no_data_found';
    END IF;

    -- Retire any previous current confirmation while preserving history
    UPDATE "consultant_confirmations"
    SET "is_current" = FALSE,
        "invalidated_at" = NOW(),
        "invalidation_reason" = 'Superseded by new consultant confirmation'
    WHERE "post_id" = p_post_id
      AND "is_current" = TRUE;

    INSERT INTO "consultant_confirmations" ("post_id", "consultant_id", "disease_id", "remarks", "is_current")
    VALUES (p_post_id, p_consultant_id, p_disease_id, p_remarks, TRUE)
    RETURNING "id" INTO v_confirmation_id;

    UPDATE "posts"
    SET "status" = 'CONFIRMED',
        "updated_at" = NOW()
    WHERE "id" = p_post_id;

    INSERT INTO "post_status_history" ("post_id", "old_status", "new_status", "changed_by_user_id", "reason")
    VALUES (p_post_id, v_old_status, 'CONFIRMED', p_consultant_id, COALESCE(p_remarks, 'Consultant confirmed disease'));

    RETURN v_confirmation_id;
END;
$$;

-- ============================================================================
-- 4. VIEWS FOR MAP STATISTICS & ACTIVE POSTS
-- ============================================================================

CREATE OR REPLACE VIEW "v_active_posts" AS
SELECT
    p."id",
    p."author_id",
    u."name" AS "author_name",
    u."role" AS "author_role",
    p."crop_id",
    c."name" AS "crop_name",
    d."division_id",
    dv."name" AS "division_name",
    p."district_id",
    d."name" AS "district_name",
    p."upazila_id",
    up."name" AS "upazila_name",
    p."description",
    p."status",
    CASE
        WHEN p."status" = 'CONFIRMED' THEN 'CONFIRMED'
        ELSE 'SUSPECTED'
    END AS "map_category",
    cc."id" AS "active_confirmation_id",
    cc."disease_id" AS "confirmed_disease_id",
    dis."name" AS "confirmed_disease_name",
    cc."consultant_id" AS "confirmed_by_consultant_id",
    cc."remarks" AS "confirmation_remarks",
    cc."confirmed_at",
    p."created_at",
    p."updated_at"
FROM "posts" p
JOIN "users" u ON u."id" = p."author_id"
JOIN "crops" c ON c."id" = p."crop_id"
JOIN "districts" d ON d."id" = p."district_id"
JOIN "divisions" dv ON dv."id" = d."division_id"
JOIN "upazilas" up ON up."id" = p."upazila_id"
LEFT JOIN "consultant_confirmations" cc
    ON cc."post_id" = p."id"
   AND cc."is_current" = TRUE
LEFT JOIN "diseases" dis ON dis."id" = cc."disease_id"
WHERE p."deleted_at" IS NULL
  AND p."is_hidden" = FALSE;

CREATE OR REPLACE VIEW "v_map_statistics_by_district" AS
SELECT
    dv."id" AS "division_id",
    dv."name" AS "division_name",
    d."id" AS "district_id",
    d."name" AS "district_name",
    COUNT(p."id") AS "total_reports",
    COUNT(p."id") FILTER (WHERE p."status" IN ('SUSPECTED', 'REVIEW_REQUIRED')) AS "suspected_count",
    COUNT(p."id") FILTER (WHERE p."status" = 'CONFIRMED') AS "confirmed_count"
FROM "districts" d
JOIN "divisions" dv ON dv."id" = d."division_id"
LEFT JOIN "posts" p
    ON p."district_id" = d."id"
   AND p."deleted_at" IS NULL
   AND p."is_hidden" = FALSE
GROUP BY dv."id", dv."name", d."id", d."name";

CREATE OR REPLACE VIEW "v_map_statistics_by_upazila" AS
SELECT
    dv."id" AS "division_id",
    dv."name" AS "division_name",
    d."id" AS "district_id",
    d."name" AS "district_name",
    up."id" AS "upazila_id",
    up."name" AS "upazila_name",
    COUNT(p."id") AS "total_reports",
    COUNT(p."id") FILTER (WHERE p."status" IN ('SUSPECTED', 'REVIEW_REQUIRED')) AS "suspected_count",
    COUNT(p."id") FILTER (WHERE p."status" = 'CONFIRMED') AS "confirmed_count"
FROM "upazilas" up
JOIN "districts" d ON d."id" = up."district_id"
JOIN "divisions" dv ON dv."id" = d."division_id"
LEFT JOIN "posts" p
    ON p."upazila_id" = up."id"
   AND p."deleted_at" IS NULL
   AND p."is_hidden" = FALSE
GROUP BY dv."id", dv."name", d."id", d."name", up."id", up."name";
