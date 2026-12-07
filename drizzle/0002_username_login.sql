ALTER TABLE "password_resets" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "password_resets" CASCADE;--> statement-breakpoint
DROP INDEX "staff_users_email_uq";--> statement-breakpoint
ALTER TABLE "staff_users" ALTER COLUMN "username" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_users_username_uq" ON "staff_users" USING btree ("username");--> statement-breakpoint
ALTER TABLE "staff_sessions" DROP COLUMN "verified";--> statement-breakpoint
ALTER TABLE "staff_sessions" DROP COLUMN "otp_hash";--> statement-breakpoint
ALTER TABLE "staff_sessions" DROP COLUMN "otp_expires_at";--> statement-breakpoint
ALTER TABLE "staff_sessions" DROP COLUMN "otp_attempts";--> statement-breakpoint
ALTER TABLE "staff_users" DROP COLUMN "email";