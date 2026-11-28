// „Przeczytane od A do Z”: the poster of a collection (or one sub-series) read to the last volume,
// drawn like the collection poster (collector-poster.js) with every cover in colour and the dates
// of the first and the last reading under the title. Nothing leaves the computer unless the owner
// shares the file.

import { plural } from '../core/valuation.js';
import { posterLayout, savePoster } from './collector-poster.js';

/** „2026-03-01 – 2026-09-14”, one day when both are the same, empty without dates. Pure (tested). */
export function readRangeText(firstOn, lastOn) {
  if (firstOn && lastOn) return firstOn === lastOn ? firstOn : `${firstOn} – ${lastOn}`;
  return firstOn || lastOn || '';
}

/** The detail the poster draws: the volumes of the scope (not skipped), all shown as owned. Pure (tested). */
export function readPosterDetail(detail, section = null) {
  const volumes = detail.volumes
    .filter((volume) => volume.state !== 'skipped' && (!section || volume.section === section))
    .map((volume) => ({ ...volume, state: 'owned' }));
  return { name: section ? `${detail.name} · ${section}` : detail.name, volumes };
}

/** The line under the title. Pure (tested). */
export function readPosterSubtitle(count, firstOn, lastOn) {
  const range = readRangeText(firstOn, lastOn);
  return `Przeczytane od A do Z · ${count} ${plural(count, 'tom', 'tomy', 'tomów')}${range ? ` · ${range}` : ''}`;
}

/** The layout of the read poster. Pure (tested). */
export function readPosterLayout(detail, { section = null, firstOn = null, lastOn = null } = {}) {
  const scope = readPosterDetail(detail, section);
  return posterLayout(scope, { subtitle: readPosterSubtitle(scope.volumes.length, firstOn, lastOn) });
}

/** Saves the poster: the share sheet on a phone, otherwise a download. Browser only. */
export function saveReadPoster(detail, { section = null, firstOn = null, lastOn = null, ...rest } = {}) {
  const scope = readPosterDetail(detail, section);
  return savePoster(scope, { ...rest, subtitle: readPosterSubtitle(scope.volumes.length, firstOn, lastOn) });
}
