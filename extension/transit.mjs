// Texts and rows of the popup's „W drodze” section (0.13.0). Pure: the popup calls it, Node tests
// call it. The data is the server's answer of GET /api/extension/in-transit; titles and collection
// names are passed on as plain text (the popup sets them with textContent).
export const CONFIRM_DELAY_MS = 700;

export function daysText(days) {
  if (days <= 0) return 'od dziś';
  return days === 1 ? 'od 1 dnia' : 'od ' + days + ' dni';
}

// Rows for the list and the one note about the oldest parcel; `null` when nothing is on its way.
export function transitView(data) {
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!items.length) return null;
  const limit = Number.isInteger(data.staleDays) ? data.staleDays : 14;
  const rows = items.map((item) => ({
    copyIds: item.copyIds,
    title: item.title + ' · tom ' + item.number,
    meta:
      item.collection +
      (item.also?.length ? ' (też: ' + item.also.join(', ') + ')' : '') +
      ' · w drodze ' +
      daysText(item.days),
    late: item.days > limit,
  }));
  const oldest = items[0];
  return {
    head: 'W drodze (' + (data.total ?? items.length) + ')',
    note:
      oldest.days > limit ? 'Najstarsza czeka od ' + oldest.days + ' dni — sprawdź przesyłkę.' : '',
    rows,
    allIds: [...new Set(items.flatMap((item) => item.copyIds))],
  };
}

export function receivedText(answer) {
  if (answer?.status === 'done') {
    const left = answer.rejected?.length ?? 0;
    return (
      'Na półce: ' +
      answer.changed +
      ' egz.' +
      (left ? ' Pominięto ' + left + ' (już na półce).' : '')
    );
  }
  return 'Nic do zmiany — już na półce.';
}
