(() => {
  function grosze(value) {
    const text = String(value).trim();
    if (!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(text)) return null;
    const [whole, fraction = ''] = text.split(/[.,]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }

  function visiblePrice(text) {
    const normalized = text.trim().replace(/[\u00a0\u202f]/g, ' ');
    const match = /^(\d{1,6}|\d{1,3}(?: \d{3})+)([.,]\d{2})?\s*(?:zł|PLN)$/i.exec(normalized);
    return match ? grosze(match[1].replaceAll(' ', '') + (match[2] || '')) : null;
  }

  function purchase(costs, resale) {
    if (![...costs, resale].every((value) => Number.isSafeInteger(value) && value >= 0))
      return null;
    const total = costs.reduce((sum, cost) => sum + cost, 0);
    const profit = resale - total;
    return { total, profit, roi: total ? (profit / total) * 100 : null };
  }

  function maxPurchasePrice(resale, shipping, saleCosts, targetProfit) {
    if (
      ![resale, shipping, saleCosts, targetProfit].every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      return null;
    return resale - shipping - saleCosts - targetProfit;
  }

  globalThis.bookflipPurchase = { grosze, visiblePrice, purchase, maxPurchasePrice };
})();
