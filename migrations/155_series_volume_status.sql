-- What the owner has of a canon volume that has no catalogue book yet (series-canon.mjs): the same
-- statuses as collection_items ('owned', 'ordered', 'skipped'; no row = missing), kept per label and
-- volume number. A volume with catalogue books keeps its status on the books (collection_items);
-- when a book is matched to a volume later, the volume's status is copied to it.
CREATE TABLE series_volume_status (
  normalized_label TEXT NOT NULL CHECK (length(normalized_label) BETWEEN 1 AND 60),
  volume INTEGER NOT NULL CHECK (volume BETWEEN 1 AND 10000),
  status TEXT NOT NULL CHECK (status IN ('owned', 'ordered', 'skipped')),
  note TEXT CHECK (note IS NULL OR length(note) <= 200),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (normalized_label, volume)
) STRICT;
