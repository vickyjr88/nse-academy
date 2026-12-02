-- Where a holding came from, so a re-uploaded CDSC statement can bring its own holdings up to date (including zeroing
-- the ones it no longer lists) without touching anything the member keeps by hand, such as a Ziidi Trader position.
ALTER TABLE "Holding" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'MANUAL';

-- Existing rows: a holding at a CDSC broker (or the "Other / Not listed" catch-all) with no trades behind it was created
-- by a statement import. Anything with trades is worked out from those trades, so it stays MANUAL.
UPDATE "Holding" h SET "source" = 'STATEMENT'
WHERE EXISTS (SELECT 1 FROM "Broker" b WHERE b."id" = h."brokerId" AND (b."cdaCode" IS NOT NULL OR b."name" = 'Other / Not listed'))
  AND NOT EXISTS (SELECT 1 FROM "Trade" t WHERE t."userId" = h."userId" AND t."brokerId" = h."brokerId" AND t."ticker" = h."ticker");
