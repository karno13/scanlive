// Shared parts of the collector posters (a collection's wall, the year of reading): the colours from
// the theme tokens, covers loaded through the app's own image proxy (same origin, so the canvas can
// be saved), a cover cropped to a tile, the PNG blob and the save: the share sheet on a phone that
// can share files, otherwise a download. Nothing leaves the computer unless the owner shares the file.

/** A file name from a title: letters, digits and dashes, with the day. Pure (tested). */
export function posterSlug(name, fallback, date = new Date()) {
  const base =
    String(name ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ł/g, 'l')
      .replace(/Ł/g, 'L')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || fallback;
  return `${base}-${date.toISOString().slice(0, 10)}.png`;
}

/** The poster colours and font from the theme tokens (with a fallback each). Browser only. */
export function posterTheme(document = globalThis.document) {
  const css = getComputedStyle(document.documentElement);
  const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    color: {
      page: token('--surface', '#ffffff'),
      text: token('--text', '#141c24'),
      muted: token('--muted', '#566370'),
      brand: token('--brand', '#0a7a55'),
      track: token('--track', '#e4eaf0'),
      empty: token('--surface-3', '#e3e8ee'),
      warn: token('--warn-text', '#966c23'),
      star: token('--accent-amber', '#b7791f'),
    },
    font: token('--font-ui', 'system-ui, sans-serif'),
  };
}

export function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/** Cover cropped to fill the tile (like object-fit: cover). */
export function drawCover(context, image, tile) {
  const scale = Math.max(tile.w / image.naturalWidth, tile.h / image.naturalHeight);
  const w = tile.w / scale;
  const h = tile.h / scale;
  context.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, tile.x, tile.y, tile.w, tile.h);
}

export function roundedClip(context, tile, radius) {
  context.beginPath();
  context.roundRect(tile.x, tile.y, tile.w, tile.h, radius);
  context.clip();
}

/** A rounded progress bar on the canvas. */
export function drawBar(context, color, x, y, width, percent, height = 6) {
  context.fillStyle = color.track;
  context.beginPath();
  context.roundRect(x, y, width, height, height / 2);
  context.fill();
  context.fillStyle = color.brand;
  context.beginPath();
  context.roundRect(x, y, Math.max(height, (width * Math.max(0, Math.min(100, percent))) / 100), height, height / 2);
  context.fill();
}

export function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png'));
}

/** Saves a PNG: the share sheet on a phone that can share files, otherwise a download. */
export async function savePng(blob, name, title, { document = globalThis.document, navigator = globalThis.navigator } = {}) {
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && navigator?.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent || '')) {
    await navigator.share({ files: [file], title });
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
