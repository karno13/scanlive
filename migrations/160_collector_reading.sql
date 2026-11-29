-- „Kolekcja” - Czytanie (2026-11-28, asked for by the owner): what the owner has read of a
-- collection. One row per volume that is being read or was read (an unread volume has no row), so
-- the reading belongs to the volume and not to a copy: it survives selling or replacing a copy.
-- finished_on and rating exist only for a read volume (collector-reading.mjs clears them when the
-- status changes); the note is the owner's own words about the book.
CREATE TABLE collector_reading (
  volume_id TEXT PRIMARY KEY REFERENCES collector_volumes(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('reading', 'read')),
  started_on TEXT CHECK (started_on IS NULL OR length(started_on) = 10),
  finished_on TEXT CHECK (finished_on IS NULL OR (status = 'read' AND length(finished_on) = 10)),
  rating INTEGER CHECK (rating IS NULL OR (status = 'read' AND rating BETWEEN 1 AND 5)),
  note TEXT CHECK (note IS NULL OR length(note) <= 1000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX idx_collector_reading_finished ON collector_reading(finished_on);
