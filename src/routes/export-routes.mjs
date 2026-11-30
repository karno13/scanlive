// @ts-check
// CSV downloads (read only): deals, scan phrases and the owner's collections.
import { collectorCsv, collectorCsvName } from '../collector-export.mjs';
import { dealsCsv, phrasesCsv } from '../exports.mjs';

/** @param {any} response @param {string} name @param {string} body */
function download(response, name, body) {
  response.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

export function addExportRoutes(routes) {
  routes
    .add('GET', '/api/export/deals.csv', async ({ catalog, response }) =>
      download(response, 'bookflip-okazje.csv', dealsCsv(catalog.repository)),
    )
    .add('GET', '/api/export/phrases.csv', async ({ catalog, response }) =>
      download(response, 'bookflip-frazy.csv', phrasesCsv(catalog.repository)),
    )
    // ?collection=<id>: one collection; without it every collection.
    .add('GET', '/api/export/collector.csv', async ({ catalog, response, url }) => {
      const id = url.searchParams.get('collection');
      const row = id
        ? /** @type {any} */ (
            catalog.repository.database
              .prepare('SELECT name FROM collector_series WHERE id=?')
              .get(id)
          )
        : null;
      if (id && !row) {
        response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify({ error: 'COLLECTION_NOT_FOUND' }));
        return;
      }
      download(
        response,
        collectorCsvName(row ? String(row.name) : null),
        collectorCsv(catalog.repository, { collectionId: id }),
      );
    });
}
