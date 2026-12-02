-- Trades found on a re-uploaded CDSC statement. statementKey identifies a statement line so uploading the same period (or an
-- overlapping one) again never records it twice. NULL for trades typed in by hand; Postgres allows many NULLs in a unique index.
ALTER TABLE "Trade" ADD COLUMN "statementKey" TEXT;
CREATE UNIQUE INDEX "Trade_userId_statementKey_key" ON "Trade"("userId", "statementKey");

-- Shares held before the first recorded trade, at their cost per share, so replaying the trades ends on the statement's balance.
ALTER TABLE "Holding" ADD COLUMN "openingQuantity" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Holding" ADD COLUMN "openingCost" DOUBLE PRECISION;

-- A realized gain worked out from an estimated price or an estimated opening cost, so screens can say so.
ALTER TABLE "RealizedGain" ADD COLUMN "estimated" BOOLEAN NOT NULL DEFAULT false;
