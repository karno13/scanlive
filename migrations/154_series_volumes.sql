-- Kanon serii (2026-11-28, asked for by the owner): the master list of a series' volumes, kept per
-- label (normalized_label of work_labels / labels; renamed and deleted with the label in
-- label-collections.mjs, no foreign key because a label may exist only in work_labels).
-- One row per volume: its number, the Polish title, other Polish titles of the same book (other
-- translations or editions, aliases_json), the original title and known ISBNs (isbns_json, as
-- typed digits). The catalogue books of the label are matched to volumes (series-canon.mjs) and
-- carry the volume number in work_labels.volume; offers reach a volume only through their edition
-- (ISBN evidence), never through the title.
CREATE TABLE series_volumes (
  normalized_label TEXT NOT NULL CHECK (length(normalized_label) BETWEEN 1 AND 60),
  volume INTEGER NOT NULL CHECK (volume BETWEEN 1 AND 10000),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 300),
  aliases_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(aliases_json)),
  original_title TEXT CHECK (original_title IS NULL OR length(original_title) <= 300),
  isbns_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(isbns_json)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (normalized_label, volume)
) STRICT;
