-- LeafLens Database Reset Script (database branch)
-- Clears ALL existing tables, views, triggers, functions, and enum types
-- in the public schema before creating the new PostgreSQL schema.
--
-- WARNING: Destructive! Development/rebuild use only.
-- Usage:
--   psql -h localhost -p 5433 -U leaflens_user -d leaflens -v ON_ERROR_STOP=1 -f backend/db/reset_database.sql

BEGIN;

-- Drop old views (if present)
DROP VIEW IF EXISTS "v_admin_consultant_applications" CASCADE;
DROP VIEW IF EXISTS "v_admin_reported_users" CASCADE;
DROP VIEW IF EXISTS "v_admin_reported_posts" CASCADE;
DROP VIEW IF EXISTS "v_map_statistics_by_upazila" CASCADE;
DROP VIEW IF EXISTS "v_map_statistics_by_district" CASCADE;
DROP VIEW IF EXISTS "v_active_posts" CASCADE;

-- Drop old & current tables (triggers attached to tables drop automatically)
DROP TABLE IF EXISTS "verified_consultants" CASCADE;
DROP TABLE IF EXISTS "consultant_application_reviews" CASCADE;
DROP TABLE IF EXISTS "consultant_crop_expertise" CASCADE;
DROP TABLE IF EXISTS "consultant_application_crops" CASCADE;
DROP TABLE IF EXISTS "consultant_application_documents" CASCADE;
DROP TABLE IF EXISTS "consultant_verification_applications" CASCADE;
DROP TABLE IF EXISTS "admin_moderation_actions" CASCADE;
DROP TABLE IF EXISTS "user_reports" CASCADE;
DROP TABLE IF EXISTS "comment_stars" CASCADE;
DROP TABLE IF EXISTS "comment_likes" CASCADE;
DROP TABLE IF EXISTS "password_reset_tokens" CASCADE;
DROP TABLE IF EXISTS "password_reset_otps" CASCADE;
DROP TABLE IF EXISTS "user_sessions" CASCADE;
DROP TABLE IF EXISTS "user_main_crops" CASCADE;
DROP TABLE IF EXISTS "admin_profiles" CASCADE;
DROP TABLE IF EXISTS "consultant_profiles" CASCADE;
DROP TABLE IF EXISTS "farmer_profiles" CASCADE;
DROP TABLE IF EXISTS "audit_logs" CASCADE;
DROP TABLE IF EXISTS "moderation_actions" CASCADE;
DROP TABLE IF EXISTS "post_reports" CASCADE;
DROP TABLE IF EXISTS "post_status_history" CASCADE;
DROP TABLE IF EXISTS "consultant_confirmations" CASCADE;
DROP TABLE IF EXISTS "comments" CASCADE;
DROP TABLE IF EXISTS "post_images" CASCADE;
DROP TABLE IF EXISTS "posts" CASCADE;
DROP TABLE IF EXISTS "diseases" CASCADE;
DROP TABLE IF EXISTS "crops" CASCADE;
DROP TABLE IF EXISTS "upazilas" CASCADE;
DROP TABLE IF EXISTS "districts" CASCADE;
DROP TABLE IF EXISTS "divisions" CASCADE;
DROP TABLE IF EXISTS "consultant_verification_requests" CASCADE;
DROP TABLE IF EXISTS "users" CASCADE;

-- Drop old & current helper/trigger functions
DROP FUNCTION IF EXISTS "fn_sync_verified_consultant_active"() CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_verified_consultant_stars"() CASCADE;
DROP FUNCTION IF EXISTS "fn_admin_review_consultant_application"(UUID, UUID, "consultant_verification_status", TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_enforce_application_crop_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_enforce_application_document_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_normalize_consultant_application"() CASCADE;
DROP FUNCTION IF EXISTS "fn_admin_ban_reported_user"(UUID, UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_admin_remove_reported_post"(UUID, UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_post_report_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_user_report_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_validate_admin_actor"() CASCADE;
DROP FUNCTION IF EXISTS "fn_validate_report_reviewer"() CASCADE;
DROP FUNCTION IF EXISTS "fn_prevent_self_post_report"() CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_comment_star_counts"() CASCADE;
DROP FUNCTION IF EXISTS "fn_validate_comment_star"() CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_comment_like_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_validate_comment_and_reply"() CASCADE;
DROP FUNCTION IF EXISTS "fn_refresh_consultant_total_stars"(UUID) CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_verified_comment_on_consultant"() CASCADE;
DROP FUNCTION IF EXISTS "fn_sync_verified_comment_on_comment"() CASCADE;
DROP FUNCTION IF EXISTS "fn_refresh_post_verified_comment"(UUID) CASCADE;
DROP FUNCTION IF EXISTS "fn_enforce_post_image_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_delete_own_post"(UUID, UUID) CASCADE;
DROP FUNCTION IF EXISTS "fn_edit_own_post"(UUID, UUID, UUID, UUID, UUID, UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_validate_post_author"() CASCADE;
DROP FUNCTION IF EXISTS "fn_complete_password_reset"(TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_find_user_for_login"(TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_validate_consultant_reviewer"() CASCADE;
DROP FUNCTION IF EXISTS "fn_normalize_user_identity"() CASCADE;
DROP FUNCTION IF EXISTS "fn_normalize_bd_phone"(TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_set_updated_at"() CASCADE;
DROP FUNCTION IF EXISTS "fn_confirm_post_disease"(UUID, UUID, UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS "fn_invalidate_confirmation_on_image_change"() CASCADE;
DROP FUNCTION IF EXISTS "fn_enforce_post_image_count"() CASCADE;
DROP FUNCTION IF EXISTS "fn_check_moderation_admin"() CASCADE;
DROP FUNCTION IF EXISTS "fn_check_confirmation_consultant"() CASCADE;
DROP FUNCTION IF EXISTS "fn_check_post_author"() CASCADE;
DROP FUNCTION IF EXISTS "fn_check_cvr_roles"() CASCADE;
DROP FUNCTION IF EXISTS "fn_normalize_email"() CASCADE;

-- Drop old & current enum types
DROP TYPE IF EXISTS "verification_document_type" CASCADE;
DROP TYPE IF EXISTS "report_status" CASCADE;
DROP TYPE IF EXISTS "post_deletion_source" CASCADE;
DROP TYPE IF EXISTS "otp_channel" CASCADE;
DROP TYPE IF EXISTS "consultant_verification_status" CASCADE;
DROP TYPE IF EXISTS "moderation_action_type" CASCADE;
DROP TYPE IF EXISTS "moderation_target_type" CASCADE;
DROP TYPE IF EXISTS "post_report_status" CASCADE;
DROP TYPE IF EXISTS "post_status" CASCADE;
DROP TYPE IF EXISTS "verification_status" CASCADE;
DROP TYPE IF EXISTS "user_role" CASCADE;

COMMIT;
