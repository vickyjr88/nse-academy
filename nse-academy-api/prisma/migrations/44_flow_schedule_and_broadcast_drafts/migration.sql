-- A lifecycle flow set to run once at a chosen time (for example the app-download email at 09:00 tomorrow), and campaigns
-- saved as drafts in the admin Send email tool to be sent later with a freshly screened audience.
CREATE TABLE "FlowSchedule" (
  "id" TEXT NOT NULL,
  "flow" TEXT NOT NULL,
  "runAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "result" JSONB,
  "error" TEXT,
  "startedAt" TIMESTAMP(3),
  "doneAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FlowSchedule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FlowSchedule_status_runAt_idx" ON "FlowSchedule"("status", "runAt");

CREATE TABLE "BroadcastDraft" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "htmlContent" TEXT NOT NULL,
  "tier" TEXT,
  "tagId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BroadcastDraft_pkey" PRIMARY KEY ("id")
);
