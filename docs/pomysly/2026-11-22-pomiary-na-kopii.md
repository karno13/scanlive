# Pomiary na kopii bazy (2026-11-22)

Źródło: `data/bookflip-catalog.sqlite` (kopia robocza projektu, stan z 2026-11-22, schemat 147). Wszystkie liczby z uruchomienia funkcji na kopii, bez sieci.

| Pytanie                                 | Wynik                                                                                                   | Wniosek                                                                                                                                                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ile ofert Vinted ma czas wystawienia?   | 4231 z 6668 (63%)                                                                                       | „Okno przewagi” działa na części ofert; 17 z 26 ogłoszonych okazji bez czasu wystawienia                                                                                                                                                                  |
| Ile ogłoszonych okazji?                 | 26 (próg 30)                                                                                            | „Okno przewagi”: za mało danych, wróci po kilku tygodniach snajpera                                                                                                                                                                                       |
| Ile ofert Vinted obniżało cenę?         | 146 z 6668 (2,2%); wśród ofert starszych niż 14 dni 71 z 1079 (6,6%); 709 zdarzeń obniżek w całej bazie | Poniżej progu 8% z mapy 4: sygnał obniżki jest słaby, „Prawie okazje” to wąska lista (15–24 oferty), nie główne źródło okazji. Uwaga: historia cen zapisuje tylko zmiany, więc „≥ 2 obserwacje” już oznacza zmianę ceny — nie wolno z tego liczyć odsetka |
| Odrzucenia (deal_triage)                | 0                                                                                                       | „Zwykle odrzucasz” nie ma jeszcze danych                                                                                                                                                                                                                  |
| Zapas                                   | 0 sztuk                                                                                                 | „Co przyniosło towar” czeka na zakupy                                                                                                                                                                                                                     |
| Okazje                                  | 202 (high 3, medium 80, low 119; 11 podejrzanych), z czego Vinted 131                                   | Domyślnie widać ~83 (bez niskiej wiarygodności)                                                                                                                                                                                                           |
| Trafność wycen (163 próby, 90 dni)      | mediana 1,03; w pasie 0,8–1,2: 41% (wysoka 76%, średnia 41%, niska 31%)                                 | Wycena nie ma obciążenia, ale duży rozrzut                                                                                                                                                                                                                |
| Wycena a sprzedaż                       | z potwierdzoną wcześniejszą sprzedażą 59% w pasie, bez niej 31% (105 prób)                              | Wycena bez żadnej sprzedaży to głównie zgadywanie                                                                                                                                                                                                         |
| Wycena do 15 zł                         | w pasie 4% (23 próby), sprzedaż średnio 1,46× wyceny                                                    | Najgorsza grupa; nie wiadomo, czy to cena wyjściowa ofert, czy rzadkie sprzedaże                                                                                                                                                                          |
| Współczynnik ceny ofertowej             | 0,8–1,0 daje medianę 1,08–0,95, w pasie 36–42%; obecne 0,9: 1,03 / 41%                                  | Blisko optimum, bez zmiany                                                                                                                                                                                                                                |
| Paczki sprzedawców                      | 21, wszystkie droższe niż wycena                                                                        | Domyślnie ukryte; tylko tańsze (zmiana 202)                                                                                                                                                                                                               |
| Oferty nieoglądane > 14 dni jako okazje | 3 z 202                                                                                                 | Wykluczone (zmiana 203)                                                                                                                                                                                                                                   |

Uwaga metodyczna: przekroje backtestu idą po wycenie, nie po cenie sprzedaży (podział po wyniku dałby pozorny błąd systematyczny dla tanich sprzedaży).

## Otwarte pytania z tych danych

