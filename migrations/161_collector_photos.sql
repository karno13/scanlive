-- „Kolekcja” - zdjęcia egzemplarzy (2026-11-28): the owner's own photo of a copy, taken on the
-- phone and made smaller in the browser before it is sent (JPEG, at most 1600 px). Kept in the
-- database, so a backup of the catalogue keeps it too. One photo per copy, removed with the copy.
CREATE TABLE collector_photos (
  copy_id TEXT PRIMARY KEY REFERENCES collector_copies(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  body BLOB NOT NULL CHECK (length(body) BETWEEN 100 AND 2000000),
  width INTEGER CHECK (width IS NULL OR width BETWEEN 1 AND 10000),
  height INTEGER CHECK (height IS NULL OR height BETWEEN 1 AND 10000),
  created_at TEXT NOT NULL
) STRICT;
