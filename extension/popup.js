/* global chrome, document */
import { vintedSearchUrl } from './shared.mjs';

const summary = document.getElementById('summary');
const list = document.getElementById('list');
const refresh = document.getElementById('refresh');
const money = (n) => (n / 100).toFixed(2).replace('.', ',') + ' zł';

function row(item) {
  const li = document.createElement('li');
  if (item.inPrice) li.className = 'hit';
  const name = document.createElement('div');
  name.className = 'name';
  name.textContent = item.title + ' · tom ' + item.number;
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

refresh.addEventListener('click', load);
load();
