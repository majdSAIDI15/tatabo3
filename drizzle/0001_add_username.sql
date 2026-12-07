ALTER TABLE "staff_users" ADD COLUMN "username" text;--> statement-breakpoint
-- Existing accounts: "admin@example.com" becomes "admin" (the full address is kept if two accounts would collide).
UPDATE "staff_users" u SET "username" = CASE
  WHEN EXISTS (SELECT 1 FROM "staff_users" o WHERE o.id <> u.id AND lower(split_part(o.email, '@', 1)) = lower(split_part(u.email, '@', 1)))
  THEN lower(u.email) ELSE lower(split_part(u.email, '@', 1)) END;
--> statement-breakpoint
-- The emailed code no longer exists: drop logins that never completed it, and its log entries.
DELETE FROM "staff_sessions" WHERE "verified" = false;
--> statement-breakpoint
UPDATE "login_log" SET "kind" = 'staff' WHERE "kind" = 'staff_2fa';
--> statement-breakpoint
UPDATE "login_log" SET "reason" = NULL WHERE "reason" = 'password_ok_2fa_pending';
