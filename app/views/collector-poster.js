// „Plakat kolekcji”: one collection as a PNG to keep or show: the wall of covers (owned in colour,
// on the way marked, missing greyed with their number), the name and the progress. Drawn on a canvas
// in the browser from the covers the app already serves through its own image proxy (same origin,
// so the canvas can be saved); colours from the theme tokens. Nothing leaves the computer unless the
// owner shares the file.

const COVER_RATIO = 1.5;
const GAP = 10;
const MARGIN = 48;
const HEAD = 150;
const FOOT = 56;

/** Columns for n tiles: a roughly 4:5 poster, between 4 and 12 columns. Pure (tested). */
export function posterColumns(count) {
  if (count <= 4) return Math.max(1, count);
  return Math.min(12, Math.max(4, Math.round(Math.sqrt(count * 1.2))));
}

/** Where everything goes, in pixels. Pure (tested). */
export function posterLayout(detail, { width = 1600 } = {}) {
  const volumes = detail.volumes.filter((volume) => volume.state !== 'skipped');
  const columns = posterColumns(volumes.length);
  const tileWidth = Math.floor((width - 2 * MARGIN - (columns - 1) * GAP) / columns);
  const tileHeight = Math.round(tileWidth * COVER_RATIO);
  const rows = Math.ceil(volumes.length / columns);
  const tiles = volumes.map((volume, index) => ({
    x: MARGIN + (index % columns) * (tileWidth + GAP),
    y: HEAD + Math.floor(index / columns) * (tileHeight + GAP),
    w: tileWidth,
    h: tileHeight,
    number: volume.number,
    state: volume.state,
    cover: volume.cover || null,
  }));
  const have = volumes.filter((volume) => volume.state === 'owned').length;
  const coming = volumes.filter((volume) => volume.state === 'ordered').length;
  const percent = volumes.length ? Math.round(((have + coming) / volumes.length) * 100) : 0;
  return {
    width,
    height: HEAD + rows * tileHeight + Math.max(0, rows - 1) * GAP + FOOT,
    tiles,
    title: detail.name,
    subtitle: `${have + coming} z ${volumes.length} tomów · ${percent}%${coming ? ` · ${coming} w drodze` : ''}${percent === 100 ? ' · Komplet!' : ''}`,
    percent,
  };
}

/** A file name for the poster: letters, digits and dashes. Pure (tested). */
export function posterFileName(name, date = new Date()) {
  const base =
    String(name ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ł/g, 'l')
      .replace(/Ł/g, 'L')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'kolekcja';
  return `${base}-${date.toISOString().slice(0, 10)}.png`;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/** Cover cropped to fill the tile (like object-fit: cover). */
function drawCover(context, image, tile) {
  const scale = Math.max(tile.w / image.naturalWidth, tile.h / image.naturalHeight);
  const w = tile.w / scale;
  const h = tile.h / scale;
  context.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, tile.x, tile.y, tile.w, tile.h);
}

function roundedClip(context, tile, radius) {
  context.beginPath();
  context.roundRect(tile.x, tile.y, tile.w, tile.h, radius);
  context.clip();
}

/** The poster as a PNG blob. Browser only. */
export async function drawPoster(detail, { document = globalThis.document } = {}) {
  const layout = posterLayout(detail);
  const css = getComputedStyle(document.documentElement);
  const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const color = {
    page: token('--surface', '#ffffff'),
    text: token('--text', '#141c24'),
    muted: token('--muted', '#566370'),
    brand: token('--brand', '#0a7a55'),
    track: token('--track', '#e4eaf0'),
    empty: token('--surface-3', '#e3e8ee'),
    warn: token('--warn-text', '#966c23'),
  };
  const font = token('--font-ui', 'system-ui, sans-serif');
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext('2d');
  context.fillStyle = color.page;
  context.fillRect(0, 0, layout.width, layout.height);
  // Head: name, progress line and bar.
  context.fillStyle = color.text;
  context.font = `800 52px ${font}`;
  context.textBaseline = 'alphabetic';
  context.fillText(layout.title, MARGIN, 86, layout.width - 2 * MARGIN);
  context.fillStyle = color.muted;
  context.font = `500 26px ${font}`;
  context.fillText(layout.subtitle, MARGIN, 124, layout.width - 2 * MARGIN);
  const barWidth = layout.width - 2 * MARGIN;
  context.fillStyle = color.track;
  context.beginPath();
  context.roundRect(MARGIN, 134, barWidth, 6, 3);
  context.fill();
  context.fillStyle = color.brand;
  context.beginPath();
  context.roundRect(MARGIN, 134, Math.max(6, (barWidth * layout.percent) / 100), 6, 3);
  context.fill();
  const images = await Promise.all(layout.tiles.map((tile) => loadImage(tile.cover)));
  layout.tiles.forEach((tile, index) => {
    const image = images[index];
    context.save();
    roundedClip(context, tile, 8);
    context.fillStyle = color.empty;
    context.fillRect(tile.x, tile.y, tile.w, tile.h);
    if (image) {
      if (tile.state === 'missing') {
        context.filter = 'grayscale(1)';
        context.globalAlpha = 0.28;
      }
      drawCover(context, image, tile);
      context.filter = 'none';
      context.globalAlpha = 1;
    }
    context.restore();
    // The number: big on a missing volume, small in the corner otherwise.
    context.textAlign = 'center';
    if (tile.state === 'missing') {
      context.fillStyle = color.muted;
      context.font = `800 ${Math.round(tile.w * 0.3)}px ${font}`;
      context.fillText(String(tile.number), tile.x + tile.w / 2, tile.y + tile.h / 2 + tile.w * 0.1);
    } else {
      const r = Math.max(12, Math.round(tile.w * 0.13));
      context.fillStyle = tile.state === 'ordered' ? color.warn : color.brand;
      context.beginPath();
      context.arc(tile.x + tile.w - r - 4, tile.y + r + 4, r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = color.page;
      context.font = `800 ${Math.round(r * 1.05)}px ${font}`;
      context.fillText(String(tile.number), tile.x + tile.w - r - 4, tile.y + r + 4 + r * 0.36);
    }
    context.textAlign = 'start';
  });
  context.fillStyle = color.muted;
  context.font = `500 20px ${font}`;
  context.fillText(`BookFlip · Kolekcja · ${new Date().toLocaleDateString('pl-PL')}`, MARGIN, layout.height - 22);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png'));
}

/** Saves the poster: the share sheet on a phone that can share files, otherwise a download. */
export async function savePoster(detail, { document = globalThis.document, navigator = globalThis.navigator } = {}) {
  const blob = await drawPoster(detail, { document });
  const name = posterFileName(detail.name);
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && navigator?.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent || '')) {
    await navigator.share({ files: [file], title: detail.name });
    return 'shared';
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
