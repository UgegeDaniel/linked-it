-- Rollback for 0001 (question bank and quizzes). Drizzle has no down migrations: run this by hand,
-- then delete the 0001 row from drizzle.__drizzle_migrations.
-- This deletes every quiz, answer and question. The 'student' value added to age_band cannot be
-- removed without recreating the type; it is harmless to leave.
BEGIN;
DROP TABLE IF EXISTS quiz_items;
DROP TABLE IF EXISTS quizzes;
DROP TABLE IF EXISTS user_subjects;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS topics;
DROP TABLE IF EXISTS subjects;
ALTER TABLE user_settings DROP COLUMN IF EXISTS morning_reminder;
ALTER TABLE user_settings DROP COLUMN IF EXISTS evening_nudge;
ALTER TABLE user_settings DROP COLUMN IF EXISTS time_zone;
DROP TYPE IF EXISTS quiz_kind;
DROP TYPE IF EXISTS question_status;
DROP TYPE IF EXISTS audience;
COMMIT;
