// Katalog → „Etykiety”: the owner's labels as collections (label-collections.mjs). The list shows
// every label with its number of books and „Nowa etykieta”; inside a label the books stand in the
// owner's order with a volume number, ↑ ↓ (keyboard) or dragging to reorder, a book search to add
// books, × to take one out; a label can be renamed (a name that exists asks to merge) or deleted
// (its books stay in the catalogue). Organisation only, never identification evidence.
import { confirmDialog } from '../core/dialogs.js';
import { fillNameLists } from './labels.js';
import { createLatest } from './entity-search.js';

const enc = encodeURIComponent;

export function booksWord(n) {
  if (n === 1) return 'książka';
  return n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'książki' : 'książek';
}

/** The ids with `id` moved one place up (-1) or down (+1); unchanged at the ends. Pure (tested). */
export function moved(ids, id, delta) {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** The ids with `id` dropped onto the place of `target`. Pure (tested). */
export function droppedOn(ids, id, target) {
  const from = ids.indexOf(id);
  const to = ids.indexOf(target);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** Books by their volume number (without one: after them, in the present order). Pure (tested). */
export function idsByVolume(works) {
  return works
    .map((work, index) => ({ work, index }))
    .sort((a, b) => (a.work.volume ?? Infinity) - (b.work.volume ?? Infinity) || a.index - b.index)
    .map((item) => item.work.id);
}

/** The list of labels. Pure (tested). */
export function collectionsMarkup(items, escapeHtml) {
  return `<div class="label-bar"><button type="button" class="button secondary compact" data-label-new>Nowa etykieta</button><form class="label-form" data-label-form hidden><label class="field"><span>Nazwa etykiety</span><input name="name" maxlength="60" required placeholder="np. Duchy Gaunta"></label><button type="submit" class="button primary compact">Utwórz</button><button type="button" class="button ghost compact" data-label-cancel>Anuluj</button></form></div>${
    items.length
      ? `<ul class="label-collections">${items.map((item) => `<li><button type="button" class="label-card" data-label-open="${escapeHtml(item.label)}"><strong>${escapeHtml(item.label)}</strong><small>${item.works} ${booksWord(item.works)}</small></button></li>`).join('')}</ul>`
      : '<p class="inline-note">Nie ma jeszcze etykiet. „Nowa etykieta” tworzy pustą kolekcję, książki dodasz w jej środku.</p>'
  }`;
}

/** One book of a collection. Pure (tested). */
export function bookRowMarkup(work, index, count, escapeHtml) {
  const id = escapeHtml(work.id);
  const title = escapeHtml(work.title);
  const authors = (work.authors || []).length ? `<small>${escapeHtml(work.authors.join(', '))}</small>` : '';
  return `<li class="label-book" data-label-row="${id}"><span class="label-drag" draggable="true" title="Przeciągnij, aby zmienić miejsce" aria-hidden="true">⠿</span><span class="label-position" title="Miejsce w kolejności">${index + 1}</span><span class="label-book-title"><button type="button" class="link-button" data-label-book="${id}">${title}</button>${authors}</span><label class="label-volume"><span>Tom</span><input type="number" min="1" max="10000" inputmode="numeric" value="${work.volume ?? ''}" data-label-volume="${id}" aria-label="Numer tomu: ${title}"></label><button type="button" class="button ghost compact" data-label-move="-1" data-id="${id}" aria-label="Przesuń w górę: ${title}"${index === 0 ? ' disabled' : ''}>↑</button><button type="button" class="button ghost compact" data-label-move="1" data-id="${id}" aria-label="Przesuń w dół: ${title}"${index === count - 1 ? ' disabled' : ''}>↓</button><button type="button" class="button ghost compact" data-label-remove="${id}" aria-label="Usuń z etykiety: ${title}" title="Usuń z etykiety (książka zostaje w katalogu)">×</button></li>`;
}

/** The inside of one label. Pure (tested). */
export function collectionMarkup(data, escapeHtml) {
  const name = escapeHtml(data.label);
  const works = data.works;
  return `<div class="label-head"><button type="button" class="link-button" data-label-back>← Wszystkie etykiety</button><h3>${name}</h3><small>${works.length} ${booksWord(works.length)}</small><span class="label-head-actions"><button type="button" class="button ghost compact" data-label-rename>Zmień nazwę</button>${works.length > 1 ? '<button type="button" class="button ghost compact" data-label-by-volume title="Ułóż książki rosnąco według numerów tomów">Ułóż według tomów</button>' : ''}<button type="button" class="button ghost compact" data-label-delete>Usuń etykietę</button></span></div><form class="label-form" data-label-rename-form hidden><label class="field"><span>Nazwa etykiety</span><input name="name" maxlength="60" required value="${name}"></label><button type="submit" class="button primary compact">Zapisz</button><button type="button" class="button ghost compact" data-label-rename-cancel>Anuluj</button></form><div class="label-add"><label class="field"><span>Dodaj książkę do etykiety</span><input type="search" data-label-search placeholder="Szukaj: tytuł, autor lub ISBN" autocomplete="off"></label><ul class="label-add-results" data-label-results aria-live="polite"></ul></div>${
    works.length
      ? `<ol class="label-books">${works.map((work, index) => bookRowMarkup(work, index, works.length, escapeHtml)).join('')}</ol>`
      : '<p class="inline-note">Ta etykieta jest pusta. Wyszukaj książkę powyżej i dodaj ją; kolejne trafiają na koniec.</p>'
  }`;
}

/** A found book in the add-search. Pure (tested). */
export function candidateMarkup(work, inLabel, escapeHtml) {
  return `<li><span>${escapeHtml(work.title)}${(work.authors || []).length ? ` <small>${escapeHtml(work.authors.join(', '))}</small>` : ''}</span>${inLabel ? '<small>już w tej etykiecie</small>' : `<button type="button" class="button secondary compact" data-label-add="${escapeHtml(work.id)}">Dodaj</button>`}</li>`;
}

export function createLabelCollections({ json, toast, escapeHtml, openBook }) {
  let open = null; // the name of the label that is open, or null for the list
  let loadedAt = 0;
  let data = null;
  let view = null; // { list } of the current render
  const write = (url, method, body) =>
    json(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const refreshLists = () => void fillNameLists({ json, escapeHtml });
  const fail = (what, error) => toast(`${what}: ${error.message}`);

  const renders = createLatest(); // an older answer never overwrites a newer render

  async function render(list, { background = false } = {}) {
    view = { list };
    const editing = list.querySelector('form:not([hidden]), .label-book input:focus, [data-label-search]:focus, .label-add-results li');
    if (background && list.querySelector('.label-root') && (editing || Date.now() - loadedAt < 10000)) return;
    const request = renders.next();
    const keep = list.querySelector('.label-root') ? null : '<p class="inline-note">Wczytuję etykiety…</p>';
    if (keep) list.innerHTML = keep;
    try {
      if (open) {
        try {
          data = await json(`/api/catalog/labels/${enc(open)}/works`);
        } catch (error) {
          if (error.message !== 'LABEL_NOT_FOUND') throw error;
          open = null;
        }
      }
      const labels = open ? null : await json('/api/catalog/labels');
      if (!renders.isCurrent(request) || document.body.dataset.catalogView !== 'labels') return;
      loadedAt = Date.now();
      const needle = document.querySelector('#catalogSearch')?.value.trim().toLocaleLowerCase('pl') || '';
      list.innerHTML = `<div class="label-root">${
        open
          ? collectionMarkup(data, escapeHtml)
          : collectionsMarkup(
              labels.items.filter((item) => !needle || item.label.toLocaleLowerCase('pl').includes(needle)).sort((a, b) => a.label.localeCompare(b.label, 'pl')),
              escapeHtml,
            )
      }</div>`;
      wire(list);
    } catch (error) {
      if (!renders.isCurrent(request)) return;
      list.innerHTML = `<p class="inline-note">Nie udało się odczytać etykiet: ${escapeHtml(error.message)}</p>`;
    }
  }
  const redraw = () => view && render(view.list);
  const base = () => `/api/catalog/labels/${enc(open)}`;

  async function save(ids, focus) {
    try {
      data = await write(`${base()}/order`, 'PUT', { workIds: ids });
      await redraw();
      if (focus) {
        const target = [...view.list.querySelectorAll('[data-label-move]')].find((b) => b.dataset.id === focus.id && b.dataset.labelMove === focus.delta && !b.disabled);
        (target || [...view.list.querySelectorAll('[data-label-move]')].find((b) => b.dataset.id === focus.id && !b.disabled))?.focus();
      }
    } catch (error) {
      fail('Nie zapisano kolejności', error);
    }
  }

  function wire(list) {
    const show = (selector) => list.querySelector(selector);
    // --- list ---
    const form = show('[data-label-form]');
    show('[data-label-new]')?.addEventListener('click', () => {
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector('input').focus();
    });
    show('[data-label-cancel]')?.addEventListener('click', () => (form.hidden = true));
    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = form.querySelector('input').value.trim();
      try {
        const made = await write('/api/catalog/labels', 'POST', { name });
        toast(`Utworzono etykietę „${made.label}”.`);
        open = made.label;
        refreshLists();
        await redraw();
        show('[data-label-search]')?.focus();
      } catch (error) {
        fail(error.message === 'LABEL_EXISTS' ? 'Taka etykieta już istnieje' : 'Nie utworzono etykiety', error);
      }
    });
    list.querySelectorAll('[data-label-open]').forEach((button) =>
      button.addEventListener('click', () => {
        open = button.dataset.labelOpen;
        void redraw();
      }),
    );
    if (!open) return;
    // --- inside a label ---
    show('[data-label-back]').addEventListener('click', () => {
      open = null;
      void redraw();
    });
    const ids = () => data.works.map((work) => work.id);
    list.querySelectorAll('[data-label-book]').forEach((button) => button.addEventListener('click', () => openBook(button.dataset.labelBook)));
    list.querySelectorAll('[data-label-move]').forEach((button) =>
      button.addEventListener('click', () => void save(moved(ids(), button.dataset.id, Number(button.dataset.labelMove)), { id: button.dataset.id, delta: button.dataset.labelMove })),
    );
    show('[data-label-by-volume]')?.addEventListener('click', () => void save(idsByVolume(data.works)));
    // Dragging: the handle starts it, any row takes the drop.
    let dragged = null;
    list.querySelectorAll('.label-drag').forEach((handle) => {
      handle.addEventListener('dragstart', (event) => {
        dragged = handle.closest('[data-label-row]').dataset.labelRow;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', dragged);
      });
    });
    list.querySelectorAll('[data-label-row]').forEach((row) => {
      row.addEventListener('dragover', (event) => dragged && event.preventDefault());
      row.addEventListener('drop', (event) => {
        event.preventDefault();
        const id = dragged;
        dragged = null;
        if (id) void save(droppedOn(ids(), id, row.dataset.labelRow));
      });
    });
    list.querySelectorAll('[data-label-volume]').forEach((input) =>
      input.addEventListener('change', async () => {
        const id = input.dataset.labelVolume;
        try {
          const result = await write(`${base()}/works/${enc(id)}`, 'PUT', { volume: input.value === '' ? null : Number(input.value) });
          data.works.find((work) => work.id === id).volume = result.volume;
          toast(result.volume ? `Zapisano numer tomu: ${result.volume}.` : 'Usunięto numer tomu.');
        } catch (error) {
          fail('Nie zapisano numeru tomu', error);
        }
      }),
    );
    list.querySelectorAll('[data-label-remove]').forEach((button) =>
      button.addEventListener('click', async () => {
        try {
          await write(`${base()}/works/${enc(button.dataset.labelRemove)}`, 'DELETE');
          toast('Usunięto z etykiety. Książka zostaje w katalogu.');
          refreshLists();
          await redraw();
        } catch (error) {
          fail('Nie usunięto z etykiety', error);
        }
      }),
    );
    // Rename (a name that exists asks to merge).
    const rename = show('[data-label-rename-form]');
    show('[data-label-rename]').addEventListener('click', () => {
      rename.hidden = !rename.hidden;
      if (!rename.hidden) rename.querySelector('input').focus();
    });
    show('[data-label-rename-cancel]').addEventListener('click', () => (rename.hidden = true));
    rename.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = rename.querySelector('input').value.trim();
      const put = (merge) => write(base(), 'PUT', { name, merge });
      try {
        let result;
        try {
          result = await put(false);
        } catch (error) {
          if (error.message !== 'LABEL_EXISTS') throw error;
          const ok = await confirmDialog(`Etykieta „${name}” już istnieje. Książki z „${open}” zostaną dopisane na koniec tamtej, a „${open}” zniknie.`, { title: 'Scalić etykiety?', confirmLabel: 'Scal' });
          if (!ok) return;
          result = await put(true);
        }
        toast(result.merged ? `Scalono w „${result.label}”.` : `Zmieniono nazwę na „${result.label}”.`);
        open = result.label;
        refreshLists();
        await redraw();
      } catch (error) {
        fail('Nie zmieniono nazwy', error);
      }
    });
    show('[data-label-delete]').addEventListener('click', async () => {
      const ok = await confirmDialog('Książki zostaną w katalogu, tylko stracą tę etykietę.', { title: `Usunąć etykietę „${open}”?`, confirmLabel: 'Usuń etykietę', danger: true });
      if (!ok) return;
      try {
        await write(base(), 'DELETE');
        toast(`Usunięto etykietę „${open}”.`);
        open = null;
        refreshLists();
        await redraw();
      } catch (error) {
        fail('Nie usunięto etykiety', error);
      }
    });
    // Add a book: search the catalogue; a found book goes to the end.
    const search = show('[data-label-search]');
    const results = show('[data-label-results]');
    let timer = null;
    const find = async () => {
      const query = search.value.trim();
      if (query.length < 2) {
        results.innerHTML = '';
        return;
      }
      try {
        const found = await json('/api/catalog/works?' + new URLSearchParams({ query, limit: '10' }));
        const have = new Set(ids());
        results.innerHTML = found.items.length ? found.items.map((work) => candidateMarkup(work, have.has(work.id), escapeHtml)).join('') : '<li class="inline-note">Nic nie znaleziono.</li>';
        results.querySelectorAll('[data-label-add]').forEach((add) =>
          add.addEventListener('click', async () => {
            try {
              await write(`${base()}/works`, 'POST', { workIds: [add.dataset.labelAdd] });
              toast('Dodano na koniec etykiety.');
              refreshLists();
              await redraw();
              show('[data-label-search]')?.focus();
            } catch (error) {
              fail(error.message === 'TOO_MANY_LABELS' ? 'Ta książka ma już 20 etykiet' : 'Nie dodano', error);
            }
          }),
        );
      } catch (error) {
        results.innerHTML = `<li class="inline-note">Nie udało się wyszukać: ${escapeHtml(error.message)}</li>`;
      }
    };
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(find, 250);
    });
  }

  return { render };
}
