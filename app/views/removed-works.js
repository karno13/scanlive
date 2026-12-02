// "Usuń z katalogu": a button in the book page's action bar and the "Usunięte z katalogu" panel among the
// catalogue tools. Removal hides the book with its editions and rejects its offers, also future
// ones (catalog-removal.mjs); the toast and the panel restore it exactly.

const offersWord = (n) =>
  n === 1 ? '1 oferta' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? `${n} oferty` : `${n} ofert`;
const changed = () => document.dispatchEvent(new CustomEvent('bookflip-catalog-removed'));

async function restore(workId, { json, toast, loadCatalogData }) {
  const result = await json('/api/catalog/removed-works/' + encodeURIComponent(workId) + '/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  toast(`Przywrócono „${result.title}” (${offersWord(result.offers)}).`);
  await loadCatalogData();
  changed();
}

/**
 * Removes a book at once, without a confirmation (owner request 2026-11-15): the removal is fully
 * reversible, so the toast's „Cofnij” and the „Usunięte z katalogu” panel are the safety net.
 */
export async function removeWork(workId, { json, toast, loadCatalogData }) {
  const result = await json('/api/catalog/works/' + encodeURIComponent(workId) + '/removal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  toast(`Usunięto z katalogu: „${String(result.title).split(' / ')[0]}”${result.offers ? ` (odrzucone oferty: ${result.offers})` : ''}.`, {
    label: 'Cofnij',
    onClick: () => restore(workId, { json, toast, loadCatalogData }),
    onError: (error) => toast('Nie przywrócono: ' + error.message),
  });
  await loadCatalogData();
  changed();
  return result;
}

/** "Usuń z katalogu" in the book page's action bar. */
export function mountWorkRemoval({ row, button, json, toast, loadCatalogData, onRemoved }) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await removeWork(row.id, { json, toast, loadCatalogData });
      onRemoved?.();
    } catch (error) {
      toast('Nie usunięto: ' + error.message);
    } finally {
      button.disabled = false;
    }
  });
}

/** "Usunięte z katalogu" panel: every removed book with "Przywróć". */
export function mountRemovedWorks({ $, json, escapeHtml, toast, loadCatalogData }) {
  const panel = $('#catalogRemoved');
  const body = $('#catalogRemovedBody');
  if (!panel || !body) return;
  body.innerHTML = '<label class="field"><span>Szukaj w usuniętych</span><input type="search" placeholder="Wpisz tytuł książki"></label><p class="inline-note" role="status"></p><div></div>';
  const search = body.querySelector('input');
  const status = body.querySelector('[role="status"]');
  const results = body.lastElementChild;
  const fold = (value) => value.toLocaleLowerCase('pl').normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l');
  let rows = [];
  let refreshId = 0;
  function filter() {
    const terms = fold(search.value.trim()).split(/\s+/);
    let matches = 0;
    for (const { row, title } of rows) {
      const visible = terms.every((term) => title.includes(term));
      row.style.display = visible ? '' : 'none';
      if (visible) matches++;
    }
    status.textContent = rows.length && !matches ? 'Brak pasujących tytułów.' : '';
  }
  search.addEventListener('input', filter);
  async function refresh() {
    const id = ++refreshId;
    try {
      const { items } = await json('/api/catalog/removed-works');
      if (id !== refreshId) return;
      panel.querySelector('summary').textContent = items.length
        ? `Usunięte z katalogu (${items.length})`
        : 'Usunięte z katalogu';
      results.innerHTML = items.length
        ? '<ul class="removed-works">' +
          items
            .map(
              (item) =>
                `<li><span>${escapeHtml(item.title.split(' / ')[0])}</span><small>${escapeHtml(new Date(item.removedAt).toLocaleDateString('pl-PL'))} · odrzucone: ${escapeHtml(offersWord(item.rejectedOffers))}</small><button class="button secondary compact" type="button" data-restore-work="${escapeHtml(item.workId)}">Przywróć</button></li>`,
            )
            .join('') +
          '</ul>'
        : '<p class="inline-note">Nic nie zostało usunięte.</p>';
      rows = Array.from(results.querySelectorAll('li'), (row, index) => ({ row, title: fold(items[index].title) }));
      filter();
      results.querySelectorAll('[data-restore-work]').forEach((button) =>
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            await restore(button.dataset.restoreWork, { json, toast, loadCatalogData });
          } catch (error) {
            toast('Nie przywrócono: ' + error.message);
            button.disabled = false;
          }
        }),
      );
    } catch (error) {
      if (id !== refreshId) return;
      rows = [];
      filter();
      results.innerHTML = `<p class="inline-note">Nie udało się wczytać listy: ${escapeHtml(error.message)}</p>`;
    }
  }
  panel.addEventListener('toggle', () => {
    if (panel.open) void refresh();
  });
  document.addEventListener('bookflip-catalog-removed', () => void refresh());
  void refresh();
}

