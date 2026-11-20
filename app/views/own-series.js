// Książki → „Serie”: the owner builds series by hand (work-series-api.mjs). „Nowa seria” creates
// one (name and, optionally, the group it sits in), „Dodaj książki” finds books by title and adds
// them, × takes a book out, and an own series can be renamed, regrouped or deleted (its books stay
// in the catalogue). After every change the tree is read again (`reload`).
const enc = encodeURIComponent;

/** The bar above the tree: „Nowa seria” and its form. Pure (tested). */
export function newSeriesMarkup(groups, escapeHtml) {
  return `<div class="own-series-bar"><button type="button" class="button secondary compact" data-own-new>Nowa seria</button><form class="own-series-form" data-own-form hidden><label class="field"><span>Nazwa serii</span><input name="name" maxlength="120" required placeholder="np. Duchy Gaunta"></label><label class="field"><span>Grupa (opcjonalnie)</span><input name="grouping" maxlength="100" list="seriesGroups" placeholder="np. Warhammer — bez grupy seria jest osobną grupą"></label><button type="submit" class="button primary compact">Utwórz</button><button type="button" class="button ghost compact" data-own-cancel>Anuluj</button></form><datalist id="seriesGroups">${groups.map((name) => `<option value="${escapeHtml(name)}">`).join('')}</datalist></div>`;
}

/** The buttons of one named cycle. Pure (tested). */
export function cycleActionsMarkup(cycle, universe, escapeHtml) {
  if (!cycle.name) return '';
  const name = escapeHtml(cycle.name);
  const own = cycle.own
    ? `<button type="button" class="button ghost compact" data-series-rename="${name}" data-grouping="${escapeHtml(universe === cycle.name ? '' : universe)}">Zmień nazwę lub grupę</button><button type="button" class="button ghost compact" data-series-delete="${name}">Usuń serię</button>`
    : '';
  return `<button type="button" class="button ghost compact" data-series-add="${name}">Dodaj książki</button>${own}`;
}

/** A found book in the „Dodaj książki” search. Pure (tested). */
export function candidateMarkup(work, series, escapeHtml) {
  const inSeries = work.series && work.series !== series ? ` <small>· teraz w serii „${escapeHtml(work.series)}”</small>` : '';
  const already = work.series === series;
  return `<li><span>${escapeHtml(work.title)}${inSeries}</span>${already ? '<small>już w tej serii</small>' : `<button type="button" class="button secondary compact" data-add-work="${escapeHtml(work.id)}"${work.series ? ' data-move="1"' : ''}>${work.series ? 'Przenieś tutaj' : 'Dodaj'}</button>`}</li>`;
}

