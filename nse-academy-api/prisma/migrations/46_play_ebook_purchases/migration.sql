-- Ebooks and add-ons can be bought inside the Android app with Google Play one-off products.
ALTER TABLE "EbookProduct" ADD COLUMN "playProductId" TEXT;
CREATE UNIQUE INDEX "EbookProduct_playProductId_key" ON "EbookProduct"("playProductId");

-- The ids to create in Play Console for the four books already on sale. The app shows no buy button for a book until
-- Play has a product with its id, so these are harmless until then. They can be changed in the CMS.
UPDATE "EbookProduct" SET "playProductId" = 'ebook_forex_course' WHERE "id" = 'c3e7553e-c781-4228-919e-5d3cc4f66588';
UPDATE "EbookProduct" SET "playProductId" = 'ebook_crypto_course' WHERE "id" = '84df820a-a6de-4fd1-bd24-be698fbb2559';
UPDATE "EbookProduct" SET "playProductId" = 'ebook_investor_guide' WHERE "id" = '4c379aa9-2035-47d8-b8fd-bacc860eea7c';
UPDATE "EbookProduct" SET "playProductId" = 'ebook_trading_starter' WHERE "id" = '3e9402f4-5a8d-4a3a-ba3c-24e1488d40c7';

CREATE TABLE "PlayProductPurchase" (
    "purchaseToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "playProductId" TEXT NOT NULL,
    "orderId" TEXT,
    "state" TEXT NOT NULL,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayProductPurchase_pkey" PRIMARY KEY ("purchaseToken")
);
CREATE INDEX "PlayProductPurchase_userId_idx" ON "PlayProductPurchase"("userId");
CREATE INDEX "PlayProductPurchase_state_idx" ON "PlayProductPurchase"("state");

ALTER TABLE "PlayProductPurchase" ADD CONSTRAINT "PlayProductPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
