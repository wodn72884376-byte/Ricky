-- The 30-day retention delete (scripts/load-stock.mjs) filters stock_checks by checked_at alone.
-- The only existing index leads with listing_id, so each run scanned the whole table (1.16M rows
-- on 2026-12-23) and started hitting the statement timeout. The admin monitoring pages also read
-- the latest checked_at, which this index serves as well.
create index if not exists stock_checks_checked_at_idx on stock_checks (checked_at);
