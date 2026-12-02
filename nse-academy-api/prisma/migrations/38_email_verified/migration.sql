-- Members prove they own their address. Everyone who joined before this existed is treated as confirmed, because they
-- have been receiving mail, except addresses already on the blocklist (bounced, blocked, unsubscribed): those stay
-- unconfirmed, and a confirmed address can be added by the member from the dashboard.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3);

UPDATE "User" u
SET "emailVerifiedAt" = u."createdAt"
WHERE u."emailVerifiedAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "EmailSuppression" s WHERE lower(s."email") = lower(u."email"));