1. Dlaczego wyceny < 15 zł są tak rozrzucone? Hipoteza: tanie książki wystawia się z ceną „na wyrost” i sprzedaje po negocjacji; sprawdzić z historią cen sprzedanych ofert (czy cena spadała przed sprzedażą).
2. Czy snajper znajdzie więcej okazji z czasem wystawienia, jeśli włączyć szczegóły ofert (pobieranie listed_at)? 37% ofert Vinted go nie ma.

## Stan egzemplarza a cena (eksperyment nr 2)

Eksperyment nr 2 z `kreatywna-2026-11-22.md` („Korekta wyceny o stan egzemplarza”). Kopia projektu otwarta tylko do odczytu (`node:sqlite`, `readOnly`); wycena liczona prawdziwymi funkcjami `estimateValue`, `marketObservations`, `valuationOptions` i `CONDITION_FACTOR` z `market-valuation.mjs`, tak jak w `listDeals`: oferty z aktywnym dopasowaniem do wydania (ISBN), wycena z pozostałych obserwacji wydania bez samej oferty, wymóg `sold + live >= 2`, „wartość” = wycena / współczynnik stanu. Skrypt: poza repozytorium (katalog roboczy sesji), kodu nie zmieniano.

### Wynik

- **Próba:** 2564 oferty z ISBN i wyceną (2290 kupowalnych jak w „Okazjach”, 1528 z Vinted kupowalnych). Mediana cena/wycena w całej próbie: około 1,2 (w pasie 0,8–1,2 mieści się 36,6% kupowalnych; po korekcie stanu, jak w „Okazjach”).
- **Informacja o stanie w tytule** (regex dobry stan: „nowa”, „jak nowa”, „nieczytana”, „idealny”, „bardzo dobry”, „bdb” itd.; regex zły stan: „zniszczona”, „pożółkła”, „ślady użytkowania”, „bez okładki”, „uszkodzona”, „zalana”, „podkreślenia” itd.; negacje typu „bez śladów” wycinane): **2,3% ofert** (59 z 2564; Vinted kupowalne 2,9%). Kryterium ≥ 20% **niespełnione, o rząd wielkości**.
- **Zły stan: 0 ofert.** Ani w próbie, ani wśród wszystkich 10 469 tytułów w kopii. Sprzedający nie wpisują wad w tytule. Porównanie „dobry vs zły” jest niewykonalne.
- **Mediana cena/wartość** (kupowalne): dobry 1,27 (n=53), brak informacji 1,20 (n=2237), zły: brak próby. W pasach wyceny: <20 zł dobry 1,64 (n=19) vs brak 1,30; 20–40 zł 1,16 (n=25) vs 1,25; 40–80 zł 1,10 (n=8) vs 1,10; ≥80 zł n=1. Różnica niespójna, bez wniosku; „dobry stan” w tytule nie zmienia stosunku cena/wycena.
- **Opisy:** `offer_raw_snapshots` (typ `detail`, 4333 ofert) zawiera tylko JSON z polami `item` (tytuł, cena), `condition`, `listedAge`, `photos`. **Opisu sprzedającego nie ma** (0 z 2000 przejrzanych zawiera `description`), a `vinted_detail_cache` go nie przechowuje. Słów stanu w opisach nie dało się więc zmierzyć; wymagałoby to nowego odczytu strony oferty (żądania przez bramkę).

### Najważniejsze odkrycie: stan jest już w wycenie

Hipoteza zakłada, że stan nie jest uwzględniany. Jest: `offers.condition_class` (z pola „Stan” Vinted i innych źródeł; znany dla 1851 z 2564 wycenionych ofert, 72%) już koryguje wycenę przez `CONDITION_FACTOR` (nowy 0,85, bardzo dobry 0,95, dobry 1, zadowalający 1,25), a `listDeals` dzieli wycenę przez ten współczynnik. Vinted kupowalne, mediana cena/wycena według pola stanu:

| Pole stanu | n | cena/wycena (surowo) | po korekcie stanu |
| --- | ---: | ---: | ---: |
| nowy | 377 | 1,43 | 1,22 |
| bardzo dobry | 834 | 1,30 | 1,24 |
| dobry | 271 | 1,11 | 1,11 |
| zadowalający | 41 | 0,94 | 1,18 |

Surowo stan wyraźnie różnicuje cenę (nowy 1,43 vs zadowalający 0,94, różnica ok. 50%), czyli sygnał stanu istnieje, ale po korekcie istniejącym współczynnikiem klasy wyrównują się do 1,1–1,24 (poza „dobry”, nowy i bardzo dobry zostają ok. 10% nad „dobrym”). Dla stanu „zadowalający” próba jest mała (41). Pozostały rozrzut (kwartyle po korekcie ok. 0,99 / 1,20 / 1,64) nie pochodzi więc ze stanu zapisanego w polu.

Przykłady „dobry” (tytuł → cena, wycena, cena/wartość, pole stanu): „Drugie pokolenie Dragonlance … NOWA” (Allegro Lokalnie) 50 zł / 10 zł / 4,24 / nowy; „Stan bardzo dobry” Durotan 15 zł / 9 zł / 1,58 / bardzo dobry; „nowa książka Fourth Wing …” 45 zł / 26 zł / 1,47 / nowy. Fałszywe trafienia regexu: „Nowy Dom Legenda Drizzta” (tytuł książki). Przykładów „zły stan” brak.

### Werdykt: odrzucić w tej postaci

Kryterium sukcesu nieosiągnięte (2,3% zamiast ≥ 20%; zły stan 0 trafień, więc różnica mediany niemierzalna). Flaga „zły stan, to nie okazja” oparta na słowach z tytułu nie miałaby czego flagować.

### Zalecany następny krok (jeśli w ogóle)

1. Nie budować regexów stanu na tytułach.
2. Prawdziwy pomiar jest możliwy tylko z opisem sprzedającego: osobny, tani test „czy opis zawiera wady” wymaga zapisu `description` ze strony szczegółów Vinted (rozszerzenie `source-details.mjs`, przez bramkę, z limitem długości w `offer_raw_snapshots`). To koszt (żądania, rozmiar bazy) przy niepewnym zysku; warto dopiero po zebraniu kilkuset opisów dla ofert, które już mają szczegóły. Do tego czasu wykorzystać istniejące pole stanu.
3. Tańsza alternatywa na istniejących danych: sprawdzić, czy współczynnik „zadowalający” 1,25 jest za duży (po korekcie 1,18 przy surowym 0,94 sugeruje, że tej klasy nie warto mnożyć 1,25; wymaga większej próby niż 41) oraz domknąć kompletność pola: 28% wycenionych ofert ma stan „unknown” (głównie źródła bez pola stanu).

## Powrót rzadkości (eksperyment nr 3)

Eksperyment nr 3 z `kreatywna-2026-11-22.md`. Kopia projektu otwarta tylko do odczytu; kodu nie zmieniano, skrypt poza repozytorium. Wycena i stosunek cena/wycena liczone prawdziwymi `estimateValue`, `marketObservations`, `valuationOptions` i `CONDITION_FACTOR` jak w `listDeals` (wycena wydania bez samej oferty, wymóg `sold + live >= 2`).

### Metoda

