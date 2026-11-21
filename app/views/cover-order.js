// Katalog → „Okładki” with a label filter: the covers stand in the owner's order of that label
// (label-collections.mjs, sort=label) and can be swapped by dragging one onto another, with the
// Ctrl+←/→ keys on a focused cover, or with the ← → buttons (the only way on a phone). The save goes
// through the label order route; the list changes at once and returns on an error. Organisation only.
import { NO_LABEL } from './labels.js';
import { tidyWorkTitle } from '../core/bibliography.js';

const enc = encodeURIComponent;
const NARROWING = ['query', 'author', 'language', 'publisher', 'year', 'binding', 'gap'];

/** The ids with the places of `a` and `b` swapped; unchanged when either is missing or they are one. Pure (tested). */
export function swapped(ids, a, b) {
  const from = ids.indexOf(a);
  const to = ids.indexOf(b);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** The id next to `id` (`delta` -1 or 1), or null at the ends. Pure (tested). */
export function neighbour(ids, id, delta) {
  const at = ids.indexOf(id);
  if (at < 0) return null;
  return ids[at + delta] ?? null;
}

const MESSAGES = {
  noLabel: 'Aby zmieniać kolejność przeciąganiem, wybierz etykietę w filtrach katalogu.',
  sort: 'Przeciąganie działa w kolejności etykiety: wybierz sortowanie „Kolejność etykiety (tomy)”.',
  narrowed: 'Przeciąganie działa tylko bez wyszukiwania i innych filtrów, gdy widać całą etykietę.',
  single: 'Ta etykieta ma jedną książkę, nie ma czego układać.',
};

/**
 * Whether the covers can be rearranged and what to tell the owner when not. `filters` are the filters
 * of the loaded list. Pure (tested).
 * @returns {{ show: boolean, enabled: boolean, label: string, message: string }}
 */
export function coverOrderStatus({ view, filters, loaded, total, incompleteOnly = false }) {
  const off = (message) => ({ show: true, enabled: false, label: '', message });
  if (view !== 'grid') return { show: false, enabled: false, label: '', message: '' };
  const label = String(filters?.label || '').trim();
  if (!label || label === NO_LABEL) return off(MESSAGES.noLabel);
  if (filters.sort !== 'label') return off(MESSAGES.sort);
  if (NARROWING.some((key) => filters[key]) || incompleteOnly || loaded !== total) return off(MESSAGES.narrowed);
  if (loaded < 1) return { show: false, enabled: false, label: '', message: '' };
  if (loaded < 2) return off(MESSAGES.single);
  return {
    show: true,
    enabled: true,
    label,
    message: `Kolejność etykiety „${label}”: przeciągnij okładkę na inną lub użyj przycisków ←/→ (klawiatura: Ctrl+←/→), aby zamienić je miejscami.`,
  };
}

/** The place badge and the ← → buttons of one cover. Pure (tested). */
export function coverOrderMarkup({ id, title, place, count }, escapeHtml) {
  const key = escapeHtml(id);
  const name = escapeHtml(title);
  const button = (delta, arrow, word, blocked) =>
    `<button type="button" class="cover-move" data-cover-move="${delta}" data-cover-id="${key}" aria-label="Przesuń ${word}: ${name} (miejsce ${place} z ${count})" title="Zamień miejscami z sąsiednią okładką"${blocked ? ' disabled' : ''}>${arrow}</button>`;
  return `<span class="cover-place" title="Miejsce w kolejności etykiety: ${place} z ${count}"><span class="sr-only">Miejsce </span>${place}</span><span class="cover-order-buttons">${button(-1, '←', 'w lewo', place === 1)}${button(1, '→', 'w prawo', place === count)}</span>`;
}

/** Wires the covers list once (delegated events); `render` redraws it, `reload` reads it again from the server. */
export function createCoverOrder({ state, $, json, toast, render, reload }) {
  const list = $('#catalogList');
  const note = $('#catalogOrderNote');
  const live = $('#catalogOrderLive');
  let queue = Promise.resolve();
  let dragged = null;

  const status = () =>
    coverOrderStatus({
      view: document.body.dataset.catalogView,
      filters: state.catalogPages.works.filters,
      loaded: state.catalogWorks.length,
      total: state.catalogPages.works.total,
      incompleteOnly: Boolean($('#catalogIncompleteOnly')?.checked),
    });
  const ids = () => state.catalogWorks.map((work) => work.id);
  const titleOf = (id) => tidyWorkTitle(state.catalogWorks.find((work) => work.id === id)?.title || '');

  /** Shows or hides the explanation line above the covers; returns the status. */
  function sync() {
    const result = status();
    if (note) {
      note.hidden = !result.show;
      note.textContent = result.message;
    }
    return result;
  }

  function announce(message) {
    if (!live) return;
    live.textContent = '';
    setTimeout(() => (live.textContent = message), 30);
  }

  /** Puts the list in `next` order at once and saves it; the returned promise rejects after the list was restored. */
  function apply(next, label) {
    const before = state.catalogWorks;
    const byId = new Map(before.map((work) => [work.id, work]));
    const after = next.map((id) => byId.get(id));
    if (after.some((work) => !work)) return Promise.resolve();
    state.catalogWorks = after;
    render();
    queue = queue.then(async () => {
      try {
        await json(`/api/catalog/labels/${enc(label)}/order`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workIds: next }),
        });
      } catch (error) {
        if (state.catalogWorks === after) {
          state.catalogWorks = before;
          render();
        } else reload();
        throw error;
      }
    });
    const result = queue;
    queue = queue.catch(() => {});
    return result;
  }

  function dropToast(message, undo) {
    document.querySelectorAll('#toastRegion .toast[data-cover-order]').forEach((node) => node.remove());
    toast(message, { label: 'Cofnij', onClick: undo, onError: (error) => toast(`Nie cofnięto: ${error.message}`) });
    const node = $('#toastRegion')?.lastElementChild;
    if (node) node.dataset.coverOrder = '1';
  }

  /** Swaps cover `id` with `other` (optimistic); `focus` restores the focus afterwards. */
  async function swap(id, other, focus = null) {
    const now = status();
    if (!now.enabled || !other || other === id) return;
    const before = ids();
    const next = swapped(before, id, other);
    if (next === before) return;
    const place = next.indexOf(id) + 1;
    const names = `„${titleOf(id)}” i „${titleOf(other)}”`;
    try {
      await apply(next, now.label);
    } catch (error) {
      toast(`Nie zapisano kolejności: ${error.message}`);
      announce('Nie zapisano kolejności, przywrócono poprzednią.');
      return;
    }
    announce(`Zamieniono ${names}. „${titleOf(id)}” jest teraz na miejscu ${place} z ${next.length}.`);
    dropToast(`Zamieniono miejscami ${names}.`, async () => {
      await apply(before, now.label);
      announce('Cofnięto zamianę.');
    });
    if (focus) restoreFocus(id, focus);
  }

  function restoreFocus(id, focus) {
    const own = [...list.querySelectorAll('[data-cover-move]')].filter((button) => button.dataset.coverId === id && !button.disabled);
    const row = [...list.querySelectorAll('[data-catalog-id]')].find((button) => button.dataset.catalogId === id);
    const target = focus.row ? row : own.find((button) => button.dataset.coverMove === String(focus.delta)) || own[0] || row;
    target?.focus();
  }

  const wrapOf = (target) => target.closest?.('[data-cover-wrap]');
  const clearTargets = () => list.querySelectorAll('.is-drop-target').forEach((node) => node.classList.remove('is-drop-target'));

  list.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-cover-move]');
    if (!button) return;
    const delta = Number(button.dataset.coverMove);
    void swap(button.dataset.coverId, neighbour(ids(), button.dataset.coverId, delta), { delta });
  });
  list.addEventListener('keydown', (event) => {
    if (!event.ctrlKey || event.altKey || event.shiftKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const wrap = wrapOf(event.target);
    if (!wrap || !status().enabled) return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    const id = wrap.dataset.coverWrap;
    void swap(id, neighbour(ids(), id, delta), { row: true });
  });
  list.addEventListener('dragstart', (event) => {
    const wrap = wrapOf(event.target);
    if (!wrap || !status().enabled) return;
    dragged = wrap.dataset.coverWrap;
    wrap.classList.add('is-dragged');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged);
  });
  list.addEventListener('dragover', (event) => {
    const wrap = wrapOf(event.target);
    if (!dragged || !wrap) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!wrap.classList.contains('is-drop-target') && wrap.dataset.coverWrap !== dragged) {
      clearTargets();
      wrap.classList.add('is-drop-target');
    }
  });
  list.addEventListener('drop', (event) => {
    const wrap = wrapOf(event.target);
    if (!dragged || !wrap) return;
    event.preventDefault();
    const id = dragged;
    dragged = null;
    clearTargets();
    void swap(id, wrap.dataset.coverWrap);
  });
  list.addEventListener('dragend', () => {
    dragged = null;
    clearTargets();
    list.querySelectorAll('.is-dragged').forEach((node) => node.classList.remove('is-dragged'));
  });

  return { status, sync };
}
