-- The blog autopilot: what it is allowed to do (one JSON document, edited on the admin page) and one row per post it has
-- written, so nothing is posted twice and every post can be traced to its sources.
CREATE TABLE "BlogAutopilotConfig" (
  "id" TEXT NOT NULL,
  "config" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BlogAutopilotConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BlogAutopost" (
  "id" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "slug" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'working',
  "attempts" INTEGER NOT NULL DEFAULT 1,
  "strapiDocumentId" TEXT,
  "sources" JSONB NOT NULL DEFAULT '[]',
  "aiModel" TEXT,
  "note" TEXT,
  "emailedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BlogAutopost_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BlogAutopost_category_key_key" ON "BlogAutopost"("category", "key");
CREATE INDEX "BlogAutopost_createdAt_idx" ON "BlogAutopost"("createdAt");
