/* global chrome, document */
import { vintedSearchUrl } from './shared.mjs';
import { CONFIRM_DELAY_MS, receivedText, transitView } from './transit.mjs';

const summary = document.getElementById('summary');
const list = document.getElementById('list');
const refresh = document.getElementById('refresh');
const BOOKFLIP = 'http://127.0.0.1:4317';
const money = (n) => (n / 100).toFixed(2).replace('.', ',') + ' zł';

function row(item) {
  const li = document.createElement('li');
  if (item.inPrice) li.className = 'hit';
  const name = document.createElement('div');
  name.className = 'name';
  // The title opens the collection in BookFlip (a click of the owner; the volume has no own address).
  const open = document.createElement('a');
  open.href = BOOKFLIP + '/?view=mine';
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  open.textContent = item.title + ' · tom ' + item.number;
  name.append(open);
  const meta = document.createElement('div');
  meta.className = 'meta';
  const parts = [item.collection + ' (brakuje ' + item.left + ' z ' + item.total + ')'];
  if (item.maxPrice != null) parts.push('Kupuję do ' + money(item.maxPrice));
  if (item.offerPrice != null) parts.push('w bazie od ' + money(item.offerPrice));
  meta.textContent = parts.join(' · ');
  li.append(name, meta);
  if (item.inPrice) {
    const hit = document.createElement('strong');
    hit.textContent = ' · oferta w Twojej cenie';
    meta.append(hit);
  }
  if (item.inPrice && typeof item.offerUrl === 'string' && item.offerUrl.startsWith('https://')) {
    const offer = document.createElement('a');
    offer.href = item.offerUrl;
    offer.target = '_blank';
    offer.rel = 'noopener noreferrer';
    offer.textContent = 'Otwórz ofertę' + (item.offerSource ? ' (' + item.offerSource + ')' : '');
    li.append(offer);
  }
  const url = vintedSearchUrl(item.title, item.author);
  if (url) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Szukaj na Vinted';
    li.append(link);
  }
  return li;
}

async function load() {
  refresh.disabled = true;
  summary.className = '';
  summary.textContent = 'Wczytuję listę z BookFlip…';
  try {
    const answer = await chrome.runtime.sendMessage({ type: 'bookflip:shopping' });
    if (!answer?.ok) throw Error(answer?.error || 'Brak odpowiedzi BookFlip');
    const { items, total, inPrice } = answer.data;
    list.replaceChildren(...items.map(row));
    summary.textContent = total
      ? total +
        ' brakujących tomów' +
        (inPrice ? ', z ofertą w Twojej cenie: ' + inPrice : '') +
        (total > items.length ? ' (pokazuję ' + items.length + ' najbliższych mety)' : '')
      : 'Nie brakuje Ci żadnego tomu w Kolekcji.';
  } catch (error) {
    list.replaceChildren();
    summary.className = 'error';
    summary.textContent = String(error.message || error);
  } finally {
    refresh.disabled = false;
  }
}

function sellerRow(entry) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.href = entry.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = entry.text;
  const sub = document.createElement('div');
  sub.className = 'meta';
  sub.textContent = entry.sub;
  li.append(link, sub);
  return li;
}

// Sellers with at least two of the owner's missing volumes on offer (saved offers; a profile link the
// owner opens). A failure or an empty answer just hides the section.
async function loadSellers() {
  const section = document.getElementById('sellers');
  const sellerList = document.getElementById('seller-list');
  try {
    const answer = await chrome.runtime.sendMessage({ type: 'bookflip:gap-sellers' });
    const rows = answer?.ok ? globalThis.bookflipCollection.gapSellers(answer.data) : [];
    const near = answer?.ok ? globalThis.bookflipCollection.finishRows(answer.data) : [];
    sellerList.replaceChildren(...rows.map(sellerRow));
    section.hidden = rows.length === 0;
    document.getElementById('finish-list').replaceChildren(...near.map(sellerRow));
    document.getElementById('finish').hidden = near.length === 0;
  } catch {
    section.hidden = true;
    document.getElementById('finish').hidden = true;
  }
}

