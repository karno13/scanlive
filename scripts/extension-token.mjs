// Pairs the browser extension: creates a new token, stores only its SHA-256 in the database the app
// uses (BOOKFLIP_CATALOG_DB or the default one) and prints the token once. Running it again
// invalidates the previous token. Paste the token in the extension's options page.
//   npm run extension-token
import { pathToFileURL } from 'node:url';
import { defaultCatalogPath } from '../src/catalog-data-location.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { createExtensionToken } from '../src/extension-pairing.mjs';

export function pairExtension(path = defaultCatalogPath()) {
  const repository = new SqliteCatalogRepository(path);
  try {
    return createExtensionToken(repository);
  } finally {
    repository.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const token = pairExtension();
  console.log(
    'Token parowania wtyczki BookFlip (pokazany tylko raz; stary token przestał działać):\n',
  );
  console.log(token + '\n');
  console.log(
    'Wklej go w opcjach wtyczki: edge://extensions (lub chrome://extensions) → BookFlip → Szczegóły → Opcje rozszerzenia.',
  );
}
