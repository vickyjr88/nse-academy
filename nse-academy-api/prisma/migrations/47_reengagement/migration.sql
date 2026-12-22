-- Behaviour-based re-engagement: an opt-out for reminders, the two signals the site did not record (unfinished
-- checkouts and paywall hits), a log of every nudge decision, and the switches (off by default).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "remindersOptedOutAt" TIMESTAMP(3);

CREATE TABLE "CheckoutAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckoutAttempt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CheckoutAttempt_reference_key" ON "CheckoutAttempt"("reference");
CREATE INDEX "CheckoutAttempt_userId_createdAt_idx" ON "CheckoutAttempt"("userId", "createdAt");
CREATE INDEX "CheckoutAttempt_createdAt_idx" ON "CheckoutAttempt"("createdAt");
ALTER TABLE "CheckoutAttempt" ADD CONSTRAINT "CheckoutAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PaywallHit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "requiredTier" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaywallHit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaywallHit_userId_feature_day_key" ON "PaywallHit"("userId", "feature", "day");
CREATE INDEX "PaywallHit_lastAt_idx" ON "PaywallHit"("lastAt");
ALTER TABLE "PaywallHit" ADD CONSTRAINT "PaywallHit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "NudgeSend" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "channels" TEXT[],
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NudgeSend_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "NudgeSend_userId_createdAt_idx" ON "NudgeSend"("userId", "createdAt");
CREATE INDEX "NudgeSend_rule_createdAt_idx" ON "NudgeSend"("rule", "createdAt");
CREATE INDEX "NudgeSend_createdAt_idx" ON "NudgeSend"("createdAt");
ALTER TABLE "NudgeSend" ADD CONSTRAINT "NudgeSend_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ReengagementConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "promotionalAllowed" BOOLEAN NOT NULL DEFAULT false,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "pushEnabled" BOOLEAN NOT NULL DEFAULT true,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
    "holdoutPct" INTEGER NOT NULL DEFAULT 10,
    "disabledRules" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "ReengagementConfig_pkey" PRIMARY KEY ("id")
);
