-- Our own ebook catalogue and file storage.
CREATE TABLE "EbookProduct" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "priceKes" INTEGER NOT NULL,
    "compareAtPriceKes" INTEGER,
    "coverUrl" TEXT,
    "courseDocumentId" TEXT,
    "includedInIntermediary" BOOLEAN NOT NULL DEFAULT false,
    "includedInPremium" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "dexterProductId" TEXT,
    "fileName" TEXT,
    "fileType" TEXT,
    "fileSize" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EbookProduct_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EbookFile" (
    "productId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    CONSTRAINT "EbookFile_pkey" PRIMARY KEY ("productId")
);

CREATE UNIQUE INDEX "EbookProduct_courseDocumentId_key" ON "EbookProduct"("courseDocumentId");

ALTER TABLE "EbookFile" ADD CONSTRAINT "EbookFile_productId_fkey" FOREIGN KEY ("productId") REFERENCES "EbookProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The two books already on sale keep their IDs, so past purchases, download links and checkout URLs still work.
INSERT INTO "EbookProduct" ("id", "title", "description", "priceKes", "compareAtPriceKes", "coverUrl", "includedInIntermediary", "includedInPremium", "active", "sortOrder", "dexterProductId", "updatedAt") VALUES
('4c379aa9-2035-47d8-b8fd-bacc860eea7c', 'The Complete Investor’s Guide to the Nairobi Securities Exchange | Premium 2026 Edition', 'Master the Kenyan stock market with the most comprehensive, up-to-date investment resource available for 2026. Whether you are a first-time investor starting with KSh 5,000 or a seasoned professional looking to diversify a multi-million shilling portfolio, this guide provides the roadmap to long-term wealth creation on the NSE.
What You Will Master:
 * Proven Investment Strategies: Detailed breakdowns of six core strategies, including Buy-and-Hold, Dividend Investing, and Value Investing, tailored for the Kenyan market.
 * Sector-by-Sector Analysis:
 In-depth profiles of all 63 NSE-listed companies, including the historic 2026 Kenya Pipeline Company (KPC) IPO.
 * **Professional Analytical Tools:** Learn to read financial statements like an expert and use technical analysis charts to time your market entries effectively.
 * The 2026 Market Outlook: 
Gain insights into the post-2025 bull run, where the market cap crossed KSh 2.9 trillion and 13 companies posted gains over 100%.
 * Tax & Regulatory Mastery: Navigate the specific taxation rules for NSE investors to maximize your after-tax returns.
Inside the Book:
 * Three Ready-to-Use Model Portfolios: Customized allocations for Income Seekers, Growth Investors, and Conservative Investors.
 * Step-by-Step Account Setup: A complete guide to choosing the right stockbroker and opening your CDS account in as little as one week.
 * Fixed Income Deep Dive: How to participate in government treasury and infrastructure bond auctions for guaranteed passive income.
 * Risk Management Framework: Professional techniques to protect your capital against market volatility and economic shifts.
Stop watching from the sidelines. The NSE is one of the most powerful wealth-building tools in Kenya—this guide ensures you have the knowledge to use it.
Unlock your financial future today with the definitive 2026 NSE Investment Guide.', 999, NULL, 'https://storage.vitaldigitalmedia.net/dexter-digital-products/product-images/4c379aa9-2035-47d8-b8fd-bacc860eea7c/20260414-f9ac993b-The-Complete-Investors-Guide.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=minioadmin%2F20261210%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20261210T194431Z&X-Amz-Expires=604800&X-Amz-SignedHeaders=host&X-Amz-Signature=c4ab6580a22fef190115a6678ac191a2439e9899f02a98a39f9b30167f17eab2', true, true, true, 1, '4c379aa9-2035-47d8-b8fd-bacc860eea7c', CURRENT_TIMESTAMP),
('3e9402f4-5a8d-4a3a-ba3c-24e1488d40c7', 'Trading on NSE starter guide', 'This ebook introduces you to the fundamentals of trading stocks in the Nairobi Securities Exchange.', 100, 500, 'https://storage.vitaldigitalmedia.net/dexter-digital-products/product-images/3e9402f4-5a8d-4a3a-ba3c-24e1488d40c7/20260414-9aec6a9a-_Trading_on_NSE_starter_guide.PNG?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=minioadmin%2F20261210%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20261210T194431Z&X-Amz-Expires=604800&X-Amz-SignedHeaders=host&X-Amz-Signature=de04d53d1cd4ea9f7934c26970c775157dea7f1e1cec835925e83a30dfee1daf', false, true, true, 2, '3e9402f4-5a8d-4a3a-ba3c-24e1488d40c7', CURRENT_TIMESTAMP);
