-- LeafLens Database & Role Setup Script (run as PostgreSQL superuser, e.g. postgres)
-- Matches .env.example defaults:
--   Database: leaflens
--   User:     leaflens_user
--   Password: leaflens_dev_password

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'leaflens_user') THEN
        CREATE ROLE leaflens_user WITH LOGIN PASSWORD 'leaflens_dev_password';
    END IF;
END
$$;

SELECT 'CREATE DATABASE leaflens OWNER leaflens_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'leaflens')\gexec

ALTER DATABASE leaflens OWNER TO leaflens_user;
GRANT ALL PRIVILEGES ON DATABASE leaflens TO leaflens_user;
