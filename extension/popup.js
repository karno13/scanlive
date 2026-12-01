/* global chrome, document */
import { vintedSearchUrl } from './shared.mjs';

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

refresh.addEventListener('click', () => {
  load();
  loadSellers();
});
loadSellers();
load();
