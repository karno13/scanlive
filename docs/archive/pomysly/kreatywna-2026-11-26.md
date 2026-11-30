# Sesja kreatywna 2026-11-26: poza skanerem fraz

Kontekst: właściciel po serii drobnych usprawnień chce „czegoś innego, bardziej rewolucyjnego”; nie zajmujemy się sprzedażą ani obróbką już ściągniętych ofert. Fakty: `CLAUDE.md`, `docs/SOURCES-ACCESS-2026-11.md`, `docs/pomysly/kreatywna-2026-11-23-wieczor.md`, `docs/pomysly/2026-11-26-pomiary.md`. Reszta to hipotezy. Nie powtarzam: strumień po indeksie ISBN, zegar rynku, koszyk, negocjacje, hurt/zestawy, księga zleceń, czytnik zdjęć (21–23.11).

Fakty, które ograniczają kierunki (sprawdzone dziś):

- Vinted `robots.txt` zabrania `/member/` (SOURCES-ACCESS, wiersz 80): **nie wolno czytać szaf sprzedawców**. Kierunek „przejrzyj całą szafę” odpada, chyba że szafa wynika z wyników `/catalog` lub stron `/items/`.
- Bonito i TaniaKsiazka: wyszukiwarka/narzędzia zakazane; Matras bez listy w HTML; część nowych księgarni odrzucona (SOURCES-ACCESS 100–101, 153). Wydawcy z własnym outletem (Insignis) są już w `ANTIQUARIAN_SOURCES`.
- Biblioteki publikują listy dubletów na sprzedaż jako PDF (np. uczelniane, WebSearch 26.11), ale PDF nie dał się tu przeczytać (brak narzędzia), więc format i ISBN to nieznane. Nie ma ogólnopolskiego kalendarza wyprzedaży bibliotek.
- Komornicze e-licytacje ruchomości działają (2026), nie znalazłem śladu partii książek: pewność niska.

## Siedem kierunków (dywergencja)

### A. Likwidatorzy: sprzedawca jako jednostka odkrycia

- **Teza:** ten, kto wystawia naraz 8 książek o jednym temacie, likwiduje półkę; wartość jest w sprzedawcy, a nie w pojedynczej frazie.
- **Dla kogo/problem:** pokrycie 0,5% fraz; książki o tytułach, których fraza nie łapie, ale leżą u tego samego sprzedawcy co okazja.
- **Inspiracja:** sneaker resellerzy śledzą „konta likwidacyjne”; giełda: sygnał z przepływu zleceń, nie z nazwy papieru.
- **Eksperyment (offline, 0 żądań):** na kopii `data/bookflip-catalog.sqlite`: dla ofert Vinted z `seller_id` policz, ile sprzedawców ma ≥ 5 ofert w oknie 2 h (`listed_at`) i jaki odsetek okazji leży u sprzedawców z ≥ 1 wcześniejszą okazją (spójność). Sprawdź w `fixtures/details/vinted-item-captured.html`, czy strona ogłoszenia podaje inne ogłoszenia sprzedawcy.
- **Zmiany:** nowy moduł (np. `seller-shelves.mjs`), widok „Półki” w Okazjach; wersja 2: przy trafieniu czytanie szczegółów pozostałych ogłoszeń sprzedawcy tylko jeśli ich adresy znamy z wyników (bramka).

### B. Detal → Vinted: końcówki nakładów i outlet jako źródło

- **Teza:** nowe książki za 4–15 zł (outlet wydawców, wyprzedaże) mają ISBN w sklepie, więc porównanie z wyceną Vinted jest pewne co do wydania.
- **Eksperyment:** z kopii: dla 24 najcenniejszych ISBN porównaj wycenę Vinted ze znaną ceną nową (Empik odniesienia, już w bazie) i policz, ile ISBN ma wycenę ≥ 2× cena nowa przy najniższej cenie outletu wydawców (Insignis, Lagano, Vanaheim już czytane). Bez nowych żądań.
- **Ryzyko prawne:** średnie-wysokie (robots większości księgarni zabrania); tylko sklepy, które to dopuszczają. Ostrzeżenie: „nowa” w Vinted to inna kategoria stanu.

