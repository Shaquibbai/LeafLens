-- LeafLens Database Verification Script (pgAdmin 4 & psql compatible)
-- Runs a rolled-back workflow smoke test, then displays seeded reference counts.

-- 1. End-to-end transactional workflow smoke test (rolled back cleanly)
BEGIN;

DO $$
DECLARE
    v_admin_id UUID;
    v_farmer_id UUID;
    v_consultant_id UUID;
    v_req_id UUID;
    v_crop_id UUID;
    v_district_id UUID;
    v_upazila_id UUID;
    v_disease_id UUID;
    v_post_id UUID;
    v_image_id UUID;
    v_conf_id UUID;
    v_status "post_status";
    v_is_current BOOLEAN;
    v_suspected BIGINT;
    v_confirmed BIGINT;
BEGIN
    INSERT INTO "users" ("name", "email", "password_hash", "role")
    VALUES ('Smoke Admin', 'smoke_admin@leaflens.local', 'hash', 'ADMIN')
    RETURNING "id" INTO v_admin_id;

    INSERT INTO "users" ("name", "email", "password_hash", "role")
    VALUES ('Smoke Farmer', 'smoke_farmer@leaflens.local', 'hash', 'FARMER')
    RETURNING "id" INTO v_farmer_id;

    INSERT INTO "users" ("name", "email", "password_hash", "role")
    VALUES ('Smoke Consultant', 'smoke_consultant@leaflens.local', 'hash', 'CONSULTANT')
    RETURNING "id" INTO v_consultant_id;

    -- Submit & approve consultant verification
    INSERT INTO "consultant_verification_requests" ("consultant_id", "status", "credentials_summary")
    VALUES (v_consultant_id, 'PENDING', 'BSc Agriculture')
    RETURNING "id" INTO v_req_id;

    UPDATE "consultant_verification_requests"
    SET "status" = 'APPROVED',
        "reviewed_at" = NOW(),
        "reviewed_by_admin_id" = v_admin_id,
        "review_remarks" = 'Verified'
    WHERE "id" = v_req_id;

    -- Pick seeded crop, district, upazila, disease
    SELECT "id" INTO v_crop_id FROM "crops" WHERE "name" = 'Rice (Paddy)';
    SELECT "id" INTO v_district_id FROM "districts" WHERE "name" = 'Gazipur';
    SELECT "id" INTO v_upazila_id FROM "upazilas" WHERE "district_id" = v_district_id LIMIT 1;
    SELECT "id" INTO v_disease_id FROM "diseases" WHERE "crop_id" = v_crop_id LIMIT 1;

    -- Create post + 1 image + initial status history
    INSERT INTO "posts" ("author_id", "crop_id", "district_id", "upazila_id", "description")
    VALUES (v_farmer_id, v_crop_id, v_district_id, v_upazila_id, 'Yellow leaves spotted')
    RETURNING "id" INTO v_post_id;

    INSERT INTO "post_images" ("post_id", "image_data", "mime_type", "file_size", "display_order")
    VALUES (v_post_id, decode('FFD8FFE0', 'hex'), 'image/jpeg', 4, 1)
    RETURNING "id" INTO v_image_id;

    INSERT INTO "post_status_history" ("post_id", "old_status", "new_status", "changed_by_user_id", "reason")
    VALUES (v_post_id, NULL, 'SUSPECTED', v_farmer_id, 'Initial submission');

    -- Check map view counts before confirmation
    SELECT "suspected_count", "confirmed_count"
    INTO v_suspected, v_confirmed
    FROM "v_map_statistics_by_district"
    WHERE "district_id" = v_district_id;

    IF v_suspected < 1 THEN
        RAISE EXCEPTION 'Expected suspected_count >= 1, got %', v_suspected;
    END IF;

    -- Verified consultant confirms disease
    v_conf_id := "fn_confirm_post_disease"(v_post_id, v_consultant_id, v_disease_id, 'Consistent with Rice Blast');

    SELECT "status" INTO v_status FROM "posts" WHERE "id" = v_post_id;
    IF v_status <> 'CONFIRMED' THEN
        RAISE EXCEPTION 'Expected post status CONFIRMED, got %', v_status;
    END IF;

    -- Changing an image on a CONFIRMED post must invalidate confirmation and move post to REVIEW_REQUIRED
    INSERT INTO "post_images" ("post_id", "image_data", "mime_type", "file_size", "display_order")
    VALUES (v_post_id, decode('89504E47', 'hex'), 'image/png', 4, 2);

    SELECT "status" INTO v_status FROM "posts" WHERE "id" = v_post_id;
    SELECT "is_current" INTO v_is_current FROM "consultant_confirmations" WHERE "id" = v_conf_id;

    IF v_status <> 'REVIEW_REQUIRED' OR v_is_current IS NOT FALSE THEN
        RAISE EXCEPTION 'Expected REVIEW_REQUIRED and invalidated confirmation, got status=%, is_current=%', v_status, v_is_current;
    END IF;

    RAISE NOTICE 'LeafLens DB smoke test passed (post_id=%, confirmation_id=%)', v_post_id, v_conf_id;
END
$$;

ROLLBACK;

-- 2. Display seeded reference counts (appears in pgAdmin 4 Data Output)
SELECT 'divisions' AS table_name, COUNT(*) AS row_count FROM "divisions"
UNION ALL
SELECT 'districts', COUNT(*) FROM "districts"
UNION ALL
SELECT 'upazilas', COUNT(*) FROM "upazilas"
UNION ALL
SELECT 'crops', COUNT(*) FROM "crops"
UNION ALL
SELECT 'diseases', COUNT(*) FROM "diseases";
