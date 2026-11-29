-- „Kolekcja” (2026-11-28): the owner picks the cover of a volume from the photos of its offers
-- (cover_offer_id; the image goes through the app's image proxy when read, and the automatic cover
-- comes back when the offer is gone), and marks label books that do not belong to a collection, so
-- „Z etykiety, bez tomu” stops listing them.
ALTER TABLE collector_volumes ADD COLUMN cover_offer_id TEXT REFERENCES offers(id) ON UPDATE CASCADE ON DELETE SET NULL;

CREATE TABLE collector_ignored (
  series_id TEXT NOT NULL REFERENCES collector_series(id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works(id) ON UPDATE CASCADE ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (series_id, work_id)
) STRICT;
