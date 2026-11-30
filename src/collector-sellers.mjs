// @ts-check
// „Od jednego sprzedawcy” (2026-11-29, free hand, no owner input): sellers who list two or more
// missing volumes of the owner's collections now, so one parcel brings several volumes. An offer
// reaches a volume only through the editions of its linked books (ISBN evidence, as everywhere in
// „Kolekcja”); per volume the seller's cheapest buyable offer counts. When the seller's offers say
// what shipping costs, the cheapest one is shown („wysyłka od … zł raz, nie N razy”) - not a saving,
// since a big parcel costs more than a small one. Read only, no migration.

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */
/** @typedef {{ volumeId: string, collectionId: string, collection: string, number: number, title: string, priority: boolean, workIds: string[] }} MissingVolume */

export const SELLER_MIN_VOLUMES = 2;
export const SELLER_LIMIT = 10;

/** The seller's page where the source has a known one (Vinted member ids are numbers). */
export function sellerUrl(/** @type {string} */ source, /** @type {string} */ sellerId) {
  return source === 'Vinted' && /^\d{1,15}$/.test(sellerId)
    ? `https://www.vinted.pl/member/${sellerId}`
    : null;
}

/**
 * Groups offer rows by seller: per volume the seller's cheapest offer, then per offer (one book can
 * be a volume of two collections, it is still one book in the parcel). A seller needs
 * SELLER_MIN_VOLUMES different books. Pure (tested).
 * @param {{ offerId: string, source: string, sellerId: string, sellerName: string|null, volumeId: string, price: number, shipping: number|null, url: string }[]} rows
 * @param {Map<string, MissingVolume>} volumes
 */
export function groupBySeller(rows, volumes) {
  /** @type {Map<string, { source: string, sellerId: string, sellerName: string|null, shipping: number|null, best: Map<string, any> }>} */
  const sellers = new Map();
  for (const row of rows) {
    if (!volumes.has(row.volumeId)) continue;
    const key = `${row.source}\u0000${row.sellerId}`;
    const seller = sellers.get(key) ?? {
      source: row.source,
      sellerId: row.sellerId,
      sellerName: row.sellerName,
      shipping: null,
      best: new Map(),
    };
    if (!seller.sellerName && row.sellerName) seller.sellerName = row.sellerName;
    if (row.shipping != null && (seller.shipping == null || row.shipping < seller.shipping))
      seller.shipping = row.shipping;
    const known = seller.best.get(row.volumeId);
    if (
      !known ||
      row.price < known.price ||
      (row.price === known.price && row.offerId < known.offerId)
    )
      seller.best.set(row.volumeId, row);
    sellers.set(key, seller);
  }
  return [...sellers.values()]
    .map((seller) => {
      /** @type {Map<string, { offerId: string, url: string, price: number, volumes: any[] }>} */
      const books = new Map();
      for (const [volumeId, row] of seller.best) {
        const volume = /** @type {MissingVolume} */ (volumes.get(volumeId));
        const book = books.get(row.offerId) ?? {
          offerId: row.offerId,
          url: row.url,
          price: row.price,
          volumes: [],
        };
        book.volumes.push({
          volumeId,
          collectionId: volume.collectionId,
          collection: volume.collection,
          number: volume.number,
          title: volume.title,
          priority: volume.priority,
        });
        books.set(row.offerId, book);
      }
      const items = [...books.values()];
      for (const book of items)
        book.volumes.sort(
          (a, b) => a.collection.localeCompare(b.collection, 'pl') || a.number - b.number,
        );
      items.sort(
        (a, b) =>
          a.volumes[0].collection.localeCompare(b.volumes[0].collection, 'pl') ||
          a.volumes[0].number - b.volumes[0].number,
      );
      return {
        source: seller.source,
        sellerId: seller.sellerId,
        sellerName: seller.sellerName,
        sellerUrl: sellerUrl(seller.source, seller.sellerId),
        books: items,
        priority: items.filter((book) => book.volumes.some((volume) => volume.priority)).length,
        total: items.reduce((sum, book) => sum + book.price, 0),
        shipping: seller.shipping,
      };
    })
    .filter((seller) => seller.books.length >= SELLER_MIN_VOLUMES)
    .sort((a, b) => b.books.length - a.books.length || b.priority - a.priority || a.total - b.total)
    .slice(0, SELLER_LIMIT);
}

/**
 * Sellers with several of the given missing volumes now, most volumes first.
 * @param {Repo} repository @param {MissingVolume[]} missing
 */
export function collectorSellers(repository, missing) {
  const volumes = new Map(
    missing.filter((volume) => volume.workIds.length).map((volume) => [volume.volumeId, volume]),
  );
  if (volumes.size < SELLER_MIN_VOLUMES) return [];
  const pairs = [...volumes.values()].flatMap((volume) =>
    volume.workIds.map((workId) => ({ v: volume.volumeId, w: workId })),
  );
  const rows = repository.database
    .prepare(
      // MATERIALIZED + CROSS JOIN keep the order: the few linked books first, then their editions,
      // matches and offers by index. Left to the planner it scans every buyable offer (201 → 4 ms on
      // the copy of the owner's database).
      `WITH p(v, w) AS MATERIALIZED (
         SELECT json_extract(value, '$.v'), json_extract(value, '$.w') FROM json_each(?))
       SELECT DISTINCT o.id AS offerId, o.source, o.seller_id AS sellerId, o.seller_name AS sellerName, p.v AS volumeId,
              o.current_price AS price, o.shipping_cost AS shipping, o.normalized_url AS url
         FROM p
         CROSS JOIN editions e ON e.work_id = p.w AND e.is_unknown = 0
         CROSS JOIN offer_matches m ON m.edition_id = e.id AND m.status = 'active'
         CROSS JOIN offers o ON o.id = m.offer_id
        WHERE o.availability IN ('available', 'unconfirmed')
          AND o.current_price > 0 AND o.current_price < 1000000
          AND o.seller_id IS NOT NULL AND o.seller_id <> ''`,
    )
    .all(JSON.stringify(pairs));
  return groupBySeller(
    rows.map((/** @type {any} */ row) => ({
      offerId: String(row.offerId),
      source: String(row.source),
      sellerId: String(row.sellerId),
      sellerName: row.sellerName == null ? null : String(row.sellerName),
      volumeId: String(row.volumeId),
      price: Number(row.price),
      shipping: row.shipping == null ? null : Number(row.shipping),
      url: String(row.url),
    })),
    volumes,
  );
}
