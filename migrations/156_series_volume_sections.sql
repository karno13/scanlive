-- Sections of a series canon (2026-11-28): a bibliography groups its volumes („Gotrek i Felix”,
-- „Trylogia Sigmara”, „Prymarchowie”), the pasted list gives them as headings („### Gotrek i
-- Felix”), and each volume keeps the heading it came under. Display and organisation only.
ALTER TABLE series_volumes ADD COLUMN section TEXT CHECK (section IS NULL OR length(section) <= 120);
