-- Admin announcements to members: in-app notification plus app push (Marketing > App notifications).
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "campaignId" TEXT;
CREATE INDEX IF NOT EXISTS "Notification_campaignId_idx" ON "Notification"("campaignId");

CREATE TABLE IF NOT EXISTS "NotificationCampaign" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "appRoute" TEXT NOT NULL,
    "webLink" TEXT,
    "audience" JSONB NOT NULL,
    "audienceLabel" TEXT NOT NULL,
    "channels" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'sending',
    "test" BOOLEAN NOT NULL DEFAULT false,
    "members" INTEGER NOT NULL DEFAULT 0,
    "inApp" INTEGER NOT NULL DEFAULT 0,
    "pushDevices" INTEGER NOT NULL DEFAULT 0,
    "pushSent" INTEGER NOT NULL DEFAULT 0,
    "pushFailed" INTEGER NOT NULL DEFAULT 0,
    "readCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "NotificationCampaign_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "NotificationCampaign_createdAt_idx" ON "NotificationCampaign"("createdAt");