### C. Atlas lokalny: wyprzedaże bibliotek, kiermasze, dublety uczelni

- **Teza:** źródło bez konkurencji botów: listy dubletów (PDF) i kiermasze (1–5 zł/szt.), dopasowane do wyceny przed wyjazdem.
- **Eksperyment:** ściągnąć 3 publiczne listy dubletów ręcznie (właściciel lub agent), policzyć, ile pozycji ma ISBN lub tytuł z wyceną ≥ 20 zł. Bez kodu.
- **Koszt:** parser PDF bez zależności jest drogi; HTML/CSV tanio. **Ryzyko:** niska skala, praca fizyczna. Nadaje się raczej jako „paczka dla Łowcy” na jeden wyjazd niż stały moduł.

### D. Kalendarz popytu i podaży: dodruki, adaptacje, wyczerpane nakłady

- **Teza:** cena wydania zależy od zdarzeń z zewnątrz (zapowiedź dodruku zbija cenę starego, premiera serialu/gry podnosi); kupować przed wzrostem, nie kupować przed dodrukiem.
- **Eksperyment:** wyciąć z historii cen (`offer_price_history`, `observed_at`) ostatnie ruchy cen dla 20 dzieł z uniwersów (Warcraft, Warhammer, Pratchett) i porównać z datami publicznych zapowiedzi. **Obawa:** historia ma ok. 2 tygodnie, więc backtest może być niemożliwy: to pierwsza rzecz do sprawdzenia.
- **Ryzyko:** hipotezy rynkowe bez dowodu; źródła publiczne (RSS wydawców), bez ryzyka prawnego.

### E. „Skaner stosu”: Łowca w trybie ciągłym z nakładką

- **Teza:** na kiermaszu telefon nie skanuje jednej książki, tylko cały stos: kamera działa ciągle, kody wskakują do listy, każdy z werdyktem (kup / zostaw / nieznany) i sumą „co warto zabrać”.
- **Eksperyment:** w `app/core/barcode.js` pętla `BarcodeDetector` z deduplikacją 2 s; test na wydrukowanych kodach (dane testowe): ile kodów/min, ile błędów.
- **Wartość:** tylko w terenie, a właściciel dziś nie handluje. Tanie, ale nie „rewolucja”.

### F. Szybkie okno: ISBN-owa „lista gończa” z pushem pod pierwszy ruch

- **Teza:** (rozwija pomysł 6 z 23.11) dla ISBN o cenie ≥ X, których nie ma żadna aktywna oferta, trzymać alarm: pierwsza taka oferta w strumieniu to okazja z definicji (zero konkurencji w cenie, brak punktu odniesienia poza wyceną).
- **Eksperyment:** policz wydania z wyceną wysoką i 0 aktywnych ofert; ile razy w kopii pojawiła się pierwsza oferta po okresie braku i po jakiej cenie względem wyceny.

### G. Licytacje publiczne i likwidacje (komornik, KAS, upadłości)

- **Teza:** partie książek z zajęć/likwidacji księgarń bywają bardzo tanie. **Ocena:** dowodów nie znalazłem, wymaga wadium, odbiorów osobistych i prawnych procedur: nie nadaje się do aplikacji jednej osoby; odrzucam na tym etapie, zostawiam jako hipotezę z niską pewnością.

## Ocena

| Kier. | Skala zmiany                   | Wpływ na okazje (liczba/jakość)            | Wykonalność w architekturze       | Koszt       | Ryzyko prawne          |
| ----- | ------------------------------ | ------------------------------------------ | --------------------------------- | ----------- | ---------------------- |
| A     | duża (nowa jednostka odkrycia) | wysoki potencjał (pokrycie), do zmierzenia | wysoka (v1 bez nowych żądań)      | mały–średni | małe (brak `/member/`) |
| B     | duża (nowe źródło towaru)      | średni, inny stan („nowa”)                 | średnia (zależy od zgody sklepów) | średni      | średnie–wysokie        |
| C     | średnia                        | niski wolumen, wysoka marża/szt.           | niska (PDF)                       | średni      | niskie                 |
| D     | duża (prognoza)                | niepewny                                   | wysoka                            | mały        | niskie                 |
| E     | mała                           | tylko teren                                | wysoka                            | mały        | brak                   |
| F     | średnia                        | mały wolumen, czysta jakość                | wysoka                            | mały        | małe                   |
| G     | duża                           | nieznany                                   | niska                             | wysoki      | średnie                |

