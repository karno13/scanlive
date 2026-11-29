-- Listings read from the Vinted books stream (vinted-stream.mjs), kept 21 days (and at most 250 000
-- rows) for „Odkrywca rynku” (market-discovery.mjs): which titles sellers list that the catalogue does
-- not know. Only listings that match no catalogue or removed work and have a cluster key are stored;
-- the key (two significant title words, sorted) is worked out when the row is saved, so the read is a
-- GROUP BY. Titles and prices only; the stream is never ISBN evidence. The list page gives no listing
-- time, so seen_at (when the stream first read it, minutes after listing) stands in for it.
CREATE TABLE stream_listings (
  item_id INTEGER PRIMARY KEY,
  cluster_key TEXT NOT NULL CHECK (length(cluster_key) <= 200),
  phrase TEXT CHECK (phrase IS NULL OR length(phrase) <= 200),
  title TEXT NOT NULL CHECK (length(title) <= 500),
  price INTEGER CHECK (price IS NULL OR price > 0),
  seen_at TEXT NOT NULL
) STRICT;
CREATE INDEX idx_stream_listings_seen ON stream_listings(seen_at);
CREATE INDEX idx_stream_listings_cluster ON stream_listings(cluster_key, seen_at);
