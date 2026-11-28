-- „Kolekcja” builder (2026-11-28): the sub-series of a collection in the owner's order, also before
-- they have a volume. A volume names its sub-series in collector_volumes.section; renaming a
-- sub-series renames it there too (collector.mjs).
CREATE TABLE collector_sections (
  series_id TEXT NOT NULL REFERENCES collector_series(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (series_id, name)
) STRICT;