- **Próba:** 3212 ofert PLN z aktywnym dopasowaniem do znanego wydania (ISBN), 793 wydania.
- **Oś czasu wydania:** oferta jest „dostępna” od `first_seen_at` do końca: dla `sold`/`unavailable` to `availability_changed_at`, dla `not_seen` `last_seen_at`, dla pozostałych (`available`, `unconfirmed`) większa z `last_seen_at` i `availability_checked_at`. Przerwa = `first_seen_at` oferty minus najpóźniejszy koniec wcześniejszych ofert tego wydania; „powrót” wymaga co najmniej jednej wcześniejszej oferty (pierwsze w historii to osobna grupa).
- **Przerwy w obserwacji:** powrót liczony jako „pokryty”, jeśli w oknie przerwy źródło oferty było skanowane (z `scan_runs.summary_json` → `context.sources`) bez odstępu między skanami > 72 h. Pokrycie jest na poziomie źródła, nie frazy (skan frazowy nie widzi całego źródła), więc to wciąż przybliżenie na korzyść „powrotu”.
- **Zniknięcie:** `sold`, `unavailable`, `not_seen` (czas życia = koniec − pierwsze zobaczenie). Mediana wśród zniknięć jest obciążona (cenzura); dla porównania odsetki zniknięć w 7/14 dni liczone tylko z ofert starszych niż 7/14 dni.

### Wynik: historia jest za krótka, eksperyment niewykonalny

- **Długość historii:** `first_seen_at` od 2026-11-01 do dziś, czyli 20,5 dnia. Skany w `scan_runs`: 49, od 2026-11-01 do 2026-11-21. Historia statusów (`offer_status_history`, ścieżka `scan`/`check`) zaczyna się 2026-11-10 (12 dni; wcześniej tylko `backfill`).
- **Największa zaobserwowana przerwa dostępności wydania: 10,1 dnia.** Powroty po przerwie ≥ N dni: ≥ 3 dni: 14, ≥ 7: 4, ≥ 10: 1, **≥ 14: 0, ≥ 21: 0, ≥ 30: 0, ≥ 60: 0**. Kryterium (≥ 30 powrotów) niespełnione, próg 30 i 60 dni niemożliwy z definicji (historia krótsza niż próg).
- **Po wyłączeniu przerw w obserwacji:** ≥ 3 dni: 6 powrotów (z 14), ≥ 7 dni: 2 (z 4).
- **Próg 3 dni (tylko wskazówka, n=6):** czas życia zniknięcia 9,2 dnia (1 zniknięcie na 6), cena/wycena 1,44 (n=2); reszta: mediana czasu życia wśród zniknięć 6,9 dnia, zniknięcia w 7 dni 7% (n=2127), w 14 dni 11% (n=1090), cena/wycena 1,17 (n=2558). Próba za mała na jakikolwiek wniosek; kierunek (wolniej, drożej) nawet przeciwny do hipotezy, ale to szum.
- **Uniwersy** (regex Warhammer/Dragonlance/Warcraft w tytule oferty, dzieła lub wydania): wśród 14 powrotów 1; dla porównania w całej próbie 26% ofert (833 z 3198 poza powrotami).
- **Ciekawostka z porównania:** oferty wydań widzianych pierwszy raz w historii (793) znikają nieco częściej niż powtórne (14 dni: 15% vs 9%), ale to inna hipoteza i obciążona tym, że „pierwsza w historii” często oznacza początek obserwacji.

### Werdykt: nierozstrzygnięte z braku danych (nie odrzucone)

Kryterium sukcesu nieosiągnięte: 0 powrotów po ≥ 30 dniach zamiast ≥ 30. Hipotezy nie da się ani potwierdzić, ani obalić; sam pomiar jest poprawny, brakuje czasu obserwacji.

### Zalecany następny krok

1. Nic nie budować. Powtórzyć ten sam pomiar (skrypt gotowy, tylko odczyt) około 2026-12-25 (60 dni historii statusów dopiero od 2027-01), z progiem 30 dni; do tego czasu wykonalny jest najwyżej próg 14 dni.
2. Warunek wstępny jakości: skany frazowe snajpera zapisywać w sposób pozwalający orzec „fraza X w źródle Y była skanowana w dniu D” na poziomie wydania (dziś pokrycie tylko na poziomie źródła). Bez tego powroty po przerwie mogą być zwykłymi lukami w obserwacji.
3. Jeśli po 30+ dniach próba przekroczy 30 powrotów, porównać też z grupą „pierwsze w historii”, a nie tylko z resztą.
