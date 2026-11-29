// „Fokus: fantastyka i SF” in Ustawienia (genre-focus.mjs): how many works the focus hid, and
// „Przywróć wszystkie”, which gives back exactly those (each of them stays from then on).

/** The text of the card. Pure (tested). */
export function genreFocusText(status) {
  if (!status) return '';
  const off = status.enabled ? '' : ' Fokus jest wyłączony (BOOKFLIP_GENRE_FOCUS=0).';
  if (!status.removed)
    return `Katalog trzyma fantastykę i SF: dzieła, których gatunki z BN są inne (podręczniki, kryminały, poradniki…), znikają same, odwracalnie. Teraz nic nie jest ukryte.${status.kept ? ` ${status.kept} przywróconych zostaje na stałe.` : ''}${off}`;
  return `Ukryte jako spoza fantastyki i SF: ${status.removed} ${status.removed === 1 ? 'dzieło' : status.removed % 10 >= 2 && status.removed % 10 <= 4 && (status.removed % 100 < 10 || status.removed % 100 >= 20) ? 'dzieła' : 'dzieł'}. Zostają: dzieła bez gatunku, autorów fantastyki, z Twoich etykiet, kolekcji i cen „Kupuję do”. Pojedyncze przywrócisz w „Usuniętych”.${status.kept ? ` ${status.kept} przywróconych zostaje na stałe.` : ''}${off}`;
}

export function mountGenreFocus({ $, json, toast }) {
  const text = $('#genreFocusStatus');
  const restore = $('#genreFocusRestore');
  if (!text || !restore) return { refresh: async () => {} };
  async function refresh() {
    try {
      const status = await json('/api/genre-focus');
      text.textContent = genreFocusText(status);
      restore.hidden = !status.removed;
    } catch (error) {
      text.textContent = 'Nie udało się wczytać fokusu: ' + error.message;
    }
  }
  restore.addEventListener('click', async () => {
    restore.disabled = true;
    try {
      const done = await json('/api/genre-focus/restore', { method: 'POST' });
      toast(`Przywrócono ${done.restored} dzieł; zostają w katalogu na stałe.`);
      await refresh();
    } catch (error) {
      toast('Nie udało się przywrócić: ' + error.message);
    } finally {
      restore.disabled = false;
    }
  });
  return { refresh };
}
