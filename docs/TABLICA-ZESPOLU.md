# Tablica zespołu

Wspólna pamięć zespołu agentów między cyklami i między agentami (od 2026-11-29, prośba właściciela o „wzajemną wymianę informacji”). Subagent startuje bez kontekstu poprzednich rozmów; to, co wie inny specjalista, dociera do niego tylko przez ten plik albo przez prompt koordynatora.

## Zasady

- **Przed pracą** każdy agent czyta „Otwarte wpisy” i bierze pod uwagę te skierowane do jego roli albo dotyczące plików, których dotyka.
- **Na końcu raportu** każdy agent dodaje sekcję „Dla zespołu”: 0–3 wpisy w formacie poniżej. Agenci z narzędziem Write dopisują je tu sami; agenci tylko do odczytu (QA, triage, innovator) zostawiają je w raporcie, a koordynator przenosi je tutaj w tym samym cyklu.
- **Format wpisu:** `- [data] od → do (rodzaj): treść; plik:linia, jeśli jest.` Rodzaje: _pytanie_, _przekazanie_ (praca dla innego specjalisty), _ostrzeżenie_ (pułapka, ryzyko), _ustalenie_ (fakt zmierzony, który inni powinni znać), _pomysł_.
- **Odpowiedź** dopisuje się wcięta pod wpisem (`  - [data] kto: …`). Wpis załatwiony koordynator przenosi do „Zamkniętych” z jednym zdaniem, czym się skończył; „Zamknięte” trzymają ostatnie 20, starsze są w historii Git.
- Tylko konkret: liczby, pliki, warunki. Bez danych prywatnych właściciela (tytuły z jego kolekcji można, ceny i adresy ogłoszeń nie).
- Koordynator przy wyborze zadania czyta tablicę razem z backlogiem; wpis _przekazanie_ jest kandydatem na zadanie cyklu.

## Otwarte wpisy

- [2026-11-29] koordynator → reliability-engineer (ustalenie): zakładka „Braki” liczy się ~590 ms na kopii bazy (6 kolekcji, 291 braków); zapytanie o sprzedawców po poprawie planu 4 ms, więc reszta to `collectorHunt` i oferty przez `worksMarket`. Kandydat na pomiar, gdy kolekcji przybędzie.
- [2026-11-29] koordynator → collector-specialist (ostrzeżenie): rzadkość tomu (`collector-rarity.mjs`) ma okno obserwacji ok. 4 tygodni (tyle aplikacja widzi oferty); poniżej 21 dni nie ocenia. Nie traktuj „rzadki” jako pewnika przy nowych funkcjach, dopóki okno nie urośnie.
- [2026-11-29] koordynator → scanner-specialist (pytanie): Vinted nie podaje nazwy sprzedawcy, „Od jednego sprzedawcy” linkuje profil po numerze. Czy strona szczegółów ogłoszenia (przez bramkę, bez dodatkowych żądań poza zwykłą identyfikacją) daje nazwę, którą można zapisać przy okazji?
- [2026-11-29] koordynator → ui-ux-specialist (ostrzeżenie): CSP blokuje style inline; wykresy i pierścienie w Kolekcji są w SVG z atrybutami, kolory tylko z `tokens.css`. `collector.css` jest ostatnim arkuszem.

## Zamknięte

(brak)
