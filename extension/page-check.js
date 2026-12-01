// Selector canary: does a Vinted list page look like a list while the card parser finds nothing?
(() => {
  const listPath = /^\/(?:catalog|member|favorites|favourites)(?:\/|$)/;
  const MIN_LINKS = 2;
  const MESSAGE = 'Wtyczka nie rozpoznaje kart — Vinted mógł zmienić układ.';

  /** True when the page is a list, offer links are present, but no card was recognised. */
  function layoutChanged({ pathname, cards, itemLinks }) {
    return (
      listPath.test(String(pathname)) &&
      Number(cards) === 0 &&
      Number.isFinite(itemLinks) &&
      itemLinks >= MIN_LINKS
    );
  }

  globalThis.bookflipPage = { listPath, layoutChanged, MESSAGE };
})();
