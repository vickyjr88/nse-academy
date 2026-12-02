-- A trade found on a statement is priced from stored market prices, so its price is an estimate until the member edits it.
ALTER TABLE "Trade" ADD COLUMN "priceEstimated" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Trade" SET "priceEstimated" = true WHERE "statementKey" IS NOT NULL;

-- Whether the cost of the opening shares is an estimate (the import-day price) or one the member typed in.
ALTER TABLE "Holding" ADD COLUMN "openingCostEstimated" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Holding" SET "openingCostEstimated" = true WHERE "openingQuantity" > 0;
