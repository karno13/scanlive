// @ts-check
// The files the page needs at start, found from the page itself: /app.js and everything it imports
// statically (browser modules have no bundler, so ~95 small files, 3–4 levels deep) and the
// stylesheets linked from index.html. Two uses:
//  - index.html is served with a `modulepreload` link for every module, so the phone asks for all
//    of them at once instead of discovering each level only after the previous one arrived
//    (a request chain of 3–4 round trips at 150 ms each, before the first API call can start);
//  - a `build` id (a hash of the names, sizes and times of those files) that the service worker
//    compares to know that a new version has to be fetched in the background.
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SCAN_AGAIN_MS = 3000;
/** @type {Map<string, { text: string, stamp: string, imports: string[] }>} */
const parsed = new Map();
/** @type {Map<string, { at: number, shell: { modules: string[], styles: string[], build: string } }>} */
const lastShell = new Map();

/** Relative addresses of the static imports and re-exports of one module source (not dynamic import). */
export function staticImports(source) {
  const found = [];
  const pattern =
    /(?:^|[;\s}])(?:import|export)\s*(?:[^'"();]*?\sfrom\s*)?['"](\.{1,2}\/[^'"]+\.js)['"]/g;
  for (const match of source.matchAll(pattern)) found.push(match[1]);
  return found;
}

/** Address of `specifier` imported from the root-relative file `from`. */
function resolve(from, specifier) {
  return new URL(specifier, 'http://x' + from).pathname;
}

/**
 * @param {string} appDirectory
 * @returns {Promise<{ modules: string[], styles: string[], build: string }>}
 */
export async function appShell(appDirectory) {
  const known = lastShell.get(appDirectory);
  if (known && Date.now() - known.at < SCAN_AGAIN_MS) return known.shell;
  const order = ['/app.js'];
  const seen = new Set(order);
  const stamps = [];
  for (let i = 0; i < order.length; i += 1) {
    const url = order[i];
    const path = join(appDirectory, url);
    let info;
    try {
      info = await stat(path);
    } catch {
      continue; // a missing file is the browser's problem, not a reason to lose the page
    }
    const stamp = info.size + ':' + info.mtimeMs;
    stamps.push(url + ':' + stamp);
    let entry = parsed.get(path);
    if (entry?.stamp !== stamp) {
      const text = await readFile(path, 'utf8');
      entry = { text, stamp, imports: staticImports(text) };
      parsed.set(path, entry);
    }
    for (const specifier of entry.imports) {
      const next = resolve(url, specifier);
      if (!seen.has(next)) {
        seen.add(next);
        order.push(next);
      }
    }
  }
  const page = join(appDirectory, 'index.html');
  const html = await readFile(page, 'utf8').catch(() => '');
  const styles = [
    ...html.matchAll(/<link[^>]+rel=["']?stylesheet["']?[^>]*href=["']?(\/[^"'\s>]+)/g),
  ].map((match) => match[1]);
  for (const url of styles) {
    const info = await stat(join(appDirectory, url)).catch(() => null);
    if (info) stamps.push(url + ':' + info.size + ':' + info.mtimeMs);
  }
  const pageInfo = await stat(page).catch(() => null);
  if (pageInfo) stamps.push('/:' + pageInfo.size + ':' + pageInfo.mtimeMs);
  const build = createHash('sha1').update(stamps.join('|')).digest('base64url').slice(0, 12);
  const shell = { modules: order, styles, build };
  lastShell.set(appDirectory, { at: Date.now(), shell });
  return shell;
}

/** index.html with the build id and a `modulepreload` link for every module of the shell. */
export function withShellLinks(html, shell) {
  const links =
    `<meta name=bookflip-build content=${shell.build}>` +
    shell.modules.map((url) => `<link rel=modulepreload href=${url}>`).join('');
  return html.includes('</head>') ? html.replace('</head>', links + '</head>') : links + html;
}
