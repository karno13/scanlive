// Etykiety (catalog-labels.mjs): the owner's own marks on a book. Chips on the catalogue rows, an
// editor on the book page (add with Enter, remove with ×), the suggestions of the label filter
// and of the editor (#labelNames), and the series names for „Seria i tom” (#seriesNames).

/** Chips for a catalogue row. Pure (tested). */
export function labelChipsMarkup(labels, escapeHtml) {
  return labels?.length ? `<small class="work-labels">${labels.map((label) => `<span class="work-label">${escapeHtml(label)}</span>`).join('')}</small>` : '';
}

/** Adds one label to a list (no duplicates whatever the case); removes one. Pure (tested). */
export function withLabel(labels, label) {
  const clean = String(label ?? '').replace(/\s+/g, ' ').trim();
  if (!clean || labels.some((item) => item.toLocaleLowerCase('pl') === clean.toLocaleLowerCase('pl'))) return labels;
  return [...labels, clean];
}
export const withoutLabel = (labels, label) => labels.filter((item) => item !== label);

/** Suggestions for every label field and the series name field; read again after a change. */
export async function fillNameLists({ json, escapeHtml }) {
  const option = (value, note) => `<option value="${escapeHtml(value)}">${escapeHtml(note)}</option>`;
  try {
    const [labels, series] = await Promise.all([json('/api/catalog/labels'), json('/api/catalog/series')]);
    const labelList = document.querySelector('#labelNames');
    if (labelList) labelList.innerHTML = labels.items.map((item) => option(item.label, `${item.works} ${item.works === 1 ? 'książka' : 'książek'}`)).join('');
    const names = [...new Set((series.items || []).map((item) => item.series))].sort((a, b) => a.localeCompare(b, 'pl'));
    let own = [];
    try {
      own = (await json('/api/catalog/my-series')).items.map((item) => item.name);
    } catch {}
    const seriesList = document.querySelector('#seriesNames');
    if (seriesList) seriesList.innerHTML = [...new Set([...own, ...names])].map((name) => option(name, 'seria')).join('');
  } catch {}
}

/** "Utworzono serię „Gaunt”: 5 książek. 1 jest już w innej serii — została tam." Pure (tested). */
export function seriesFromLabelMessage(name, result, existed = false) {
  const head = existed ? `Dodano do serii „${name}”: ${result.added}` : `Utworzono serię „${name}”: ${result.added}`;
  const word = result.added === 1 ? 'książka' : [2, 3, 4].includes(result.added % 10) && ![12, 13, 14].includes(result.added % 100) ? 'książki' : 'książek';
  const other = result.inOtherSeries?.length;
  return `${head} ${word}.${other ? ` ${other} ${other === 1 ? 'jest' : 'są'} już w innej serii — ${other === 1 ? 'została' : 'zostały'} tam.` : ''} Seria jest w widoku „Serie”.`;
}

/** Katalog → Filtry → „Etykieta”: with a label chosen, „Utwórz serię z tych książek”. */
export function installLabelFilter({ $, json, toast, escapeHtml, onCreated = () => {} }) {
  const input = $('#catalogLabel');
  const button = $('#labelToSeries');
  if (!input || !button) return;
  const write = (url, body) => json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  input.addEventListener('input', () => (button.hidden = !input.value.trim()));
  button.addEventListener('click', async () => {
    const typed = input.value.trim();
    if (!typed) return;
    // The series takes the label's own spelling, not the one typed in the filter ("gaunt" → "Gaunt").
    const label =
      [...document.querySelectorAll('#labelNames option')].map((option) => option.value).find((value) => value.toLocaleLowerCase('pl') === typed.toLocaleLowerCase('pl')) || typed;
    button.disabled = true;
    try {
      let result;
      let existed = false;
      try {
        result = await write('/api/catalog/my-series', { name: label, label });
      } catch (error) {
        if (error.message !== 'SERIES_EXISTS') throw error;
        existed = true;
        result = await write(`/api/catalog/my-series/${encodeURIComponent(label)}/works`, { label });
      }
      toast(seriesFromLabelMessage(label, result, existed));
      void fillNameLists({ json, escapeHtml });
      onCreated();
    } catch (error) {
      toast('Nie utworzono serii: ' + error.message);
    } finally {
      button.disabled = false;
    }
  });
  void fillNameLists({ json, escapeHtml });
}

/** The label editor of a book page, mounted into `target`. */
export function mountWorkLabels({ json, escapeHtml, toast, workId, target, onChange = () => {} }) {
  let labels = [];
  const section = document.createElement('section');
  section.className = 'bp-labels';
  section.setAttribute('aria-label', 'Etykiety');
  target.append(section);
  function render() {
    section.innerHTML = `<span class="bp-labels-title">Etykiety</span>${labels.map((label) => `<span class="work-label">${escapeHtml(label)}<button type="button" class="work-label-remove" data-label-remove="${escapeHtml(label)}" aria-label="Usuń etykietę ${escapeHtml(label)}">×</button></span>`).join('')}<input class="bp-label-input" list="labelNames" maxlength="60" placeholder="${labels.length ? 'Dodaj…' : 'Dodaj etykietę, np. Gaunt'}" aria-label="Nowa etykieta">`;
    const input = section.querySelector('input');
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const next = withLabel(labels, input.value);
      if (next !== labels) void save(next);
      else input.value = '';
    });
    // Picking a suggestion from the list adds it at once.
    input.addEventListener('change', () => {
      const next = withLabel(labels, input.value);
      if (next !== labels) void save(next);
    });
    section.querySelectorAll('[data-label-remove]').forEach((button) =>
      button.addEventListener('click', () => void save(withoutLabel(labels, button.dataset.labelRemove))),
    );
  }
  async function save(next) {
    try {
      const saved = await json(`/api/catalog/works/${encodeURIComponent(workId)}/labels`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: next }),
      });
      labels = saved.labels;
      render();
      section.querySelector('input')?.focus();
      onChange(labels);
      void fillNameLists({ json, escapeHtml });
    } catch (error) {
      toast('Nie zapisano etykiety: ' + error.message);
    }
  }
  render();
  json(`/api/catalog/works/${encodeURIComponent(workId)}/labels`)
    .then((data) => {
      labels = data.labels;
      render();
    })
    .catch(() => {});
}