/**
 * "Dzieła z szerokich fraz" panel: books the scan added only because a broad one-word phrase
 * ("Zabójca") returned any book with that word (junk-works.mjs). All ticked; one click removes the
 * ticked ones through the normal, reversible removal (restore from "Usunięte z katalogu").
 */
export function mountJunkWorks({ $, json, escapeHtml, toast, loadCatalogData }) {
  const panel = $('#catalogJunk');
  const body = $('#catalogJunkBody');
  if (!panel || !body) return;
  async function refresh() {
    try {
      const { items } = await json('/api/catalog/junk-works');
      panel.querySelector('summary').textContent = items.length
        ? `Dzieła z szerokich fraz (${items.length})`
        : 'Dzieła z szerokich fraz';
      if (!items.length) {
        body.innerHTML = '<p class="inline-note">Nic podejrzanego: żadne dzieło nie powstało tylko z szerokiej frazy.</p>';
        return;
      }
      body.innerHTML =
        '<p class="inline-note">Książki dodane przez skan tylko dlatego, że szeroka, jednowyrazowa fraza zwróciła dowolną książkę z tym słowem. Wśród nich bywają też dobre książki (np. „Legion 501”, „Zaragoz”): zaznacz te do usunięcia albo „Zaznacz wszystkie” i odznacz dobre. Usunięte wracają z „Usuniętych z katalogu”.</p><ul class="removed-works">' +
        items
          .map(
            (item) =>
              `<li><label><input type="checkbox" data-junk-work="${escapeHtml(item.workId)}"> <span>${escapeHtml(item.title.split(' / ')[0])}</span></label><small>${escapeHtml(item.authors.join(', ') || 'autor nieznany')} · fraza „${escapeHtml(item.phrase)}” · ${escapeHtml(offersWord(item.offers))}</small></li>`,
          )
          .join('') +
        '</ul><button class="button ghost compact" type="button" id="tickAllJunkWorks">Zaznacz wszystkie</button> <button class="button secondary compact" type="button" id="removeJunkWorks"></button>';
      const button = body.querySelector('#removeJunkWorks');
      const ticked = () => [...body.querySelectorAll('[data-junk-work]:checked')].map((box) => box.dataset.junkWork);
      const label = () => {
        button.textContent = `Usuń zaznaczone (${ticked().length})`;
        button.disabled = !ticked().length;
      };
      body.querySelectorAll('[data-junk-work]').forEach((box) => box.addEventListener('change', label));
      body.querySelector('#tickAllJunkWorks').addEventListener('click', () => {
        body.querySelectorAll('[data-junk-work]').forEach((box) => { box.checked = true; });
        label();
      });
      label();
      button.addEventListener('click', async () => {
        const ids = ticked();
        if (!ids.length || !confirm(`Usunąć z katalogu ${ids.length} dzieł znalezionych szerokimi frazami? Można je przywrócić z „Usuniętych z katalogu”.`)) return;
        button.disabled = true;
        try {
          const result = await json('/api/catalog/junk-works/remove', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ workIds: ids }),
          });
          toast(`Usunięto z katalogu: ${result.removed.length} dzieł.`);
          await loadCatalogData();
          document.dispatchEvent(new CustomEvent('bookflip-catalog-removed'));
        } catch (error) {
          toast('Nie usunięto: ' + error.message);
          label();
        }
      });
    } catch (error) {
      body.innerHTML = `<p class="inline-note">Nie udało się wczytać listy: ${escapeHtml(error.message)}</p>`;
    }
  }
  panel.addEventListener('toggle', () => {
    if (panel.open) void refresh();
  });
  document.addEventListener('bookflip-catalog-removed', () => void refresh());
  void refresh();
}
