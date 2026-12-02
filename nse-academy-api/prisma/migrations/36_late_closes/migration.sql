-- Three trading days arrived late from the price feed: 12, 18 and 25 November 2026. The provider's update came after
-- polling had stopped, so each of those days was stored as a copy of the day before, and its real closing prices only
-- showed up at the first reading of the next morning (13, 19 and 26 November), filed under that morning.
--
-- This files those readings under the day they belong to, at 23:00 Nairobi (20:00 UTC), after every reading taken
-- that day. Nothing is deleted or changed: it adds rows, with ids starting "late-close-", so they can be told apart
-- (and removed with DELETE ... WHERE id LIKE 'late-close-%'). Every changed price in those readings matches its own
-- percentage change against the previous close, which is what shows they are that day's closes.
--
-- A database with none of those readings (a fresh one) gets no rows. Running it twice adds nothing the second time.
INSERT INTO "StockPrice" ("id", "ticker", "name", "price", "volume", "change", "timestamp")
SELECT 'late-close-' || md5(s."id"), s."ticker", s."name", s."price", s."volume", s."change", fix.stamp
FROM (
  VALUES
    (DATE '2026-11-13', TIMESTAMP '2026-11-12 20:00:01'),
    (DATE '2026-11-19', TIMESTAMP '2026-11-18 20:00:01'),
    (DATE '2026-11-26', TIMESTAMP '2026-11-25 20:00:01')
) AS fix(morning, stamp)
CROSS JOIN LATERAL (
  SELECT DISTINCT ON (p."ticker") p.*
  FROM "StockPrice" p
  WHERE p."ticker" <> ''
    AND p."price" > 0
    -- 00:00 to 09:30 Nairobi on that morning, as UTC clock times on the stored (UTC) timestamps
    AND p."timestamp" >= (fix.morning::timestamp - INTERVAL '3 hours')
    AND p."timestamp" <  (fix.morning::timestamp + INTERVAL '6 hours 30 minutes')
    AND p."id" NOT LIKE 'late-close-%'
  ORDER BY p."ticker", p."timestamp" DESC
) s
WHERE NOT EXISTS (SELECT 1 FROM "StockPrice" x WHERE x."id" = 'late-close-' || md5(s."id"));
