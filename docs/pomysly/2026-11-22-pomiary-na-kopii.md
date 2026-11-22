# Pomiary na kopii bazy (2026-11-22)

Źródło: `data/bookflip-catalog.sqlite` (kopia robocza projektu, stan z 2026-11-22, schemat 147). Wszystkie liczby z uruchomienia funkcji na kopii, bez sieci.

| Pytanie | Wynik | Wniosek |
| --- | --- | --- |
| Ile ofert Vinted ma czas wystawienia? | 4231 z 6668 (63%) | „Okno przewagi” działa na części ofert; 17 z 26 ogłoszonych okazji bez czasu wystawienia |
| Ile ogłoszonych okazji? | 26 (próg 30) | „Okno przewagi”: za mało danych, wróci po kilku tygodniach snajpera |
| Ile ofert obniżało cenę? | 566 z 642 ofert z ≥ 2 obserwacjami ceny; 709 zdarzeń obniżek | Obniżki są powszechne; „Prawie okazje”: 15–24 oferty |
| Odrzucenia (deal_triage) | 0 | „Zwykle odrzucasz” nie ma jeszcze danych |
| Zapas | 0 sztuk | „Co przyniosło towar” czeka na zakupy |
| Okazje | 202 (high 3, medium 80, low 119; 11 podejrzanych), z czego Vinted 131 | Domyślnie widać ~83 (bez niskiej wiarygodności) |
| Trafność wycen (163 próby, 90 dni) | mediana 1,03; w pasie 0,8–1,2: 41% (wysoka 76%, średnia 41%, niska 31%) | Wycena nie ma obciążenia, ale duży rozrzut |
| Wycena a sprzedaż | z potwierdzoną wcześniejszą sprzedażą 59% w pasie, bez niej 31% (105 prób) | Wycena bez żadnej sprzedaży to głównie zgadywanie |
| Wycena do 15 zł | w pasie 4% (23 próby), sprzedaż średnio 1,46× wyceny | Najgorsza grupa; nie wiadomo, czy to cena wyjściowa ofert, czy rzadkie sprzedaże |
| Współczynnik ceny ofertowej | 0,8–1,0 daje medianę 1,08–0,95, w pasie 36–42%; obecne 0,9: 1,03 / 41% | Blisko optimum, bez zmiany |
| Paczki sprzedawców | 21, wszystkie droższe niż wycena | Domyślnie ukryte; tylko tańsze (zmiana 202) |
| Oferty nieoglądane > 14 dni jako okazje | 3 z 202 | Wykluczone (zmiana 203) |

Uwaga metodyczna: przekroje backtestu idą po wycenie, nie po cenie sprzedaży (podział po wyniku dałby pozorny błąd systematyczny dla tanich sprzedaży).

## Otwarte pytania z tych danych

1. Dlaczego wyceny < 15 zł są tak rozrzucone? Hipoteza: tanie książki wystawia się z ceną „na wyrost” i sprzedaje po negocjacji; sprawdzić z historią cen sprzedanych ofert (czy cena spadała przed sprzedażą).
2. Czy snajper znajdzie więcej okazji z czasem wystawienia, jeśli włączyć szczegóły ofert (pobieranie listed_at)? 37% ofert Vinted go nie ma.
