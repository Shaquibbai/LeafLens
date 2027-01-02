-- LeafLens Database Verification Script (psql & pgAdmin 4 compatible)
-- Tests:
--   1. Role creation: FARMER, CONSULTANT, ADMIN
--   2. Role-locked profile tables (rejects cross-role inserts)
--   3. Registration validation (optional email, BD phone normalization, location hierarchy, main crops)
--   4. Unified Login lookup by email AND phone (local & E.164, NO OTP)
--   5. Login session tracking (user_sessions)
--   6. Forgot-password recovery (OTP -> Reset Token -> fn_complete_password_reset -> session revocation)
--   7. Type-ahead prefix search on divisions/districts/upazilas
--   8. Posts (FARMER/CONSULTANT only, non-binary post_images 1..3), comments, and
--      filters by location, crop, and verified consultant comment
--
-- Usage:
--   psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/verify.sql

BEGIN;

DO $$
DECLARE
    v_div_id UUID;
    v_dist_id UUID;
    v_upz_id UUID;
    v_other_dist_id UUID;
    v_crop_id UUID;
    v_admin_id UUID;
    v_farmer_id UUID;
    v_consultant_id UUID;
    v_session_id UUID;
    v_otp_id UUID;
    v_token_id UUID;
    v_reset_user_id UUID;
    v_login_row RECORD;
    v_failed BOOLEAN;
    v_session_version INT;
    v_revoked_at TIMESTAMPTZ;
    v_suggestion_count INT;
    v_post_id UUID;
    v_comment_id UUID;
    v_farmer_comment_id UUID;
    v_reply_id UUID;
    v_has_verified BOOLEAN;
    v_filter_count INT;
    v_like_count INT;
    v_star_count INT;
    v_total_stars INT;
    v_report_count INT;
    v_is_banned BOOLEAN;
    v_top_comment_id UUID;
    v_farmer2_id UUID;
    v_app_id UUID;
    v_expertise_count INT;
    v_doc_count INT;
