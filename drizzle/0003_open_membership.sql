ALTER TABLE "member_sessions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "member_sessions" CASCADE;--> statement-breakpoint
DROP INDEX "memberships_code_uq";--> statement-breakpoint
ALTER TABLE "councils" ALTER COLUMN "is_public" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "code_hmac";--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "code_enc";--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "code_version";