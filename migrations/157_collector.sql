-- „Kolekcja” (2026-11-28, asked for by the owner): a collector module of its own, apart from the
-- labels. A collection (collector_series) is a series the owner collects; its volumes come from a
-- ready or pasted list; each volume is linked to the catalogue books that are that volume (several
-- translations or editions; a link the owner removed stays as 'excluded' so matching never brings it
-- back); the owner's copies are rows of collector_copies (several per volume, with condition, price
-- paid, date and where from). Covers, offers and valuations come from the catalogue through the
-- linked books; offers reach a volume only through their edition (ISBN evidence).
CREATE TABLE collector_series (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  normalized_name TEXT NOT NULL UNIQUE CHECK (length(normalized_name) BETWEEN 1 AND 120),
  description TEXT CHECK (description IS NULL OR length(description) <= 300),
  -- Series / universe names of the catalogue's edition metadata whose books may be its volumes.
  universes_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(universes_json)),
  source TEXT CHECK (source IS NULL OR length(source) <= 120),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE collector_volumes (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES collector_series(id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 10000),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 300),
  original_title TEXT CHECK (original_title IS NULL OR length(original_title) <= 300),
  aliases_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(aliases_json)),
  isbns_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(isbns_json)),
  section TEXT CHECK (section IS NULL OR length(section) <= 120),
  -- Not collected (does not count as missing), wanted most, the highest price the owner pays.
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
  priority INTEGER NOT NULL DEFAULT 0 CHECK (priority IN (0, 1)),
  max_price INTEGER CHECK (max_price IS NULL OR max_price BETWEEN 1 AND 999999),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (series_id, number)
) STRICT;
CREATE INDEX idx_collector_volumes_series ON collector_volumes(series_id);

CREATE TABLE collector_volume_works (
  volume_id TEXT NOT NULL REFERENCES collector_volumes(id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works(id) ON UPDATE CASCADE ON DELETE CASCADE,
  match_by TEXT NOT NULL CHECK (match_by IN ('manual', 'isbn', 'original', 'title', 'excluded')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (volume_id, work_id)
) STRICT;
CREATE INDEX idx_collector_volume_works_work ON collector_volume_works(work_id);

CREATE TABLE collector_copies (
  id TEXT PRIMARY KEY,
  volume_id TEXT NOT NULL REFERENCES collector_volumes(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('owned', 'ordered')),
  edition_id TEXT REFERENCES editions(id) ON UPDATE CASCADE ON DELETE SET NULL,
  condition TEXT CHECK (condition IS NULL OR condition IN ('new', 'very_good', 'good', 'satisfactory', 'poor')),
  price_paid INTEGER CHECK (price_paid IS NULL OR price_paid BETWEEN 0 AND 9999999),
  acquired_on TEXT CHECK (acquired_on IS NULL OR length(acquired_on) = 10),
  source TEXT CHECK (source IS NULL OR length(source) <= 120),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX idx_collector_copies_volume ON collector_copies(volume_id);