export function installOwnSeriesActions({ list, json, toast, escapeHtml, confirmDialog, reload }) {
  const write = (url, method, body) =>
    json(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const fail = (what, error) => toast(`${what}: ${error.message}`);

  // „Nowa seria”.
  const form = list.querySelector('[data-own-form]');
  list.querySelector('[data-own-new]')?.addEventListener('click', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) form.querySelector('[name="name"]').focus();
  });
  list.querySelector('[data-own-cancel]')?.addEventListener('click', () => (form.hidden = true));
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = form.querySelector('[name="name"]').value.trim();
    const grouping = form.querySelector('[name="grouping"]').value.trim();
    try {
      await write('/api/catalog/my-series', 'POST', { name, grouping });
      toast(`Utworzono serię „${name}”. Dodaj do niej książki przyciskiem „Dodaj książki”.`);
      await reload();
      document.getElementById('series-' + name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-'))?.scrollIntoView({ block: 'start' });
    } catch (error) {
      fail(error.message === 'SERIES_EXISTS' ? 'Taka seria już istnieje' : 'Nie utworzono serii', error);
    }
  });

  // „Dodaj książki”: search by title among the catalogue's works.
  list.querySelectorAll('[data-series-add]').forEach((button) =>
    button.addEventListener('click', () => {
      const cycle = button.closest('.series-cycle');
      let box = cycle.querySelector('.series-add-box');
      if (box) {
        box.remove();
        return;
      }
      const series = button.dataset.seriesAdd;
      box = document.createElement('div');
      box.className = 'series-add-box';
      box.innerHTML = `<input type="search" placeholder="Szukaj książki: tytuł, autor lub ISBN" aria-label="Szukaj książki do serii ${escapeHtml(series)}"><ul class="series-add-results"></ul>`;
      cycle.querySelector('.series-cycle-head').after(box);
      const input = box.querySelector('input');
      const results = box.querySelector('ul');
      let timer = null;
      let annotations = new Map();
      json('/api/catalog/series')
        .then((data) => (annotations = new Map(data.items.map((item) => [item.workId, item.series]))))
        .catch(() => {});
      const search = async () => {
        const query = input.value.trim();
        if (query.length < 2) {
          results.innerHTML = '';
          return;
        }
        try {
          const found = await json('/api/catalog/works?' + new URLSearchParams({ query, limit: '10' }));
          results.innerHTML = found.items.length
            ? found.items.map((work) => candidateMarkup({ id: work.id, title: work.title, series: annotations.get(work.id) || null }, series, escapeHtml)).join('')
            : '<li class="inline-note">Nic nie znaleziono.</li>';
          results.querySelectorAll('[data-add-work]').forEach((add) =>
            add.addEventListener('click', async () => {
              try {
                await write(`/api/catalog/my-series/${enc(series)}/works`, 'POST', { workIds: [add.dataset.addWork], move: add.dataset.move === '1' });
                toast('Dodano do serii.');
                await reload();
              } catch (error) {
                fail('Nie dodano', error);
              }
            }),
          );
        } catch (error) {
          results.innerHTML = `<li class="inline-note">Nie udało się wyszukać: ${escapeHtml(error.message)}</li>`;
        }
      };
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(search, 250);
      });
      input.focus();
    }),
  );

  // × under a book: out of the series (the book stays in the catalogue).
  list.querySelectorAll('[data-series-remove]').forEach((button) =>
    button.addEventListener('click', async () => {
      try {
        await write(`/api/catalog/my-series/${enc(button.dataset.cycle)}/works/${enc(button.dataset.seriesRemove)}`, 'DELETE');
        toast('Usunięto z serii.');
        await reload();
      } catch (error) {
        fail('Nie usunięto z serii', error);
      }
    }),
  );

  list.querySelectorAll('[data-series-rename]').forEach((button) =>
    button.addEventListener('click', () => {
      const cycle = button.closest('.series-cycle');
      let form = cycle.querySelector('.series-rename-form');
      if (form) {
        form.remove();
        return;
      }
      const current = button.dataset.seriesRename;
      form = document.createElement('form');
      form.className = 'own-series-form series-rename-form';
      form.innerHTML = `<label class="field"><span>Nazwa serii</span><input name="name" maxlength="120" required></label><label class="field"><span>Grupa (puste = osobna grupa)</span><input name="grouping" maxlength="100" list="seriesGroups"></label><button type="submit" class="button primary compact">Zapisz</button><button type="button" class="button ghost compact" data-rename-cancel>Anuluj</button>`;
      form.querySelector('[name="name"]').value = current;
      form.querySelector('[name="grouping"]').value = button.dataset.grouping || '';
      cycle.querySelector('.series-cycle-head').after(form);
      form.querySelector('[data-rename-cancel]').addEventListener('click', () => form.remove());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        try {
          await write(`/api/catalog/my-series/${enc(current)}`, 'PUT', {
            name: form.querySelector('[name="name"]').value,
            grouping: form.querySelector('[name="grouping"]').value,
          });
          toast('Zapisano serię.');
          await reload();
        } catch (error) {
          fail(error.message === 'SERIES_EXISTS' ? 'Taka seria już istnieje' : 'Nie zapisano', error);
        }
      });
      form.querySelector('[name="name"]').focus();
    }),
  );

  list.querySelectorAll('[data-series-delete]').forEach((button) =>
    button.addEventListener('click', async () => {
      const name = button.dataset.seriesDelete;
      const ok = await confirmDialog('Książki zostaną w katalogu, tylko przestaną należeć do tej serii.', {
        title: `Usunąć serię „${name}”?`,
        confirmLabel: 'Usuń serię',
        danger: true,
      });
      if (!ok) return;
      try {
        await write(`/api/catalog/my-series/${enc(name)}`, 'DELETE');
        toast(`Usunięto serię „${name}”.`);
        await reload();
      } catch (error) {
        fail('Nie usunięto serii', error);
      }
    }),
  );
}
