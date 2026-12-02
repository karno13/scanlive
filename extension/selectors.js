// The one place that knows what Vinted's pages look like: every selector and DOM-derived pattern the
// extension relies on. When Vinted changes its layout, this is the only file to edit; the diagnostic
// report (page-check.js) counts the hits of each probe listed here.
(() => {
  // Page types, from the path only.
  const itemPath = /^\/items\/(\d{1,20})(?:-|\/|$)/;
  const memberPath = /^\/member\/(\d{1,20})(?:-|\/|$)/;
  const listPath = /^\/(?:catalog|member|favorites|favourites)(?:\/|$)/;
  // Pages whose offer cards get badges and frames: lists, wardrobes and the home page feed.
  const cardPage = (pathname) => pathname === '/' || listPath.test(String(pathname ?? ''));

  // Offer links and cards of list pages and wardrobes.
  const itemLink = 'a[href*="/items/"]';
  const card = '[data-testid$="-item"]';
  const cardPrice =
    '[data-testid$="--price-text"], [data-testid$="--price"], [data-testid="item-price"]';
  const cardImage = 'img[data-testid$="--image--img"]';

  // The listing page itself.
  const itemPrice =
    'main [data-testid="item-price"], main [data-testid="item-price-value"], main [itemprop="price"]';
  const heading = 'main h1';
  const headingFallback = 'h1';
  const description =
    '[data-testid="item-description"], [data-testid="item-description-text"], [itemprop="description"]';
  const sellerLink = 'main a[href*="/member/"]';

  // Alt texts of card images that are not titles.
  const genericAlt = /^(?:zdjęcie|image|photo|item|produkt)\b/i;
  // ISBN-labelled fragments of a listing description.
  const isbnFragment = /\bISBN(?:-1[03])?\s*:?\s*[0-9Xx](?:[\s\-‐–—]?[0-9Xx]){9,12}(?![0-9Xx])/gi;
  // Seller block of the page: the link must sit in one, outside menus, comments and recommendations.
  const sellerBlock = /seller|profile|user-info|owner/;
  const notSellerBlock = /header|nav|footer|comment|feedback|review|menu|account|similar|related/;

  function pageType(pathname) {
    const path = String(pathname ?? '');
    if (itemPath.test(path)) return 'oferta';
    if (memberPath.test(path)) return 'profil';
    if (listPath.test(path)) return 'lista';
    return 'inna';
  }

  const itemIdFromPath = (pathname) => itemPath.exec(String(pathname ?? ''))?.[1] ?? null;
  const memberIdFromPath = (pathname) => memberPath.exec(String(pathname ?? ''))?.[1] ?? null;

  function imageForLink(anchor) {
    const nested = anchor.querySelector('img');
    if (nested) return nested;
    const container = anchor.closest(card);
    return container?.querySelectorAll(itemLink).length === 1
      ? container.querySelector(cardImage)
      : null;
  }

  /** The title of a card from the alt text of its image, or '' when the alt is not a title. */
  function titleFromAlt(alt) {
    const text = String(alt ?? '').trim();
    return text.length >= 4 && text.length <= 120 && !genericAlt.test(text) ? text : '';
  }

  /** ISBN-labelled fragments of a description text. */
  function isbnFragments(text) {
    return [...String(text ?? '').matchAll(isbnFragment)].map((match) => match[0]);
  }

  /** Title and description of the listing page, as the page shows them. */
  function listingText(doc) {
    const title = (
      doc.querySelector(heading)?.textContent ||
      doc.querySelector(headingFallback)?.textContent ||
      ''
    )
      .trim()
      .slice(0, 250);
    return { title, description: doc.querySelector(description)?.textContent || '' };
  }

  /**
   * Links to profiles on the listing page with the chain of data-testid values and header/nav/footer
   * tags around each, for sellerFromLinks.
   */
  function sellerEntries(doc) {
    return [...doc.querySelectorAll(sellerLink)].map((a) => {
      const area = [];
      for (let el = a; el && el !== doc.body; el = el.parentElement) {
        const testId = el.getAttribute?.('data-testid');
        if (testId) area.push(testId);
        if (['HEADER', 'NAV', 'FOOTER'].includes(el.tagName)) area.push(el.tagName);
      }
      return { href: a.getAttribute('href') || '', area: area.join(' ') };
    });
  }

  // The seller's profile id from the links of the page. Each entry: { href, area } where area is the
  // chain of data-testid values and header/nav/footer tags around the link. Only links inside a
  // seller/profile block, outside menus and comments, count; exactly one profile or no hint at all.
  function sellerFromLinks(entries) {
    const ids = new Set();
    for (const entry of Array.isArray(entries) ? entries : []) {
      const area = String(entry?.area ?? '').toLowerCase();
      if (!sellerBlock.test(area) || notSellerBlock.test(area)) continue;
      const id = /\/member\/(\d{1,20})(?:-|\/|\?|$)/.exec(String(entry?.href ?? ''))?.[1];
      if (id) ids.add(id);
    }
    return ids.size === 1 ? [...ids][0] : null;
  }

  // What the diagnostic report counts: name (shown in the report), page types where a zero is
  // suspicious, and how to count on a document.
  const all = (selector) => (doc) => doc.querySelectorAll(selector).length;
  // The two probes page-check.js reads by name (the canary): one constant, not two spellings.
  const PROBE_NAMES = { itemLinks: 'linki do ofert', cards: 'linki do ofert ze zdjęciem' };
  const probes = [
    { name: PROBE_NAMES.itemLinks, pages: ['lista', 'profil'], count: all(itemLink) },
    {
      name: PROBE_NAMES.cards,
      pages: ['lista', 'profil'],
      count: (doc) => [...doc.querySelectorAll(itemLink)].filter(imageForLink).length,
    },
    { name: 'karty ofert', pages: ['lista', 'profil'], count: all(card) },
    { name: 'ceny na kartach', pages: ['lista', 'profil'], count: all(cardPrice) },
    { name: 'cena oferty', pages: ['oferta'], count: all(itemPrice) },
    { name: 'tytuł oferty', pages: ['oferta'], count: all(heading + ', ' + headingFallback) },
    { name: 'opis oferty', pages: ['oferta'], count: all(description) },
    { name: 'link do profilu sprzedawcy', pages: ['oferta'], count: all(sellerLink) },
  ];

  /** Hits per probe on a document: [{ name, count, expected }]; expected = a zero would be suspicious here. */
  function probe(doc, pathname) {
    const type = pageType(pathname);
    return probes.map(({ name, pages, count }) => {
      let hits = 0;
      try {
        hits = count(doc);
      } catch {
        hits = 0;
      }
      return { name, count: hits, expected: pages.includes(type) };
    });
  }

  globalThis.bookflipSelectors = {
    itemLink,
    card,
    cardPrice,
    imageForLink,
    itemPrice,
    listPath,
    cardPage,
    pageType,
    itemIdFromPath,
    memberIdFromPath,
    titleFromAlt,
    isbnFragments,
    listingText,
    sellerEntries,
    sellerFromLinks,
    probe,
    PROBE_NAMES,
  };
})();