BEGIN
    -- Pick a valid seeded hierarchy: Division -> District -> Upazila
    SELECT u."id", d."id", d."division_id"
    INTO v_upz_id, v_dist_id, v_div_id
    FROM "upazilas" u
    JOIN "districts" d ON d."id" = u."district_id"
    WHERE d."name" = 'Gazipur'
    LIMIT 1;

    IF v_upz_id IS NULL THEN
        RAISE EXCEPTION 'Seed data missing: run backend/db/seed.sql first';
    END IF;

    SELECT "id" INTO v_other_dist_id
    FROM "districts"
    WHERE "division_id" <> v_div_id
    LIMIT 1;

    SELECT "id" INTO v_crop_id FROM "crops" WHERE "name" IN ('Rice', 'Rice (Paddy)') LIMIT 1;

    -- 1. Create ADMIN (location nullable)
    INSERT INTO "users" ("role", "full_name", "email", "phone_number", "password_hash")
    VALUES ('ADMIN', 'Smoke Admin', '  Smoke.Admin@LeafLens.LOCAL  ', '01700000001', '$2b$10$smoke_admin_hash')
    RETURNING "id" INTO v_admin_id;

    INSERT INTO "admin_profiles" ("user_id", "is_super_admin")
    VALUES (v_admin_id, TRUE);

    -- 2. Create FARMER with optional email omitted & local phone format (normalized by trigger)
    INSERT INTO "users" (
        "role", "full_name", "email", "phone_number", "password_hash",
        "division_id", "district_id", "upazila_id"
    )
    VALUES (
        'FARMER', '  Smoke Farmer  ', '   ', '01700000002', '$2b$10$smoke_farmer_hash',
        v_div_id, v_dist_id, v_upz_id
    )
    RETURNING "id" INTO v_farmer_id;

    INSERT INTO "farmer_profiles" ("user_id") VALUES (v_farmer_id);

    IF v_crop_id IS NOT NULL THEN
        INSERT INTO "user_main_crops" ("user_id", "crop_id") VALUES (v_farmer_id, v_crop_id);
    END IF;

    -- 3. Create CONSULTANT (PENDING), submit verification application with document & crop expertise, then approve as ADMIN
    INSERT INTO "users" (
        "role", "full_name", "email", "phone_number", "password_hash",
        "division_id", "district_id", "upazila_id"
    )
    VALUES (
        'CONSULTANT', 'Smoke Consultant', 'consultant@leaflens.local', '8801700000003', '$2b$10$smoke_consultant_hash',
        v_div_id, v_dist_id, v_upz_id
    )
    RETURNING "id" INTO v_consultant_id;

    INSERT INTO "consultant_profiles" ("user_id", "designation", "organization")
    VALUES (v_consultant_id, 'Upazila Agriculture Officer', 'DAE');

    INSERT INTO "consultant_verification_applications" (
        "consultant_id", "full_name", "email", "phone_number",
        "division_id", "district_id", "upazila_id",
        "qualification", "designation", "organization",
        "experience_years", "experience_summary"
    )
    VALUES (
        v_consultant_id, '  Smoke Consultant  ', 'CONSULTANT@LeafLens.LOCAL', '01700000003',
        v_div_id, v_dist_id, v_upz_id,
        'BSc Agriculture, BAU', 'Upazila Agriculture Officer', 'DAE',
        6, '6 years advising paddy and potato farmers'
    )
    RETURNING "id" INTO v_app_id;

    INSERT INTO "consultant_application_documents" (
        "application_id", "document_type", "storage_key", "document_url",
        "original_filename", "mime_type", "file_size"
    )
    VALUES (
        v_app_id, 'DEGREE_CERTIFICATE',
        'applications/' || v_app_id || '/degree.pdf',
        '/uploads/applications/' || v_app_id || '/degree.pdf',
        'bau_degree.pdf', 'application/pdf', 245000
    );

    INSERT INTO "consultant_application_crops" ("application_id", "crop_id")
    VALUES (v_app_id, v_crop_id);

    SET CONSTRAINTS
        "trg_cva_enforce_document_count",
        "trg_cad_enforce_document_count",
        "trg_cva_enforce_crop_count",
        "trg_cac_enforce_crop_count"
    IMMEDIATE;

    -- Duplicate PENDING application by same consultant must fail
    v_failed := FALSE;
    BEGIN
        INSERT INTO "consultant_verification_applications" (
            "consultant_id", "full_name", "email", "phone_number",
            "division_id", "district_id", "upazila_id",
            "qualification", "experience_years"
        )
        VALUES (
            v_consultant_id, 'Smoke Consultant', 'consultant@leaflens.local', '01700000003',
            v_div_id, v_dist_id, v_upz_id,
            'MSc Agronomy', 7
        );
    EXCEPTION WHEN unique_violation THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected duplicate PENDING consultant application to fail';
    END IF;

    -- Verify admin view surfaces document count & crop expertise
    SELECT "document_count", COALESCE(ARRAY_LENGTH("expertise_crops", 1), 0)
    INTO v_doc_count, v_expertise_count
    FROM "v_admin_consultant_applications"
    WHERE "application_id" = v_app_id;

    IF v_doc_count <> 1 OR v_expertise_count <> 1 THEN
        RAISE EXCEPTION 'Expected v_admin_consultant_applications doc_count=1, expertise=1, got % / %',
            v_doc_count, v_expertise_count;
    END IF;

    -- Approve via atomic admin helper
    PERFORM "fn_admin_review_consultant_application"(
        v_app_id, v_admin_id, 'APPROVED', 'Verified during smoke test'
    );

    SELECT COUNT(*) INTO v_expertise_count
    FROM "consultant_crop_expertise"
    WHERE "consultant_id" = v_consultant_id AND "crop_id" = v_crop_id;

    IF v_expertise_count <> 1 THEN
        RAISE EXCEPTION 'Expected consultant_crop_expertise to be populated on approval';
    END IF;

    -- Verify review log & verified_consultants registry populated
    SELECT COUNT(*) INTO v_doc_count
    FROM "consultant_application_reviews"
    WHERE "application_id" = v_app_id
      AND "admin_id" = v_admin_id
      AND "decision" = 'APPROVED';

    IF v_doc_count <> 1 THEN
        RAISE EXCEPTION 'Expected APPROVED row in consultant_application_reviews';
    END IF;

    SELECT COUNT(*) INTO v_doc_count
    FROM "verified_consultants"
    WHERE "consultant_id" = v_consultant_id
      AND "approved_application_id" = v_app_id
      AND "experience_years" = 6;

    IF v_doc_count <> 1 THEN
        RAISE EXCEPTION 'Expected approved consultant to be added to verified_consultants';
    END IF;

    -- 4. Verify cross-role profile insert is rejected
    v_failed := FALSE;
    BEGIN
        INSERT INTO "consultant_profiles" ("user_id") VALUES (v_farmer_id);
    EXCEPTION WHEN foreign_key_violation THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected cross-role insert into consultant_profiles to fail';
    END IF;

    -- 5. Verify mismatched Division/District/Upazila is rejected
    v_failed := FALSE;
    BEGIN
        INSERT INTO "users" (
            "role", "full_name", "phone_number", "password_hash",
            "division_id", "district_id", "upazila_id"
        )
        VALUES (
            'FARMER', 'Bad Location', '01700000099', '$2b$10$hash',
            v_div_id, v_other_dist_id, v_upz_id
        );
    EXCEPTION WHEN foreign_key_violation THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected mismatched division/district/upazila insert to fail';
    END IF;

    -- 6. Verify unified login lookup by email AND by local phone (no OTP)
    SELECT * INTO v_login_row FROM "fn_find_user_for_login"('smoke.admin@leaflens.local');
    IF v_login_row."id" IS DISTINCT FROM v_admin_id THEN
        RAISE EXCEPTION 'Login lookup by email failed';
    END IF;

    SELECT * INTO v_login_row FROM "fn_find_user_for_login"('01700000002');
    IF v_login_row."id" IS DISTINCT FROM v_farmer_id OR v_login_row."email" IS NOT NULL THEN
        RAISE EXCEPTION 'Login lookup by local phone failed or blank email not normalized to NULL';
    END IF;

    SELECT * INTO v_login_row FROM "fn_find_user_for_login"('+8801700000003');
    IF v_login_row."id" IS DISTINCT FROM v_consultant_id
       OR v_login_row."consultant_verification_status" <> 'APPROVED' THEN
        RAISE EXCEPTION 'Login lookup for approved consultant failed';
    END IF;

    -- 7. Verify session creation & forgot-password OTP recovery flow
    INSERT INTO "user_sessions" ("user_id", "refresh_token_hash", "session_version", "expires_at")
    VALUES (v_farmer_id, 'sha256_refresh_token_smoke', 1, NOW() + INTERVAL '7 days')
    RETURNING "id" INTO v_session_id;

    INSERT INTO "password_reset_otps" (
        "user_id", "channel", "destination", "otp_hash",
        "expires_at", "resend_available_at"
    )
    VALUES (
        v_farmer_id, 'PHONE', '+8801700000002', 'sha256_otp_smoke',
        NOW() + INTERVAL '5 minutes', NOW() + INTERVAL '60 seconds'
    )
    RETURNING "id" INTO v_otp_id;

    UPDATE "password_reset_otps"
    SET "verified_at" = NOW()
    WHERE "id" = v_otp_id;

    INSERT INTO "password_reset_tokens" ("user_id", "otp_id", "token_hash", "expires_at")
    VALUES (v_farmer_id, v_otp_id, 'sha256_reset_token_smoke', NOW() + INTERVAL '10 minutes')
    RETURNING "id" INTO v_token_id;

    v_reset_user_id := "fn_complete_password_reset"('sha256_reset_token_smoke', '$2b$10$new_password_hash');

    IF v_reset_user_id IS DISTINCT FROM v_farmer_id THEN
        RAISE EXCEPTION 'fn_complete_password_reset returned unexpected user_id';
    END IF;

    SELECT "session_version" INTO v_session_version FROM "users" WHERE "id" = v_farmer_id;
    SELECT "revoked_at" INTO v_revoked_at FROM "user_sessions" WHERE "id" = v_session_id;

    IF v_session_version <> 2 OR v_revoked_at IS NULL THEN
        RAISE EXCEPTION 'Expected session_version=2 and revoked session after password reset';
    END IF;

    -- 8. Verify type-ahead prefix suggestion query on districts
    SELECT COUNT(*) INTO v_suggestion_count
    FROM "districts"
    WHERE "division_id" = v_div_id
      AND LOWER("name") LIKE 'gaz%';

    IF v_suggestion_count < 1 THEN
        RAISE EXCEPTION 'Type-ahead district lookup returned 0 matches for gaz%';
    END IF;

    -- 9. Verify ADMIN cannot create a post
    v_failed := FALSE;
    BEGIN
        INSERT INTO "posts" ("author_id", "crop_id", "division_id", "district_id", "upazila_id", "description")
        VALUES (v_admin_id, v_crop_id, v_div_id, v_dist_id, v_upz_id, 'Admin should not post');
    EXCEPTION WHEN raise_exception THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected ADMIN post creation to fail';
    END IF;

    -- 10. Create post (FARMER) with non-binary image metadata & verify 1..3 constraint
    INSERT INTO "posts" ("author_id", "crop_id", "division_id", "district_id", "upazila_id", "description")
    VALUES (v_farmer_id, v_crop_id, v_div_id, v_dist_id, v_upz_id, 'Yellow spots on rice leaves')
    RETURNING "id" INTO v_post_id;

    INSERT INTO "post_images" (
        "post_id", "storage_key", "image_url", "original_filename",
        "mime_type", "file_size", "display_order"
    )
    VALUES (
        v_post_id, 'posts/' || v_post_id || '/1.jpg',
        '/uploads/posts/' || v_post_id || '/1.jpg', 'leaf.jpg',
        'image/jpeg', 124500, 1
    );

    SET CONSTRAINTS "trg_posts_enforce_image_count", "trg_post_images_enforce_count" IMMEDIATE;

    -- 11. Verify comment from APPROVED consultant flips flags & sorts on top
    INSERT INTO "comments" ("post_id", "author_id", "body")
    VALUES (v_post_id, v_farmer_id, 'Anyone else seeing this in Gazipur?')
    RETURNING "id" INTO v_farmer_comment_id;

    INSERT INTO "comments" ("post_id", "author_id", "body")
    VALUES (v_post_id, v_consultant_id, 'Looks like early Rice Blast; inspect lower leaves.')
    RETURNING "id" INTO v_comment_id;

    SELECT "has_verified_consultant_comment" INTO v_has_verified
    FROM "posts" WHERE "id" = v_post_id;

    IF v_has_verified IS NOT TRUE THEN
        RAISE EXCEPTION 'Expected has_verified_consultant_comment=TRUE after verified consultant comment';
    END IF;

    -- Verify top-level ordering puts verified consultant comment first
    SELECT "id" INTO v_top_comment_id
    FROM "comments"
    WHERE "post_id" = v_post_id
      AND "parent_comment_id" IS NULL
      AND "deleted_at" IS NULL
    ORDER BY "is_verified_consultant" DESC, "created_at" ASC
    LIMIT 1;

    IF v_top_comment_id IS DISTINCT FROM v_comment_id THEN
        RAISE EXCEPTION 'Expected verified consultant comment to be sorted first';
    END IF;

    -- 11b. Second farmer for testing replies, likes, stars, and reporting
    INSERT INTO "users" (
        "role", "full_name", "phone_number", "password_hash",
        "division_id", "district_id", "upazila_id"
    )
    VALUES ('FARMER', 'Second Farmer', '01700000004', '$2b$10$hash', v_div_id, v_dist_id, v_upz_id)
    RETURNING "id" INTO v_farmer2_id;
    INSERT INTO "farmer_profiles" ("user_id") VALUES (v_farmer2_id);

    -- Likes update comment.like_count
    INSERT INTO "comment_likes" ("comment_id", "user_id") VALUES (v_comment_id, v_farmer_id);
    INSERT INTO "comment_likes" ("comment_id", "user_id") VALUES (v_comment_id, v_farmer2_id);
    SELECT "like_count" INTO v_like_count FROM "comments" WHERE "id" = v_comment_id;
    IF v_like_count <> 2 THEN
        RAISE EXCEPTION 'Expected like_count=2, got %', v_like_count;
    END IF;

    -- Stars: allowed on verified consultant comment only; updates comment & consultant profile
    INSERT INTO "comment_stars" ("comment_id", "user_id", "consultant_id")
    VALUES (v_comment_id, v_farmer_id, v_consultant_id);
    SELECT "star_count" INTO v_star_count FROM "comments" WHERE "id" = v_comment_id;
    SELECT "total_stars" INTO v_total_stars FROM "consultant_profiles" WHERE "user_id" = v_consultant_id;
    IF v_star_count <> 1 OR v_total_stars <> 1 THEN
        RAISE EXCEPTION 'Expected star_count=1 and total_stars=1, got % / %', v_star_count, v_total_stars;
    END IF;

    SELECT "total_stars" INTO v_total_stars FROM "verified_consultants" WHERE "consultant_id" = v_consultant_id;
    IF v_total_stars <> 1 THEN
        RAISE EXCEPTION 'Expected verified_consultants.total_stars=1, got %', v_total_stars;
    END IF;

    -- Starring a non-verified farmer comment must fail
    v_failed := FALSE;
    BEGIN
        INSERT INTO "comment_stars" ("comment_id", "user_id", "consultant_id")
        VALUES (v_farmer_comment_id, v_farmer2_id, v_consultant_id);
    EXCEPTION WHEN raise_exception THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected starring non-verified comment to fail';
    END IF;

    -- Replies: non-owner cannot reply to verified consultant comment
    v_failed := FALSE;
    BEGIN
        INSERT INTO "comments" ("post_id", "author_id", "parent_comment_id", "body")
        VALUES (v_post_id, v_farmer2_id, v_comment_id, 'Unauthorized reply');
    EXCEPTION WHEN raise_exception THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected non-owner reply to fail';
    END IF;

    -- Post owner CAN reply under verified consultant comment
    INSERT INTO "comments" ("post_id", "author_id", "parent_comment_id", "body")
    VALUES (v_post_id, v_farmer_id, v_comment_id, 'Thank you, I will inspect the lower leaves!')
    RETURNING "id" INTO v_reply_id;

    -- 12. Filter by location + crop + verified consultant comment
    SELECT COUNT(*) INTO v_filter_count
    FROM "posts"
    WHERE "deleted_at" IS NULL
      AND "division_id" = v_div_id
      AND "district_id" = v_dist_id
      AND "upazila_id" = v_upz_id
      AND "crop_id" = v_crop_id
      AND "has_verified_consultant_comment" = TRUE;

    IF v_filter_count < 1 THEN
        RAISE EXCEPTION 'Filtered post query returned 0 matches';
    END IF;

    -- 13. Soft-deleting verified consultant comment clears post flag AND consultant total_stars
    UPDATE "comments" SET "deleted_at" = NOW() WHERE "id" = v_comment_id;

    SELECT "has_verified_consultant_comment" INTO v_has_verified
    FROM "posts" WHERE "id" = v_post_id;
    SELECT "total_stars" INTO v_total_stars
    FROM "consultant_profiles" WHERE "user_id" = v_consultant_id;

    IF v_has_verified IS NOT FALSE OR v_total_stars <> 0 THEN
        RAISE EXCEPTION 'Expected flag=FALSE and total_stars=0 after soft-deleting verified comment';
    END IF;

    SELECT "total_stars" INTO v_total_stars FROM "verified_consultants" WHERE "consultant_id" = v_consultant_id;
    IF v_total_stars <> 0 THEN
        RAISE EXCEPTION 'Expected verified_consultants.total_stars=0 after soft-deleting verified comment';
    END IF;

    -- 14. Post & user reporting + admin views + remove post & ban user
    INSERT INTO "post_reports" ("post_id", "reporter_id", "reason")
    VALUES (v_post_id, v_farmer2_id, 'Misleading image');
    INSERT INTO "post_reports" ("post_id", "reporter_id", "reason")
    VALUES (v_post_id, v_consultant_id, 'Duplicate report');

    SELECT "total_reports" INTO v_report_count
    FROM "v_admin_reported_posts" WHERE "post_id" = v_post_id;
    IF v_report_count <> 2 THEN
        RAISE EXCEPTION 'Expected v_admin_reported_posts total_reports=2, got %', v_report_count;
    END IF;

    INSERT INTO "user_reports" ("reported_user_id", "reporter_id", "reason")
    VALUES (v_farmer2_id, v_farmer_id, 'Spam behavior');

    SELECT "total_reports" INTO v_report_count
    FROM "v_admin_reported_users" WHERE "user_id" = v_farmer2_id;
    IF v_report_count <> 1 THEN
        RAISE EXCEPTION 'Expected v_admin_reported_users total_reports=1, got %', v_report_count;
    END IF;

    PERFORM "fn_admin_remove_reported_post"(v_post_id, v_admin_id, 'Confirmed misleading report');

    SELECT COUNT(*) INTO v_filter_count
    FROM "posts"
    WHERE "id" = v_post_id
      AND "deleted_at" IS NOT NULL
      AND "deleted_by" = 'MODERATION';
    IF v_filter_count <> 1 THEN
        RAISE EXCEPTION 'Expected MODERATION soft-delete state on post';
    END IF;

    PERFORM "fn_admin_ban_reported_user"(v_farmer2_id, v_admin_id, 'Repeated spam reports');
    SELECT "is_banned" INTO v_is_banned FROM "users" WHERE "id" = v_farmer2_id;
    IF v_is_banned IS NOT TRUE THEN
        RAISE EXCEPTION 'Expected farmer2 to be banned';
    END IF;

    -- Banned user cannot comment
    v_failed := FALSE;
    BEGIN
        INSERT INTO "comments" ("post_id", "author_id", "body")
        VALUES (v_post_id, v_farmer2_id, 'Banned comment');
    EXCEPTION WHEN raise_exception THEN
        v_failed := TRUE;
    END;
    IF NOT v_failed THEN
        RAISE EXCEPTION 'Expected banned user comment to fail';
    END IF;

    RAISE NOTICE 'LeafLens database smoke test PASSED (admin=%, farmer=%, consultant=%, post=%, reply=%)',
        v_admin_id, v_farmer_id, v_consultant_id, v_post_id, v_reply_id;
END
$$;

ROLLBACK;

-- Reference counts check
SELECT 'divisions' AS table_name, COUNT(*) AS row_count FROM "divisions"
UNION ALL
SELECT 'districts', COUNT(*) FROM "districts"
UNION ALL
SELECT 'upazilas', COUNT(*) FROM "upazilas"
UNION ALL
SELECT 'crops', COUNT(*) FROM "crops";
