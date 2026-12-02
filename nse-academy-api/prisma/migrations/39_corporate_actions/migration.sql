-- Company announcements shareholders care about (dividends and the date the register closes), and the reminders sent about them.
CREATE TABLE "CorporateAction" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'DIVIDEND',
    "headline" TEXT NOT NULL,
    "amountKes" DOUBLE PRECISION,
    "announcedOn" DATE,
    "booksCloseOn" DATE,
    "paymentOn" DATE,
    "sourceUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'published',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateAction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CorporateAction_ticker_idx" ON "CorporateAction"("ticker");
CREATE INDEX "CorporateAction_booksCloseOn_idx" ON "CorporateAction"("booksCloseOn");

CREATE TABLE "CorporateActionAlert" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorporateActionAlert_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CorporateActionAlert_actionId_userId_kind_key" ON "CorporateActionAlert"("actionId", "userId", "kind");
CREATE INDEX "CorporateActionAlert_userId_idx" ON "CorporateActionAlert"("userId");

ALTER TABLE "CorporateActionAlert" ADD CONSTRAINT "CorporateActionAlert_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "CorporateAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
