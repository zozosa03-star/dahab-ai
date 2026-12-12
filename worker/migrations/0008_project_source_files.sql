-- Persist project source files in the dedicated Dahab AI D1 database.
-- Project ownership remains enforced by the authenticated user_id on every route.
ALTER TABLE projects ADD COLUMN project_files_json TEXT NOT NULL DEFAULT '{}';
