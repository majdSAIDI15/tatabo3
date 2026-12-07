ALTER TABLE "member_sessions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "member_sessions" CASCADE;--> statement-breakpoint
DROP INDEX "people_username_uq";--> statement-breakpoint
ALTER TABLE "people" DROP COLUMN "username";--> statement-breakpoint
ALTER TABLE "people" DROP COLUMN "password_hash";