// „W drodze”: the books marked as ordered, oldest first; „Dotarło” makes the copy „mam” (the server
// checks that it is still on its way). One request per click; every button is off while it runs.
const transit = document.getElementById('transit');
const transitList = document.getElementById('transit-list');
const transitStatus = document.getElementById('transit-status');
const transitAll = document.getElementById('transit-all');
const transitCancel = document.getElementById('transit-cancel');
let transitBusy = false;
let transitIds = [];
let armedAt = 0;
let armTimer;

function disarm() {
  armedAt = 0;
  clearTimeout(armTimer);
  transitAll.textContent = 'Dotarło wszystko';
  transitCancel.hidden = true;
}

async function receive(copyIds, button) {
  if (transitBusy) return;
  transitBusy = true;
  disarm();
  for (const each of transit.querySelectorAll('button')) each.disabled = true;
  try {
    const answer = await chrome.runtime.sendMessage({ type: 'bookflip:received', copyIds });
    transitStatus.textContent = answer?.ok
      ? receivedText(answer.data)
      : answer?.error || 'Nie zapisano.';
  } catch (error) {
    transitStatus.textContent = String(error.message || error);
  } finally {
    transitBusy = false;
    transitAll.disabled = false;
    transitCancel.disabled = false;
    await loadTransit(true);
  }
  button?.focus?.();
}

function transitRow(row, paired) {
  const li = document.createElement('li');
  if (row.late) li.className = 'late';
  const text = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'name';
  name.textContent = row.title;
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = row.meta;
  text.append(name, meta);
  li.append(text);
  if (paired) {
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = 'Dotarło';
    done.addEventListener('click', () => receive(row.copyIds));
    li.append(done);
  }
  return li;
}

async function loadTransit(keepStatus = false) {
  try {
    const [answer, pairing] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'bookflip:in-transit' }),
      chrome.runtime.sendMessage({ type: 'bookflip:paired' }),
    ]);
    const view = answer?.ok ? transitView(answer.data) : null;
    if (!keepStatus) transitStatus.textContent = '';
    transit.hidden = !view && !transitStatus.textContent;
    if (!view) {
      transitList.replaceChildren();
      document.getElementById('transit-head').textContent = 'W drodze (0)';
      transitAll.hidden = true;
      document.getElementById('transit-note').hidden = true;
      return;
    }
    const paired = pairing?.paired === true;
    document.getElementById('transit-head').textContent = view.head;
    const note = document.getElementById('transit-note');
    note.textContent = view.note;
    note.hidden = !view.note;
    transitList.replaceChildren(...view.rows.map((row) => transitRow(row, paired)));
    transitIds = view.allIds;
    transitAll.hidden = !paired || view.rows.length < 2;
    if (!paired)
      transitStatus.textContent =
        'Sparuj wtyczkę w opcjach, żeby oznaczać przesyłki jako dostarczone.';
  } catch {
    transit.hidden = true;
  }
}

// Two clicks: the first asks, the second (not sooner than 700 ms) sends the one request.
transitAll.addEventListener('click', () => {
  if (transitBusy) return;
  if (!armedAt) {
    armedAt = Date.now();
    transitAll.textContent = 'Potwierdź: dotarło ' + transitIds.length + ' egz.';
    transitCancel.hidden = false;
    armTimer = setTimeout(disarm, 8000);
    return;
  }
  if (Date.now() - armedAt < CONFIRM_DELAY_MS) return;
  receive(transitIds, transitAll);
});
transitCancel.addEventListener('click', disarm);

refresh.addEventListener('click', () => {
  load();
  loadSellers();
  loadTransit();
});
loadTransit();
loadSellers();
load();