## Rekomendacja: A, „Półki” (likwidatorzy)

**Dlaczego:** jedyny kierunek, który jednocześnie zmienia sposób odkrywania (od frazy do sprzedawcy), mieści się w zasadach (żadnego `/member/`), zero wejścia od właściciela i ma pierwszy pomiar w kilka godzin na kopii. Przewidywany mechanizm: sprzedawca z okazją ma więcej książek podobnego typu, a nasze frazy ich nie widzą.

**Pierwsza wersja (cykl 1, bez migracji, bez nowych żądań):**

- Co widzi właściciel: w „Okazjach” przełącznik „Półki”: lista sprzedawców Vinted z ≥ 3 żywymi ofertami wycenionymi, sortowana wg sumy oszczędności; wiersz: liczba książek, ile okazji, kiedy wystawiono (seria w 2 h oznaczona „likwidacja”), przycisk „Otwórz sprzedawcę” (link do ogłoszenia, nie do `/member/`).
- Moduły: `seller-shelves.mjs` (SQL na `offers`: `seller_id`, `listed_at`, `current_price`, wycena jak w `deals.mjs`), trasa w `api-routes.mjs`, `app/views/deals.js` (przełącznik), test na `:memory:`; wpis w `docs/REPOSITORY-MAP.md`. Bez nowych tabel.
- Cykl 2: sprzedawcy z serią → pierwszeństwo w sniperze (stream: oferta bez dopasowania frazy, ale u sprzedawcy z serią okazji, dostaje stronę szczegółów przez bramkę, limit np. 5/tick); powiadomienie push „sprzedawca X: 6 nowych, 3 okazje”.
- Skąd dane: `offers.seller_id` (Vinted: z odczytu szczegółów; nie każda oferta go ma, 186 żywych prywatnych bez id wg pomiaru dziś).
- Pomiar go/no-go (cykl 1, offline): (1) spójność: P(okazja | sprzedawca ma wcześniejszą okazję) ≥ 2× bazowy odsetek okazji (6–7%); (2) ≥ 20 sprzedawców z ≥ 3 wycenionymi ofertami i ≥ 25% oszczędności w takich grupach; no-go: < 10%. W cyklu 2: odsetek ofert „spoza fraz” u sprzedawców z serią, które okazały się okazją ≥ 15%.
- Ryzyka: seller_id tylko po szczegółach (pokrycie), mogą to być odrębne tomy, nie dubel (patrz pomiar 26.11, „Drizzt”): grupa to sygnał, nie wycena.

## Założenia, które kwestionuję

1. „Jednostką odkrycia jest fraza dzieła”: może nią być sprzedawca, wydarzenie lub ISBN.
2. „Vinted jedynym źródłem”: nowe książki z outletów mają pewne ISBN i inny profil kosztu (B), ale prawo sklepów to ograniczenie, nie ocena.
3. „Teren to oddzielny świat”: Łowca (E, C) to ten sam silnik wyceny; tylko właściciel nie handluje obecnie, więc wartość czeka.
4. „Czekać na dane o historii cen”: bez dłuższej historii (D) nie ma żadnych prognoz; zacząć ją zbierać już teraz kosztuje zero.

## Kogo zapytać

- Autor bramki/źródeł: czy odczyt szczegółów dodatkowych ogłoszeń sprzedawcy w limicie 5/tick mieści się w budżecie; czy strona `/items/` pokazuje inne ogłoszenia sprzedawcy (bez wchodzenia na `/member/`).
- Analityk danych: zmierzyć spójność sprzedawców na kopii (offline).
- Reviewer prawny: B i C (robots i regulaminy konkretnych sklepów/bibliotek).
