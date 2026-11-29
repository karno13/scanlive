// @ts-check
// „Zdjęcia egzemplarzy” (collector-photos.mjs): the owner's photo of a copy — saved from a data URL
// in JSON (a body larger than the default limit), served as the image itself, removed.
import { publicErrorCode, readJson, send } from '../app-runtime.mjs';
import {
  copyPhoto,
  deleteCopyPhoto,
  PHOTO_BODY_LIMIT,
  setCopyPhoto,
} from '../collector-photos.mjs';

/** @param {any} response @param {any} error */
function failed(response, error) {
  return send(
    response,
    error?.statusCode || 500,
    JSON.stringify({ error: publicErrorCode(error, 'PHOTO_FAILED') }),
  );
}

/** @param {any} routes */
export function addCollectorPhotoRoutes(routes) {
  routes
    .add(
      'PUT',
      '/api/collector/copies/:id/photo',
      async ({ catalog, request, response, params }) => {
        try {
          const input = await readJson(request, { limit: PHOTO_BODY_LIMIT });
          return send(
            response,
            200,
            JSON.stringify(setCopyPhoto(catalog.repository, params.id, input)),
          );
        } catch (error) {
          return failed(response, error);
        }
      },
    )
    .add('GET', '/api/collector/copies/:id/photo', async ({ catalog, response, params }) => {
      const photo = copyPhoto(catalog.repository, params.id);
      if (!photo) return send(response, 404, JSON.stringify({ error: 'PHOTO_NOT_FOUND' }));
      response.writeHead(200, {
        'Content-Type': photo.type,
        'Content-Length': photo.body.length,
        // The address carries the photo's time (?v=), so a new photo is a new address.
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
      });
      return response.end(photo.body);
    })
    .add('DELETE', '/api/collector/copies/:id/photo', async ({ catalog, response, params }) =>
      send(response, 200, JSON.stringify(deleteCopyPhoto(catalog.repository, params.id))),
    );
}
