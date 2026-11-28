-- Tryb „Mój” as a collection (2026-11-28, asked for by the owner): what the owner has of a book in
-- their series (collection.mjs). One row per work: 'owned' (on the shelf), 'ordered' (bought, on
-- its way) or 'skipped' (not collected: does not count as missing). No row = missing. An optional
-- short note (edition, condition). Organisation only, never ISBN evidence.
CREATE TABLE collection_items (
  work_id TEXT PRIMARY KEY REFERENCES works(id) ON UPDATE CASCADE ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('owned', 'ordered', 'skipped')),
  note TEXT CHECK (note IS NULL OR length(note) <= 200),
  updated_at TEXT NOT NULL
) STRICT;
