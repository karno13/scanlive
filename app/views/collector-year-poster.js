// „Plakat roku”: the „Rok w książkach” of one year as a PNG to keep or show: the mosaic of the
// covers read that year with their stars, the goal and the progress, and the numbers of the year
// (read, average, best month, collection of the year, best rated). Drawn on a canvas in the browser
// from the covers served through the app's own image proxy (same origin); colours from the theme
// tokens. Nothing leaves the computer unless the owner shares the file.
import { canvasBlob, drawBar, drawCover, loadImage, posterSlug, posterTheme, roundedClip, savePng } from './poster-canvas.js';

export const MONTH_NAMES = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

const COVER_RATIO = 1.5;
const GAP = 12;
const MARGIN = 48;
const HEAD = 150;
const STATS = 118;
const FOOT = 56;

const decimal = (value) => String(value).replace('.', ',');

/** Columns for n covers: a roughly 4:5 poster, between 3 and 10 columns. Pure (tested). */
export function yearPosterColumns(count) {
  if (count <= 3) return Math.max(1, count);
  return Math.min(10, Math.max(4, Math.round(Math.sqrt(count * 1.3))));
}

/** The five numbers of the year as label / value / small text. Pure (tested). */
export function yearPosterStats(data) {
  const best = data.best;
  return [
    { label: 'Przeczytane', value: String(data.read), sub: data.goal ? `z celu ${data.goal}` : '' },
    { label: 'Średnia ocena', value: data.average != null ? `${decimal(data.average)} ★` : '—', sub: '' },
    { label: 'Najlepszy miesiąc', value: data.busiest ? MONTH_NAMES[Number(data.busiest.month.slice(5, 7)) - 1] : '—', sub: data.busiest ? `${data.busiest.read} z ${data.read}` : '' },
    { label: 'Kolekcja roku', value: data.topCollection ? data.topCollection.name : '—', sub: data.topCollection ? `${data.topCollection.read} z ${data.read}` : '' },
    { label: 'Najwyżej oceniony', value: best ? `t. ${best.number} ${best.title}` : '—', sub: best ? `${'★'.repeat(best.rating)} · ${best.collection}` : '' },
  ];
}

/** Where everything goes, in pixels. Pure (tested). */
export function yearPosterLayout(data, { width = 1600 } = {}) {
  const books = data.books ?? [];
  const columns = yearPosterColumns(books.length);
  const tileWidth = Math.floor((width - 2 * MARGIN - (columns - 1) * GAP) / columns);
  const tileHeight = Math.round(tileWidth * COVER_RATIO);
  const rows = Math.ceil(books.length / columns) || 0;
  const top = HEAD + STATS;
  const tiles = books.map((book, index) => ({
    x: MARGIN + (index % columns) * (tileWidth + GAP),
    y: top + Math.floor(index / columns) * (tileHeight + GAP),
    w: tileWidth,
    h: tileHeight,
    number: book.number,
    rating: book.rating ?? null,
    cover: book.cover || null,
  }));
  const subtitle = data.goal
    ? `${data.read} z ${data.goal} tomów · ${data.percent}%${data.read >= data.goal ? ' · Cel osiągnięty!' : ''}`
    : `${data.read} ${data.read === 1 ? 'przeczytany tom' : 'przeczytane tomy'}`;
  return {
    width,
    height: top + rows * tileHeight + Math.max(0, rows - 1) * GAP + FOOT,
    tiles,
    title: `Rok w książkach ${data.year}`,
    subtitle,
    percent: data.goal ? data.percent : null,
    stats: yearPosterStats(data),
  };
}

/** A file name for the poster. Pure (tested). */
export function yearPosterFileName(year, date = new Date()) {
  return posterSlug(`rok-w-ksiazkach-${year}`, 'rok-w-ksiazkach', date);
}

/** The poster as a PNG blob. Browser only. */
export async function drawYearPoster(data, { document = globalThis.document } = {}) {
  const layout = yearPosterLayout(data);
  const { color, font } = posterTheme(document);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext('2d');
  const inner = layout.width - 2 * MARGIN;
  context.fillStyle = color.page;
  context.fillRect(0, 0, layout.width, layout.height);
  context.textBaseline = 'alphabetic';
  context.fillStyle = color.text;
  context.font = `800 52px ${font}`;
  context.fillText(layout.title, MARGIN, 86, inner);
  context.fillStyle = color.muted;
  context.font = `500 26px ${font}`;
  context.fillText(layout.subtitle, MARGIN, 124, inner);
  if (layout.percent != null) drawBar(context, color, MARGIN, 134, inner, layout.percent);
  // The numbers of the year in five columns.
  const cell = inner / layout.stats.length;
  layout.stats.forEach((stat, index) => {
    const x = MARGIN + index * cell;
    const room = cell - 24;
    context.fillStyle = color.muted;
    context.font = `600 20px ${font}`;
    context.fillText(stat.label, x, HEAD + 30, room);
    context.fillStyle = color.text;
    context.font = `800 34px ${font}`;
    context.fillText(stat.value, x, HEAD + 72, room);
    context.fillStyle = color.muted;
    context.font = `500 20px ${font}`;
    context.fillText(stat.sub, x, HEAD + 100, room);
  });
  const images = await Promise.all(layout.tiles.map((tile) => loadImage(tile.cover)));
  layout.tiles.forEach((tile, index) => {
    const image = images[index];
    context.save();
    roundedClip(context, tile, 8);
    context.fillStyle = color.empty;
    context.fillRect(tile.x, tile.y, tile.w, tile.h);
    if (image) drawCover(context, image, tile);
    context.restore();
    if (!image) {
      context.fillStyle = color.muted;
      context.textAlign = 'center';
      context.font = `800 ${Math.round(tile.w * 0.3)}px ${font}`;
      context.fillText(String(tile.number), tile.x + tile.w / 2, tile.y + tile.h / 2 + tile.w * 0.1);
      context.textAlign = 'start';
    }
    if (tile.rating) {
      const size = Math.max(16, Math.round(tile.w * 0.14));
      const text = `${tile.rating} ★`;
      context.font = `800 ${size}px ${font}`;
      const pillWidth = Math.round(context.measureText(text).width + size);
      const pillHeight = Math.round(size * 1.5);
      const x = tile.x + tile.w - pillWidth - 6;
      const y = tile.y + tile.h - pillHeight - 6;
      context.fillStyle = color.page;
      context.beginPath();
      context.roundRect(x, y, pillWidth, pillHeight, pillHeight / 2);
      context.fill();
      context.fillStyle = color.star;
      context.textAlign = 'center';
      context.fillText(text, x + pillWidth / 2, y + pillHeight / 2 + size * 0.35);
      context.textAlign = 'start';
    }
  });
  context.fillStyle = color.muted;
  context.font = `500 20px ${font}`;
  context.fillText(`BookFlip · Kolekcja · ${new Date().toLocaleDateString('pl-PL')}`, MARGIN, layout.height - 22);
  return canvasBlob(canvas);
}

/** Saves the poster: the share sheet on a phone that can share files, otherwise a download. */
export async function saveYearPoster(data, { document = globalThis.document, navigator = globalThis.navigator } = {}) {
  const blob = await drawYearPoster(data, { document });
  return savePng(blob, yearPosterFileName(data.year), `Rok w książkach ${data.year}`, { document, navigator });
}
