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

  // Why a manual price cannot be sent (null when it can); the server accepts 0,01 to 99 999,99 zł.
  function priceProblem(value) {
    const text = String(value ?? '').trim();
    if (!text) return null;
    if (/^-/.test(text)) return 'Cena nie może być ujemna.';
    const amount = grosze(text);
    if (amount == null)
      return 'Cena ma niepoprawny format. Wpisz kwotę w zł, np. 15,00 (bez waluty i spacji).';
    if (amount === 0) return 'Cena musi być większa od zera.';
    if (amount > 9999999) return 'Cena jest zbyt wysoka (maksymalnie 99 999,99 zł).';
    return null;
  }

  function purchase(costs, resale) {
    if (![...costs, resale].every((value) => Number.isSafeInteger(value) && value >= 0))
      return null;
    const total = costs.reduce((sum, cost) => sum + cost, 0);
    const profit = resale - total;
    return { total, profit, roi: total ? (profit / total) * 100 : null };
  }

  globalThis.bookflipPurchase = { grosze, visiblePrice, priceProblem, purchase };
})();
