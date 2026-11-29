// "Odrzuć ofertę" in the offer drawer (Oferty): any offer can be rejected from its own panel, not only
// from review. The decision is the review's own (action 'excluded'), so it shows in "Ostatnie
// decyzje" and is undone the same way.

/** The offer's last own decision was a rejection and nothing assigns it now. */
export function offerIsRejected(offer, active) {
  return !active && ['excluded', 'not_book'].includes(offer?.decisions?.at(-1)?.action);
}
/** "Odrzuć ofertę" in the drawer (any offer with an identification job, also one in the catalogue). */
export function offerRejectMarkup(offer, active) {
  if (!offer?.identificationJob?.id) return '';
  if (offerIsRejected(offer, active)) return '<span class="status-pill neutral" title="Oferta odrzucona; cofniesz to w Ostatnich decyzjach albo przypisując ją do wydania">Odrzucona</span>';
  return '<button class="button secondary" type="button" id="drawerReject" title="Odłącza ofertę od katalogu i oznacza ją jako odrzuconą (widać to w Ostatnich decyzjach)">Odrzuć ofertę</button><button class="button ghost" type="button" id="drawerRejectRule" title="Odrzuć i odrzucaj takie zawsze: ten sprzedawca, fraza w tytule albo cena">Odrzuć z regułą…</button>';
}
