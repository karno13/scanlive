# Changelog

Zmiany widoczne dla użytkownika. Wpisy są numerowane, najnowszy na górze; liczby pochodzą z danych użytkownika (kopia bazy), gdy są dostępne. Poprawki błędów zaczynają się od „**Błąd:**”.

## 2026-12-02 (370) — Wtyczka Vinted 0.15.0: ramki okazji na kartach, także na stronie głównej

- **Ramki:** każda karta oferty na Vinted ma ramkę w kolorze oceny ceny widocznej na stronie: **niebieska** — diamentowa okazja (co najmniej 20 zł i połowa wyceny poniżej), **zielona** — okazja, **czerwona** — cena zbliżona lub powyżej wyceny, **szara** — brak pewnej oceny. Plakietka ma ten sam kolor, a przy okazji podaje „X zł poniżej wyceny”. Legenda kolorów jest w pasku BookFlip.
- Karty są oznaczane także na **stronie głównej** Vinted, nie tylko w katalogu, profilach i ulubionych.
- Filtry paska nadal tylko wyróżniają: karta, która nie spełnia filtra ceny lub trybu, traci ramkę, ale nie znika. Oznaczenia kolekcji („★ W Twojej cenie”, brakujący tom) zachowują swoje kolory.
- Ramki pochodzą z osobnej kopii wtyczki 0.4 z ramkami (zachowanej na GitHubie jako tag `vinted-ramki-2026-12-01`), przeniesione do aktualnej wersji ze wszystkimi funkcjami 0.5–0.14. Testy kart i smoke w Edge przechodzą; nie sprawdzono na żywym Vinted.

## 2026-12-01 (369) — Wtyczka Vinted 0.13.0: „W drodze” i „Dotarło”, ikony

- **„W drodze” w popupie:** na górze lista książek oznaczonych jako kupione, od najstarszej, z liczbą dni; przy każdej „Dotarło”, a „Dotarło wszystko” pyta o potwierdzenie. Jedno żądanie zmienia egzemplarze z „w drodze” na „mam” (tak jak „Dotarła” w aplikacji), w jednej transakcji; powtórzenie niczego nie zmienia, a wtyczka nie wysyła stanu ani ceny — tylko ID egzemplarzy z listy serwera. Książka z dwóch kolekcji to jeden wiersz.
- Gdy najstarsza przesyłka czeka ponad 14 dni, popup pisze „czeka od N dni — sprawdź przesyłkę” (sama informacja, odznaka bez zmian).
- **Ikony:** wtyczka ma ikony 16/32/48/128 px (książka na zielonym tle) na pasku, w `edge://extensions` i w powiadomieniach.
- **Błąd:** powiadomienie mogło wyjść dwa razy, gdy dwa odświeżenia nałożyły się albo zapis stanu nie doszedł po wyświetleniu; stan jest zapisywany przed powiadomieniem, a odświeżenia są po jednym.
- **Błąd:** „kończy «X»” na karcie nie widziała zmiany nazwy kolekcji ani podmienionego werdyktu „złe dopasowanie” przez 60 s; odcisk obejmuje je, a pamięć podręczna ma limit 200 sprzedawców.
- **Błąd:** karta spoza bazy rzucała błąd w rankingu okazji (po usunięciu kryterium wieku, 368) i psuła smoke; ranking pomija karty bez wyceny.
- Nazwy sond kanarka są jedną stałą w `selectors.js`; test pilnuje, że `options.js` używa tokena tylko do zapisu i usunięcia. Pomiaru „w drodze > 14 dni” na kopii nie zrobiono (kopia nie ma kolekcji). Nie sprawdzono na żywym Vinted ani w prawdziwym Edge poza smoke; punkt 7a w `extension/CHECKLIST.md`.

## 2026-12-01 (368) — Wtyczka Vinted: bez kryterium wieku ceny

- **Błąd:** prawie każda karta na listach Vinted miała „Nieaktualne dane”, bo okazja wymagała obserwacji BookFlip nie starszej niż 24 godziny, a zapisane ceny są starsze. Kryterium wieku usunięte (prośba właściciela): karta ocenia teraz **cenę widoczną na Vinted** względem wyceny (okazja ≤ 75% wyceny i ≥ 10 zł różnicy, „Cena zbliżona”, „Powyżej wyceny”). Karta widoczna na Vinted jest w sprzedaży, nawet gdy baza ostatnio widziała ją jako sprzedaną. Bez widocznej ceny karta mówi „Sprawdź cenę na stronie”, a „Sprzedana wg bazy” zastąpiło „Nieaktualne dane”.
- Rozkład cen wydania w panelu i proponowany „Kupuję do” liczą wszystkie zapisane oferty wydania, bez okna 4 tygodni („Ceny w bazie: n ofert, min–max, mediana”, przycisk „… (mediana z bazy)”).
- Ranking okazji liczy zysk od ceny widocznej na stronie. Nie sprawdzono na żywym Vinted; testy kart, rozkładu i tras wtyczki przechodzą.

## 2026-12-01 (367) — Wtyczka Vinted 0.12.0: powiadomienia o nowych ofertach w Twojej cenie

- **Powiadomienie systemowe:** gdy po skanie BookFlip pojawi się **nowa** oferta brakującego tomu w cenie ≤ „Kupuję do”, wtyczka (przy tym samym odświeżeniu co odznaka, co 15 minut) pokazuje jedno zbiorcze powiadomienie: „2 nowe oferty w Twojej cenie: «Tom 1», «Tom 2» — zapisana cena, sprawdź aktualną”. To cena zapisana w BookFlip, nie sprawdzenie na żywo. Kliknięcie otwiera ofertę (gdy jest jedna) albo BookFlip.
- **Bez hałasu:** pierwsze odświeżenie po instalacji tylko ustala stan; ta sama oferta nie powiadamia drugi raz (pamięta 500 ostatnich); najwyżej jedno powiadomienie na 30 minut; cisza nocna 22:00–7:00 (zaległe po 7:00). W opcjach wtyczki dwa przełączniki, oba domyślnie włączone.
- Odpowiedź `GET /api/extension/shopping` ma pole `deals` (wszystkie oferty w cenie, do 30, z ID oferty) i `offerId` przy wierszach. Nowe uprawnienie `notifications` — przeładuj rozszerzenie i zatwierdź je.
- **Błąd:** przycisk „cała paczka” na ogłoszeniu pojawiał się także wtedy, gdy paczka nie zawierała oglądanego ogłoszenia, a wtyczka by ją odrzuciła; teraz go nie ma.
- Wtyczka nadal nie była sprawdzona na prawdziwym Vinted; powiadomienia sprawdzono na atrapie `chrome.notifications` (testy i smoke w Edge), nie na prawdziwym systemie. Punkt 8a w `extension/CHECKLIST.md`.

## 2026-12-01 (366) — Wtyczka Vinted 0.11.1: diagnostyka i selektory w jednym pliku

- **Jeden plik z selektorami:** cały układ strony Vinted (karty, cena, tytuł, opis z ISBN, link sprzedawcy, typ strony) jest w `extension/selectors.js`; po zmianie układu Vinted poprawia się tylko ten plik. Zachowanie bez zmian.
- **Raport diagnostyczny:** małe „i” w panelu oferty i na pasku list kopiuje raport (wersja, typ strony, trafienia każdego selektora, połączenie z BookFlip, sparowanie, kanarek) — bez treści strony, tytułów, cen, ID ofert i tokena.
- **`extension/CHECKLIST.md`:** 10 punktów do odhaczenia na żywym Vinted w Edge (w tym parowanie tokenem uruchamianym przez Ciebie na Twojej bazie). Wtyczka nie była dotąd sprawdzana na prawdziwej stronie.
- **Błąd:** potwierdzenie paczki dało się ominąć szybkim podwójnym kliknięciem lub przytrzymanym Enterem; drugie kliknięcie liczy się dopiero po 700 ms.
- **Błąd:** „kończy «X»” na karcie mogła dostać oferta spoza listy sprzedawcy (sprzedana albo oznaczona jako złe dopasowanie); teraz tylko oferty z jego listy do kupienia. Wyniki sprzedawców są w pamięci podręcznej na 60 s (czyszczone od razu po zmianie egzemplarzy, tomów, powiązań, dopasowań i werdyktów); partia 20 kart z 6 gotowymi kolekcjami na kopii bazy: 12 ms na zimno, 1 ms z pamięci (kopia z 22.11 nie ma sprzedawców kończących kolekcje, więc liczba plakietek wyniosła 0).
- **Błąd:** na ogłoszeniu paczka, która nie zawiera oglądanej oferty, jest odrzucana przez wtyczkę.

## 2026-12-01 (365) — Wtyczka Vinted 0.11.0: kolejka paczki

- **Cała paczka jednym zapisem:** w panelu ogłoszenia i na pasku profilu sprzedawcy przycisk „Kupione — w drodze: cała paczka (3 tomy)”. Pierwsze kliknięcie tylko pyta („Potwierdź: zapisać 3 tomy (3 ofert) jako „w drodze””, można anulować, po 8 s wraca), drugie wysyła jedno żądanie. Serwer sprawdza każdą ofertę osobno (ten sam sprzedawca, oferta aktywna, pewne dopasowanie, wydanie polskie, tom nadal brakuje), zapisuje w jednej transakcji i odpowiada, co zapisał, a co pominął i dlaczego; powtórzenie nic nie dubluje. Do 10 ofert, do 20 tomów. Wymaga sparowania.
- **Popup:** sprzedawcy, którzy kończą kolekcję, są na górze; nowa sekcja „Dokup do mety” — 1–2 brakujące tomy kolekcji, które ma jeden sprzedawca, z sumą cen ofert.
- **Karty list:** dopisek „kończy «X»”, gdy sprzedawca karty ma w bazie wszystkie Twoje brakujące tomy kolekcji (bez dodatkowych żądań — pole w odpowiedzi na partię kart).
- Panel: „Kupując ten i jeszcze 2 tomy u tego sprzedawcy kończysz «X»”, gdy oglądane ogłoszenie jest w paczce. „Dodaj do «X»” bez numeru tomu (numer jest w potwierdzeniu z serwera), przy kilku kandydatach z dopiskiem „propozycja wg serii/etykiety”.
- **Błąd:** proponowany „Kupuję do” (mediana 4 tyg.) wliczał oglądaną ofertę i oferty niedostępne; teraz liczy ceny z ofert dostępnych, niepotwierdzonych i sprzedanych, bez oglądanej, nadal od 3 ofert.
- **Błąd:** potwierdzenie „Kupuję do” pokazywało kwotę z etykiety przycisku; teraz kwotę zapisaną przez serwer.
- Po aktualizacji przeładuj rozszerzenie i kartę. Bez migracji.

## 2026-12-01 (364) — Wtyczka Vinted 0.10.0: proponowany „Kupuję do”, „Dodaj do kolekcji”, paczka kończąca kolekcję

- **Proponowany „Kupuję do”:** w panelu brakującego tomu bez limitu, gdy wydanie ma co najmniej 3 oferty z ostatnich 4 tygodni, przycisk „Ustaw Kupuję do 17,00 zł (mediana 4 tyg.)” (mediana zaokrąglona w dół do pełnych złotych). Serwer sam przelicza kwotę — wtyczka nie wysyła ceny — i nie nadpisuje limitu, który już ustawiono. Przycisk z ceną ogłoszenia zostaje.
- **Dodaj do kolekcji:** pewna książka (dopasowanie oferty albo ISBN, wydanie polskie), która nie jest tomem żadnej kolekcji, ale pasuje do serii lub etykiety Twojej kolekcji, ma przycisk „Dodaj jako tom 7 do «X»” (przy kilku kandydatach po jednym na kolekcję, do 3). Serwer sam sprawdza kandydata, odmawia dla książki usuniętej z katalogu, a drugie kliknięcie nic nie dubluje. Po tytule nigdy.
- **Paczka kończy kolekcję:** w pasku sprzedawcy, panelu i popupie dopisek „Kupując 2 tomy u tego sprzedawcy kończysz «X»”, gdy jego oferty pokrywają wszystkie brakujące tomy kolekcji.
- **Błąd:** „sprzedawca z linku strony” brał dowolny link do profilu (także zalogowanego użytkownika z nagłówka albo komentującego); teraz tylko jeden profil w bloku sprzedawcy, poza menu i komentarzami, a przy niepewności brak podpowiedzi; gdy sprzedawca pochodzi ze strony, panel dopisuje „(sprzedawca wg strony)”.
- **Błąd:** lista „Sprzedawcy z wieloma brakami” liczyła pierwsze 5000 ofert bez porządku, więc liczby mogły się zmieniać między zapytaniami; teraz stały porządek (najnowsze obserwacje).
- „Kupione — w drodze” na ogłoszeniu wypełniającym kilka tomów oznacza je wszystkie, a potwierdzenie wymienia każdy tom; zestaw jest w „braków u sprzedawcy” pokazany jako „zestaw: tomy 1, 2 z «X»”. Po aktualizacji przeładuj rozszerzenie i kartę. Bez migracji.

## 2026-12-01 (363) — Wtyczka Vinted 0.9.0: „ten sprzedawca ma jeszcze N Twoich braków”

- **Panel oferty:** „Ten sprzedawca ma jeszcze 3 Twoje braki (razem …, zapisane ceny, sprawdź aktualne)” — aktywne oferty tego samego sprzedawcy z katalogu, pewnie dopasowane (aktywne dopasowanie oferty) do brakujących tomów Twoich kolekcji; tylko wydania polskie, bez zestawów, sprzedanych i cen od 10 000 zł. Lista do 5 pozycji (tom, kolekcja, cena, odnośnik, który otwierasz sam), najpierw te w Twojej cenie („Kupuję do”). Książka z dwóch kolekcji i tom oferowany dwa razy liczą się raz (zostaje tańsza oferta); otwarte ogłoszenie nie liczy się do „jeszcze”. Sprzedawca pochodzi z bazy, a dla nieznanej oferty z jedynego odnośnika `/member/ID` widocznego na stronie (bez żądań).
- **Profil sprzedawcy:** w pasku wtyczki „N Twoich braków u tego sprzedawcy” z tego samego źródła.
- **Popup:** sekcja „Sprzedawcy z wieloma Twoimi brakami” (3 pierwsi, od 2 braków) z linkiem do profilu Vinted, który otwierasz sam. Zapytania tylko do odczytu: `GET /api/extension/seller-gaps` i `GET /api/extension/gap-sellers`; wtyczka nie wysyła żadnych żądań do Vinted. Na kopii bazy z 6 gotowymi listami: sprzedawca mediana 0,57 ms (p95 1,2 ms), lista sprzedawców z wieloma brakami 9 ms.
- **Błąd:** „Ustaw Kupuję do” przy ogłoszeniu wypełniającym kilka tomów jednej kolekcji (omnibus) wpisywało cenę ogłoszenia każdemu z nich; serwer odmawia (409 `MULTIPLE_WORKS`), przycisk jest ukryty, a zapis limitów jest jedną transakcją.
- Potwierdzenie akcji podaje tom: „Zapisano: tom 2 z «Świat Dysku»” zamiast „Zapisano (1).”. Token jest chroniony przed obcą kopią wtyczki z tym samym kluczem; z originu samej aplikacji ta trasa działa jak inne zapisy aplikacji (test). Po aktualizacji przeładuj rozszerzenie i kartę. Bez migracji.

## 2026-12-01 (362) — Wtyczka Vinted 0.8.0: parowanie tokenem i dwie szybkie akcje

- **Parowanie:** `npm run extension-token` tworzy token (32 losowe bajty), zapisuje w bazie tylko jego SHA-256 i wypisuje go raz; ponowne uruchomienie unieważnia poprzedni. Token wklejasz na stronie opcji wtyczki (Szczegóły → „Opcje rozszerzenia”); czyta go tylko `background.js`, a skrypty na stronach Vinted nie mają dostępu do tego magazynu. Bez zmian w bazie (ustawienia w istniejącej tabeli, bez migracji) i bez zmian w aplikacji.
- **Szybkie akcje w panelu oferty:** „Ustaw Kupuję do [cena z ogłoszenia]” i „Kupione — w drodze”, tylko dla brakującego tomu i tylko przy pewnym dopasowaniu (dopasowanie oferty albo ISBN z sumą kontrolną; nigdy sam tytuł, nigdy wydanie nie-polskie). „Kupuję do” nie nadpisuje limitu, który sam ustawiłeś; powtórzone kliknięcie niczego nie dubluje, przycisk jest zablokowany w trakcie. Bez tokena panel pokazuje „Sparuj wtyczkę: npm run extension-token, wklej w opcjach”. „Dodaj do kolekcji” jeszcze nie ma (wymaga wyboru kolekcji).
- **Bezpieczeństwo:** to pierwsza droga zapisu z wtyczki, więc jest tylko jedna, dokładnie nazwana trasa `POST /api/extension/action`; zapis z wtyczki bez tokena albo ze starym tokenem to 403, inne trasy i obce originy nadal 403, odczyt (GET) bez zmian i bez tokena. Wtyczka nie podaje ID tomów — serwer sam ustala je z ID ogłoszenia.
- Testy: 9 nowych (`test/extension-writes.test.mjs`) plus rozszerzony test przeglądarkowy wtyczki (podwójne kliknięcie = jedno żądanie). Po aktualizacji przeładuj rozszerzenie i kartę.

## 2026-12-01 (361) — Wtyczka Vinted 0.7.0: „Taniej u…” i rozkład cen wydania

- **„Taniej u…”:** panel oferty pokazuje do 3 tańszych ofert tego samego wydania z katalogu (cena, źródło, „widziana … temu”, odnośnik, który otwierasz sam). Wydanie musi być pewne (przypisanie oferty albo ISBN z sumą kontrolną), nigdy sam tytuł; sprzedane, niedostępne, zestawy i ceny od 10 000 zł są pomijane. Gdy nic nie jest tańsze: „Najtańsza znana oferta tego wydania”. To zapisane ceny — sprawdź aktualną.
- **Rozkład cen:** „4 tyg.: n ofert, min–max, mediana” z ofert wydania widzianych w ostatnich 28 dniach (bez krzywej: tylko 2,2% ofert ma więcej niż jeden punkt ceny).
- **Popup:** kliknięcie tytułu otwiera Kolekcję w BookFlipie, a wiersz z ofertą w Twojej cenie ma link „Otwórz ofertę” (dowolne źródło z katalogu). Brak adresu do konkretnego tomu — otwiera się widok „Mój”.
- Nowa trasa tylko do odczytu `GET /api/extension/edition-market` (na liście tras sparowanej wtyczki); wtyczka nadal nie wysyła żadnych żądań do Vinted. Zapytanie na kopii bazy: mediana 0,28 ms, p95 0,9 ms (200 ofert). Po aktualizacji przeładuj rozszerzenie i kartę.
- **Błąd:** link „Szukaj na Vinted” w popupie zamieniał każde „s” w tytule i nazwisku na spację („Ostatnie” → „O tatnie”); naprawione z testami.
- **Błąd:** odmowa parowania (403) przy otwarciu popupu nie ustawiała odznaki „!”.
- Karta „w Twojej cenie” oznacza cenę w limicie „Kupuję do” któregokolwiek z brakujących tomów książki (liczy się najwyższy limit).

## 2026-12-01 (360) — Wtyczka Vinted 0.6.0: lista zakupowa, popup i „w Twojej cenie”

- **„★ W Twojej cenie”:** karta na liście Vinted, której książka jest pewnie brakującym tomem z limitem „Kupuję do”, dostaje na początku tę plakietkę (żółte tło), gdy widoczna cena jest nie wyższa od limitu. W Kolekcji okazją jest brak tomu, nie rabat, więc ta plakietka jest wyraźniejsza niż handlowe „Okazja”. Bez widocznej ceny wtyczka nic nie twierdzi.
- **Filtr „Wyróżnij brakujące tomy”** obrysowuje karty brakujących tomów (nic nie ukrywa); pasek pokazuje, ile kart to brakujące tomy.
- **Popup wtyczki:** lista zakupowa — do 10 brakujących tomów, najbliższe skompletowania kolekcje pierwsze, z „Kupuję do”, najtańszą ofertą z bazy i linkiem „Szukaj na Vinted” (tytuł + nazwisko autora, bez ISBN). Link otwierasz sam; wtyczka niczego z Vinted nie pobiera. Nowa trasa tylko do odczytu `GET /api/extension/shopping`.
- **Odznaka na ikonie:** liczba brakujących tomów z ofertą w bazie w Twojej cenie; odświeżana co 15 min i przy otwarciu popupu (jedno lokalne żądanie). Po aktualizacji przeładuj rozszerzenie (nowe uprawnienie „alarms”).
- **Błąd:** wydanie w innym języku niż polski pokazywało „brakuje w kolekcji” i werdykt „w limicie”, choć Kolekcja liczy tylko polskie — teraz panel pisze „Inne wydanie (język: …)”, bez plakietki i limitu.
- **Błąd:** książka wypełniająca kilka tomów jednej kolekcji (np. omnibus), z których część masz, była „masz”; teraz „masz część tomów”.
- Plakietki list mają test zachowania (czysta logika w `card-state.js`): zmiana ceny strony unieważnia „Okazję”, cena odczytana później jest ponawiana. Tekst limitu: „cena oferty (bez dostawy) mieści się w limicie”. Błędny `BOOKFLIP_EXTENSION_ID` daje jednorazowe ostrzeżenie w logu. Bez migracji.

## 2026-12-01 (359) — Wtyczka Vinted 0.5.1: stały identyfikator i odporność

- **Parowanie od razu:** rozszerzenie ma teraz stały identyfikator (`cgdopfjjkbcgiaekpmgediafpakiplaf`, z pola `key` w manifeście), a BookFlip akceptuje go domyślnie — bez ustawiania `BOOKFLIP_EXTENSION_ID` i bez restartu. Inne identyfikatory nadal są odrzucane (403), a pierwsze odrzucenie jest zapisane w logu serwera z gotową linią do wklejenia.
- **Błąd:** w panelu oferty nigdy nie pojawiała się linia „Ostatnia obserwacja” — serwer podaje czas jako tekst ISO, a wtyczka oczekiwała liczby. Teraz czas jest czytany poprawnie.
- **Kanarek selektorów:** gdy na liście Vinted są odnośniki do ofert, a wtyczka nie rozpoznaje żadnej karty, pasek pokazuje „Wtyczka nie rozpoznaje kart — Vinted mógł zmienić układ”.
- Lżejsze listy: cena ze strony jest czytana raz na kartę, plakietki rysują się tylko przy widocznych kartach, filtry mają 200 ms opóźnienia. W teście na 600 kartach zmiana filtra nie wywołała zadań dłuższych niż 50 ms. Po przeładowaniu rozszerzenia stara karta sama sprząta pasek.
- Czytelniejsze błędy: osobne komunikaty dla braku odpowiedzi w 10 s, nieczytelnej odpowiedzi i braku połączenia; zła ręczna cena jest odrzucana w panelu z konkretnym powodem. Wymagana przeglądarka 103 lub nowsza.
- Tylko odczyt, bez migracji. Nowy test tras wtyczki (kody 400, okazja / nieaktualna / zestaw, brak zapisów w bazie, brak `innerHTML` i `eval` w kodzie wtyczki).

## 2026-12-01 (358) — Wtyczka Vinted: kontekst Twojej kolekcji

- Na stronie ogłoszenia Vinted panel wtyczki (wersja 0.5.0) pokazuje, co o tej książce mówi Twoja Kolekcja: **„Brakuje Ci: tom 3 z «Wiedźmin»”**, **„Masz już ten tom (egzemplarz: dobry)”**, „Ten tom jest już w drodze”, **„Kupuję do 20 zł — ta cena mieści się w limicie”** (porównanie z ceną widoczną na stronie) oraz **„Lepszy egzemplarz niż Twój?”**, gdy stan oferty jest wyraźnie lepszy od Twojego (obie wartości znane).
- Podstawą jest dopasowanie oferty do wydania albo ISBN z opisu (z sumą kontrolną), nigdy sam tytuł. Dopasowanie po samym tytule pojawia się wyłącznie jako linia „Sugestia po tytule (niepotwierdzona)” — bez limitu ceny i bez „lepszego egzemplarza”.
- Na listach (katalog, profil, ulubione) karty z pewnym dopasowaniem dostają dopisek **„brakuje w kolekcji”**, **„masz”** albo **„w drodze”** — z tej samej partii co wycena, bez nowych żądań do Vinted ani do BookFlip. Książka będąca tomem dwóch kolekcji jest jedną książką: „masz” wygrywa nad „brakuje”.
- Tylko odczyt: nowa trasa `GET /api/extension/collection` (na liście dozwolonych tras sparowanej wtyczki), nic nie zapisuje; bez migracji. Zapis z wtyczki („dodaj do Kupuję do”) jest poza tą wersją.

## 2026-11-30 (357) — Kod serwera w `src/`

- 173 moduły serwera oraz `routes/` i `metadata-sources/` przeniesione z katalogu głównego do `src/`. W katalogu głównym zostały tylko dokumenty, konfiguracja i foldery (`app`, `src`, `test`, `scripts`, `migrations`, `extension`, `docs`).
- Uruchamianie bez zmian dla Ciebie: `Uruchom BookFlip Scanner.cmd`, `Uruchom BookFlip przez Tailscale.cmd` i `npm start` startują teraz `src/local-app.mjs`. Autostart Windows (jeśli włączony) działa dalej bez zmian.

## 2026-11-30 (356) — Rozszerzenie „Vinted Enhanced” w głównej gałęzi

- Prywatne rozszerzenie Chrome/Edge (`extension/`) jest teraz częścią projektu: panel na stronie ogłoszenia Vinted z wyceną BookFlip, wyceny na kartach list i profili, rozpoznawanie nowych ofert po ISBN z opisu, „Analizuj szafę” sprzedawcy i kalkulator zakupu. Instalacja i działanie: `extension/README.md`.
- Rozszerzenie tylko czyta otwartą stronę i pyta lokalny BookFlip (same odczyty); nic nie zapisuje w bazie i nie przypisuje ofert. Działa po ustawieniu `BOOKFLIP_EXTENSION_ID` (opis w `PRODUCTION-CATALOG.md`).

## 2026-11-30 (355) — Porządki w projekcie i dokumentacji

- **Kierunek produktu** opisuje teraz to, co naprawdę jest: dwa tryby („Mój” z Kolekcją i „Piaskownica”), fokus na fantastyce i SF, odłożony handel i sprzedaż. Zniknęły sprzeczne zdania „nie budujemy funkcji dla kolekcjonerów” z README, kierunku i CLAUDE.md.
- **README**: nowy cel produktu i aktualne menu (Kolekcja, Dziś, Okazje, Łowca, Kolejka, Książki, Skan, Ustawienia) zamiast dawnych sześciu zakładek.
- **CLAUDE.md** z 31 do 15 KB: szczegóły funkcji przeniesione bez zmian do `docs/FEATURE-NOTES.md`.
- **Mapa repozytorium** z 183 do 48 KB (listy zamiast szerokich tabel), dopisane brakujące pliki i poprawione nieaktualne wpisy.
- **Archiwum**: wpisy changelogu 26–189 w `docs/archive/CHANGELOG-do-2026-11-21.md`, notatki agentów z 21–27.11 w `docs/archive/pomysly/`.
- Pamięć podręczna okładek (`data/image-cache`, 275 plików) nie jest już w gicie; leży tylko na dysku.

## 2026-11-29 (354) — Fokus czyści też kolejkę do weryfikacji

- Oferty czekające w **kolejce do weryfikacji**, których tytuł jest szkolny, egzaminacyjny albo słownikowy (zbiory zadań, repetytoria, „Teraz matura”, „Biologia na czasie”, encyklopedie dla dzieci, słowniki…), są odrzucane automatycznie — po jednej decyzji na ofertę z powodem „Fokus: fantastyka i SF”. Każdą cofniesz w „Ostatnich decyzjach”; cofnięta nie zostanie odrzucona ponownie. Ręczne przypisania i zestawy są pomijane.
- Podręczniki do gier fabularnych („Wilkołak: Podręcznik Gracza”, „Podręcznik Badacza Tajemnic”) zostają — reguła tytułu ich nie rusza.
- Na kopii Twojej bazy z dziś: kolejka **5166 → 4659** (507 odrzuconych, ok. 0,2 s). Reszta kolejki to w większości frazy fantastyki (Warhammer, Wiedźmin, Pratchett), więc zostaje do zwykłej weryfikacji.

## 2026-11-29 (353) — Fokus: fantastyka i SF

- Katalog trzyma się **fantastyki i science fiction**. Dzieła, których gatunki z BN są inne (podręczniki, repetytoria maturalne i ósmoklasisty, zbiory zadań, kryminały, romanse, encyklopedie, poradniki…), oraz dzieła bez gatunku z tytułem szkolnym znikają z Okazji, Rynku, katalogu i snajpera; ich oferty są odrzucone. Nic nie jest kasowane: każde wraca w „Usuniętych”, a **Ustawienia → Fokus: fantastyka i SF → Przywróć wszystkie ukryte** oddaje wszystkie naraz. Raz przywrócone dzieło nie jest już ukrywane.
- Zostają zawsze: dzieła bez gatunku ze zwykłym tytułem, książki autorów fantastyki, dzieła z Twoich etykiet, kolekcji, z ceną „Kupuję do”, z zapasu i z przypisanym uniwersum. Manga (np. Jujutsu Kaisen) na razie zostaje.
- Na kopii Twojej bazy z dziś: **1877 → 824 dzieła** (ukryte 1053, ok. 3 s przy pierwszym uruchomieniu, potem ułamek sekundy). Nowe dzieła spoza fokusu są ukrywane same po każdym przebiegu identyfikacji.
- **Frazy próbne snajpera z Odkrywcy są wyłączone.** To one wciągnęły w dwa dni ok. 1300 dzieł (28.11: 742, 29.11: 570), głównie z fraz „Język polski”, „zbiór zadań”, „Podstawy rachunkowości”, „Nowa teraz matura”. Snajper szuka znów tylko Twoich fraz i kolekcji; Odkrywca zostaje jako podgląd w „Rynku”.

## 2026-11-29 (352) — Poprawki z przeglądu cykli 346–350

- **Błąd:** licznik inwentaryzacji w Łowcy liczył książkę, której zapis na półkę się nie udał, a ponowny skan jej już nie liczył; to samo po „Cofnij”. Teraz nieudany zapis nie jest liczony, a „Cofnij” zdejmuje książkę z licznika razem z jej ISBN.
- **Błąd:** powiadomienie o okazji, która w trybie „Mój” była złożona pod lepszą ofertą tej samej książki, mówiło „ukryta przez filtry”; teraz książka się rozwija i karta jest pokazana.
- **Błąd:** po wizycie w „Mój” Piaskownica traciła wybrane sortowanie („Wartość okazji” albo „Popyt”); teraz wraca.
- Licznik okazji w „Mój” mówi też, ilu książek dotyczą karty („5 okazji · 2 książki”).

## 2026-11-29 (351) — Półka: krótsze „Od ostatniej wizyty”

- Karta „Od ostatniej wizyty” rozwija „Szczegóły” sama tylko wtedy, gdy są oferty (w Twojej cenie albo 1–3 nowe/tańsze). Same książki przypięte przez katalog (na kopii: 88) zostają w zwiniętej liście, a linia nad nią je liczy — regał z grzbietami jest od razu pod nagłówkiem, bez przewijania przez listę.

## 2026-11-29 (350) — Okazje w „Mój”: jedna karta na książkę

- W trybie **Mój** kilka okazji tej samej książki to jedna karta — najlepsza w wybranej kolejności — z linkiem **„+ jeszcze 2 oferty tej książki”**, który rozwija resztę. Na kopii danych: 2 karty zamiast 5 (Zabójca ludzi ×3, Zabójca bestii ×2). Licznik okazji nadal liczy wszystkie oferty. Piaskownica bez zmian.

## 2026-11-29 (349) — Okazje w trybie „Mój” bez liczb sprzedawcy

- W trybie **Mój** karty okazji nie pokazują już „schodzi wolno · 4% szans na sprzedaż w 30 dni”, „wartość okazji ~1 zł” ani polubień jako popytu — to miary odsprzedaży, bez znaczenia przy kompletowaniu kolekcji. Kolejność to **największa różnica w zł**; sortowania „Wartość okazji” i „Największy popyt” nie ma w tym trybie na liście.
- **Piaskownica** bez zmian (sprawdzone w Edge: 63 okazje, sortowanie i wskaźniki jak dotąd). Pełny test przeglądarkowy (browser-smoke) przeszedł.

## 2026-11-29 (348) — Łowca: podsumowanie inwentaryzacji

- Przy włączonej **Inwentaryzacji** nad wynikiem jest licznik sesji: ile książek zeskanowano (każdy ISBN raz), ile tomów **dodano na półkę**, ile **już było** (masz albo w drodze — może drugi egzemplarz?) i ile jest **spoza kolekcji**, z rozwijanymi listami. „Od nowa” zeruje licznik; „Cofnij” przy zapisanym tomie zdejmuje go też z licznika. Licznik trzyma karta przeglądarki (do jej zamknięcia). Odpowiedzi bez sieci nie są liczone (wtedy nic się nie zapisuje).
- Sprawdzone w Edge (390 px) na kopii danych: 4 skany → 2 dodane, 1 już był (t. 1 Wywyższenie Horusa), 1 spoza kolekcji; 0 błędów strony.

## 2026-11-29 (347) — Skompletowane: konfetti i złota deska

- Gdy kolekcja właśnie się domknęła (ostatni tom „Mam” albo „Doszła”), nad napisem „Seria skompletowana” spada konfetti i znika; przy kolejnych wizytach jest sam napis (przy „ogranicz ruch” w systemie konfetti się nie pokazuje).
- Na regale (Półka i widok Regał w kolekcji) skompletowana kolekcja albo podseria stoi na **złotej desce**.

## 2026-11-29 (346) — Regał: filtry i szukanie podświetlają tomy

- W widoku **Regał** kolekcji są te same „Szukaj tomu” i filtry stanu co przy Okładkach (Brakuje, ★, W drodze, Mam, Do przeczytania, Przeczytane, Rzadkie). Na regale nic nie znika z półki: tomy, które nie pasują, są przygaszone, więc widać, gdzie w serii stoją te pasujące (np. „Brakuje” pokazuje luki na tle posiadanych grzbietów).

## 2026-11-29 (345) — Braki: budżet miesiąca

- Na górze „Oferty teraz” można ustawić **budżet na miesiąc** (zł). Pasek pokazuje, ile kosztowały egzemplarze z tego miesiąca (ceny zakupu; data egzemplarza, inaczej dzień zapisu) i ile zostało, a pod nim **W reszcie zmieścisz**: braki z ofertą, które mieszczą się w reszcie, w kolejności „Ofert teraz” (★, Twoja cena, rzadkie, okazje), każdy z linkiem do ogłoszenia. Przekroczenie budżetu jest oznaczone. Puste pole albo 0 wyłącza budżet. Bez budżetu jest tylko mały, zwinięty formularz.
- **Błąd (uwagi przeglądu 343):** „Blisko mety” mogło pokazać ten sam zakup dwa razy (podseria i cała kolekcja, gdy brakowało tylko w jednej podserii) — teraz jedna karta, dla całej kolekcji. Tomy bez podserii w kolekcji z podseriami mają nazwę „… · bez podserii”, a pasek mówi „masz lub w drodze” z liczbą tomów w drodze.
- **Błąd (uwagi przeglądu 342):** strzałki w szufladzie nie przejmują już Alt+← (wstecz w przeglądarce) ani skrótów z Ctrl/Shift, a przytrzymany klawisz nie wczytuje ofert każdego mijanego tomu.

## 2026-11-29 (344) — Szuflada tomu: podpowiedź ceny „Kupuję do”

- Brakujący tom bez własnej ceny ma pod „Na rynku” podpowiedź z ofert jego książek, które widziała aplikacja (także sprzedanych i zniknionych, każda raz): „Zwykle 67,38 zł; co czwarta oferta za 45,00 zł lub mniej (z 9 ofert)” i przycisk **Kupuję do 45,00 zł** — jedno kliknięcie ustawia alarm ceny tomu (nowe oferty w tej cenie trafią do „Nowych okazji” i na telefon). Gdy taka oferta jest już teraz, podpowiedź to mówi.
- Podpowiedź pojawia się dopiero od 5 ofert z ceną (okno obserwacji to dziś ok. 4 tygodnie). Na kopii danych: 20 z 73 brakujących tomów z książką w katalogu, przy 15 z nich jest teraz oferta w podpowiadanej cenie.

## 2026-11-29 (343) — Braki: witryna z okładkami i „Blisko mety”

- **Oferty teraz** to siatka kart jak witryna księgarni: okładka z ceną na niej (zielona, gdy okazja albo w Twojej cenie), kolekcja i tom, odznaki, a pod spodem od razu **Kup od …**, **Kupiłem** (w drodze) i **W kolekcji** — bez rozwijania „Więcej”. Na telefonie dwie karty obok siebie.
- **Blisko mety** (nad ofertami): rozpoczęte podserie albo kolekcje, które domkniesz 1–3 zakupami, a każdy brakujący tom ma teraz ofertę (wydanie przez ISBN). Karta pokazuje „5 z 7 → 7 z 7 za 60 zł”, brakujące tomy z okładką, ceną i linkiem do ogłoszenia oraz **Kupiłem wszystkie** (jedno żądanie, tom z egzemplarzem jest pomijany). Najpierw najmniej brakujących, potem najtaniej; do 6 kart. Na kopii danych: 1 podseria (Błogosławieni Rycerze, 1 z 2, brakuje t. 6 za 40,51 zł).
- Sprawdzone w Edge (1440 i 390 px, jasny i ciemny motyw): 0 błędów strony.

## 2026-11-29 (342) — Szuflada tomu: przeglądanie kolekcji bez zamykania

- Pod nagłówkiem szuflady są przyciski **← t. 8 Bitwa o Otchłań** i **t. 10 Z dziejów Herezji →**: następny i poprzedni tom w kolejności ściany (bez podserii, potem podserie po numerach). Na komputerze to samo robią strzałki ← i → (nie podczas pisania w polu).
- Nagłówek szuflady leży na rozmytej okładce tomu, jak nagłówek kolekcji.
- Sprawdzone w Edge (1440 i 390 px, jasny i ciemny motyw): 0 błędów strony.

## 2026-11-29 (341) — Kolekcja: „Teraz w tej kolekcji”, widok Regał, nagłówek na okładce

- **Teraz w tej kolekcji** (nad ścianą tomów): karta **najlepszego zakupu** — najpierw ★ „Najbardziej chcę”, potem okazja (poniżej wyceny albo w Twojej cenie „Kupuję do”), największa oszczędność, najniższa cena — z okładką, ceną, źródłem i przyciskiem **Otwórz ogłoszenie** (jedno kliknięcie do oferty); książki **w drodze** z przyciskiem **Doszła** (od razu na półkę); liczba tomów, które nie mają jeszcze książki w katalogu. Gdy nie ma nic do zrobienia, karty nie ma.
- **Okładki / Regał:** przełącznik nad ścianą; „Regał” pokazuje kolekcję jako półki z grzbietami, osobna deska na każdą podserię (z licznikiem „N z M”). Wybór pamięta przeglądarka.
- **Nagłówek kolekcji** leży na rozmytej okładce tej serii (pierwszy posiadany tom), z białym tytułem — każda kolekcja ma swój kolor.
- **Półka (telefon):** deska zanika przy prawej krawędzi, więc widać, że przewija się dalej; puste miejsce po brakującym tomie ma 28 px szerokości, łatwiej w nie trafić palcem (uwagi przeglądu 340).
- Sprawdzone w Edge (1440 i 390 px, jasny i ciemny motyw) na kopii danych: 0 błędów strony.

## 2026-11-29 (340) — Półka jako regał z grzbietami książek

- **Półka** w „Kolekcji” to teraz regał: każda kolekcja jest półką z drewnianą deską, na której stoją grzbiety tomów w kolejności kolekcji (bez podserii, potem podserie po numerach). Tom, który masz, ma grzbiet wycięty z okładki (bez okładki: kolorowe płótno); tom w drodze jest przygaszony z bursztynowym paskiem; brakujący to puste miejsce z numerem. Niebieska kropka = jest oferta, zielona pulsująca = okazja (poniżej wyceny albo w Twojej cenie „Kupuję do”), ★ = „Najbardziej chcę”, czerwona zakładka = czytasz teraz, ✓ przy numerze = przeczytany.
- Kliknięcie grzbietu otwiera ten tom w szufladzie, a nazwa półki — całą kolekcję. Na komputerze półka zawija się w kolejne deski (78 tomów = 2 deski), na telefonie przewija się w bok.
- **Nagłówek półki** jest ciemnozielony z dużą liczbą tomów, „N% zebrane” i paskiem całej biblioteki (odcinek na kolekcję, szerokość wg liczby tomów).
- Sprawdzone w Edge (1440 i 390 px, jasny i ciemny motyw) na kopii danych z 3 kolekcjami (138 tomów): 0 błędów strony.

## 2026-11-29 (339) — Edycja i usuwanie kolekcji łatwe do znalezienia

- **Błąd:** zmiany nazwy i usunięcia kolekcji nie dało się znaleźć: przycisk nazywał się „Układaj kolekcję”, a „Usuń kolekcję” stało pod całą ścianą tomów (przy 47 tomach daleko w dół). Teraz przycisk w kolekcji to „Edytuj kolekcję”, a pod polami nazwy, opisu i „Gdzie szukać książek” od razu jest „Usuń kolekcję” (z potwierdzeniem, jak dotąd). Sprawdzone w Edge na 1366 i 390 px: zmiana nazwy i usunięcie działają.

## 2026-11-29 (338) — Mniej klikania, runda 4

- **Kolekcja (telefon):** „Szukaj tomu” i filtry stanu są jednym blokiem (węższe odstępy, pole 40 px), więc ściana okładek zaczyna się wyżej; pasek filtrów jest zanikany przy prawej krawędzi, żeby było widać, że przewija się dalej. Trzy widoki „Braków” (Oferty teraz / Na kiermasz / Lepszy egzemplarz) zawijają się zamiast być ucięte.
- **Zakładki Kolekcji:** zostają dwa poziomy (Półka · Braki · Czytanie · Historia, a w Brakach trzy przełączniki-pigułki), bo sześć zakładek w jednym rzędzie nie mieści się w 390 px; drugi poziom jest wyraźnie inny (obrysowane pigułki, nie czarny pasek). Identyfikatory i skróty bez zmian.
- **Braki:** wzmianka „część tomów jest w 2 kolekcjach” jest widoczna w linii nagłówka, nie tylko w podpowiedzi.
- **Pigułki (✓):** jedna reguła w components.css; ✓ w kolorze tokenu „na marce” (czytelne także w trybie ciemnym, sprawdzone w Edge).
- **Krótsze teksty:** „Dodaj książkę”, własna lista kolekcji, mapa rynku, duplikaty, uniwersa, import z BN, pusty stan „Lepszy egzemplarz”.

## 2026-11-29 (337) — Mniej klikania, runda 3

- **Okazje:** zakładki w jednym rzędzie — Okazje · Paczki · Kupuję do · Rynek · Snajper („Indeks rynku” skrócone do „Rynek”, podpowiedź zostaje). Na telefonie rząd przewija się w bok i otwarta zakładka jest zawsze w widoku (wcześniej 5 zakładek zawijało się w dwa rzędy). Stare identyfikatory i skróty działają bez zmian.
- **Przełączniki-pigułki** (filtry Okazji i inne): stan widać wprost — pusty okrąg gdy wyłączony, wypełniony krążek z ✓ gdy włączony, nie tylko kolor.
- **Braki:** nagłówek ma jedną linię („z 93 brakujących tomów · 18 poniżej wyceny · 9 rzadkich”); uwaga o tomach w dwóch kolekcjach w podpowiedzi.
- **Kreator kolekcji:** pusta sekcja „Bez podserii 0” z wielkim kafelkiem to jeden mały przycisk „+ Dodaj tom bez podserii”, gdy kolekcja ma podserie.
- **Łowca:** „Ustawienia skanu” otwierają się samoczynnie tylko raz, gdy dane bez sieci się zestarzeją (da się je zamknąć); „inwentaryzacja włączona” to zwykły tekst, czytany przez czytniki ekranu. **Rynek:** zwinięte „Na rynku, a nie w katalogu” pokazuje liczbę tytułów. **Ustawienia, Centrum skanowania:** krótsze opisy.

## 2026-11-29 (336) — Mniej klikania, runda 2

- **Szuflada tomu:** „Więcej: oferty, katalog, notatka” nie jest już folderem w folderze — „Oferty podpięte”, „W katalogu” i „Notatka” są osobnymi, zwijanymi sekcjami jednego poziomu. Jeden wzorzec dodawania egzemplarza: przełącznik Mam / W drodze / Brak oraz „Dodaj ze szczegółami (cena, data, stan)” (przy tomie z egzemplarzem: „Dodaj kolejny egzemplarz”).
- **Łowca (telefon):** „Skanuj ciągle”, „Inwentaryzacja” i dane bez sieci siedzą w zwijanym „Ustawienia skanu” (otwiera się samo przy starych danych; napis przy włączonej inwentaryzacji widać też po zwinięciu), więc pole „Sprawdź książkę” jest wyżej.
- **Braki:** w wierszu jedna główna akcja („Kup od …”), „Kupiłem — w drodze” i „Pokaż w kolekcji” w zwijanym „Więcej”; cele dotyku 44 px.
- **Wyszukiwarka globalna** jest ukryta w „Kolekcji” (ma własne „Szukaj tomu”).
- **Okazje (telefon):** otwarte „Więcej filtrów” rozwija się jako lista pod paskiem (poprawka uwag przeglądu: otwiera się samo tylko raz, gdy włączony ukryty filtr opróżnił listę); progi okazji (25–35% przy niepewnej wycenie) znów widoczne w linii.
- **Rynek:** „Na rynku, a nie w katalogu” zwija się, gdy nie ma nic do pokazania. **Ustawienia, kreator kolekcji:** krótsze opisy.
- Sprawdzone w Edge na kopii prawdziwych danych (390 i 1366 px): 0 błędów strony.

## 2026-11-29 (335) — Mniej tekstu i mniej klikania

- **Okazje:** siedem przełączników filtrów to teraz dwa na wierzchu („niska wiarygodność”, „prawie okazje”) i zwijane „Więcej filtrów” (z liczbą włączonych; otwiera się samo, gdy filtr ukrył wszystkie okazje). Dwa akapity o progach 20% i 5 zł są jedną linią, reszta w podpowiedzi.
- **Kolekcja:** ściana okładek nie powtarza chipa „szukam”/„brak ofert” pod każdym brakującym tomem (40 identycznych napisów); cena pokazuje się tylko, gdy jest oferta. Krótsze objaśnienia w szufladzie tomu (Kupuję do, powiązania z katalogiem, oferty), w Czytaniu i „Od jednego sprzedawcy”.
- **Kolekcja, telefon:** liczby w nagłówku kolekcji (masz, brakuje, wydane, przeczytane) zawijają się zamiast przewijać w bok i chować ostatnią. Usunięcie egzemplarza w szufladzie pyta o potwierdzenie (było jednym tapnięciem bez cofnięcia).
- **Łowca:** krótszy opis widoku i etykiety przełączników („Skanuj ciągle”, „Inwentaryzacja („mam”)”).
- **Snajper i statystyki fraz:** objaśnienia skrócone do jednej linii.

## 2026-11-29 (334) — Kolekcja: szukaj tomu po nazwie

- W widoku kolekcji, nad filtrami, jest pole **Szukaj tomu**: ściana okładek zawęża się na bieżąco podczas pisania.
- Szuka w polskim tytule, tytule oryginalnym, innych przekładach i nazwie podserii; wielkość liter i polskie znaki nie mają znaczenia („falszyw” znajdzie „Fałszywi bogowie”, „false gods” też). Kilka słów musi pasować wszystkie. Liczba to numer tomu („13” albo „t. 13”).
- Działa razem z filtrami stanu (np. „horus” + „Brakuje”); podserie bez pasującego tomu znikają, a gdy nic nie pasuje, jest napis „Żaden tom nie pasuje do wpisanej nazwy”. Esc czyści pole. Wpisana nazwa zostaje po zmianie w szufladzie tomu i znika po przejściu do innej kolekcji.
- Sprawdzone w Edge (390 i 1440 px, kolekcja 47 tomów): 0 błędów strony, bez przewijania w bok.

## 2026-11-29 (333) — Kolekcja: krótsze Czytanie i Historia

Przegląd UX z danymi (kopia bazy: 15 tomów „Mam”, 10 przeczytanych z ocenami, cel roku; Edge 390 i 1440 px, 0 błędów strony):

- **Lektury** i **Ostatnie nabytki** pokazują pierwsze 5 i 8 pozycji, resztę zwija „Pokaż pozostałe N”.
- Pasek postępu czytania przy jednej kolekcji jest zwinięty („Postęp w kolekcji”), bo powtarzał pasek z panelu wyżej; przy kilku kolekcjach zostaje otwarty.
- Na telefonie większe litery na wykresach i 5 okładek w rzędzie na ścianie „Rok w książkach”.
- Gdy wszystkie lektury są z bieżącego roku, „Lektury” nie powtarzają już kafelków „Przeczytane razem” i „Średnia ocena” (te same liczby są w „Roku w książkach”); zostaje „Do przeczytania”.
- Wysokość strony: Historia 2 575 → 1 661 px (telefon) i 2 320 → 1 562 px (komputer); Czytanie 3 626 → 2 917 px i 2 623 → 2 368 px. Kliknięte po zmianie: „Zacznij czytać”, „Skończyłem”, cel roku, wybór roku, plakat roku.

## 2026-11-29 (332) — Łowca: dodaj książkę do kolekcji jednym kliknięciem

- Gdy w Łowcy skanujesz książkę, która nie jest tomem żadnej Twojej kolekcji, ale jej metadane (seria wydawnicza, uniwersum albo Twoja etykieta) pasują do kolekcji, Łowca mówi „Pasuje do kolekcji „Warhammer Fantasy i Age of Sigmar”, ale nie ma jej na liście tomów” i daje **Biorę — dodaj jako t. 79 za 15 zł** albo **Mam — dodaj**.
- Kliknięcie dodaje książkę jako następny tom (jej tytuł, ISBN zeskanowanego wydania), przypina ją ręcznie i zapisuje egzemplarz (w drodze albo masz, z ceną z półki, źródło „Łowca”). Tom możesz potem przenumerować w kreatorze.
- Gdy pasuje nazwą kolekcji, pokazuje te kolekcje; inaczej jedną, z najwęższym wspólnym kluczem (gotowe listy dzielą szerokie uniwersa). Książki oznaczone „Nie należy” nie są podpowiadane. Tylko z siecią.
- Bezpieczne powtórzenie: drugie kliknięcie (albo druga karta) nie tworzy drugiego tomu, tylko mówi „Jest już w kolekcji jako t. N”. Gdy tom z listy ma już ISBN zeskanowanego wydania, książka trafia do tego tomu zamiast tworzyć nowy. Błędna cena niczego nie zapisuje. Książka usunięta z katalogu nie jest podpowiadana.
- Na kopii bazy (6 kolekcji z gotowych list): 46 z 1 346 książek w katalogu dostałoby taką podpowiedź (np. „Łowca czarownic”, „Zabójca krasnoludów”); 0,6 ms na skan. Bez migracji.

## 2026-11-29 (331) — Kolekcja: wartość półki w czasie

- Każde otwarcie Półki zapisuje jeden punkt dziennie: wartość półki (wyceny tomów, które masz), liczbę tomów, wydane i koszt dokończenia wszystkich kolekcji. Niczego nie trzeba wpisywać; punkty z ostatnich 400 dni.
- **Półka** i **Historia:** pod „Wartość półki” zmiana, np. „+160,00 zł w 35 dni” (wobec ostatniego punktu sprzed co najmniej 30 dni, a przy krótszej historii wobec pierwszego).
- **Historia:** wykres „Wartość półki w czasie” z pierwszym i ostatnim punktem w słowach. Wycena idzie za rynkiem, więc to wartość według ofert, nie cena, którą byś dostał.
- Dzień liczy się według czasu polskiego. Gdy tomy, które masz, chwilowo nie mają żadnej wyceny (oferty zniknęły), punkt tego dnia się nie zapisuje, zamiast pokazać fałszywy spadek do 0 zł. Błąd zapisu nigdy nie blokuje Półki.
- Historia zaczyna się od dziś (wcześniejszych dni aplikacja nie zapisywała). Bez migracji i bez nowych żądań.
- Testy: jeden test „Od ostatniej wizyty” zależał od godziny uruchomienia; teraz ma stały zegar.

## 2026-11-29 (330) — Kolekcja: krótsza szuflada tomu

- Najpierw stan tomu (Mam / W drodze / Brak, „★ Najbardziej chcę”, „Nie zbieram”), potem dla tomu, którego nie masz, **Na rynku** z „Kup od”, a dla tomu, który masz, najpierw **Twoje egzemplarze**.
- **Czytanie** jest zwinięte przy tomie, którego nie masz (status widać w nagłówku); bez powtarzanej podpowiedzi. Oferty podpięte, katalog i notatka są w jednej zwiniętej grupie **Więcej**, która otwiera się sama, gdy tom nie ma książki w katalogu albo ma notatkę.
- Na telefonie (390 px, kopia bazy): brakujący tom z ofertą 2 200 → 656 px, „Kup od” 533 → 276 px od góry szuflady (mieści się na pierwszym ekranie); tom bez książki w katalogu 1 157 → 859 px. Na komputerze brakujący tom z ofertą 1 767 → 722 px.
- W tomie, który masz, sekcja **Na rynku** jest zwinięta. Tom bez książki w katalogu mówi teraz, że przypnie się sam, gdy oferta zostanie rozpoznana po ISBN (od wpisu 325 nie trzeba klikać „Dopasuj do katalogu”).
- Żadna funkcja nie zniknęła; w Edge sprawdzone: „Kupuję do”, szukanie książki w katalogu, czytanie, zmiana stanu na „Mam” i „Szukam lepszego egzemplarza”, 0 błędów strony.

## 2026-11-29 (329) — Kolekcja: na kiermasz książka raz

- **Na kiermasz** (druk, tekst i ściąga w Łowcy, także offline): książka, która jest tomem dwóch kolekcji, to jedna linijka w pierwszej kolekcji z dopiskiem „też: Warhammer – polska bibliografia t. 5”; „★” i Twoja cena „Kupuję do” z drugiej kolekcji przechodzą na nią. Nagłówek „brakuje X z Y” każdej kolekcji liczy dalej wszystkie jej braki.
- Na kopii bazy (6 kolekcji z gotowych list): 291 → 232 linijki, 51 z dopiskiem „też”.
- **Braki:** „Kupiłem — w drodze” przy takiej książce zapisuje egzemplarz w drodze w obu kolekcjach jednym żądaniem; drugie kliknięcie niczego nie dubluje. Pod nagłówkiem, gdy wierszy jest mniej niż tomów: „117 książek: część jest tomem dwóch kolekcji”.

## 2026-11-29 (328) — Kolekcja: książka z dwóch kolekcji liczy się raz

- **Braki → Oferty teraz:** książka, która jest tomem dwóch kolekcji (np. gotowe listy „Warhammer Fantasy i Age of Sigmar” i „Warhammer – polska bibliografia”), to teraz jeden wiersz z dopiskiem „też: Warhammer – polska bibliografia t. 5”, a nie dwa. „Kupiłem — w drodze” zapisuje egzemplarz w drodze w obu kolekcjach.
- **Błąd:** „Wszystkie najtańsze razem” w Brakach i „Dokończenie wszystkich” na Półce liczyły taką książkę dwa razy. Każda kolekcja osobno liczy się jak dotąd.
- Na kopii bazy (6 kolekcji z gotowych list): 174 → 117 wierszy (50 książek jest w dwóch kolekcjach), suma 12 544 zł → 7 859 zł. Licznik na zakładce Braki dalej mówi, ile brakujących tomów ma ofertę (174).

## 2026-11-29 (327) — Kolekcja: krótsze ekrany na telefonie

Przegląd UX (Edge, 390 i 1440 px, kopia bazy z 6 kolekcjami z gotowych list, 0 błędów strony, 0 przewijania w bok):

- **Braki:** „Od jednego sprzedawcy” jest zwinięte, gdy sprzedawców jest więcej niż 3 (nagłówek z liczbą zostaje). Wysokość zakładki: 10 126 → 5 783 px (telefon), 5 945 → 3 475 px (komputer).
- **Ściana okładek na telefonie:** 4 okładki w rzędzie zamiast 3. Widok kolekcji „Herezja Horusa”: 5 038 → 3 624 px.
- **Półka na telefonie:** niższe karty kolekcji (węższa mozaika okładek): 2 641 → 2 320 px.
- Pierwsza okładka na każdym ekranie stoi tam, gdzie stała.

## 2026-11-29 (326) — Kolekcja 12× szybsza

- **Półka, Braki, Historia i Na kiermasz** otwierają się w ok. 45 ms zamiast ok. 570 ms (kopia bazy, 6 kolekcji z gotowych list, 291 tomów); widok jednej kolekcji ok. 14 ms zamiast ok. 95 ms. Etykiety z rynkiem („Rynek w etykiecie”) korzystają z tego samego przyspieszenia.
- Skąd: zapytanie o oferty książek przechodziło przez wszystkie oferty do kupienia zamiast zacząć od kilku książek (41 → 1 ms na 60 książek), a lista „Z etykiety, bez tomu” liczyła się też tam, gdzie jej nie widać (była połową czasu).
- Przy dwóch ofertach w tej samej najniższej cenie wybór nie zależy już od kolejności w bazie (zawsze ta sama). Poza takimi remisami wyniki są identyczne jak wcześniej (porównanie na kopii bazy).

## 2026-11-29 (325) — Kolekcja: nowe książki same trafiają do tomów

Dotąd kolekcja łączyła się z katalogiem tylko wtedy, gdy coś w niej zmieniłeś (nowa kolekcja, kreator, „Dopasuj do katalogu”). Książka, którą snajper znalazł po tytule brakującego tomu i którą identyfikacja rozpoznała po ISBN, czekała więc na Twoje kliknięcie, a tom dalej był „szukam”.

- Teraz aplikacja sama dopasowuje kolekcje, gdy zmienił się katalog (nowe albo zmienione książki i wydania, ISBN dopisany do znanego wydania, tytuł oryginalny, serie z metadanych, etykiety, usunięte dzieła): po każdej rundzie identyfikacji w tle i przy otwarciu Półki.
- Dopasowanie w tle idzie przed liczeniem okazji, więc „Kupuję do” nowo przypiętego tomu od razu działa jako alarm (Nowe okazje, telefon).
- Reguły się nie zmieniły: ISBN, tytuł oryginalny, polski tytuł wśród książek uniwersum; Twoje ręczne przypięcia i odpięcia zawsze wygrywają. Nowe przypięcia widać w „Od ostatniej wizyty → Nowe w katalogu”.
- Na kopii bazy (6 kolekcji z gotowych list): sprawdzenie, czy katalog się zmienił, trwa 0,3–0,6 ms; ponowne dopasowanie wszystkich kolekcji 93 ms. Bez migracji i bez nowych żądań.

## 2026-11-29 (324) — Kolekcja: od ostatniej wizyty

Na górze **Półki** jest karta **Od ostatniej wizyty**: co reszta aplikacji (skaner, snajper, katalog, Łowca) przyniosła kolekcjom, odkąd ostatnio kliknąłeś **Przejrzane**. Niczego nie trzeba wpisywać; gdy nic się nie stało, karty nie ma.

- **Nowe oferty** brakujących tomów (najtańsza na tom) i **Tańsze niż były**: oferty znane już wcześniej, które teraz kosztują mniej („~~40 zł~~ 35 zł”). Najpierw „★”, potem te w Twojej cenie, potem najtańsze; po 6 w każdej grupie, cena prowadzi do ogłoszenia, tytuł tomu otwiera jego szufladę.
- **Nowe w katalogu**: książki, które dopasowanie przypięło do tomu już po założeniu kolekcji. **Błąd:** ponowne dopasowanie zapisywało stare powiązania z nową datą; teraz zachowuje dzień pierwszego przypięcia.
- Liczba nowych egzemplarzy (też z Łowcy i „Kupiłem”, z podziałem na „w drodze”).
- Oferta trafia do tomu tylko przez wydanie (ISBN) przypiętej książki i tylko polskie wydania; książka, która jest tomem dwóch kolekcji, to jeden wiersz z obiema kolekcjami.
- Moment „Przejrzane” zapisuje się w bazie, więc komputer i telefon widzą to samo. Bez zapisanego momentu karta pokazuje ostatnie 7 dni, nigdy więcej niż 60.
- Na kopii bazy (6 kolekcji z gotowych list, oferty do 21.11) przy oknie 10 dni: 78 braków z nową ofertą i 16 tańszych ofert; liczenie trwa 9–13 ms. Edge 1440 i 390 px: 0 błędów strony, bez przewijania w bok. Bez migracji i bez nowych żądań.

## 2026-11-29 (323) — Kolekcja: od jednego sprzedawcy

- W **Brakach → Oferty teraz** nowa sekcja **Od jednego sprzedawcy**: sprzedawcy, którzy mają teraz co najmniej 2 Twoje brakujące książki naraz, czyli jedna przesyłka zamiast kilku. Najpierw ci z największą liczbą braków, potem z „★”, potem najtańsi (najwyżej 10).
- Przy każdym: liczba książek, suma i, gdy ogłoszenia ją podają, „wysyłka od 7,05 zł raz, nie 30 razy”. Każda książka prowadzi do ogłoszenia tego sprzedawcy (najtańszego na tom) i mówi, którym tomem jest; książka będąca tomem dwóch kolekcji liczy się raz. Dłuższa lista zwija się po 6 pozycjach („i jeszcze 24”).
- Vinted nie podaje nazw sprzedawców, więc jest link „profil sprzedawcy (nr …)” do jego strony na Vinted, gdzie zobaczysz resztę jego ofert.
- Oferta trafia do tomu tylko przez wydanie (ISBN) przypiętej książki. Sekcja stoi między „W Twojej cenie, poniżej wyceny albo rzadkie” a „Pozostałymi”.
- Na kopii bazy (6 kolekcji z gotowych list): 10 sprzedawców, największy z 30 brakującymi książkami (2700 zł). Zakładka Braki liczy się tyle samo co wcześniej (~590 ms), bo zapytanie o sprzedawców trwa 4 ms (pierwsza wersja 200 ms, poprawiony plan zapytania). Bez migracji i bez nowych żądań.

## 2026-11-29 (322) — Kolekcja: rzadkość tomu

Aplikacja sama liczy, jak często tom pojawia się na rynku, z ofert, które już widziała (oferty wydań przypiętych książek, czyli po ISBN, nigdy po tytule). Niczego nie trzeba wpisywać.

- **Poziomy:** rzadki (jedno ogłoszenie w całym okresie albo raz na 60+ dni), rzadki „ani jednego ogłoszenia”, pojawia się czasem, częsty. Okres to ostatni rok, ale nie dłużej niż aplikacja w ogóle widzi oferty (teraz ok. 4 tygodnie); przy krótszej obserwacji niż 21 dni i przy tomie bez książki w katalogu nie ma oceny.
- **Szuflada tomu, „Na rynku”:** np. „Rzadki: jedno ogłoszenie w 27 dni · ostatnie nowe ogłoszenie 13 dni temu”, przy częstych też zwykła cena (mediana).
- **Braki — oferty teraz:** plakietka „rzadki · 1 ogłoszenie w 27 dni”; rzadki brak z ofertą trafia do otwartej sekcji (teraz „W Twojej cenie, poniżej wyceny albo rzadkie”) i stoi zaraz po „★” i Twojej cenie; w nagłówku liczba rzadkich.
- **Ściana kolekcji:** nowy filtr **Rzadkie**.
- **Na kiermasz** (druk, tekst i ściąga w Łowcy, także offline): przy rzadkim braku „rzadki — bierz, gdy go zobaczysz”.
- **Błąd:** na telefonie przełącznik „Oferty teraz / Na kiermasz / Lepszy egzemplarz” poszerzał stronę do 459 px (przewijanie w bok); teraz przewija się sam, strona ma 390 px.
- Na kopii bazy (6 kolekcji z gotowych list, 291 braków): 35 braków z ofertą teraz jest rzadkich, na liście na kiermasz 56. Liczenie trwa 0–3 ms na kolekcję. Bez migracji i bez nowych żądań.

## 2026-11-29 (321) — Kolekcja: szukam lepszego egzemplarza

- W szufladzie tomu, który masz, jest wybór **Szukam lepszego egzemplarza**: co najmniej dobry, co najmniej bardzo dobry albo tylko nowy.
- W **Brakach** jest trzeci przełącznik **Lepszy egzemplarz**. Pokazuje te tomy ze stanem Twojego egzemplarza i najtańszą ofertą w żądanym stanie albo lepszym, z „Kup od …”. Oferty o nieznanym stanie się nie liczą.
- Na kopii bazy 5 tomów „Herezji Horusa” w stanie dostatecznym miało w Brakach po ofercie w lepszym stanie, od 39,90 zł.

## 2026-11-29 (320) — Kolekcja: alarm ceny tomu

„Kupuję do … zł” przy tomie przestało być tylko plakietką w Brakach: to alarm. Brakujący tom (bez egzemplarza, nieodłożony), którego przypięta książka ma ofertę **w tej cenie lub taniej**, jest okazją niezależnie od wyceny.

- **Skąd oferta:** wyłącznie przez wydanie (ISBN) przypiętej książki, nigdy po tytule; jak cele „Kupuję do” dla dzieł liczą się polskie wydania (albo bez podanego języka). Tom, który masz (też „w drodze”) albo którego nie zbierasz, nie dzwoni.
- **Nowe okazje i telefon:** alarm jest zwykłą okazją, więc trafia do „Nowych okazji” i do Web Push raz na ogłoszenie (ta sama deduplikacja co dotąd). Treść: „★ t. 13 Nemezis (Herezja Horusa) za 22 zł” i „Twoja cena do 25 zł”; w paczce alarmy idą pierwsze. Na liście „Nowych okazji” wiersz pokazuje tom i Twoją cenę zamiast wyceny.
- **„Okazje” trybu „Mój”:** oferta w cenie tomu jest na liście, nawet gdy nie jest poniżej wyceny, z plakietką „★ t. 13 … · w Twojej cenie (do 25 zł)”.
- **Snajper:** tomy z ceną „Kupuję do” dostają pierwszeństwo we frazach, zaraz po „★ Najbardziej chcę”.
- **Szuflada tomu:** pod „Kupuję do” krótka informacja, że cena włącza powiadomienie.
- **Błąd:** powiadomienie o okazji gubiło literę „s” w tytule („Nemezis” → „Nemezi”), bo czyszczenie odstępów w `push-notify.mjs` miało `/s+/` zamiast `/\s+/`. Ten sam błąd obcinał „s” na końcu skróconego tytułu.
- Bez migracji i bez nowych żądań (okazje liczą się z ofert, które już są w bazie).

## 2026-11-28 (319) — Kolekcja: porządek w interfejsie, cztery zakładki

Przegląd UX: mniej powtórzeń, jedna główna akcja na ekran, okładki wyżej. Nic nie zniknęło, tylko się przeniosło, scaliło albo zwinęło. Pomiar na kopii bazy (2 kolekcje, 88 tomów, 51 braków z ofertą), Edge 1440 i 390 px, 0 błędów strony, 0 przewijania w bok.

- **Zakładki: Półka · Braki · Czytanie · Historia.** „Polowanie” i „Kiermasz” to teraz jedna zakładka **Braki** z przełącznikiem „Oferty teraz” / „Na kiermasz (do druku)”; licznik na zakładce to braki z ofertą i stoi w jednej linii z napisem. „Eksport CSV” nie udaje już zakładki (jest w „Więcej”).
- **Czytanie** to osobna zakładka: czytam teraz i następny, seria po kolei, rok w książkach z celem i plakatem, przeczytane od A do Z, lektury. Wykres miesięcy jest jeden (był 3×), karty statystyk się nie dublują. Historia zostaje przy nabytkach (z miniaturami okładek; cena i źródło tylko gdy są), wydatkach i skompletowanych.
- **Półka:** jedna linia „Czytam teraz / Czytaj dalej” z przyciskiem (zamiast panelu ~250 px), mniejszy nagłówek, kafelek „Wydane” znika przy 0 zł, na telefonie trzy kafelki w jednym rzędzie; „Eksport CSV” w „Więcej”. Pierwsza okładka kolekcji: 898 → 468 px od góry strony (1440 px) i 1378 → 517 px (390 px).
- **Karta kolekcji:** dwie akcje („Układaj kolekcję”, „Kopiuj listę braków”) i menu „Więcej” (plakat, CSV, dopasuj); „Usuń kolekcję” jest w kreatorze. Czytanie to pasek postępu i odznaki, reszta zwinięta; napis „Wszystko przeczytane (z tych, które masz)”. Na telefonie filtry i liczby w jednej przewijanej linii; pierwsza okładka tomu: 1080 → 556 px.
- **Braki — oferty teraz:** sekcje „W Twojej cenie / poniżej wyceny” (otwarta, 17) i „Pozostałe” (zwinięta, 34), po 20 wierszy i „Pokaż więcej”; „Kupiłem — w drodze” i „Pokaż w kolekcji” jako ciche linki, „Powiadamiaj tylko…” cicho na końcu. Wysokość zakładki: 7134 → 2963 px (1440 px).
- **Kiermasz:** kolumna ceny o stałej szerokości, „brak ofert” przy pozycji bez ceny, większe pola odhaczania na telefonie (druk bez zmian).
- **Szuflada tomu:** stan jako przełącznik Mam / W drodze / Brak („Brak” pyta o usunięcie egzemplarzy; „Mam” przy tomie w drodze oznacza, że dotarł), „★ Najbardziej chcę” i „Nie zbieram” jako małe linki, data i notatka z lektury, „Kupuję do”, zdjęcie egzemplarza, katalog i notatka zwijane; oferty podpięte rozwinięte tylko dla tomu, którego nie masz. Wysokość: 1678 → 1259 px (tom na półce) i 1655 → 1489 px (brak), 1440 px. Zdjęcia egzemplarzy i oferty podpięte działają jak dotąd.
- Bez migracji.

## 2026-11-28 (318) — Kolekcja: „Czytaj dalej” jednym kliknięciem i „Przeczytane od A do Z”

- Linia „Seria po kolei” ma przy następnym tomie przycisk. Tom, który masz na półce: **Zacznij czytać** (od razu status „czytam”). Tom, którego nie masz: **Szukaj oferty · od … zł** (link do najtańszej oferty, gdy jest), a bez oferty ten sam przycisk otwiera szufladę tomu. Tom w drodze ma tylko adnotację „(w drodze)”.
- **Przeczytane od A do Z**: gdy cała kolekcja albo podseria (co najmniej 2 tomy; tomy „Nie zbieram” się nie liczą) jest przeczytana, pojawia się odznaka z zakresem dat (od najwcześniejszego początku lektury, a bez niego dnia skończenia, do najpóźniejszego skończenia). Jest w pasku „Czytanie” kolekcji i w „Historii” obok „Skompletowane”.
- Przy odznace przycisk **Plakat serii (PNG)**: ściana okładek wszystkich tomów serii w kolorze, tytuł, liczba tomów i daty lektury; ten sam układ co plakat kolekcji.
- Bez migracji.

## 2026-11-28 (317) — Kolekcja: Plakat roku i „Seria po kolei”

- W sekcji „Rok w książkach” nowy przycisk **Plakat roku (PNG)**: obraz z mozaiką okładek przeczytanych w danym roku (z gwiazdkami), celem i postępem oraz pięcioma liczbami roku (przeczytane, średnia, najlepszy miesiąc, kolekcja roku, najwyżej oceniony). Rysowany w przeglądarce z okładek z proxy aplikacji, kolory z motywu; na telefonie otwiera się arkusz udostępniania, na komputerze plik się pobiera. Plakat kolekcji używa teraz tych samych wspólnych elementów i działa jak wcześniej.
- **Seria po kolei**: uczciwa wersja „najdłuższej serii”. Liczą się kolejne tomy jednej kolekcji (w jej kolejności: tomy bez podserii, potem podserie po kolei, po numerze) przeczytane bez luki; tomy oznaczone „Nie zbieram” nie przerywają ciągu. W „Historii” (sekcja „Czytanie”) są kafelki „Najdłuższa seria po kolei” i „Bieżąca seria” oraz linia „czytaj dalej: t. N …” (z dopiskiem, gdy tomu jeszcze nie masz), na półce w panelu „Czytanie” bieżące serie od 2 tomów, a w kolekcji odznaka przy pasku czytania. Bieżąca seria to ta, w której skończyłeś tom ostatnio. Bez migracji, dane już były.
- Sprawdzone w Edge na kopii bazy (kolekcja „Herezja Horusa”, 42 tomy, 6 przeczytanych z luką): najdłuższa seria 4 tomy, bieżąca 2, „czytaj dalej: t. 13 Nemezis”; plakat 2,5 MB; telefon 390 px bez przesunięcia w bok.

## 2026-11-28 (316) — Zdjęcia własnych egzemplarzy

- W szufladzie tomu, przy każdym egzemplarzu, jest **Dodaj zdjęcie**. Na telefonie robisz zdjęcie swojej książki albo wybierasz je z galerii.
- Przeglądarka zmniejsza zdjęcie (JPEG, najwyżej 1600 px) przed wysłaniem. Zdjęcie trafia do bazy, więc kopia zapasowa katalogu też je ma.
- Zdjęcie egzemplarza, który masz, staje się **okładką tomu na ścianie** i na plakacie: widzisz swoją półkę, a nie zdjęcia z ogłoszeń.
- Są też **Inne zdjęcie** i **Usuń zdjęcie**. Typ pliku jest sprawdzany po bajtach, więc przechodzi tylko JPEG, PNG i WebP. Migracja 161.
- Sprawdzone na kopii bazy: zdjęcie 3000 × 4000 (316 KB) zapisało się jako 1200 × 1600 i 26 KB i od razu pokazało się na ścianie.

## 2026-11-28 (315) — **Błąd:** usuwanie nie działało

- **Błąd:** serwer przyjmuje zapisy tylko jako JSON, a część przycisków „Usuń” wysyłała żądanie bez tego nagłówka. Serwer odpowiadał „415” i nic się nie usuwało. Dotyczyło to:
  - w Kolekcji: kolekcji, tomu i egzemplarza;
  - reguł odrzucania, uniwersów i fraz startowych katalogu.
- Teraz każde żądanie zapisu z aplikacji ma nagłówek JSON. Sprawdzone w przeglądarce: usunięcie egzemplarza i kolekcji kończy się kodem 200.

## 2026-11-28 (314) — Kolekcja: Rok w książkach

- W „Historii” na górze nowa sekcja **Rok w książkach**: **cel czytelniczy** („X tomów w roku”, osobny dla każdego roku, ustawiany i zmieniany w tej samej sekcji), pasek postępu i prognoza: „Jesteś N tomów przed / za planem. W tym tempie: M tomów do końca roku”; po osiągnięciu celu komunikat „Cel osiągnięty”, a dla minionego roku, ile zabrakło.
- Podsumowanie roku w stylu Letterboxd / Wrapped: **ściana okładek** przeczytanych tomów w kolejności lektury, z oceną na okładce (kliknięcie otwiera tom), najwyżej oceniony tom, średnia ocena, najlepszy miesiąc, kolekcja z największą liczbą lektur i wykres miesięcy. Wybór roku przyciskami (lata z przeczytanymi tomami i bieżący).
- **Błąd:** na telefonie (390 px) półka, kolekcja i Historia przesuwały się o 8 px w bok, bo cztery zakładki „Półka / Polowanie / Kiermasz / Historia” miały 386 px szerokości; na wąskim ekranie zakładki dzielą teraz szerokość (po poprawce przewijanie poziome 390 = 390 px na półce, w kolekcji i w Historii).
- Cel zapisuje się w ustawieniach aplikacji (bez migracji), trasy `GET /api/collector/reading-year?year=` i `PUT /api/collector/reading-goal`. Czytanie nadal nie wpływa na Polowanie, Okazje ani snajpera.

## 2026-11-28 (313) — Łowca: inwentaryzacja własnej półki

- Nowy przełącznik w Łowcy: **Inwentaryzacja: tomy z moich kolekcji zapisuj jako „mam”**. Skanujesz aparatem własną półkę, kod po kodzie albo w trybie „Seria”. Każda zeskanowana książka, która jest brakującym tomem Twojej kolekcji, od razu zapisuje się jako „mam” (to wydanie, źródło „półka”), z przyciskiem **Cofnij**.
- Włączona inwentaryzacja jest wyróżniona na bursztynowo z plakietką „WŁĄCZONA”, bo zmienia kolekcję przy każdym skanie.
- To najszybszy sposób, żeby wypełnić nową kolekcję tym, co już stoi na półce. Przełącznik jest zapamiętany na urządzeniu. Bez połączenia z komputerem nic się nie zapisuje.
- Sprawdzone na kopii bazy na telefonie: ISBN „Nemezis” dał t. 13 „Herezji Horusa” jako „mam”, a „Cofnij” przywrócił brak.

## 2026-11-28 (312) — Eksport kolekcji do CSV

- **Eksport CSV** obok zakładek Kolekcji (wszystkie kolekcje) i w nagłówku każdej kolekcji (tylko ona). Plik otwiera się w polskim arkuszu i ma jeden wiersz na tom, z kolumnami:
  - kolekcja, podseria, numer i tytuły;
  - stan: mam, w drodze, brakuje albo nie zbieram;
  - „Najbardziej chcę” i „Kupuję do”;
  - egzemplarze: stan, ile zapłaciłeś, data, skąd, wydanie;
  - wycena;
  - czytanie: status, ocena, data, notatka;
  - książki z katalogu przypięte do tomu.
- Tytuł, który arkusz wziąłby za formułę, zostaje tekstem.
- Na kopii bazy z dwiema kolekcjami: 88 wierszy (42 + 46).

## 2026-11-28 (310) — Kolekcja: Czytanie

- W szufladzie tomu nowa sekcja **Czytanie**: „Nieprzeczytany / Czytam teraz / Przeczytany”, ocena **1–5 gwiazdek** (kliknięcie tej samej gwiazdki czyści ocenę), data przeczytania (domyślnie dziś) i krótka notatka z lektury. Czytanie należy do tomu, nie do egzemplarza.
- Na ścianie okładek dyskretny znacznik książki pod ptaszkiem „masz” (zielony przeczytany, bursztynowy czytam) oraz filtry **Do przeczytania** i **Przeczytane**.
- **Czytam teraz** i **Następny do przeczytania** (pierwszy posiadany, nieprzeczytany tom w kolejności kolekcji) na półce i w kolekcji, z przyciskami „Zacznij czytać” i „Skończyłem”; pasek postępu czytania, a po przeczytaniu całej kolekcji osobny komunikat.
- W Historii nowa sekcja: przeczytane w tym roku i razem, średnia ocena, wykres 12 miesięcy, rozkład ocen, postęp czytania każdej kolekcji i ostatnie lektury z notatkami.
- Nowa migracja 160 (`collector_reading`), trasa `PUT /api/collector/volumes/:id/reading`. Czytanie nie wpływa na Polowanie, Okazje ani snajpera.
- Sprawdzone na kopii bazy (kolekcja „Herezja Horusa”, 47 tomów, 14 na półce): półka odpowiada w 0,09 s, bez błędów strony i konsoli.

## 2026-11-28 (309) — Kolekcja z etykiety jednym kliknięciem

- W „Nowa kolekcja” są teraz Twoje etykiety. Kliknięcie robi z etykiety kolekcję z jej książkami od razu przypiętymi do tomów:
  - jeden tom na tytuł, bez podtytułu z katalogu („Galaktyka w ogniu : herezja odsłania oblicze” daje tom „Galaktyka w ogniu”), a dwa wydania tego samego tytułu trafiają do jednego tomu;
  - numery tomów z etykiety, a pozostałe w kolejności etykiety;
  - podetykiety jako podserie.
- Etykieta zostaje bez zmian. Kolejność i podserie poprawisz w „Układaj kolekcję”.
- Na kopii bazy etykieta „Świat dysku” (45 książek) dała 42 tomy, z czego 39 ma ofertę; dokończenie kolekcji kosztowałoby 989,08 zł. Do wyboru jest 9 etykiet, między innymi DragonLance, Forgotten Realms, Warcraft i Harry Potter.

## 2026-11-28 (308) — Plakat kolekcji

- W kolekcji nowy przycisk **Plakat (PNG)**: obrazek ze ścianą okładek, z nazwą, postępem i datą. Masz w kolorze z numerem w zielonym kółku, w drodze z kółkiem złotym, braki szare z dużym numerem.
- Na komputerze plik trafia do pobranych, a na telefonie otwiera się udostępnianie. Obrazek powstaje w przeglądarce z okładek, które aplikacja już ma, więc nic nie wychodzi z komputera, dopóki sam go nie wyślesz.
- Na kopii bazy „Herezja Horusa” (47 tomów, 8 kolumn) daje plik 1600 × 1870 px.

## 2026-11-28 (307) — Łowca: „płać do” przy brakującym tomie i braki kolekcji w ściądze

- Gdy zeskanowana książka jest brakującym tomem Twojej kolekcji, Łowca podaje **„płać do”**: Twoją cenę z „Kupuję do” tomu albo wycenę tego wydania. Mówi też, czy cena z półki się w niej mieści, albo o ile jest drożej.
- **Ściąga na kiermasz** w Łowcy zaczyna się od **Braków w Twoich kolekcjach**: każdy brakujący tom z ceną „płać do”, ★ najpierw, zawężanie tymi samymi słowami co ściąga („gaunta”, „nemezis”). Lista jest w paczce na telefon, więc działa bez sieci i drukuje się razem ze ściągą.
- Na kopii bazy z „Herezją Horusa”: 47 braków w paczce. „Nemezis” za 18 zł przy „Kupuję do” 15 zł daje „z półki drożej o 3,00 zł”.

## 2026-11-28 (306) — Kolekcja: lista na kiermasz

- Nowa zakładka **Kiermasz** w Kolekcji: wszystkie brakujące tomy ze wszystkich kolekcji, po kolekcjach i podseriach, z kratką do odhaczania, tytułem oryginalnym, ceną **„płać do”** (Twoja z „Kupuję do” albo wycena) i najtańszą ofertą teraz.
- **Drukuj** drukuje samą listę, w dwóch kolumnach, czarno na białym. **Kopiuj jako tekst** daje listę do notatek albo wiadomości. Przełącznik **Tylko ★ najbardziej chcę**.
- Na kopii bazy z kolekcjami „Herezja Horusa” i „Warhammer 40,000”: 91 brakujących tomów, 45 z ceną „płać do”.

## 2026-11-28 (305) — Historia kolekcji

- Trzecia zakładka **Historia**:
  - liczba egzemplarzy (na półce i w drodze), **wydane**, **średnio za tom** i **wartość półki** według wycen;
  - **wykres 12 miesięcy**: słupek egzemplarzy na miesiąc, a po najechaniu też wydana kwota;
  - **Skompletowane**: podserie i całe kolekcje, w których masz wszystkie tomy;
  - **Ostatnie nabytki**: data, tom, kolekcja i podseria, cena i źródło, a przy zamówionych „w drodze”.
- Sprawdzone na kopii bazy z 15 egzemplarzami „Duchów Gaunta” z różnych miesięcy: wykres od czerwca do listopada, „Duchy Gaunta” w Skompletowanych, wydane 540 zł, średnio 36 zł, wartość półki 662 zł.

## 2026-11-28 (304) — Łowca zna Twoje kolekcje

- Po zeskanowaniu lub wpisaniu ISBN książki, która jest tomem Twojej kolekcji, Łowca mówi np. **„Brakuje Ci t. 13 „Nemezis” w kolekcji „Herezja Horusa””** i daje dwa przyciski: **„Biorę za 18,00 zł”** zapisuje w kolekcji egzemplarz „w drodze” tego wydania z ceną z półki jako ceną zakupu, a **„Już mam”** zapisuje go jako posiadany. Gdy tom już masz albo jest w drodze, Łowca to mówi. Pasek pod aparatem dopisuje „★ brakuje t. 13 w Herezja Horusa”.
- Działa też bez zasięgu, z danych pobranych wcześniej, ale wtedy bez przycisków.
- Sprawdzone na kopii bazy, na telefonie: ISBN „Nemezis” i cena 18 zł dały w kolekcji egzemplarz „w drodze” z ceną 18,00 zł, dzisiejszą datą i źródłem „Łowca”.

## 2026-11-28 (303) — Polowanie i Kolekcja zasila Okazje, snajpera i powiadomienia

- **Polowanie** (zakładka obok Półki, z licznikiem): wszystkie brakujące tomy ze wszystkich kolekcji, które mają teraz ofertę. Najpierw „★ najbardziej chcesz”, potem oferty w Twojej cenie („Kupuję do”), potem największa oszczędność. Przy każdym braku: okładka, kolekcja i podseria, wycena, „taniej o …”, **„Kup od …”**, **„Kupiłem — w drodze”** i „Pokaż w kolekcji” (otwiera kolekcję od razu z szufladą tomu). Na górze suma najtańszych ofert i przełącznik **„Powiadamiaj tylko o okazjach na braki z moich kolekcji”**.
- **Okazje trybu „Mój”** pokazują teraz okazje na brakujące tomy kolekcji (oraz jak dotąd na braki z etykiet „moich serii”). Przy każdej jest kolekcja i numer tomu, np. „★ Brakuje w serii „Warhammer 40,000 – polskie wydania t. 26””.
- **Snajper** w miejscach na „moje serie” sprawdza najpierw brakujące tomy kolekcji, z „najbardziej chcę” na początku. Tom bez książki w katalogu szuka po tytule.
- **„Kupiłem”** przy okazji na brakujący tom zapisuje w kolekcji egzemplarz „w drodze” tego wydania. Tom znika wtedy z Polowania i z Okazji.
- Na kopii bazy z trzema kolekcjami (Herezja Horusa, Warhammer Fantasy i AoS, Warhammer 40k): **111 ze 171** brakujących tomów ma teraz ofertę, **41 poniżej wyceny**, najtańsze razem 7536,34 zł. Okazje trybu „Mój”: 28 pozycji.

## 2026-11-28 (302) — Kolekcja widzi książki spoza swojego uniwersum

- **Błąd:** „Zabójca Ghuli. Przygody Gotreka Gurnissona” jest w katalogu, ale bez serii w opisie wydania i tylko w etykiecie „Warhammer Fantasy”. Kolekcja z listy „Age of Sigmar” albo z całej bibliografii pokazywała więc ten tom jako brak w katalogu, choć w Piaskownicy książka jest. Kolekcja szukała książek tylko w swoich uniwersach i etykietach o tej nazwie.
- Teraz tom z tytułem z co najmniej dwóch słów jest szukany w **całym katalogu**, przy ścisłej zgodności: cały tytuł albo jego człon przed lub po kropce czy dwukropku, także tytuł oryginalny. Taka książka trafia tylko do tomu, który nie ma żadnej książki z uniwersum: komiks Sláine „Zabójca demonów” nie dołącza do warhammerowego, a książka o Ulrice spoza etykiet może wypełnić pusty tom. Krótkie tytuły („Legion”, „Rota”) dalej są szukane tylko w uniwersum. Listy „Age of Sigmar” i „cała bibliografia” szukają też w „Warhammer Fantasy”.
- Istniejące kolekcje dopasują się na nowo same przy następnym otwarciu półki.
- Na kopii bazy „Warhammer Fantasy i AoS” ma teraz **43 z 78** tomów z książką (było 40): doszły „Zahartowana we krwi”, „Błędny rycerz” i „Wewnętrzny wróg”. „Zabójca Ghuli” jest dopasowany we wszystkich trzech listach, w których występuje.

## 2026-11-28 (301) — Kreator kolekcji: podserie i tomy układane na ścianie

- **Pusta kolekcja:** w „Nowa kolekcja” wystarczy nazwa. Kolekcja otwiera się od razu w kreatorze.
- **„Układaj kolekcję”** (przycisk w każdej kolekcji) zamienia ścianę w kreator:
  - nazwa, opis i **„Szukaj książek w katalogu w”** (serie lub uniwersa, np. „Warhammer 40.000”), czyli gdzie szukać książek do tomów;
  - **„+ Dodaj podserię”**, a przy każdej podserii zmiana nazwy, ↑ ↓ i „Usuń podserię” (jej tomy zostają, bez podserii);
  - na końcu każdej podserii kafelek **„+ Dodaj tom”**, a kliknięcie tomu otwiera **edytor tomu**: numer, polski tytuł, inne przekłady, tytuł oryginalny, ISBN-y, podseria, „Usuń tom”.
- Po każdej zmianie tomy łączą się z katalogiem od razu, więc okładki, ceny i wyceny pojawiają się na bieżąco. „Gotowe” wraca do zwykłej ściany. Podserie pamiętają swoją kolejność, także zanim mają tomy (migracja 159).
- Długa lista „Z etykiety, bez tomu” (powyżej 8 książek) jest domyślnie zwinięta.
- Sprawdzone na kopii bazy: pusta kolekcja, 2 podserie, 5 tomów dodanych w kreatorze, zmiana kolejności i edycja tomu. 4 z 5 tomów od razu dostały okładkę i cenę; „Nekropolii” nie ma w katalogu, więc ma „szukam”.

## 2026-11-28 (300) — Ogłoszenia książek bez tomu

- W „Z etykiety, bez tomu” cena „od … zł (źródło)” jest linkiem do najtańszego ogłoszenia, a przycisk **„Oferty (N)”** rozwija pod książką wszystkie jej ogłoszenia: zdjęcie, tytuł z linkiem, cenę, dostępność, stan i wydanie. Możesz otworzyć ogłoszenie i sprawdzić, który to tom, zanim go przypiszesz.
- Na kopii bazy: „Herezja Horusa : Kłamliwi Bogowie” ma 2 ogłoszenia. Na Vinted jest opisana jako „Herezja Horusa Tom 2: Kłamliwi Bogowie”, czyli inny przekład tomu 2 („Fałszywi Bogowie”).

## 2026-11-28 (299) — Oferty tomu, własna okładka i książki z etykiety bez tomu

- W szufladzie tomu nowa sekcja **„Oferty podpięte do tomu”**: każda oferta książek tego tomu ze zdjęciem, tytułem ogłoszenia (link), ceną, dostępnością, stanem, wydaniem i książką. Dostępne są na górze, najtańsze pierwsze, a sprzedane wyszarzone. Możesz je sprawdzić i przy dowolnej kliknąć **„Ustaw jako okładkę”**: to zdjęcie staje się okładką tomu na ścianie i na półce. „Przywróć automatyczną” cofa wybór (migracja 158).
- Pod ścianą kolekcji nowa sekcja **„Z etykiety, bez tomu”**: książki z Twojej etykiety o nazwie kolekcji lub jej uniwersum, których nie przypięto do żadnego tomu (także odpięte przez „To nie ten tom”). Każda ma okładkę i cenę, wybór **„Przypisz do tomu…”** oraz **„Nie należy”**, który chowa ją na stałe z tej kolekcji.
- Na kopii bazy, „Herezja Horusa”: tom 4 ma 12 ofert (11 do kupienia). W „Z etykiety, bez tomu” są 2 książki: „Herezja Horusa : Kłamliwi Bogowie” i „z cyklu Herezja Horusa”.

## 2026-11-28 (298) — „Kolekcja”: osobny moduł kolekcjonera

- Tryb „Mój” otwiera się teraz na **Kolekcji**, osobnym module z własnymi danymi (migracja 157), niezależnym od etykiet. Etykiety i dotychczasowe „Moje serie” zostają w Piaskownicy bez zmian.
- **Półka:** na górze, ile tomów masz, wartość półki według wycen, ile wydałeś i ile kosztuje dokończenie wszystkich kolekcji. Pod spodem karty kolekcji z mozaiką okładek, pierścieniem postępu i najbliższym brakiem z ceną („t. 8 Bitwa o Otchłań od 43,99 zł, taniej o 106,01 zł”). „Nowa kolekcja” tworzy ją z gotowej listy (Herezja Horusa, bibliografie Warhammera, Warhammer 40k) albo z wklejonej.
- **Kolekcja** to ściana okładek pogrupowana w podserie, każda z własnym licznikiem. Tom, który masz, jest w kolorze z ✓, tom w drodze ma pomarańczową ramkę, brakujący jest wyszarzony z numerem i najtańszą ceną (zielona, gdy jest poniżej wyceny), a ★ oznacza „najbardziej chcę”. Filtry: Wszystkie, Brakuje, ★, W drodze, Mam. Po skompletowaniu serii pojawia się „Seria skompletowana!”.
- **Tom** (szuflada po kliknięciu): „Mam ten tom” i „Kupiłem — w drodze” jednym kliknięciem; egzemplarze ze stanem, ceną zakupu, datą i źródłem (kilka na tom, „Dotarła”); „Kup od …” z wyceną i oszczędnością; „Kupuję do … zł”; „Najbardziej chcę”; „Nie zbieram”; książki z katalogu przypięte do tomu („To nie ten tom” odpina na stałe, wyszukiwarka przypina inną); notatka.
- Tomy łączą się z katalogiem tak jak dotąd (ISBN, tytuł oryginalny, polski tytuł wśród książek uniwersum), stąd okładki, oferty i wyceny. Twoje przypięcia i odpięcia wygrywają z automatem. Na kopii bazy: Herezja Horusa 39 z 47 tomów z książką w katalogu, Warhammer Fantasy i AoS 40 z 78, Warhammer 40k 33 z 46, Prymarchowie 8 z 14. Półka liczy się w ~0,2 s, kolekcja w ~0,05 s.
- Jeszcze nie przeniesione do Kolekcji: Okazje trybu „Mój”, powiadomienia, snajper i Łowca nadal korzystają z „moich serii” z etykiet.

## 2026-11-28 (297) — „Inne” i ręczne przypisanie do tomu

- **Błąd:** książka z etykiety, której dopasowanie nie umiało przypisać do żadnego tomu, zachowywała swój stary numer z etykiety. Pokazywała się wtedy pod cudzym tomem (np. ręczny numer 5 pod „Fulgrimem”), stąd pomieszana lista. Teraz tom pokazuje tylko książki, które Ty do niego przypisałeś albo które dopasował automat, i to już przed „Zastosuj dopasowanie”. „Zastosuj” zdejmuje z pozostałych stary numer.
- Takie książki są w grupie **„Inne”** na dole serii, każda z wyborem **„Przypisz do tomu”**. Przy książce przypiętej do tomu jest **„nie ten tom”** (przenosi do „Inne”). Twoje przypisania zostają na stałe: kolejne dopasowania ich nie zmieniają.
- Lista „Herezji Horusa”, którą wkleiłeś ponownie, jest identyczna z gotową listą w aplikacji (47 tomów). Na kopii bazy w „Inne” lądują 2 książki: „Herezja Horusa : Kłamliwi Bogowie” i „z cyklu Herezja Horusa”.

## 2026-11-28 (296) — Warhammer 40,000: lista 46 polskich wydań

- Twoja lista **Warhammer 40,000 – polskie wydania** (46 tytułów w 7 podseriach: Duchy Gaunta, Ognisty Brzask, Mroczne Imperium, Kosmiczny Wilk, Bitwy Kosmicznych Marines, Inkwizycja i Eisenhorn, pozostałe) jest gotową listą proponowaną Twojej etykiecie „Warhammer”.
- **Dopasowanie przy tytule „Seria: Tytuł”** rozstrzyga człon szczegółowy: „Mroczne Imperium: Boska Śnieć” to tom „Boska Śnieć”, a nie „Mroczne Imperium”. Książka zatytułowana oryginalnym tytułem tomu też pasuje („Honour Guard” → „Gwardia Honorowa”, „Eisenhorn Omnibus” → „Omnibus Eisenhorn”).
- Na kopii bazy „Warhammer”: **33 z 46 tytułów** ma książkę w katalogu (m.in. całe „Duchy Gaunta” bez „Nekropolii”, „Honor wilka” przez tytuł oryginalny „Synowie Fenrisa”). 2 książki spoza etykiety pasują: „Malleus” i „Strefa śmierci”. 14 książek etykiety to kodeksy i gry fabularne, które nie są na liście. Pozostałe wyniki bez zmian: Herezja Horusa 39 z 47, Warhammer Fantasy 41 z 78, Prymarchowie 6 z 14.

## 2026-11-28 (295) — Bibliografia Warhammera jako listy tomów, z podseriami

- Twoja **polska bibliografia Warhammera** (93 tytuły) jest w aplikacji jako gotowe listy do wyboru w każdej etykiecie: „Warhammer Fantasy i Age of Sigmar” (1–78, proponowana etykiecie „Warhammer Fantasy”), „Warhammer Age of Sigmar” (13), „Prymarchowie” (14, proponowana etykiecie „Prymarchowie”) i cała bibliografia (93; żadnej etykiecie nie jest proponowana sama, bo Twoja etykieta „Warhammer” to Warhammer 40k). Listy części są numerowane od 1.
- Lista tomów może mieć **nagłówki** („### Gotrek i Felix”): tomy pokazują się pogrupowane w podserie (migracja 156). Tytuł „# …” i linie „---” są pomijane.
- **Lepsze dopasowanie:** tytuł tomu z co najmniej dwóch słów może stać w dowolnym miejscu tytułu książki („David Guymer Miasto potępionych”, „Archaon: Władca Chaosu”). Brane są też pod uwagę książki z tej samej serii lub uniwersum co co najmniej 3 książki etykiety, ale tylko przy identycznym tytule albo dłuższym tytule w środku. Tytuł oryginalny, który na liście powtarza się przy dwóch tomach (City of the Damned, Mark of Chaos, The Enemy Within), nie decyduje.
- Książki spoza etykiety są w szczegółach dopasowania z polem wyboru: **odznacz te, których nie chcesz dopisać**, zanim klikniesz „Zastosuj”.
- Na kopii bazy „Warhammer Fantasy”: **41 z 78 tomów** ma książkę w katalogu, w tym 10 spoza etykiety (m.in. „Imperium” i „Bóg Imperator” z Trylogii Sigmara, „Czarnoksiężnik Drachenfels”, „Wieczna Genevieve”). „Krwawy sztorm” trafia do tomu „Pan Burzy”, bo oba mają ten sam tytuł oryginalny (Bloodstorm). „Prymarchowie”: 6 z 14. „Herezja Horusa” bez zmian (39 z 47).

## 2026-11-28 (294) — Kanon serii: lista tomów i dopasowanie do niej

- Każda seria w „Moich seriach” może mieć **listę tomów (kanon)**: numer, polski tytuł, inne polskie tytuły tego samego tomu (inny przekład, po „ / ”), tytuł oryginalny i ISBN-y. Wklejasz ją w „Dodaj listę tomów”, np. „01. Wywyższenie Horusa (Horus Rising)”. Dla „Herezji Horusa” jest gotowa lista 47 tomów od Ciebie („Wstaw ją do pola”).
- **Dopasowanie** pokazuje, która książka z katalogu jest którym tomem. Szuka po ISBN-ie (w całym katalogu), po tytule oryginalnym z opisu wydania albo po polskim tytule (tylko wśród książek etykiety i wydań z tą serią w opisie). „Zastosuj dopasowanie” dopisuje brakujące książki do etykiety i nadaje im numery tomów. Na kopii bazy „Herezja Horusa”: **39 z 47 tomów** ma książkę w katalogu (18 zmian). „Czas Horusa” i „Wywyższenie Horusa” to oba tom 1, a „Galaktyka w ogniu” to tom 3 (po tytule oryginalnym). Bez książki w katalogu jest 8 tomów („Legion”, „Ogień Śmierci”, „Oko Terry”, „Ścieżka Niebios”, „Pretorianin Dorna”, „Tallarn”, „Niszczycielski Sztorm”, „Stara Ziemia”), a 2 książki etykiety nie pasują do żadnego tomu.
- Seria z listą tomów pokazuje **tomy, nie książki**: każdy z numerem, tytułami, książkami z katalogu, najtańszą ofertą i przyciskami Mam / W drodze / Pomiń. Postęp liczy tomy („2 z 47”). Tom bez książki w katalogu też możesz oznaczyć (np. masz go na półce), a **snajper szuka go po tytule**. Gdy pojawi się jego oferta i zostanie rozpoznana po ISBN, kolejne dopasowanie przypnie książkę i przeniesie Twój stan.
- Oferty trafiają do tomu tylko przez wydanie (ISBN), nigdy przez sam tytuł. Tytuł dopasowuje książki z katalogu do tomów, czyli porządkuje.

## 2026-11-28 (293) — Najbardziej chcę

- Przy brakującej książce jest **gwiazdka ☆ → ★ „Najbardziej chcę”**. Takie książki snajper sprawdza jako pierwsze spośród Twoich serii (najpóźniej oznaczona najpierw), Okazje dopisują przy nich „najbardziej chcesz”, a w filtrze jest **„★ Najbardziej chcę”**. Podsumowanie pokazuje, ile ich jest.
- Gwiazdka znika z widoku, gdy książkę oznaczysz jako „Mam”, „W drodze” albo „Pomiń”. Lista ma najwyżej 100 książek.

## 2026-11-28 (292) — Kup kilka naraz

- W „Moich seriach” nowa sekcja **„Kup kilka naraz”**: sprzedawcy, którzy mają teraz co najmniej 2 brakujące książki z Twoich serii, z liczbą książek i łączną ceną (najtańsza oferta każdej książki u tego sprzedawcy, bez przesyłki). Po rozwinięciu lista książek z linkami do ogłoszeń. Książki, które masz, masz w drodze albo pomijasz, się nie liczą.
- Na kopii bazy, dla „Świat dysku” i „Herezja Horusa”: 8 sprzedawców (m.in. 9 brakujących u jednego sklepu w Empiku, 8 u jednego sprzedawcy na Vinted); cały przegląd „Moich serii” liczy się w 220 ms.

## 2026-11-28 (291) — Uzupełnij serię z katalogu

- Pod paskiem postępu serii nowa sekcja **„W katalogu jest jeszcze N książek z tej serii, których nie ma w etykiecie”**. To książki, których wydania mają w opisie (BN, Open Library) tę samą serię, z numerem tomu, jeśli opis go podaje. **Dodaj do serii** albo **Dodaj wszystkie**: książka trafia do etykiety z tym numerem tomu i jest brakująca, dopóki jej nie oznaczysz.
- Na kopii bazy: „Świat dysku” ma 11 takich książek (m.in. t. 4 „Równoumagicznienie”, t. 13 „Eryk”, t. 21 „Łups!”), „Forgotten Realms” 10, „Warcraft” 1. Nic nie dodaje się samo; to porządkowanie, nie dowód ISBN.

## 2026-11-28 (290) — Okazje mówią, w której serii brakuje książki

- W trybie „Mój” każda okazja ma zielone **„★ Brakuje w serii „…””**, więc od razu widać, do czego jest. Na kopii bazy, dla „Świat dysku” i „Herezja Horusa”: wszystkie 13 okazji na telefonie miało to oznaczenie.
- Przyciski Mam / W drodze / Pomiń na telefonie mają 44 px wysokości (wcześniej 32), żeby łatwo trafić palcem.

## 2026-11-28 (289) — Notatki, eksport kolekcji i „Kupuję brakujące do”

- **Notatka** przy książce, którą masz, masz w drodze albo pomijasz (np. „twarda okładka, stan dobry”), widoczna kursywą przy tytule i w eksporcie.
- **Pobierz kolekcję (CSV)**: wszystkie serie, tom, tytuł, stan, notatka i najtańsza oferta brakujących; otwiera się w arkuszu z polskimi znakami.
- **Kupuję brakujące do … zł** przy serii: cel ceny dla każdej brakującej książki naraz, a posiadane zostają bez zmian. Oferta w tej cenie lub niższej to okazja niezależnie od wyceny. Przy brakującej książce widać jej cel („cel ≤ 12,00 zł”).
- Oznaczanie całej serii pyta teraz w oknie aplikacji, a nie w oknie przeglądarki.
- Sprawdzone na kopii bazy („Świat dysku”, 45 książek): eksport ma 45 wierszy i nagłówek, a cel trafił do 44 brakujących.

## 2026-11-28 (288) — Twoje serie w Łowcy także bez zasięgu

- Dane Łowcy do pracy bez sieci zawierają teraz Twoje serie i stan każdej książki. Na kiermaszu bez zasięgu skan książki z serii też mówi „Brakuje Ci jej w serii …” albo „Masz już”. Bez sieci nie da się nic zapisać, więc przycisków „Biorę” i „Już ją mam” wtedy nie ma; zaznaczysz po powrocie zasięgu.
- Stan jest taki jak w chwili pobrania danych: po zmianach w „Moich seriach” odśwież dane bez sieci w Łowcy przed wyjściem. Starsze dane na telefonie działają dalej, tylko bez informacji o seriach.

## 2026-11-28 (287) — Łowca i „Kupiłem” znają Twoje serie

- **Łowca na kiermaszu:** po zeskanowaniu lub wpisaniu ISBN książki z Twojej serii widać od razu **„Brakuje Ci jej w serii …”** z przyciskami **„Biorę (w drodze)”** i **„Już ją mam”**, albo „Masz już tę książkę” / „jest już w drodze” / „nie zbierasz”. Pasek pod aparatem dopisuje „★ brakuje w serii …” albo „masz już”, więc nie trzeba odrywać wzroku od półki. Działa przy połączeniu z komputerem; pakiet bez sieci jeszcze tego nie zawiera.
- **„Kupiłem”** (w Okazjach i w sesji Łowcy) przy brakującej książce z Twojej serii od razu oznacza ją jako „w drodze”, a komunikat to mówi. „Cofnij” w komunikacie cofa zapas, ale nie stan w serii (zmienisz go w „Moich seriach”).

## 2026-11-28 (286) — Tryb „Mój” jako kolekcja: co mam, czego brakuje

- Przy każdej książce w „Moich seriach” zaznaczasz **Mam**, **W drodze** (kupione, czeka na przesyłkę) albo **Pomiń** (tej nie zbieram, nie liczy się jako brak). Bez zaznaczenia książka **brakuje**. Ponowne kliknięcie cofa wybór. Stan zapisuje się w bazie (migracja 153), więc telefon widzi to samo.
- Każda seria ma **pasek postępu** („12 z 45, 27%”), liczbę książek w drodze i pominiętych oraz **koszt dokończenia** (suma najtańszych dostępnych polskich ofert brakujących książek, osobno ile brakujących nie ma żadnej oferty). Nad seriami jest podsumowanie całej kolekcji.
- **Filtr**: Wszystkie / Brakuje / W drodze / Mam (przeglądarka go pamięta). Przy brakującej książce widać najtańszą ofertę, przy posiadanej tylko jej stan.
- **Kopiuj listę braków**: lista brakujących książek serii z numerem tomu i najtańszą ceną, do wklejenia w notatkę albo do zabrania na kiermasz. **Mam wszystkie brakujące** oznacza całą serię za jednym razem (po potwierdzeniu; „W drodze” i „Pomiń” zostają).
- Okazje trybu „Mój”, powiadomienia „tylko z moich serii”, snajper i „Nowe w moich seriach” dotyczą teraz tylko **brakujących** książek: tego, co już masz, masz w drodze albo pomijasz, aplikacja nie szuka.

## 2026-11-28 (285) — Nowe w moich seriach; strumień najpierw sprawdza moje serie

- W „Moich seriach” nowa sekcja **„Nowe w moich seriach”**: dostępne oferty książek z Twoich serii, które pojawiły się w ostatnich 7 dniach (najnowsze na górze, do 30 pozycji), z ceną, źródłem, nazwą serii i informacją „3 godz. temu”. Link prowadzi do ogłoszenia.
- **Strumień snajpera** (co 5 minut czyta najnowsze ogłoszenia Vinted) sprawdza nowe ogłoszenie z Twoich serii w tej samej turze, przed innymi i przed czekającymi z poprzednich tur. Wcześniej przy ponad 6 trafieniach mogło czekać na następną turę.
- Na kopii bazy (stan z 21.11), dla „Świat dysku” i „Herezja Horusa”: w 7 dniach przed ostatnią ofertą kopii sekcja wypełnia się do limitu 30 pozycji (zapytanie 27 ms).

## 2026-11-28 (284) — Snajper i powiadomienia pilnują moich serii

- **Snajper** dostaje w każdym przebiegu 2 miejsca na książki z „moich serii” (na zmianę, kosztem zwykłej rotacji — liczba zapytań się nie zmienia; fraza wyłączona przez Ciebie zostaje wyłączona). Działa w obu trybach, gdy wybrałeś serie i snajper jest włączony.
- W „Moich seriach” nowy przełącznik **„Powiadamiaj tylko o okazjach z moich serii”** (domyślnie wyłączony): „Nowe okazje” i powiadomienia na telefon dotyczą wtedy tylko ich książek. Bez wybranych serii powiadomienia idą jak dotąd. Okazja z innej książki, która nie została ogłoszona, zostanie ogłoszona po wyłączeniu przełącznika, jeśli wciąż ma mniej niż 48 godzin.
- Nad seriami krótka informacja, ilu tytułów pilnuje snajper. Na kopii bazy, dla „Świat dysku” i „Herezja Horusa”: 83 frazy, liczone w 42 ms; przy 2 miejscach co 20 minut pełny obieg trwa około 14 godzin.

## 2026-11-28 (283) — Dwa tryby: „Mój” i „Piaskownica”

- Na starcie aplikacja pyta **„W jakim trybie pracujesz?”** (raz na sesję przeglądarki; adres prowadzący do konkretnego widoku, np. z powiadomienia, otwiera go bez pytania). Tryb zmienisz przyciskiem „Tryb … zmień” w menu, a na telefonie: Więcej → Zmień tryb. Przeglądarka pamięta ostatni tryb.
- **Mój** — tylko serie, które wybierzesz: nowy widok **„Moje serie”** (wybierasz etykiety, które są Twoimi seriami; wybór zapisuje się w bazie, więc telefon widzi to samo), dla każdej serii jej książki w Twojej kolejności z najtańszą dostępną polską ofertą, wyceną i luką w numeracji tomów, nad nimi podsumowanie (serie, książki, z ofertą, poniżej wyceny). „Okazje” w tym trybie pokazują tylko książki z wybranych serii (zakładki Okazje i Kupuję do; bez Paczek, Indeksu rynku i Snajpera). W menu: Moje serie, Okazje, Łowca, Ustawienia; strona książki otwiera się jak dotąd.
- **Piaskownica** — cała aplikacja jak dotąd: szeroka analiza rynku, wszystkie okazje, indeks, snajper, skaner, kolejka, katalog. Widok spoza „Mojego” (np. z palety poleceń) przełącza na Piaskownicę z krótkim komunikatem.
- Na kopii bazy (10 etykiet) z wybranymi „Świat dysku” i „Herezja Horusa”: 87 książek, 83 z ofertą, 32 poniżej wyceny; „Okazje” w trybie Mój: 31 z 148 (bliskie okazje 15 z 35). Snajper i powiadomienia działają jak dotąd dla całego rynku — nie są jeszcze ograniczane do moich serii.

## 2026-11-28 (282) — Szybszy start na telefonie

- Pomiar na emulowanym telefonie (Edge, 390 px, 1,6 Mb/s, 150 ms RTT, CPU 4×, seed 1500 dzieł / 10 500 ofert / 150 okazji): kolejne otwarcie „Dziś” trwało **4,4 s** (113 żądań, każde plik sprawdzany u komputera), teraz **1,45 s**; „Okazje” 4,4 s → 1,7 s, „Łowca” 4,1 s → 1,2 s, „Oferty” 4,4 s → 1,4 s. Pierwsze otwarcie (zimne): 5,3–5,9 s → 4,7–5,6 s (zależne od łącza, bez bundlera niewiele więcej).
- Odpowiedzi JSON od 1 KB są kompresowane gzip (lista okazji 146 KB → 9 KB, paczka Łowcy 277 KB → 32 KB, historia 115 KB → 8 KB na danych testowych; na prawdziwych będzie mniej korzystnie).
- Service worker trzyma pełną kopię plików jednej wersji i otwiera stronę od razu, także bez sieci; nową wersję pobiera w tle w całości (bez mieszania wersji). Strona dostaje linki `modulepreload` dla ~80 modułów.
- Lista okazji jest pamiętana 20 s i unieważniana każdym zapisem (`/api/deals` drugi raz: 0,21 s → 0,003 s). `/api/today` nadal ~0,3 s, bo zapis migawek miar unieważnia pamięć — do poprawy.

## 2026-11-28 (281) — Okazje na telefonie: przesunięcie karty

- Na telefonie kartę okazji można **przesunąć palcem**: w lewo = „Nie dla mnie”, w prawo = „Obejrzane” (te same akcje i ten sam komunikat z „Cofnij” co przyciski). Karta jedzie za palcem, pod spodem pojawia się kolorowe tło z nazwą akcji (czerwone / zielone), a obrys sygnalizuje, że puszczenie zatwierdzi. Zatwierdza przesunięcie o ponad 35% szerokości karty albo szybkie machnięcie; krótsze przesunięcie wraca na miejsce. Przy „Zmniejsz ruch” karta znika bez animacji.
- Przewijanie listy działa jak dotąd: kierunek ruchu rozpoznawany jest na pierwszych ok. 10 px, ruch bardziej pionowy niż poziomy zawsze przewija. Gest nie startuje na przyciskach, linkach i polach, ani na myszy; karta już odłożona (z „Cofnij”) nie reaguje. „Kupiłem” nie ma gestu, żeby przypadkowe przesunięcie nie zapisało zakupu. Gest nie startuje też w pasie 24 px przy lewej i prawej krawędzi ekranu (gest systemowy „wstecz”), a dwa palce lub odświeżenie listy w trakcie przerywają go i karta wraca. Jedna okazja nie przyjmie drugiej decyzji, dopóki pierwsza się zapisuje (brak podwójnych komunikatów). Gest działa tylko na ekranie dotykowym telefonu; na laptopie z dotykiem zostają przyciski i klawisze. Nad listą na telefonie stoi krótka podpowiedź.
- Zasada „nic nie jest zatwierdzane gestem” z kolejki weryfikacji zostaje: tam gest tylko przechodzi między ofertami. Tu odrzucenie i „Obejrzane” tylko chowają okazję i cofa je jedno dotknięcie.

## 2026-11-28 (280) — Okazje z klawiatury na komputerze

- Lista „Okazje” da się przejrzeć bez myszy: **J/K** (albo ↓/↑) przechodzą do następnej i poprzedniej okazji (wyraźny niebieski obrys, lista przewija się sama), **O** lub **Enter** otwiera ogłoszenie w nowej karcie, **W** = „Obejrzane”, **L** = „Odłóż do jutra”, **N** = „Nie dla mnie”, **B** dwa razy w ciągu 3 s = „Kupiłem” (pierwsze B tylko pyta; książka już kupiona w tej sesji nie przyjmie kolejnego B), **D** = szczegóły oferty, **?** = ściąga (Esc ją zamyka). Skróty działają dopiero po wybraniu okazji klawiszem J/K; kliknięcie myszą w listę je wyłącza, więc przypadkowe klawisze po kliknięciu nic nie robią. Wybrana okazja zostaje wybrana po odświeżeniu listy i po „Cofnij”. Po schowaniu okazji fokus przechodzi na następną, a czytnik ekranu słyszy tylko jej tytuł i cenę.
- Klawisze milczą w polach tekstowych i listach wyboru, przy otwartej szufladzie lub oknie, z Ctrl/Alt i przy przytrzymaniu klawisza (żeby jedno przytrzymanie nie odrzuciło dziesięciu okazji). Nad listą na komputerze stoi podpowiedź „Skróty: J/K, O, W/L/N, ?”; na telefonie (dotyk) jej nie ma i nic się nie zmienia. Przycisk „Przegląd” działa jak dotąd (K, L, O, N, Z).
- Sprawdzone w Edge na pustej bazie z 5 okazjami: sekwencja J, J, W, O, K, N (fokus i liczba kart po każdym klawiszu). Nie sprawdzono na prawdziwych danych ani z czytnikiem ekranu.

## 2026-11-28 (279) — Powiadomienie o okazji, z którego od razu kupujesz

- Powiadomienie na telefonie ma teraz tytuł książki, „za 15 zł · warta ~35 zł (−57%) · Vinted” i okładkę (pobieraną z aplikacji przez Tailscale, nie z Vinted). Przyciski: „Otwórz ogłoszenie” (tylko bezpieczny adres https źródła) i „Pokaż w Okazjach”. Stuknięcie w samo powiadomienie otwiera Okazje przy karcie tej okazji: strona przewija się do niej i obrysowuje ją.
- Kilka nowych okazji naraz to jedno powiadomienie („3 nowe okazje”): do czterech najlepszych w osobnych wierszach, reszta „i N więcej”; przycisk „Otwórz najlepszą”, stuknięcie otwiera listę Okazji. Długie tytuły są przycinane, a całość mieści się w jednym rekordzie Web Push (do 3,5 KB przed szyfrowaniem).
- „Otwórz ogłoszenie” otwiera adresy tylko ze źródeł skanowanych przez aplikację (serwer i telefon sprawdzają to osobno). Okładka do sprawdzenia na telefonie; bez niej powiadomienie przychodzi bez obrazka.
- Nie sprawdzono na prawdziwym telefonie (przyciski powiadomień zależą od przeglądarki; bez nich działa stuknięcie).

## 2026-11-28 (278) — „Na rynku, a nie w katalogu”: lepsze grupowanie tytułów

- „Komiks Wiedźmin” i „Wiedźmin komiksy” to teraz jedna pozycja (końcówki słów są zrównywane po pierwszych sześciu literach), a nazwisko autora z początku tytułu („Ben Macintyre Agent Zigzag”) nie tworzy już pozycji „Ben Macintyre”, tylko „Agent Zigzag”. Słowa opisujące wydanie („oficjalna”, „kompletna”, „edycja”, „saga”, „seria”…) są pomijane przy wyborze dwóch słów tytułu.
- Dzieło usunięte przez Ciebie blokuje pozycje także po odmianie słów („Wiedźminie”). Przy pierwszym starcie lista jest jednorazowo przeliczana: zapisane ogłoszenia dostają nowe klucze (ogłoszenia, które nie tworzą już pozycji, są usuwane z listy odkrywcy), a pamięć prób snajpera dostaje nowe klucze, więc odrzucone frazy nie wracają.

## 2026-11-27 (277) — Łowca: „Seria” — skanowanie całego pudła bez stukania

- Nowy przycisk „Seria: całe pudło”: aparat zostaje włączony, a każda nowa książka od razu dostaje werdykt i wycenę (te same co przy pojedynczym skanie, także z danych bez sieci). Wynik dopisuje się na górę listy serii z dużym werdyktem („Warto brać”, „Drogo”…) i wyceną. Seria ma własne pole „Cena na półce w serii” dla całego pudła (np. „wszystko po 5 zł”); bez niego pozycje dostają wycenę bez werdyktu, a cena wpisana wcześniej przy pojedynczej książce nie jest brana.
- Każdy wynik daje sygnał: dwa wznoszące tony i wibrację przy „bierz”, niski krótki ton przy „zostaw”, inny przy nieznanej książce; ta sama książka zeskanowana drugi raz tylko podbija licznik „×2” (cicho, bez ponownego sprawdzania), a ten sam kod w kadrze nie częściej niż co 3 s. Gdy brak zasięgu i paczki, sprawdzenie kończy się po 8 s komunikatem „Nie sprawdzono”, a seria idzie dalej.
- Nad listą liczniki: ile książek, ile „Bierz”, „Zostaw”, „Nieznane”, „Biorę” i powtórek. „Biorę” zaznacza się samo przy werdykcie „bierz” (to tylko znacznik, nic się nie kupuje; można wyłączyć pole albo odznaczyć jednym stuknięciem; książek sprawdzonych już wcześniej w sesji nie zaznacza). Przy każdej pozycji duży przycisk „Biorę”, a „Kupiłem zaznaczone” działa jak w sesji w sklepie.
- „Zakończ serię” wyłącza aparat, lista zostaje do podsumowania. Cele dotykowe mają co najmniej 52 px.

## 2026-11-27 (276) — Czytelniejsze decyzje w „Dziś”, wycena w szufladzie oferty i mapa rynku zwinięta na telefonie

- „Dziś”, karta „Decyzje, które odblokowują najwięcej”: zamiast `job:72ca…` albo `isbn:978…` widać tytuł oferty (przy wspólnym ISBN także numer), a kliknięcie otwiera tę decyzję w „Weryfikacji” — od razu z wybraną ofertą i przyciskiem „Pokaż całą kolejkę”.
- Szuflada oferty (z „Ofert”, z „Okazji” i ze „Snajpera”): pod ceną jest linia „warta ~40 zł (34–46 zł) · −52% od wyceny · wiarygodność średnia”. To ta sama wycena wydania co w „Okazjach” (bez tej oferty, dla stanu egzemplarza), więc liczby się zgadzają. Bez wiarygodnej wyceny linii nie ma.
- „Indeks rynku” na telefonie: „Mapa rynku” jest zwinięta (rozwijasz ją dotknięciem) i nie zajmuje pierwszego ekranu; na komputerze zostaje rozwinięta.
- „Oczekiwany zysk ~21 zł” nazywa się teraz „wartość okazji ~21 zł” (tak samo przy sortowaniu). Podpowiedź wyjaśnia: oszczędność × szansa sprzedaży w 30 dni, liczba do porównywania okazji, nie zysk — bez kosztów i opłat.

## 2026-11-27 (275) — Okazje: cena i przycisk „Otwórz ogłoszenie” od razu pod ręką

- Przejście ścieżki kupującego (Dziś, Okazje, Oferty, Łowca, Rynek) na telefonie 390 px i na komputerze 1280 px dało trzy poprawki w wyglądzie, bez zmian w logice.
- Karta okazji: cena, którą zapłacisz („za 19,20 zł”), jest teraz duża, w osobnej linii pod oszczędnością (oszczędność nieco mniejsza niż dotąd), a do ogłoszenia prowadzi duży przycisk „Otwórz ogłoszenie ↗” (44 px, pierwszy w rzędzie przycisków; wcześniej mały link w linii z datami). „Kupiłem” jest zwykłym przyciskiem obok, bo to zapis po fakcie, a nie pierwszy krok.
- „Dziś”: karta „Włącz snajpera” z długim opisem jest teraz po kartach „Okazje do obejrzenia” i „Decyzje”, więc na telefonie okazje widać bez przewijania. Wiersze okazji w planie dnia zawijają się, więc cena nie jest już ucinana wielokropkiem.
- „Okazje”: wiersz „Ocenione: 0. Oceń kilka okazji…” znika, dopóki niczego nie oceniłeś. „Łowca”: komunikat o ISBN spoza katalogu podpowiada, co zrobić dalej (wpisać tytuł lub autora w tym samym polu).

## 2026-11-27 (274) — Pomiar szerokiego rynku rozstrzygnięty: frazy, których wyniki usuwasz, są wyłączane

- Profil „Pomiar: szeroki rynek” (dodany przez zespół, żeby sprawdzić, czy szeroki rynek się opłaca) ma odpowiedź w Twoich usunięciach. Na kopii bazy z 22.11 usunąłeś prawie wszystkie dzieła, które przyniosły frazy obejmujące całego autora: „Brandon Sanderson” 64 z 66, „Sarah J. Maas” 46 z 46, „Wiedźmin” 55 z 56, „Sapkowski” 49 z 50. Zostawiłeś za to konkretne bestsellery: „Fourth Wing” 8 z 10, „Harry Potter” 30 ze 102.
- Przy najbliższym starcie aplikacja raz, na Twoich aktualnych danych, wyłącza we „Frazach” każdą frazę tego profilu, która przyniosła co najmniej 10 dzieł, a co najmniej 80% z nich usunąłeś. Na kopii bazy to te 4 frazy, ok. 16% żądań pełnego skanu. Włączysz je z powrotem jednym przełącznikiem we „Frazach”. „Fourth Wing”, „Harry Potter” i pozostałe zostają.
- Sprawdzone i odrzucone przy okazji: automatyczne spowalnianie każdej frazy, której wyniki usuwasz. Z 15 takich fraz 11 to jednorazowe próby z 14 i 16.11, których nie ma w żadnym profilu (szczegóły w `docs/pomysly/2026-11-26-pomiary.md`).

## 2026-11-27 (273) — Aplikacja znów startuje po błędzie migracji 152

- **Błąd:** aplikacja zatrzymywała się przy starcie z komunikatem `MIGRATION_CHECKSUM_MISMATCH:152`. Przyczyna: baza została otwarta, gdy w folderze projektu leżała jeszcze robocza wersja migracji 152 (tabela strumienia Vinted dla „Odkrywcy rynku”), która potem została zmieniona przed zatwierdzeniem. Teraz przy starcie taka robocza wersja jest przebudowywana do właściwej: tabela strumienia jest tworzona od nowa (traci się tylko zapisane ogłoszenia strumienia z ostatnich godzin, żadnych Twoich danych), a zapis migracji poprawiany. Każda inna niezgodność migracji nadal zatrzymuje start, jak dotąd.
- Zespół ma nową zasadę: plik migracji powstaje od razu w ostatecznej postaci i nie jest potem zmieniany, bo aplikacja uruchomiona z tego folderu stosuje go od razu.

## 2026-11-27 (272) — Szeroka fraza skanu nie zakłada już nowych dzieł

- **Błąd:** skan jednowyrazowych fraz („Zabójca”, „Legion”, „Nemezis”…) zwracał z Vinted dowolne książki z tym słowem, a resolver zakładał z nich nowe dzieła („Cukier, cichy zabójca”, „Komar: najokrutniejszy zabójca…”), więc katalog wypełniał się szmelcem obok jednej właściwej książki. Teraz, gdy oferta z nieznanym ISBN znalazła się wyłącznie przez takie szerokie frazy, nowe dzieło nie powstaje: oferta czeka w weryfikacji z powodem „Nowa książka spoza katalogu znaleziona szeroką frazą” (znacznik „szeroka fraza”). Zatwierdzasz ją jak zwykle („Sprawdź ISBN” i zatwierdź).
- Zaufane frazy: dwu- i więcej wyrazowe, ISBN, nazwy i linie uniwersów („Warhammer”, „Horus”) oraz słowo będące autorem rekordu („salvatore” przy Salvatorze). Dołączenie do istniejącego dzieła lub wydania, dopasowanie po znanym ISBN i przypisania ręczne działają bez zmian; oferta bez fraz nie jest blokowana. Istniejące dzieła nie są ruszane.
- Pomiar na kopii bazy (1237 dzieł z resolvera: 448 zostawionych, 789 usuniętych przez Ciebie): reguła zatrzymałaby 366 z 789 usuniętych (46%) i 9 z 448 zostawionych (2%; m.in. „Legion 501”, „Nemezis”, „Joker: ostatni śmiech”). Wszystkie oferty w kopii mają frazy, także z antykwariatów czytanych kategoriami, więc osobnego wyjątku dla nich nie ma.
- Już istniejące dzieła z szerokich fraz: w Katalog → „Dzieła z szerokich fraz (N)” (obok „Usuniętych z katalogu”) lista dzieł utworzonych przez skan, w których każda oferta przyszła tylko szeroką frazą (tytuł, autor, fraza, liczba ofert); zaznaczasz do usunięcia (albo „Zaznacz wszystkie” i odznaczasz dobre), „Usuń zaznaczone” po potwierdzeniu usuwa je jedną operacją zwykłym, odwracalnym „Usuń z katalogu” (przywrócisz z „Usuniętych z katalogu”). Pomijane są dzieła z ręcznym przypisaniem, etykietą, własną serią, celem „Kupuję do”, zapasem i ręcznym wariantem wydania oraz dzieła bez ofert z frazami. Na kopii bazy (z już usuniętymi 789 dziełami) lista ma 8 pozycji, w tym kilka dobrych (np. „Legion 501”, „Zaragoz”, „Nemezis”), dlatego nic nie jest zaznaczone z góry.

## 2026-11-27 (271) — Odrzucenie z „Ofert” odrzuca też inne ogłoszenia z tym samym ISBN

- Na prośbę właściciela: „Odrzuć ofertę” w „Ofertach” odrzuca teraz także każde inne ogłoszenie z tym samym ISBN: czekające na weryfikację i te, które automat przypisał już do katalogu (przypisanie zostaje odłączone). Nowe ogłoszenia z tym ISBN z kolejnych skanów są odrzucane same, jak powtórki. Ogłoszenia o tym samym tytule bez tego ISBN zostają (tytuł to nie dowód).
- Nie są ruszane ogłoszenia przypisane ręcznie, zestawy i ogłoszenia, które właśnie są rozpoznawane. Każde odrzucone ogłoszenie ma własną decyzję w „Ostatnich decyzjach” („To samo ISBN co odrzucona oferta: …”) i tam można je cofnąć; „Cofnij” w powiadomieniu cofa tylko to ogłoszenie, które odrzuciłeś. Powiadomienie podaje, ile innych ogłoszeń odpadło.
- Skala na kopii bazy: 2187 numerów ISBN w ofertach, 1119 z nich ma więcej niż jedno ogłoszenie (mediana 2, co dziesiąty ISBN 7 lub więcej, najwięcej 221).

## 2026-11-27 (270) — „Odrzuć ofertę” także w „Ofertach”

- Ofertę można teraz odrzucić z jej szczegółów w zakładce „Oferty”, nie tylko w weryfikacji: przyciski „Odrzuć ofertę” i „Odrzuć z regułą…” (ten sam wybór „odrzucaj takie zawsze”: sprzedawca, fraza, cena). To ta sama decyzja co „Odrzuć” w weryfikacji: widać ją w „Ostatnich decyzjach”, a powiadomienie ma „Cofnij” (oferta wraca wtedy do weryfikacji, ale bez wcześniejszego przypisania: wydanie wybierzesz tam jeszcze raz).
- Działa też dla ofert, które są już w katalogu: przypisanie zostaje odłączone po potwierdzeniu. Dotyczy to również przypisań ręcznych (na kopii bazy 555 z 3622 aktywnych przypisań), bo odrzucenie z „Ofert” to Twoja własna decyzja; automaty nadal nie ruszają ręcznych przypisań.
- Oferty w zestawie i oferty, które właśnie są rozpoznawane, nie dają się tak odrzucić. (Co dzieje się z innymi ogłoszeniami tego samego ISBN: wpis 271.)
- Odrzucona oferta ma w szczegółach znacznik „Odrzucona” zamiast przycisku. Gdy w „Odrzuć z regułą…” anulujesz odrzucenie, reguła też nie jest zapisywana.

## 2026-11-27 (269) — „Odkrywca” v2: snajper sam próbuje nowych fraz z rynku

- Najlepsze klastry z „Na rynku, a nie w katalogu” (co najmniej 5 ogłoszeń w 21 dni, mediana ceny od 20 zł, fraza z co najmniej dwóch słów, nie wyłączona w „Frazach”) dostają jedno miejsce w partii snajpera jako „próbna fraza”: skan „najnowsze” tej frazy, kosztem zwykłego miejsca (partia 10 fraz i rytm bez zmian). Ta sama fraza wraca najwcześniej po 6 godzinach.
- Katalog rośnie sam przez zwykłą identyfikację: oferta z ISBN ze strony ogłoszenia, którego katalog nie zna, tworzy wydanie i dzieło, gdy BN zna ten ISBN, oferta jest po polsku (albo z darmową dostawą), tytuł nie przeczy rekordowi i nie jest zestawem. Ręczne przypisania wygrywają. Frazy, których wszystkie słowa mieszczą się w tytule i autorze usuniętego dzieła (np. „Harry Potter” przy usuniętym „Harry Potter i Kamień Filozoficzny”), nie trafiają ani do zapisu strumienia, ani do odkrywcy, ani do prób. Znane ograniczenie, poza tym cyklem: zwykły skan może nadal utworzyć nowe dzieło z innym ISBN tej samej serii, bo resolver pomija usunięte dzieła tylko przy szukaniu dzieła do dołączenia. Fraza jest tylko wyszukiwaniem, nigdy dowodem. Na kopii bazy 406 z 6 668 ofert Vinted utworzyło wydanie lub dzieło tą drogą (285 dzieł i wydań, 121 wydań), 120 ISBN-ów BN nie znał, 193 oferty czekały na decyzję.
- Pamięć prób (bez nowej tabeli): ile razy fraza była szukana, ile ofert dała i ile z nich dostało aktywne dopasowanie po ISBN. Po 3 próbach bez żadnego przypisania (po 2 godzinach od ostatniej próby i dopiero gdy oferty frazy nie mają otwartych zadań identyfikacji) fraza odpada na 30 dni; z przypisaniem zostaje, dopóki klaster nie zniknie z odkrywcy, bo katalog go pokrył.
- „Na rynku, a nie w katalogu” pokazuje przy klastrze „Snajper próbował N×, ogłoszeń X, przypisane po ISBN M” albo „odpuścił do daty”; panel snajpera ma krótką liczbę kandydatów.
- Pomiar na kopii bazy (strumień na kopii jest pusty, więc klastry policzone z 4 572 ofert Vinted bez dopasowania): 12 kandydatów. Połowa to rozdrobnione uniwersum Wiedźmina („Komiks Wiedźmin”, „Wiedźmin Sezon”, „Wiedźmin komiksy”…) albo samo nazwisko autora (Sapkowski, Sanderson, Weis); realny sygnał pokaże dopiero strumień.

## 2026-11-27 (268) — „Odkrywca rynku”: tytuły z Vinted, których nie ma w katalogu

- Strumień (co 5 min przy włączonym snajperze) zapisuje teraz nowo przeczytane ogłoszenia, które nie pasują do fraz dzieł katalogu ani usuniętych dzieł i nie są zestawami ani podręcznikami: numer, klucz klastra (liczony przy zapisie), tytuł, cenę i czas odczytu (nowa tabela, migracja 152). Zapis jest ograniczony: 21 dni i najwyżej 250 000 wierszy (ok. 55 MB w pomiarze). Parser odrzuca ogłoszenia w obcych językach, więc to nie jest cały strumień. Strona listy nie podaje czasu wystawienia ani autora, więc czasem jest chwila odczytu. Błąd zapisu nie przerywa strumienia. Żadnych nowych żądań do Vinted.
- W „Rynku” nowa sekcja „Na rynku, a nie w katalogu”: tytuły ze strumienia grupowane w klastry (dwa pierwsze znaczące słowa, bez tomów), bez tych, które pasują do fraz dzieł katalogu lub usuniętych dzieł, bez zestawów i podręczników. Okno 21 dni. Odczyt grupuje w SQL (250 000 wierszy: 39 ms) i jeszcze raz odrzuca klastry, które katalog zdążył pokryć. Dla klastra: ogłoszenia z 7 i 21 dni, mediana i kwartyle ceny, przykłady, 3 linki, fraza. Ranking: częstość × mediana ceny. To podpowiedź, co sprawdzić, nie dowód ISBN.
- Pomiar na kopii bazy (ofert Vinted bez dopasowania 4 572 z 6 668, 20 dni): 3 319 pominięto jako pasujące do katalogu, 32 klastry od 3 ogłoszeń, 18 od 5, 3 od 10. Najwyższe: komiksy Wiedźmin (24 ogł., mediana 48 zł), Brandon Sanderson (12, 40 zł), Błękitnokrwiści Maskarada (11, 10 zł), Dwór rozbitej harmonii (7, 45 zł). To oferty znalezione frazami katalogu, więc próba jest stronnicza i głównie dopełnia znane uniwersa; prawdziwy sygnał pokaże dopiero strumień.

## 2026-11-26 (267) — Snajper obraca wyszukiwanie po ISBN po wydaniach bez oferty

- Do tej pory po ISBN szukało się tylko 24 najcenniejszych wydań (1 miejsce w partii). Teraz partia ma drugie miejsce ISBN: wydanie z ISBN-13 bez żadnej dostępnej oferty (polskie, nie z usuniętego dzieła, bez wyłączonych fraz), od najdawniej szukanego. Dzięki temu nowe ogłoszenie książki, której jeszcze nie mamy na sprzedaż, jest znajdowane po numerze, także gdy tytuł ma literówkę. Przypisanie nadal tylko po ISBN ze strony ogłoszenia.
- Pamięć między uruchomieniami (bez nowej tabeli): kiedy ISBN był szukany i ile ofert dał. ISBN bez wyniku wraca po 3, potem 7, 14 i 30 dniach; wynik powyżej zera zaczyna od nowa, ale z co najmniej dobą przerwy (gdy znalezione ogłoszenia nie dały dostępnej oferty, np. bez ISBN na stronie); wpisy nieszukane od 60 dni są zapominane; wyszukiwanie, którego źródło nie dokończyło, nie liczy się jako pudło.
- Koszt bez zmian: partia nadal 10 fraz co 20 min, drugie miejsce zajmuje tylko wtedy, gdy ktoś jest „do szukania”, kosztem zwykłego miejsca. Na kopii bazy (22.11): 65 wydań w obiegu (z 1045 wydań bez oferty 791 dzieł jest usuniętych z katalogu, więc odpadają), pierwszy obieg trwa niecałą dobę (65 żądań przy 72 przebiegach dziennie), potem kolejne po 3, 7, 14 i 30 dniach: gdy wszystkie są puste, średnio ok. 9 żądań dziennie w pierwszych 30 dniach, potem ok. 2.
- Panel snajpera w „Okazjach” pokazuje, ile wydań jest w obiegu po ISBN i ile czeka na ponowienie, tak jak policzył to ostatni przebieg snajpera (przed pierwszym przebiegiem nic).

## 2026-11-26 (266) — Okazje: kilka egzemplarzy jednego sklepu w jednej cenie to jedna pozycja

- Antykwariat albo sklep z kilkoma egzemplarzami tego samego wydania w tej samej cenie i stanie pokazywał się na liście „Okazji” kilka razy (np. 4 × „Panowie i damy” z Tezeusza). Teraz to jedna pozycja z dopiskiem „3 egz. w tej cenie”; w wycenie i tak liczyły się już jako jedna cena (wpis 264). Ta sama lista zasila powiadomienia, plan dnia i eksport, więc tam też jedna pozycja.
- Oferty prywatne (Vinted, Lokalnie) zostają osobno: to różne egzemplarze różnych osób albo jednego sprzedawcy.
- Pozycję reprezentuje stale ten sam egzemplarz: najpierw ten, który był już ogłoszony, oceniony albo odłożony (żeby ocena i powiadomienie dotyczyły dalej tej samej pozycji), potem ten, który pojawił się najwcześniej. „Widziana” to najświeższe odświeżenie któregokolwiek egzemplarza, a „najtańsza” nie przegrywa z własnymi egzemplarzami w tej samej cenie. Gdy reprezentant zostanie sprzedany, jego miejsce zajmuje następny egzemplarz, bez oceny poprzedniego.
- Na kopii bazy: 152 → 148 okazji, suma oszczędności 3633 → 3522 zł (bez liczenia tej samej oszczędności kilka razy).

## 2026-11-26 (265) — Okazja z Vinted jest sprawdzana na stronie tuż przed ogłoszeniem

- Dotąd okazja mogła zostać ogłoszona (okno „Nowe okazje”, powiadomienie na telefonie) dla oferty, która w międzyczasie została sprzedana albo zarezerwowana: dostępność sprawdzał dopiero zwykły, rzadszy przebieg sprawdzania.
- Teraz przed ogłoszeniem aplikacja czyta stronę 3 najlepszych nowych okazji z Vinted (jedno żądanie na ofertę, przez bramkę, bez ponowień). Sprzedana, zarezerwowana albo usunięta oferta nie jest ogłaszana, a jej stan zapisuje się jak przy zwykłym sprawdzeniu. Dalsze okazje z tej samej partii idą bez sprawdzenia, zmiana ceny nie jest sprawdzana, inne źródła też nie.
- Sprawdzenie nie opóźnia ogłoszeń ani rozpoznawania ofert: trwa najwyżej 25 s, a nie odbywa się wcale, gdy Vinted kazał czekać (bramka) albo gdy sprawdzanie stron Vinted ma półgodzinną przerwę po odmowie. Odmowa (403/429) w samym sprawdzeniu też włącza tę przerwę. Odmowa, przekroczony czas albo nieczytelna strona nie zatrzymują ogłoszenia: okazja idzie jak dotąd.
- Pomiar na kopii bazy: z 26 ogłoszonych okazji (20–22.11, 18 z Vinted) 3 (wszystkie z Vinted, 3 z 18, czyli 17%) wypadły z obiegu (nie pojawiły się w kolejnych skanach), cena żadnej się nie zmieniła. 22 mają stan „niepotwierdzona”, więc kopia nie mówi, ile było już sprzedanych w chwili ogłoszenia. Próba mała, wynik wstępny. Lista okazji liczy się przy tym dwa razy na przebieg (ok. 0,4 s każde liczenie na kopii bazy).
- Wyłączenie: `BOOKFLIP_DEAL_PRECHECK=0`.

## 2026-11-26 (264) — Wycena: kilka egzemplarzy jednego sklepu w tej samej cenie to jedna cena

- **Błąd:** antykwariat albo sklep wystawia często kilka egzemplarzy tego samego wydania w jednej cenie (Tezeusz: 4 × 164,19 zł za „Indomitus”). Wycena liczyła je jak cztery niezależne ceny rynku, więc jeden sprzedawca ustawiał wycenę i jej wiarygodność. Na kopii bazy (22.11) tak było w ponad połowie okazji, także na samej górze listy: „Mort” (100 zł wobec wyceny 284 zł) i „Zabójca Trolli” (120 zł wobec 379 zł, dwie identyczne oferty antykwariatu po 398,51 zł).
- Teraz dostępne egzemplarze jednego sklepu lub antykwariatu (źródło i sprzedawca na Empiku) z tą samą ceną i stanem liczą się w wycenie raz. Oferty prywatne i sprzedaże bez zmian. Dotyczy wszystkich wycen: „Okazje”, Łowca (także paczka offline), wyszukiwarka, rynek w etykiecie, sprawdzenie wycen.
- Wycena konkretnej oferty pomija też pozostałe egzemplarze jej sklepu w tej samej cenie (to ta sama cena, którą się ocenia), a podaż („rzadko dostępna”, „duża podaż”) dalej liczy każdy egzemplarz.
- Na kopii bazy liczba okazji spada ze 158 do 152: odpada 16 (m.in. „Mort”, „Zabójca Trolli”, „Indomitus”, 4 × „Panowie i damy” z Tezeusza), dochodzi 10 ofert Tezeusza i Empiku („Zabójca bestii”, „Czas bliźniaków”, „W północ się odzieję”), których wycenę zaniżały ich własne powtórzone egzemplarze. Suma oszczędności 4250 → 3633 zł. Sprawdzenie wycen na 163 sprzedażach z 90 dni: trafienia w ±20% 40,5% → 41,1% (średnia wiarygodność 41,1% → 42,6%, wysoka bez zmian 76,2%), więc wycena się nie pogorszyła.
- Do zrobienia: kilka egzemplarzy jednego sklepu w jednej cenie nadal pokazuje się na liście jako osobne okazje (tak było i wcześniej).

## 2026-11-25 (263) — Okazje: głębszy próg przy mniej pewnej wycenie

- Dotąd okazją była każda dostępna oferta co najmniej 20% i 5 zł poniżej wyceny, niezależnie od tego, jak pewna była wycena. Teraz próg zależy od wiarygodności: wysoka 20%, średnia 25%, niska 35%. Powód z danych (kopia bazy z 22.11, sprawdzenie wycen na sprzedażach z 90 dni): przy niskiej wycenie co czwarta sprzedaż szła za mniej niż 0,615 wyceny, przy średniej za mniej niż 0,769, przy wysokiej co dziesiąta za mniej niż 0,882. Przy 20% „okazja” z niską wyceną była prawdziwa (sprzedaż powyżej ceny zakupu) w ok. 65%; przy nowych progach w ok. 3 na 4 przypadki na każdym poziomie.
- Na kopii bazy lista spada z 202 do 158 okazji: niska wiarygodność 119 → 84, średnia 80 → 71, wysoka bez zmian (3). Suma oszczędności 4966 → 4250 zł (−14%), bo odpadają płytkie okazje. Ten sam próg obowiązuje w powiadomieniach, planie dnia, snajperze, statystykach fraz, eksporcie i „prawie okazjach”. Bez zmian: oferty obserwowanych sprzedawców (wystarczy cena poniżej wyceny) i cele „Kupuję do”.
- Zastrzeżenie: sprawdzenie wycen porównuje cenę sprzedaży bez wyrównania stanu egzemplarza, a próbka jest mała (21 / 56 / 86 sprzedaży); progi warto przeliczyć na nowszej kopii.

## 2026-11-25 (262) — Frazy snajpera z tytułów dwuczęściowych: „kronika Warcraft”, „wichry wojny”

- Fraza dzieła o tytule „World of Warcraft : kronika. T. 2” brzmiała „kronika Metzen” (pierwszy z 12 autorów), a żadne z 8 ogłoszeń tego dzieła nie ma słowa „Metzen”, więc ani strumień, ani snajper go nie łapały. Teraz przy uczeniu fraz z ogłoszeń (wpis 258) aplikacja próbuje też: odciętego z tytułu przedrostka („World of Warcraft”) jako uniwersum oraz drugiej części tytułu po dwukropku („Jaina Proudmoore : wichry wojny” → „wichry wojny”). Reguła bez zmian: nowa fraza tylko wtedy, gdy obejmuje wyraźnie więcej ogłoszeń dzieła (co najmniej 2 i 10% więcej), przy co najmniej 5 ogłoszeniach przypisanych po ISBN. Druga część tytułu musi mieć co najmniej 2 własne słowa (bez dopisywania nazwiska) i obejmować każde ogłoszenie, które obejmowała stara fraza, żeby strumień nie przestał widzieć tych, które sprzedawcy opisują po staremu.
- Na kopii bazy zmieniły się 3 frazy: „kronika Warcraft” (ogłoszenia objęte frazą: 0 → 6 z 8), „wichry wojny” (3 → 13 z 13), „cienie hordy” zamiast „Vol'Jin” (5 → 9 z 9). Wszystkie frazy razem: 84,4% → 85,4% z 2095 ogłoszeń (1769 → 1789). Liczone ok. 40 ms. Tom 1 kroniki ma tylko 4 ogłoszenia, więc zostaje przy starej frazie.

## 2026-11-25 (261) — Strumień nie gubi dzieł, gdy akurat trwa inny skan

- **Błąd:** strumień (wpis 259) zapamiętuje przeczytane ogłoszenia jako „widziane” od razu po odczycie. Gdy wtedy trwał inny skan (np. ręczny albo partia snajpera), skan fraz ze strumienia się nie odbywał, a dzieła wskazane przez te ogłoszenia przepadały: kolejny odczyt już ich nie widział. Tak samo przepadały frazy ponad 6 miejsc skanu strumienia oraz te z przerwanego albo nieudanego skanu.
- Teraz takie frazy czekają (do 12, najwyżej 30 minut) i idą na początek następnego skanu strumienia, za 5 minut. W panelu snajpera dopisek, np. „…, 2 czeka na skan”. Liczba żądań do Vinted bez zmian, zmienia się tylko to, które frazy dostaje skan.
- Ile ogłoszeń przepadało, nie zmierzone (kopia bazy z 22.11 nie ma jeszcze przebiegów strumienia). Sprawdzone testami.

## 2026-11-23 (260) — „Dziś”: karta „Snajper jest wyłączony” z przyciskiem

- Na kopii bazy snajper był wyłączony i ani razu nie uruchomiony, więc strumień, wyszukiwanie po ISBN i nowe frazy (wpisy 254–259) nic by nie robiły. Teraz „Plan dnia” na „Dziś” pokazuje kartę „Snajper jest wyłączony” z wyjaśnieniem, co daje, i przyciskiem „Włącz snajpera” (co 20 min, jak domyślnie w „Okazjach”); drugi przycisk otwiera ustawienia w „Okazjach”. Karta stoi na początku planu. Po włączeniu znika. Nic nie włącza się samo: decyzja jest Twoja. Sprawdzone w Edge na kopii bazy przy szerokości telefonu: karta widoczna, przycisk włącza snajpera, karta znika.
- Karty nie ma przy pustym katalogu ani gdy wszystkie dzieła są usunięte (snajper nie miałby czego pilnować). Gdy automatyczne skany są wyłączone dla całej aplikacji (`BOOKFLIP_SCHEDULED_SCANS=0`), przycisk zapisuje ustawienie, ale snajper i tak nie ruszy (wyjaśnia to panel w „Okazjach”).

## 2026-11-23 (259) — Strumień co 5 minut, osobno od partii snajpera

- Strumień (wpis 254) nie siedzi już w partii snajpera co 20 min, tylko ma własny rytm: przy włączonym snajperze co 5 minut czyta najnowsze ogłoszenia całej kategorii książek Vinted (do 3 stron), a gdy któreś wskazuje dzieło z katalogu, robi skan „najnowsze” tylko tych fraz (do 6). Gdy nic nie pasuje, skanu nie ma. Partia snajpera wróciła do dawnego składu (10 fraz z obrotu, niepewnych okazji, uniwersów, wydajności i ISBN).
- Po co: przy ok. 90 nowych ogłoszeniach na minutę 3 strony to ok. 3 minuty. Co 20 min strumień widział ok. 15% nowych ogłoszeń, co 5 min ok. 60%. Koszt: 1–3 żądania co 5 min plus skan tylko przy dopasowaniu (przy ok. 0,5% dopasowań zwykle 1–2 frazy), łącznie ok. 25–50 żądań na godzinę więcej do Vinted, przez tę samą bramkę i jej przerwy. Odmowa Vinted (403/429) kończy odczyt bez skanu; odczyt, który nie skończy się w 40 s, jest przerywany.
- Strumień nie bierze pod uwagę dzieł, których fraza to jedno słowo bez autora (na kopii bazy 10, np. „Fantasy”, „Pakiet”, „Codex”, „Joker”): w pierwszym przebiegu na żywo z dopasowaniem „Fantasy” zadziałało na zwykłe ogłoszenie. Te dzieła zostają w zwykłej rotacji snajpera. Pierwszy przebieg na żywo (kopia bazy, 23.11): 3 strony, 279 nowych ogłoszeń, skan „najnowsze” zakończony bez błędów.
- W panelu snajpera: „strumień (co 5 min): 287 nowych ogłoszeń książek, 1 z katalogu (…)”. Wyłączenie: `BOOKFLIP_SNIPER_STREAM=0` (snajper działa wtedy bez strumienia).
- Przy okazji (z przeglądu QA): wyjątek od filtra tytułu dla wyszukań po ISBN dotyczy tylko Vinted; frazy ISBN nie trafiają do miejsc „najlepsza wydajność” (mają własne miejsce); błąd liczenia listy okazji dla kolejności sprawdzeń nie jest zapamiętywany na godzinę.

## 2026-11-23 (258) — Frazy snajpera uczą się od ogłoszeń: „Durotan Warcraft” zamiast „Durotan Golden”

- Fraza dzieła o jednowyrazowym tytule dostaje nazwisko autora („Mort Pratchett”), ale sprzedawcy Warcrafta piszą uniwersum, nie autora („Warcraft Durotan”). Teraz, gdy dzieło ma uniwersum i co najmniej 5 ogłoszeń Vinted przypisanych po ISBN, aplikacja sprawdza na nich, czy „tytuł + uniwersum” obejmuje wyraźnie więcej (co najmniej 2 i 10% więcej) niż „tytuł + nazwisko”, i wtedy go używa: w snajperze i w strumieniu.
- Na kopii bazy zmieniły się 3 frazy: Durotan (ogłoszenia objęte frazą: 15 → 49 z 54), Illidan (21 → 35 z 44), Wędrowiec (3 → 5 z 6); wszystkie frazy razem 82% → 84% z 2100 ogłoszeń. Liczone ok. 30 ms. Pratchett i inne dzieła, których sprzedawcy piszą autora, bez zmian. Po poprawce z przeglądu QA (dzieło z kilkoma uniwersami sprawdza każde, nie tylko pierwsze alfabetycznie) dochodzi czwarta: „Arthas Warcraft” zamiast „Arthas Golden”.

## 2026-11-23 (257) — Snajper szuka najcenniejszych wydań po ISBN

- Wyszukiwarka Vinted znajduje ogłoszenie także po numerze ISBN wpisanym w opis albo pole ISBN (sprawdzone na żywo: 3 z 4 znanych ogłoszeń). Snajper ma teraz jedno miejsce w partii na wyszukanie po ISBN: po kolei 24 najcenniejsze wydania z pewną wyceną (od 40 zł; na kopii bazy od Mort, Fantastyka 1996, 270 zł, przez Diablo: Wojna grzechu, 170 zł, do Zabójcy smoków, 60 zł). Przy przebiegu co 20 min każde z nich co ok. 8 godzin. Liczba fraz w partii bez zmian (10).
- Po co: tak wychodzą ogłoszenia z literówką albo z tytułem bez słów frazy. W próbie na 6 najcenniejszych wydaniach po 1 takim ogłoszeniu znalazło się w 3 z nich („Diablo. Wojna grzechów”, „World of Warcraft kronika tom 2”), raz trafiło się coś zupełnie innego („The kissing booth 2”).
- Wynik wyszukania po ISBN nie jest odsiewany po tytule (tytuł zwykle nie ma numeru); odpada tylko to, co nie jest książką. Dowodem przypisania pozostaje wyłącznie ISBN odczytany ze strony ogłoszenia, więc przypadkowe ogłoszenie zostaje nieprzypisane. W „Frazach” i w panelu snajpera ISBN widać jako frazę. Sprawdzone na żywo na kopii bazy przez zwykły skan „najnowsze”: ISBN Diablo: Wojna grzechu dał 7 ogłoszeń, 0 odrzuconych, 7 zapisanych.

## 2026-11-23 (256) — Sprawdzanie statusu ofert: najpierw tam, gdzie wycenie brakuje sprzedaży

- Aplikacja sprawdza w tle, czy oferty, które zniknęły ze skanów, zostały sprzedane (20 stron na rundę). Teraz w pierwszej kolejności sprawdza oferty wydań, które mają okazję z wyceną o niskiej lub średniej wiarygodności: potwierdzona sprzedaż jest dokładnie tym, czego tej wycenie brakuje (wycena z co najmniej 8 obserwacji jest ok. dwa razy trafniejsza). Liczba żądań bez zmian, zmienia się tylko kolejność; reszta zostaje w dotychczasowym sprawiedliwym porządku. Lista takich wydań liczona najwyżej raz na godzinę.
- Na kopii bazy: 216 takich okazji na 148 wydaniach; z kolejki sprawdzeń 47 ofert, które zniknęły ze skanów, i 194 nigdy nie sprawdzone leżą na tych wydaniach. Kolejka i tak schodzi w ok. dobę, więc zysk to sprzedaże potwierdzone kilka do kilkunastu godzin wcześniej, nie nowe dane. Na działającej aplikacji nie sprawdzone.
- Przy okazji sprawdzone i odrzucone na kopii bazy: strumień po wszystkich wycenionych ISBN (spoza katalogu tylko 11 z pewną wyceną, bez cofania usuniętych dzieł), koszyk u jednego sprzedawcy (12% oszczędności w grupach ≥ 2 okazji). Szczegóły: `docs/pomysly/kreatywna-2026-11-23-wieczor.md`.

## 2026-11-23 (255) — Snajper: jedna nieudana fraza nie zatrzymuje kolejki

- **Błąd:** gdy w przebiegu snajpera jedna fraza dostała błąd, którego ponowienie nic nie da (np. 404 z Vinted), przebieg był „częściowy”, a kolejka fraz stała w miejscu, więc kolejny przebieg pytał o te same 10 fraz. Przy trwałym błędzie jednej frazy obieg celów zatrzymałby się na dobre. Teraz kolejka idzie dalej, gdy wszystkie błędy przebiegu są tego rodzaju; przy błędzie przejściowym (np. 429) zostaje jak dotąd. Zauważone w próbnym przebiegu na kopii bazy (23.11: „Warhammer” dostał jednorazowo 404, kolejne zapytanie przeszło).
- Ten sam próbny przebieg potwierdził strumień (wpis 254) na żywo: 1 strona, 95 nowych ogłoszeń, 0 z katalogu (przy ok. 0,5% dopasowań to oczekiwane), partia jak zwykle.

## 2026-11-23 (254) — Snajper: „strumień” najnowszych ogłoszeń całej kategorii książek

- Każdy przebieg snajpera zaczyna się od przeczytania najnowszych ogłoszeń **całej kategorii książek Vinted** (do 3 stron, ok. 290 ogłoszeń, przez tę samą bramkę co skany). Gdy któreś ogłoszenie ma w tytule wszystkie słowa frazy dzieła z katalogu, ta fraza idzie na początek partii (do 6 z 10 miejsc), a dalej wszystko jak dotąd: najnowsze ogłoszenia tej frazy, sprawdzenie języka, ISBN ze strony ogłoszenia, okazje, powiadomienia. Dotąd snajper obracał ok. 40 dzieł o najlepszym obrocie; strumień dotyczy każdego dzieła katalogu (na kopii bazy 486 fraz).
- Tytuł tylko wybiera frazę do sprawdzenia, nigdy nie jest dowodem ISBN, a ze strumienia nic nie jest zapisywane. Frazy wyłączone we „Frazach” zostają wyłączone; dzieła usunięte z katalogu się nie liczą. Gdy strumień nie odpowie w 40 s, partia jest taka jak dawniej; gdy Vinted go odrzuci (403/429), ten przebieg kończy się jako „Vinted nie odpowiadał” bez skanu (skan i tak trafiłby na tę samą blokadę), a kolejka fraz czeka.
- Pomiar na żywo (23.11 wieczorem): ok. **90 nowych ogłoszeń książek na minutę** (501 w 5,4 min), z czego ok. 0,5% pasuje do dzieła z katalogu (1 z 192). Trzy strony to więc ok. 3 ostatnie minuty przed każdym przebiegiem: próbka najświeższych ogłoszeń, nie pełne pokrycie (pełne wymagałoby ok. 20 stron na przebieg co 20 min). Spodziewane: ok. 1-2 dzieła z katalogu na przebieg, widziane kilka minut po wystawieniu. Na kopii bazy filtr tytułów obejmuje 82% ofert przypisanych po ISBN, a 94% oznaczonych przez niego przypisanych ofert wskazuje właściwe dzieło.
- Ogłoszenie ze strumienia może też wskazać frazę uniwersum snajpera (Warhammer, Warcraft, Dragonlance, Smocza Lanca, Herezja Horusa), gdy nie pasuje do żadnego konkretnego dzieła; fraza dzieła wygrywa. Ile to daje, nie zmierzone (w 192 odczytanych ogłoszeniach nie było ani jednego z uniwersów).
- W panelu snajpera dopisek, np. „strumień: 287 nowych ogłoszeń książek, 1 z katalogu (Miecz zabójcy demonów)”. Koszt: 1-3 dodatkowe żądania na przebieg. Wyłączenie: `BOOKFLIP_SNIPER_STREAM=0`. Działanie w uruchomionym snajperze na prawdziwych danych nie sprawdzone (sprawdzone testami i jednorazowymi odczytami strumienia).

## 2026-11-23 (253) — Łowca bez kodu kreskowego: szukanie po tytule i ściąga na kiermasz

- Pole w Łowcy przyjmuje teraz ISBN **albo tytuł, autora lub wydawcę**. Stare książki, wyprzedaże bibliotek i kiermasze często nie mają kodu kreskowego (albo jest zaklejony ceną): wpisujesz np. „smoki jesien” i dostajesz listę wydań z wydawcą, rokiem, ISBN i „opłaca się do”; wybierasz to, które masz w ręku, i dostajesz zwykłą kartę z werdyktem. Z ceną z półki każde wydanie na liście ma od razu znacznik (np. „Warto”, „W Twoim celu”). Słowa można skracać i pisać bez polskich znaków; liczą się też uniwersum, cykl i seria wydawnicza wydania oraz Twoje etykiety („warhammer” znajduje „Szpon Ragnara”: na kopii bazy 157 książek, „dragonlance” 51, „warcraft” 53). Książki z katalogu są przed usuniętymi i przed tytułami z samych ogłoszeń. Nic nie jest przypisywane: wybór to Twoje oko, potem jak zawsze ISBN.
- Szukanie działa na danych do pracy bez sieci, więc tak samo w piwnicy bez zasięgu. Paczka zawiera teraz autora, wydawcę i rok, więc karta bez sieci też je pokazuje. Na kopii bazy: 2115 książek, ok. 379 KB (90 KB w przesyle; było 215 / 57 KB), liczona ok. 210 ms; jedno szukanie ok. 1 ms (pierwsze ok. 14 ms). Sprawdzone w Edge przy szerokości telefonu na kopii bazy; na prawdziwym telefonie nie sprawdzone.
- **Ściąga na kiermasz** (rozwijana pod formularzem): książki z katalogu z pewną wyceną (wysoka lub średnia) albo z Twoim celem „Kupuję do”, z ceną „bierz do” (75% wyceny albo cel, od 10 zł), najcenniejsze najpierw albo po nazwisku autora (jak stoją na półce), z polem „Zawęź” (np. „warhammer”: 20 książek). „Drukuj” drukuje samą tabelę, czarno na białym także w ciemnym motywie (sprawdzone jako PDF w Edge: 113 książek na 6 stronach A4; na drukarce nie sprawdzone). Na kopii bazy: 113 książek, na górze Mort (Fantastyka 1996, bierz do 202 zł), Diablo: Wojna grzechu (Insignis, 127 zł), Malfurion (97 zł).
- Tytuły z samych cyfr („1984”, „451”) są szukane jak tytuły, nie sprawdzane jak ISBN. Telefon z paczką sprzed tej zmiany nadal odpowiada z niej po ISBN, a nową pobiera przy pierwszym połączeniu. Bez paczki i bez połączenia szukanie mówi wprost, że danych na tym urządzeniu nie ma.
- Odrzucone przy pomiarze: filtr „tylko te, których nie ma w ofertach” dawał 0 książek (pewna wycena wymaga ofert), więc go nie ma.

## 2026-11-23 (252) — Powiadomienia o nowych okazjach na telefonie

- W „Okazjach”, w panelu snajpera, przycisk „Włącz powiadomienia na tym urządzeniu”. Telefon, który je włączy, dostaje powiadomienie, gdy pojawi się nowa okazja (te same, które dotąd widać było tylko przy otwartej aplikacji w „Nowych okazjach”), także przy zamkniętej stronie. Kilka okazji naraz to jedno powiadomienie, np. „BookFlip: 3 nowe okazje — Legion — 15 zł (Vinted), warta ok. 45 zł; i 2 inne”. Dotknięcie otwiera Okazje. „Wyślij próbne” sprawdza, czy działa.
- Po co: pomiar z 22.11 pokazał, że alert był oglądany średnio po ok. 1,2 h, bo dało się go zobaczyć tylko w otwartej aplikacji.
- Jak to działa: wiadomość idzie przez usługę powiadomień producenta przeglądarki (Google dla Chrome/Androida, Apple dla iPhone'a, Microsoft dla Edge, Mozilla dla Firefoksa). Każda jest zaszyfrowana kluczem tego telefonu (standard Web Push), więc usługa nie widzi treści. Komputer wysyła wiadomości tylko pod adresy tych usług. Bez dodatkowych programów. Usługi powiadomień nie dostają ani Twojego e-maila, ani nazwy komputera w Tailscale (podpis serwera ma stały, neutralny adres). Telefon, do którego 10 wysyłek z rzędu się nie uda (np. dłuższy brak internetu na komputerze), wypada z listy i trzeba włączyć powiadomienia ponownie. Wymaga adresu HTTPS przez Tailscale; na iPhonie najpierw „Dodaj do ekranu początkowego” (stąd nowy plik opisu aplikacji). Telefon, którego przeglądarka wycofała zgodę, jest usuwany z listy. Wyłączenie wszystkiego: `BOOKFLIP_PUSH=0`. Okazje powstają po przebiegu identyfikacji, więc najszybciej przy włączonym snajperze.
- Sprawdzone: szyfrowanie odtwarza bajt w bajt przykład z RFC 8291, podpis VAPID weryfikuje się kluczem publicznym, wysyłka i usuwanie subskrypcji na atrapie usługi. **Na prawdziwym telefonie i prawdziwej usłudze powiadomień nie sprawdzone.**

## 2026-11-23 (251) — Łowca bez sieci

- W piwnicy antykwariatu czy w hali kiermaszu często nie ma zasięgu, a telefon łączy się z komputerem przez Tailscale, który potrzebuje internetu. Teraz Łowca trzyma na telefonie paczkę danych: każdy ISBN, który umie ocenić (wycena, „opłaca się do”, Twój cel „Kupuję do”, sztuki w zapasie, „usunięte z katalogu”, oferty teraz). Gdy komputer nie odpowiada, odpowiedź przychodzi z paczki, z dopiskiem „Bez połączenia z komputerem — odpowiedź z danych z 23.11, 19:38”. Skanowanie aparatem działa tak samo.
- Paczka pobiera się sama przy otwarciu Łowcy z połączeniem, gdy jest starsza niż 6 godzin; przycisk „Odśwież dane bez sieci” robi to od razu, a linia pod nim mówi, ile książek obejmuje i z kiedy jest. Na kopii bazy: 2115 książek (każdy ISBN z katalogu, także bez wyceny, plus ISBN wycenione z samych ofert), ok. 215 KB (57 KB w przesyle), liczona 206 ms; odpowiedzi z paczki zgadzają się z Łowcą na żywo (85 z 85 sprawdzonych ISBN). Gdy komputer nie odpowiada przez 6 s (zawieszone połączenie przy jednej kresce), Łowca też odpowiada z paczki; błąd samego serwera nie jest zasłaniany paczką.
- Żeby sama strona otwierała się bez połączenia, przeglądarka trzyma kopię plików aplikacji (service worker; tylko na adresie HTTPS przez Tailscale lub na tym komputerze). Z połączeniem pliki zawsze idą świeże z komputera; kopia jest używana tylko, gdy połączenia nie ma albo plik nie przychodzi przez 5 s. Kopia obejmuje tylko stronę, skrypty i style, nigdy dane ani zdjęcia. Inne widoki bez połączenia nie mają danych.
- Sprawdzone w Edge na kopii bazy: pobranie paczki, przełączenie w tryb bez sieci, przeładowanie strony i sprawdzenie książki. Na prawdziwym telefonie nie sprawdzone. Paczka zawiera Twoje dane (wyceny, cele, zapas) i zostaje w pamięci przeglądarki telefonu.

## 2026-11-23 (250) — Łowca: skanowanie aparatem i wycena książek spoza katalogu

- **Skanuj aparatem:** w Łowcy przycisk włącza tylny aparat telefonu i czyta kod kreskowy z tyłu książki (ISBN). Każda zeskanowana książka jest od razu sprawdzana i trafia do sesji w sklepie. Przy „Skanuj ciągle (całe pudło książek)” aparat zostaje włączony na następną książkę; cena z półki zostaje ta sama, więc pudło „wszystko po 5 zł” przechodzisz bez dotykania ekranu. Krótki dźwięk i wibracja mówią, co wyszło (podwójny wysoki ton: warto albo w Twoim celu; niski: brak danych), a pasek pod podglądem pokazuje werdykt, tytuł, „opłaca się do” i ocenianą cenę z półki. Szybko skanowane książki są sprawdzane po kolei i każda trafia do sesji; brak połączenia ma osobny sygnał (trzy krótkie wibracje) i komunikat. Aparat wyłącza się po wyjściu z Łowcy albo schowaniu strony, także gdy jeszcze się uruchamiał.
- Działa bez dodatkowych programów: Chrome na Androidzie używa wbudowanego czytnika kodów, a inne przeglądarki (Safari na iPhonie, Edge, Firefox) własnego dekodera aplikacji. Aparat wymaga bezpiecznego adresu, czyli HTTPS przez Tailscale (`docs/TAILSCALE.md`) albo tego komputera. Na zwykłym adresie przycisk jest wyłączony z wyjaśnieniem, a ISBN można wpisać ręcznie jak dotąd. Sprawdzone na sztucznym obrazie z aparatu w Edge (odczyt ok. 1,5 s od włączenia); na prawdziwym telefonie nie sprawdzone.
- **Książki spoza katalogu:** gdy ISBN nie ma wydania w katalogu, Łowca wycenia go z zapisanych ofert, które mają w ogłoszeniu ten sam ISBN (bez zestawów). Tytuł pochodzi wtedy z ogłoszeń i jest tak oznaczony. Nic nie jest przypisywane, a oferty, które przypisałeś do jakiegoś wydania, się nie liczą (ręczne decyzje wygrywają). To samo dotyczy wydań bez własnych cen, np. dzieł usuniętych z katalogu (ich oferty są odrzucone). Na kopii bazy, na 400 losowych ISBN widzianych w ofertach, Łowca wyceniał dotąd 137 (34%), teraz 374 (94%); mediana odpowiedzi 25 ms.
- Na karcie dochodzą: **„Opłaca się do”** (najwyższa cena z półki, przy której werdykt to jeszcze co najmniej „Raczej tak”, czyli 75% wyceny), Twój cel „Kupuję do” (cena w celu = „W Twoim celu”, jak w Okazjach), „Masz już N sztuk w zapasie” i „Usunąłeś to dzieło z katalogu”. Książki spoza katalogu nie mają przycisku „Kupiłem” (zapas wymaga wydania), ale można je oznaczyć „Biorę”.

## 2026-11-22 (249) — Okazje o niskiej wiarygodności wyceny: „do sprawdzenia” zamiast jednej liczby

- Gdy włączysz „pokaż niską wiarygodność”, karta okazji z niepewną wyceną nie podaje już „warta ~X zł” jak faktu: pokazuje znacznik „do sprawdzenia”, przedział wyceny („wycena orientacyjnie”) i przycisk „Kupuję do…”, który otwiera wydanie z polem ceny docelowej.
- Karty o średniej i wysokiej wiarygodności, ranking i filtry bez zmian. Wyświetlany jest przedział wyceny; min–max żywych ofert wydania nie jest w danych okazji.

## 2026-11-22 (248) — Snajper: frazy o najlepszej wydajności nie liczą pierwszego wczytania

- Wydajność frazy (okazje na żądanie) pomijała dotąd tylko prawdę o przepływie: pierwsze wczytanie frazy zbiera wszystko, co już leży na rynku (Harry Potter: 15 okazji z 10 żądań). Teraz pierwszy w historii przebieg frazy nie liczy się wcale (ani jego żądania, ani oferty zobaczone w nim po raz pierwszy); jeśli pierwszy przebieg był przed oknem 14 dni, nic się nie zmienia. Wygładzanie bez zmian.
- Na kopii bazy wybór 6 fraz: było Harry Potter, Terry Pratchett, Legion, Ucieczka Eisensteina, Fourth Wing, Margaret Weis; jest Terry Pratchett (20 okazji / 150 żądań), Fourth Wing, Margaret Weis, Salvatore, Iron Flame, Legion.

## 2026-11-22 (247) — Okładki etykiety: lista „Przenieś do podetykiety” zwijała się od razu

- **Błąd:** w widoku Okładki lub Etykiety każde kliknięcie gdziekolwiek na stronie przerysowywało cały katalog, więc rozwinięta lista podetykiety na okładce od razu się zamykała (i traciła fokus). Przyczyną był przycisk przełączania widoku katalogu, którego obsługa łapała też całą stronę. Teraz lista zostaje otwarta, a katalog nie jest już przerysowywany przy zwykłych kliknięciach. Dodatkowo okładka nie daje się przeciągać, dopóki używasz jej listy.
- Po wybraniu podetykiety z listy na okładce widok zostaje tam, gdzie był (nie przeskakuje do sekcji, do której trafiła książka); fokus przechodzi na okładkę, która zajęła jej miejsce.

## 2026-11-22 (246) — Snajper: dwa sloty dla fraz o najlepszej wydajności okazji

- Partia snajpera (10 fraz) rezerwuje do 2 slotów dla fraz, które w ostatnich 14 dniach dały najwięcej okazji na żądanie do Vinted (wygładzone: (okazje + 1) / (żądania + 50), więc mała próba nie wygrywa sama). Sloty obracają się po 6 najlepszych frazach, pomijają frazy wyłączone w „Frazach” i te już w partii; liczba żądań na przebieg bez zmian (sloty z puli zwykłych celów).
- Na kopii bazy (532 ms, raz na przebieg) wybrałoby dziś: Harry Potter (15 okazji / 10 żądań, głównie pierwsze wczytanie), Terry Pratchett (39 / 160), Legion (6 / 20), Ucieczka Eisensteina, Fourth Wing, Margaret Weis. Cele z obrotu miały w pomiarze 0 okazji na powtórkach.
- Koszt: przy pełnych slotach (niska pewność 3, uniwersa 2, wydajność 2) na zwykłe cele z obrotu zostają 3 miejsca z 10, więc pełny obieg ok. 40 takich celów trwa ok. 14 przebiegów (ok. 4,5 h przy 20 min) zamiast ok. 7. Ranking wydajności liczy się najwyżej raz na godzinę, a jego błąd zostawia tylko puste sloty wydajności — przebieg snajpera idzie dalej.

## 2026-11-22 (245) — Okładki etykiety: podział na podetykiety i przeciąganie między nimi

- Gdy etykieta ma podetykiety, „Układaj okładki” pokazuje okładki w sekcjach: „Bez podetykiety” i po jednej na każdą podetykietę, w tej samej kolejności i z tymi samymi nazwami co na liście książek. Pusta podetykieta to pole „Upuść tu okładkę”.
- Przeciągnięcie okładki na okładkę z innej sekcji przenosi ją do tej podetykiety i wstawia przed upuszczoną; upuszczenie na sekcję (lub puste pole) dodaje ją na koniec sekcji. Przeciąganie w obrębie sekcji zamienia miejscami jak dotąd. Kolejność etykiety nadal jest jedna lista, sekcje to tylko widok. „Cofnij” w powiadomieniu przywraca podetykietę i miejsce.
- Bez myszy: na każdej okładce lista „Przenieś do podetykiety”; strzałki ←/→ (Ctrl+←/→) zamieniają teraz okładkę z sąsiadem w jej sekcji. Błąd zapisu to powiadomienie i ponowny odczyt z serwera. Etykieta bez podetykiet wygląda jak dotąd.

## 2026-11-22 (244) — Okazje: filtr „Tylko najtańsze w wydaniu” i znacznik „najtańsza”

- Każda okazja ma teraz znacznik `cheapestLive`: jej cena jest ściśle niższa niż każda inna kupowalna, świeża (widziana w ciągu 14 dni) oferta tego samego wydania, z dowolnego źródła, niezależnie od stanu egzemplarza i łącznie z ofertami nowych książek ze sklepów (poza ofertami w zestawach); remis nie liczy się, jedyna oferta wydania liczy się. Na kopii bazy to 126 z 202 okazji (62%).
- W „Okazjach” nowy przełącznik „Tylko najtańsze w wydaniu” (obok „Ukryj zwykle odrzucane”, jak pozostałe filtry niezapamiętywany) i mały znacznik „najtańsza” na karcie. Kolejność i wycena bez zmian.

## 2026-11-22 (243) — Strażnik nagłego spadku liczby ofert: nie oznaczam zniknięć po podejrzanie pustym odczycie

- Przed oznaczeniem ofert jako „Mogła zniknąć” skan porównuje liczbę kart, które zwrócił pełny odczyt frazy w źródle, z poprzednim pełnym odczytem tej samej pary (z zapisanych podsumowań skanów, bez migracji). Gdy było co najmniej 10 kart, a jest mniej niż 20%, nic nie jest oznaczane dla tej pary, a podsumowanie skanu dostaje problem „Podejrzanie mało ofert: 0 zamiast 214 — możliwa zmiana strony; nie oznaczam zniknięć” (widoczny w statusie źródła). Odczyt z problemem nie jest punktem odniesienia, więc trwała awaria nie „oswaja się”; kolejny normalny odczyt decyduje. Trwałe, prawdziwe zmniejszenie (np. 400 -> 60 kart, bo sklep sprzedał zapas albo fraza została zawężona) staje się nowym poziomem po dwóch kolejnych odczytach w granicach ±20% od siebie: drugi z nich nie jest już oznaczany i zniknięcia liczą się normalnie. Poziom 0 kart nigdy nie jest akceptowany (to znamię zepsutego układu). Do okna 40 skanów liczą się tylko skany seryjne, nie „najnowsze” (snajper). Parser NWS uznaje kartę za rozpoznaną, gdy ma tytuł lub link do oferty (sprzedane egzemplarze bez ceny i zdjęcia nie dają fałszywego błędu).
- Progi z odtworzenia na kopii bazy (49 skanów): 2214 porównań przy bazie co najmniej 10 kart, najniższy zdrowy stosunek 0,62; strażnik odpaliłby 190 razy, wszystkie to awaria układu NWS (406 -> 0), 0 fałszywych alarmów.

## 2026-11-22 (242) — Antykwariat NWS: pusty odczyt po zmianie układu strony nie liczy się jako „koniec”

- **Błąd:** od 19.11.2026 sklep Antykwariat NWS ma nowy układ kart (zdjęcie w `<picture>`), więc parser gubił wszystkie karty: skan czytał 26 stron z 0 ofert i uznawał to za pełny odczyt do końca (wcześniej 28 stron i 5-6 + 11 ofert na ostatnich stronach kategorii). Przez to 3 oferty NWS (Margaret Weis) zostały oznaczone jako „Mogła zniknąć”, choć nic nie wskazuje, że znikły. Parser czyta nowy układ, a strona z kartami bez jednej rozpoznanej karty (zdjęcie, tytuł, cena) kończy się błędem odczytu, nie pustą listą. Przy starcie aplikacja jednorazowo przywraca te oferty do „niepotwierdzona” (na kopii bazy: 3 z 3 ofert NWS w tym stanie). Pozostałe źródła sprawdzone: Skupszop.pl (14 ofert „mogła zniknąć”), Empik, Tezeusz, sklepy-kategorie i Allegro Lokalnie nie mają tego błędu (szczegóły: `docs/pomysly/2026-11-22-audyt-uciecia.md`).

## 2026-11-22 (241) — Vinted: budżet przedziałów cenowych dzielony po kolei między frazy

- **Błąd:** limit 40 stron na skan na przedziały cenowe zjadała zawsze pierwsza ucięta fraza, a kolejne dostawały „limit”. Na kopii bazy 11 fraz Vinted dochodzi do 10. strony. Teraz aplikacja pamięta (ustawienie `vinted_band_turns_v1`), która fraza dostała przedziały ostatnio, i oddaje budżet tej, która czeka najdłużej. Pełna runda przy ~40 stronach na frazę to 11 skanów (11 × 40 / 40); frazy, które się mieszczą w mniejszej liczbie stron, kończą szybciej. Limit 40 dodatkowych stron na skan bez zmian.

## 2026-11-22 (240) — Vinted: fałszywe „mogła zniknąć” po odczycie uciętym na 10. stronie

- **Błąd:** oferty, których nie zwrócił odczyt uciętej frazy (Vinted daje najwyżej 10 stron), były oznaczane jako „Mogła zniknąć”, choć wciąż wisiały. Przy starcie aplikacja jednorazowo przywraca im stan „niepotwierdzona”, jeśli oznaczył je wyłącznie odczyt dochodzący do 10. strony (na kopii bazy: 34 z 38 ofert Vinted w tym stanie; pozostałe 4 zniknęły według odczytu pełnego albo mają późniejszy wpis i zostają). Oferty z późniejszą zmianą stanu (np. ręczną) nie są ruszane; stary wpis „mogła zniknąć” zostaje w historii, a naprawę widać jako późniejszy wpis „nieznany”. Indeks rynku liczy „mogła zniknąć” jako koniec czasu na rynku, więc zmieniło się 8 z 548 edycji (łączny czas ofert 26 155 → 26 174 dni, sprzedaże bez zmian: 174). Granice przedziałów cen sprawdzone na żywo (5 zapytań): „do” i „od” są włącznie (oferty za 15,00 zł są w obu), więc przedziały nie mają luk.

## 2026-11-22 (239) — Vinted: szerokie frazy czytane w przedziałach cenowych

- **Błąd:** Vinted podaje najwyżej 10 stron (960 ofert) na jedno zapytanie. „Warcraft” miał na Vinted 960 pokazanych ofert, a po zawężeniu ceną: do 30 zł 484, od 30 zł 648 (razem 1132, więc co najmniej 172 oferty były niewidoczne). Skan szerokiej frazy, która sięga 10. strony, czyta ją teraz dodatkowo w czterech przedziałach (do 15 zł, 15-30, 30-60, od 60 zł) przez tę samą bramkę, z limitem 40 dodatkowych stron na cały skan. Odczyt, który nie obejmie wszystkiego (limit lub przedział też ucięty), nie liczy się jako „do końca”, więc nie oznacza ofert jako zniknięte. Szybki skan (najnowsze) bez zmian.

## 2026-11-22 (238) — Zapis do pomiarów: skąd skan i czy alert był jeszcze do kupienia

- Każdy skan zapisuje w podsumowaniu, jak i przez kogo został uruchomiony (tryb: wsadowy lub najnowsze; start: ręczny, harmonogram, szybki skan, snajper), a obejrzenie alertu „Nowe okazje” zapisuje, czy oferta była wtedy jeszcze dostępna (migracja 150). Bez zmian w wyglądzie i działaniu; pozwala powtórzyć pomiar „czy jesteśmy pierwsi” po dobie pracy snajpera.

## 2026-11-22 (237) — Kolejka przeglądu: karta „Uniwersa”

- W „Do weryfikacji” jest nowa karta „Uniwersa” z liczbą: dostępne oferty czekające na decyzję, których tytuł nazywa jedno z Twoich uniwersów (ta sama definicja co etykiety i snajper, `universes.mjs`), od najdroższej. Bez podręczników i wydań obcojęzycznych, bez nie-książek (figurki, gry, e-booki) i bez ofert Empik. Na kopii bazy to **136** ofert na łączną kwotę **20 678 zł**. Sam widok: nic nie jest przypisywane ani zapisywane; ISBN z okładki wpisujesz zwykłą ścieżką ręczną. Karta nakłada się na inne (oferta jest też w „Bez ISBN” itd.) i nie wchodzi do sumy „Wszystkie”.

## 2026-11-22 (236) — Okazje: znacznik „Nowa nie drożej”

- Okazja z oferty używanej dostaje znacznik „Nowa nie drożej: Empik 39,90 zł” (z linkiem do oferty), gdy najtańsza aktualna oferta „Nowe w sklepie” tego samego wydania kosztuje tyle samo lub mniej niż sama oferta (ceny bez wysyłki). Na kopii bazy to **4 z 170** okazji z ofert używanych (np. Kosmiczny wilk: Vinted 80 zł, nowe 71,05 zł). Sam znacznik: kolejność, wycena i zestaw okazji bez zmian; oferty sklepowe nie są znakowane względem siebie, a niedostępne oferty sklepowe i ceny od 10 000 zł się nie liczą. Znacznik ma większy odstęp (wysokość ok. 28 px zamiast 20), by łatwiej trafić go palcem, i zawija się w wąskiej karcie.

## 2026-11-22 (235) — Data wystawienia ofert Vinted: poprawka „wczoraj” i uzupełnianie w tle

- **Błąd:** wiek ogłoszenia „wczoraj” nie był rozpoznawany, więc te oferty (najświeższe) zostawały bez daty wystawienia — **102** na kopii bazy. Teraz „wczoraj” daje datę sprzed doby; istniejące wiersze naprawia jednorazowe zadanie startowe (doba przed pierwszym zobaczeniem).
- Na kopii bazy **2437 z 6668** ofert Vinted nie miało daty wystawienia, w tym **2140** nadal do kupienia; **153 z 202** okazji na liście nie miało daty (wypadały z indeksu rynku i świeżości okazji). Pamięć podręczna szczegółów nie przechowuje wieku, więc nic w niej nie ginęło — brak wynikał ze starych wierszy.
- Nowe zadanie w tle (`listing-age-backfill.mjs`, migracja 149): co 4 min do 5 stron ogłoszeń Vinted bez daty, od najstarszego pierwszego zobaczenia, przez bramkę; każda strona raz, blokada wstrzymuje zadanie na 30 min. Wyłączenie: `BOOKFLIP_LISTING_AGE=0`. Przy tym tempie 2140 ofert to ok. 29 godzin pracy aplikacji.

## 2026-11-22 (234) — Snajper pilnuje uniwersów także bez historii obrotu

- **Błąd:** gdy sito snajpera nie dawało żadnego zwykłego celu (świeża instalacja albo baza bez wycen od 25 zł), przebieg kończył się „brak celów” i frazy uniwersów właściciela (Warhammer, Warcraft, Dragonlance…) też nie były pytane. Teraz przebieg pyta wtedy same 2 frazy uniwersów, po kolei; fraza wyłączona przez właściciela nadal zostaje wyłączona.

## 2026-11-22 (233) — Snajper pilnuje też uniwersów właściciela

- Snajper brał tylko dzieła z najlepszym obrotem i wyceną od 25 zł. Na kopii bazy sito przepuściło **3 z 228** dzieł Warhammera, Dragonlance i Warcrafta (Warcraft 2, Warhammer 1, Dragonlance 0) — rzadkie tytuły, których szuka właściciel, nie były w ogóle obserwowane. Z 73 celów snajpera 3 to uniwersa właściciela.
- Teraz w każdej partii 2 miejsca (z 10) zajmują po kolei frazy: Warhammer, Warcraft, Dragonlance, Smocza Lanca, Herezja Horusa — każda co ok. 50 min przy interwale 20 min (fraza będąca też zwykłym celem nie jest pytana dwa razy w partii). Fraza wyłączona przez właściciela w statystykach fraz zostaje wyłączona; wielkość partii i liczba zapytań na przebieg bez zmian (regularnych celów jest w partii o 2 mniej). **Nie zmierzono** jeszcze, ile nowych ofert to da.

## 2026-11-22 (232) — Profil skanu „Dragonlance po polsku”

- Polskie tytuły Dragonlance rzadko niosą słowo „Dragonlance” („Smoki jesiennego zmierzchu”, „Kroniki Smoczej Lancy”), więc fraza uniwersum omijała klasyczne wydania Zysk i S-ki. W kopii bazy: 145 ofert z słowem „Dragonlance” w tytule, a pod tytułami klasyków tylko 2–9 ofert na tytuł (Smoki jesiennego zmierzchu 5, zimowej nocy 9, wiosennego świtu 2, letniego płomienia 6, Kroniki Smoczej Lancy 2).
- Nowy profil skanu „Dragonlance po polsku” (8 fraz: tytuły cyklu i „Weis Hickman”) dodawany raz do istniejącej instalacji i do świeżej; usunięty przez właściciela nie wraca. Istniejących, edytowanych profili nie ruszam. Skan jak dotąd przez bramkę; przy rotacji „wszystkie profile” co 12 h pełny obieg trwa teraz 48 h zamiast 36 h. **Nie zmierzono jeszcze**, ile nowych ofert fraza przyniesie — to wynik po pierwszym skanie.

## 2026-11-22 (231) — Nowe źródło: Antykwariat Exlibris

- Antykwariat Exlibris (antykwariat-exlibris.com, WooCommerce) jest czytany po kategorii „Fantastyka — Fantasy, Science-Fiction” (15 stron po 24), w tempie bramki, raz na dobę jak pozostałe antykwaria. `robots.txt` zakazuje tylko `?add-to-cart=`, katalogów administracyjnych i API; regulamin bez zakazu. Na liście jest „Seria Tytuł – Autor” i cena; ISBN i stanu nie ma.
- Na żywych stronach (2026-11-22, 15 stron): 342 pozycje, wszystkie dostępne. Trafienia: Warhammer 0, Dragonlance 0, **Warcraft 2** („World of Warcraft: Wichry wojny” 15 zł, „World of Warcraft: Zbrodnie wojenne” 28 zł).

## 2026-11-22 (230) — Nowe źródło: Antykwariat Królicza Jama

- Antykwariat Królicza Jama (kroliczajama.pl, RedCart) jest czytany po kategoriach fantasy (52 strony), science fiction (50) i horror (16), po 24 pozycje, w tempie bramki (`robots.txt`: `Crawl-delay: 1`, reszta dozwolona; regulamin bez zakazu), raz na dobę jak pozostałe antykwaria. Tytuł ma postać „Autor • Tytuł”. Egzemplarz niedostępny zostaje na liście ze starą ceną i napisem „Produkt niedostępny” — nie jest ofertą.
- Na żywych stronach (2026-11-22, 118 stron): 2790 pozycji, z czego tylko **121 dostępnych** (reszta to archiwum sprzedanych). Trafienia na frazy właściciela: Warhammer 2, Dragonlance 10, Warcraft 4 — **wszystkie niedostępne, więc 0 ofert**. Źródło jest więc dziś głównie odniesieniem cenowym i sygnałem sprzedaży; koszt to ok. 118 zapytań na przebieg.

## 2026-11-22 (229) — Nowe źródło: Copernicus Corporation (Black Library po polsku)

- Sklep Copernicus Corporation (copcorp.pl, WooCommerce, nowe książki; rodzaj oferty „Nowe w sklepie”) jest czytany po kategoriach „Książki Warhammer 40.000” (4 strony), „Książki Warhammer” (2 strony) i „Age of Sigmar” (1 strona), po 24 pozycje, w tempie bramki, raz na dobę. `robots.txt` zakazuje tylko `?add-to-cart=` oraz katalogów administracyjnych. Tytuł może leżeć w dwóch kategoriach — jest zapisywany raz, po adresie.
- Lista ma tylko tytuł (bez autora), cenę bieżącą (przy promocji nie przekreśloną) i stan magazynu; **ISBN jest tylko na stronie produktu**, której skan nie czyta (ok. 144 dodatkowe zapytania na przebieg), więc oferty bez ISBN trafiają do zwykłej identyfikacji po tytule. Sklep ma pole `topic: Warhammer` — fraza „Warhammer” trafia we wszystkie książki.
- Na żywych stronach (2026-11-22): 144 różne książki, 135 dostępnych, 9 „brak w magazynie”. Trafienia: **Warhammer 144 (135 dostępnych)**, Dragonlance 0, Warcraft 0.

## 2026-11-22 (228) — Nowe źródło: Insignis (sklep wydawcy, Warcraft)

- Sklep wydawcy Insignis (sklep.insignis.pl, PrestaShop, nowe książki) jest czytany po dwóch kategoriach: „World of Warcraft” (10 pozycji) i „Outlet” (18 pozycji), po jednej stronie na kategorię (rozmiar strony 80 jest częścią adresu sklepu), w tempie bramki, raz na dobę jak pozostałe źródła kategorii. Rodzaj oferty: „Nowe w sklepie”. `robots.txt` zakazuje `order=`, `n=`, `search_query=` i `controller=search` — skan używa tylko ścieżek kategorii z `resultsPerPage=`.
- Na liście jest tytuł, autor (z opisu okładki), bieżąca cena (nie przekreślona regularna), ISBN w adresie produktu (7 z 10 książek Warcraft) i „Obecnie brak na stanie” — taka pozycja nie jest ofertą. Na żywych stronach (2026-11-22): Warcraft 10 pozycji, z tego 9 dostępnych; outlet 18, z tego 17 dostępnych (to głównie poradniki, bez Warcrafta). Trafienia: **Warcraft 10**, Warhammer 0, Dragonlance 0.

## 2026-11-22 (227) — Nowe źródło: Antykwariat Gelber

- Antykwariat Gelber (Warszawa, WordPress) jest czytany po kategoriach „Fantastyka, fantasy, SF i horror — zagraniczna” (43 strony) i „— polska” (20 stron), po 10 pozycji na stronę, w tempie bramki, raz na dobę jak pozostałe antykwaria. `robots.txt` niczego nie zakazuje. Na liście jest wszystko: ISBN, wydawca, oprawa, stan (db/bdb/dst), cena i „Pozycja dostępna”; egzemplarz „obecnie niedostępny” zostaje na liście bez ceny i nie jest ofertą. Zamówienie idzie e-mailem lub telefonem (bez koszyka).
- Na żywych stronach (2026-11-22, 63 strony kategorii plus 3 zapytania wyszukiwarki sklepu): 615 różnych wpisów (426 zagranicznych, 189 polskich), 566 dostępnych z ceną, z tego 458 z ISBN i 558 ze stanem. Uniwersa: **Warhammer 1** (Anthony Reynolds, „Piętno chaosu”, 115 zł), Dragonlance 0, Warcraft 0. Notatka sklepu pod zdjęciem („Powieść ze świata Warhammera”) jest dopisywana do tytułu w nawiasie, żeby fraza „Warhammer” znalazła tę książkę.
- Odrzucone przy tym rozpoznaniu (powody w `docs/SOURCES-ACCESS-2026-11.md`): Antykwariat Książki (antykwariat-ksiazki.pl), Antykwariat im. Żupańskiego (Poznań), Antykwariat im. Jaworskiego (Wrocław), TakCzytam, antykwariat.waw.pl i inne.

## 2026-11-22 (226) — Snajper: częściej dzieła z okazją o niskiej pewności wyceny

- Sprzedaże (znikające oferty) budują wycenę, a 120 z 209 okazji miało wycenę o niskiej pewności. Snajper rezerwuje teraz do 3 z 10 fraz na przebieg dla dzieł z taką okazją (według oczekiwanego zysku, po kolei), pomijając dzieła już objęte zwykłą rotacją. Liczba zapytań na przebieg bez zmian (10), nadal ten sam endpoint skanu i brama.
- Na kopii bazy: 40 dzieł zwykłej rotacji, 80 dzieł z okazją o niskiej/żadnej pewności (7 już w rotacji, 73 nowych). Pełny obieg zwykłej rotacji wydłuża się z 4 do 6 przebiegów; obieg dzieł z niską pewnością to ok. 25 przebiegów.

## 2026-11-22 (225) — Przegląd układu: tablet, motyw ciemny, telefon

- Sprawdzone w Edge (390, 1000 i 1280 px, jasny i ciemny motyw; widoki Dziś, Okazje, Łowca, Kolejka, Książki, Skan, Ustawienia): bez poziomego przewijania strony i bez nakładających się elementów, cele dotykowe na telefonie co najmniej 40 px, ciemny motyw Skan i Ustawienia czytelny.
- **Błąd:** „Skan” przy szerokości 901–1099 px (tablet) pokazywał najpierw długą listę stanu źródeł w połowie szerokości, a formularz skanu spadał pod ekran; stan źródeł stoi teraz obok formularza od 901 px.
- **Błąd:** „Okazje” → „Indeks rynku” na telefonie: pole „Sortuj” było ucięte, a „Tylko wiarygodne wyceny” poza ekranem; kontrolki zawijają się teraz do kolejnych wierszy.
- Nie sprawdzono na prawdziwych danych (pusta baza), więc mapa rynku i wiersz profili w Skanie na telefonie nie były oglądane z zawartością.

## 2026-11-22 (224) — Podetykiety: przegląd wizualny

- Przegląd widoku etykiety w Edge (1440 i 390 px, jasny i ciemny motyw): bez przepełnień i poziomego przewijania. **Błąd:** na telefonie przycisk „×” (usuń z etykiety) miał 39 px szerokości; ma teraz co najmniej 44 px.

## 2026-11-22 (223) — Podetykiety w etykietach

- W widoku etykiety (lista „Książki i numery tomów”) możesz dzielić książki na **podetykiety**: „Dodaj podetykietę”, zmiana nazwy i usunięcie przy nagłówku, a przy każdej książce pole „Podetykieta” do przenoszenia. Książka jest w najwyżej jednej podetykiecie; bez przypisania zostaje na głównej liście. Nagłówki zwijają się; kolejność i numery tomów się nie zmieniają.
- Podetykiety nie są znacznikami: nie widać ich nigdzie poza widokiem etykiety, a „Rynek” etykiety działa jak dotąd na całej etykiecie. Usunięcie podetykiety zwraca jej książki na główną listę (żadna książka nie jest usuwana); zmiana nazwy etykiety zachowuje podetykiety, a scalenie dołącza je do etykiety docelowej (podetykieta o tej samej nazwie jest wspólna). Podetykietę można dodać także w pustej etykiecie, a zmiana nazwy podetykiety jest formularzem w stronie (działa na telefonie). Scalenie dwóch dzieł przenosi też przypisanie do podetykiety. Migracja 148.

## 2026-11-22 (222) — Okazje: wiarygodniejsza kolejność i znacznik „może nieaktualna”

- **Kolejność:** oczekiwany zysk jest mnożony przez wagę wiarygodności wyceny (wysoka 1, średnia 0,7, niska 0,4, brak 0,2), więc okazja z mniej wiarygodną wyceną nigdy nie wyprzedza okazji z wiarygodniejszą przy tej samej oszczędności i szansie sprzedaży.
- **Wiek oferty:** na karcie obok „wykryta …” jest „widziana …”; oferta nieodświeżana od ponad 48 godzin, choć inne oferty tej samej książki w tym samym źródle były odświeżone później, ma znacznik „może nieaktualna” (odświeżenie innej książki nie liczy się).
- Na kopii danych: 209 okazji, z tego 120 z niską, 83 ze średnią i 6 z wysoką wiarygodnością wyceny; 8 oznaczonych jako „może nieaktualna”.

## 2026-11-22 (221) — Poprawki po przeglądzie wykresów i nowego układu

- **Mapa rynku:** z klawiatury dostępnych jest tylko 20 kropek o największym obrocie (wcześniej do 200 punktów Tab zatrzymywało fokus przed listą poniżej); mocniejszy kontur fokusu, oś pokazuje też 5 zł, skala nie psuje się przy samych tanich wycenach. **Puls rynku:** odpowiedź `/api/activity` jest przez minutę w pamięci, dopóki dane się nie zmienią (widok „Dziś” pytał o nią przy każdym odświeżeniu), a wolna odpowiedź nie nadpisuje nowszej. **Układ:** wysokość górnej nawigacji i zapas miejsca pod pływającymi przyciskami (170 px zamiast 110, bo dwa przyciski + odstęp to 150 px) są jedną zmienną; usunięta martwa reguła. Nowe testy: brak stylów w atrybutach nowych wykresów (strona ich nie dopuszcza), dzień czasu letniego i okazje w serii aktywności, cache. Nie sprawdzone wizualnie: układ 901–1200 px po tych zmianach.

## 2026-11-22 (220) — Przegląd na telefonie i w ciemnym motywie: poprawki

- Obejrzałem wszystkie widoki na telefonie (jasny i ciemny) i w ciemnym motywie na komputerze. Poprawione: **Mapa rynku** i wykres historii cen na telefonie przewijają się w bok zamiast zmniejszać do nieczytelności; w **Skanie** na telefonie najpierw jest formularz, a stan źródeł pod nim (wcześniej szesnaście wierszy źródeł przed formularzem) i karta formularza już nie wychodzi poza ekran; **Snajper** pokazuje ogłoszone okazje jako dwukolumnowe karty. Nie naprawione: rząd profili w Skanie na telefonie nadal przewija się w bok bez wskazówki.

## 2026-11-22 (219) — Mapa rynku

- W „Rynku” nad listą **mapa wszystkich wydań z wiarygodną wyceną** (na kopii: 133 kropki): oś pozioma to szansa sprzedaży w 30 dni, pionowa wycena (skala logarytmiczna, żeby 10 zł i 300 zł mieściły się na jednej mapie), wielkość kropki to obrót (wycena × szansa). Prawy górny róg to książki warte sporo i szybko schodzące. Podpowiedź po najechaniu (tytuł, wycena, szansa, obrót), klik albo Enter na kropce otwiera książkę. Mapa pokazuje zawsze wyceny o średniej i wysokiej pewności, niezależnie od filtrów listy poniżej. Obejrzane w Edge (jasny i ciemny, 1440 px); telefon nie sprawdzany.

## 2026-11-22 (218) — Wykres historii cen wydania

- W „Historii obserwacji cen” wydania (po „Wczytaj historię”) jest teraz **wykres**: niebieska kropka to każdy zapisany odczyt ceny ofertowej (podpowiedź po najechaniu: data, cena, tytuł ogłoszenia), cienka szara linia łączy odczyty tej samej oferty w czasie, z siatką cen i datami na osiach. To ceny ofertowe, nie sprzedaże (napis nad wykresem to mówi). Jedna seria, jeden kolor — bez legendy dwudziestu barw. Na kopii bazy dla „Kolor magii” (Pratchett): 32 odczyty z 19 ofert, ceny 13–82 zł. Czytnik ekranu dostaje opis liczby odczytów i zakresu dat; poniżej zostaje dotychczasowa lista. Obejrzane w Edge (1440 px); telefon i ciemny motyw nie sprawdzane.

## 2026-11-22 (217) — Okazje: cena na tle widełek wyceny

- Na karcie okazji pasek pokazuje **cenę (czarna kropka) na tle widełek wyceny (zielone pasmo) i samej wyceny (kreska)** na jednej skali — od razu widać, jak daleko cena jest od wartości. Pozycje liczone w przeglądarce (strona nie dopuszcza stylów w atrybutach, więc przechodzą przez `data-*`); czytnik ekranu dostaje opis „Cena …, wycena … (…–…)”. Obejrzane w Edge na kopii bazy (1440 px).

## 2026-11-22 (216) — „Puls rynku”: pierwsze wykresy w aplikacji

- W „Dziś” trzy wykresy słupkowe z ostatnich 30 dni (dni warszawskie): **nowe oferty w skanach**, **oferty, które zniknęły** (sprzedane lub nieaktualne) i **ogłoszone okazje**. Każdy ma własną skalę (liczby różnią się o rzędy wielkości, więc nie ma wspólnej osi), dużą liczbę zbiorczą, średnią dzienną, podpowiedź po najechaniu (np. „11.11: 104”) i tabelę danych pod spodem. Kolory to stała paleta serii (niebieski, pomarańczowy, morski), działają w jasnym i ciemnym motywie. Na kopii Twojej bazy: 10 469 nowych ofert (wysokie słupki to dni dużych skanów, np. 3354 dnia 20.11, więc to rytm skanowania, nie napływ rynku — napis przy wykresie to mówi), 547 zniknęło (do 97 dziennie), 26 okazji ogłoszonych. Nowy endpoint `GET /api/activity?days=` (7–90 dni), tylko odczyt. Obejrzane w Edge (1440 px jasny i ciemny, telefon 390 px); `css-snapshot` i dotyk nie sprawdzane.

## 2026-11-22 (215) — Kolejka: trzy kolumny

- **Kolejka (od 1200 px):** po lewej boczny panel (stan automatycznej identyfikacji, pionowa lista kategorii z licznikami — Wszystkie, Szybkie, Do dodania, Bez ISBN…, wyszukiwarka ofert, „Więcej”), pośrodku lista ofert, po prawej szczegóły z paskiem „Zatwierdź / Odrzuć / Pomiń” widocznym bez przewijania. Zamiast trzech rzędów pigułek nad listą. Poniżej 1200 px układ bez zmian. Obejrzane w Edge na kopii bazy (1440 px); ciemny motyw, praca z klawiaturą i przewijanie długich list nie sprawdzane.

## 2026-11-22 (214) — Książki: boczny panel filtrów i wysuwany panel książki

- **Książki (od 1100 px):** wyszukiwarka, sortowanie, „Tylko niekompletne” i przełącznik Lista / Okładki / Etykiety są w bocznym panelu po lewej (przyklejonym przy przewijaniu), a lista lub galeria okładek zajmuje resztę. **Szczegóły książki wysuwają się jako panel z prawej** (780 px) nad przyciemnioną listą zamiast zastępować ją; klik w przyciemnione tło albo „← Wszystkie książki” zamyka panel, Wstecz w przeglądarce też. Esc zamyka panel (poza szufladą oferty, oknem dialogowym i polem formularza). Na tablecie 901–1099 px filtry zostają w poziomym pasku. Obejrzane w Edge na kopii bazy (1440 px).

## 2026-11-22 (213) — Rewolucja: zmiana STRUKTURY układu i przycisków (komputer)

- **Nawigacja na górze zamiast paska bocznego:** logo, sześć pozycji z ikonami i podpisami (aktywna = ciemna pigułka), Ustawienia i stan połączenia po prawej; treść ma pełną szerokość (do 1440 px). Poniżej tytuł widoku i wyszukiwarka. Telefon bez zmian (dolny pasek).
- **Akcje widoku jako pływający przycisk (FAB)** w prawym dolnym rogu („Dodaj książkę”, „Nowy skan”), zamiast wiersza nad treścią.
- **Okazje: filtry w bocznym panelu** (pionowa lista przełączników, sortowanie, „Przegląd”, licznik) obok galerii kart, od 1100 px. **Karta okazji:** „Kupiłem” to zielony główny przycisk, „Obejrzane / Odłóż / Nie dla mnie” to zwarty pasek segmentowy, a ocena (4 przyciski) jest zwinięta pod jednym „Oceń”.
- Wysokości paneli w Kolejce, Zestawach i Książkach przeliczone pod dwa paski u góry. Obejrzane w Edge na kopii bazy (1440 i 1280 px, telefon 390 px). Nie sprawdzone: tablet 901–1100 px, ciemny motyw po zmianie struktury, Okładki/Etykiety w katalogu, Skan i Ustawienia pod nową nawigacją, `css-snapshot`.

## 2026-11-22 (212) — Rewolucja wizualna: poprawki po przeglądzie

- Górny pasek znów ma półprzezroczyste tło z rozmyciem (bez tego przewijana treść przechodziła pod tytułem). Gradient hero jest ciemniejszy na końcu, a tekst na nim ma pełną jasność (kontrast ≥ 4,5:1 także w ciemnym motywie); białe pigułki na hero mają własny ciemnozielony tekst. Wyłączony przełącznik w ustawieniach ma obwódkę. Na telefonie i ekranach dotykowych małe przyciski i filtry mają 44 px; przy „zmniejsz ruch” karty nie unoszą się. Nagłówek formularza Łowcy jest prawdziwym nagłówkiem (czytnik ekranu), nie tekstem z CSS.

## 2026-11-22 (211) — Rewolucja wizualna, cz. 3: bez szeryfów, Rynek jako karty, telefon

- Jedna rodzina pisma w całej aplikacji (tytuły książek bez szeryfów). Indeks rynku jako karty z niebieskim paskiem. Pusty Zapas jako karta z przerywaną ramką. Telefon: liczniki katalogu w jednym przewijanym wierszu zamiast czterech linii. Ciemny motyw obejrzany na komputerze (Dziś, Okazje): gradientowe hero i karty z kolorowymi paskami działają.

## 2026-11-22 (210) — Rewolucja wizualna, cz. 2: szczegóły książki, etykiety, ustawienia

- **Szczegóły książki** mają nagłówek-hero (zielony gradient, duża okładka, tytuł 30 px). **Etykiety** to kolorowe kafle (zielony / niebieski / bursztynowy pasek). W **Ustawieniach** pola zaznaczenia są przełącznikami (jak w telefonie). Obejrzane w Edge na kopii bazy (1280 px); telefon, ciemny motyw i `css-snapshot` nie sprawdzane dla tych elementów.

## 2026-11-22 (209) — REWOLUCJA wizualna: nowy język wyglądu

- **Nowa warstwa wyglądu** (`app/styles/design.css`, ładowana ostatnia): tło z miękką, kolorową poświatą; **pływający, zaokrąglony panel boczny** (karta z cieniem, nie przyklejony pasek); wyszukiwarka i przyciski jako pigułki; **główny przycisk z zielonym gradientem i poświatą**; pola z miękkim pierścieniem fokusu; zakładki jako pigułki z ciemną aktywną; karty o promieniu 22–28 px z lekkim cieniem zamiast ramek.
- **Dziś** to centrum dowodzenia: na górze duże zielone **hero z liczbą decyzji** (88 px) i białym przyciskiem „Weryfikuj”, pod nim Plan dnia jako karty z kolorowym paskiem (zielony okazje, bursztynowy decyzje, niebieski szybkie książki) i kolorowymi licznikami, potem kafle liczb z dużymi cyframi.
- **Okazje** to **galeria kart**: duża okładka (108×156), ogromna kwota oszczędności, wiersz akcji pod spodem; dwie kolumny na komputerze, jedna na telefonie.
- **Łowca** to jeden duży formularz-hero z dużym polem ISBN i białym przyciskiem.
- Akcje widoku w górnym pasku są teraz od 1181 px szerokości. Ciemny motyw ma własne gradienty i akcenty.
- Obejrzane w Edge na kopii bazy (komputer 1200/1280 px, telefon 390 px w ciemnym motywie). Nie sprawdzone: pozostałe widoki w nowym stylu (Książki — szczegóły, Skan, Ustawienia, Kolejka dopracowane tylko częściowo), `css-snapshot`, prawdziwy dotyk. Stare reguły obszarów zostają pod spodem (nadpisywane); sprzątanie to osobny krok.

## 2026-11-22 (208) — Przebudowa wizualna: poprawki po przeglądzie

- Akcje widoku w górnym pasku („Dodaj książkę”, „Nowy skan”) są tylko od 1400 px szerokości i przypięte (nie znikają przy przewijaniu); na węższych ekranach wracają na swoje poprzednie miejsce, bo pasek nie miał dla nich miejsca (zmierzone: bez nachodzenia na tytuł i wyszukiwarkę przy 1400 i 1600 px). Kolumna stanu w liście książek dopasowuje się do długości etykiety; pigułki filtrów nie przesuwają się po zaznaczeniu i mają zapasowy znacznik fokusu.

## 2026-11-22 (207) — Przebudowa wizualna, etap 3: ciemny motyw

- Ciemny motyw dostał tę samą chłodną paletę co jasny (granatowo-grafitowe tła zamiast zielonkawych) i własne kolory panelu bocznego (po zmianie jasnego panelu ciemny motyw odziedziczyłby ciemny tekst na ciemnym tle). Obejrzane w Edge (Okazje, Książki, Dziś, Kolejka, 1280 px); telefon w ciemnym motywie i `css-snapshot` nie sprawdzane.

## 2026-11-22 (206) — Przebudowa wizualna, etap 2: lista książek, widok Skan

- **Błąd:** w widoku Skan (od 1100 px) lista źródeł zajmowała jeden wiersz siatki, więc jej wysokość spychała formularz skanu pod listę, a lewa kolumna zostawała pusta (widać to było na zrzutach sprzed przebudowy). Teraz formularz stoi obok listy źródeł, a „Ostatni skan” pod nimi.
- Lista książek: wiersz w jednym rzędzie — okładka (większa) i opis po lewej, liczby wydań i ofert w równych kolumnach po prawej, stan („Niezweryfikowane”) na końcu; tytuły w tej samej czcionce co reszta (bez szeryfów). Usunięte hacki z „padding-right: 110px” i nakładającymi się licznikami. Na telefonie liczby i stan są pod opisem.
- Przycisk „Dodaj książkę” i podobne akcje widoku w górnym pasku także w katalogu (wcześniej tylko „Dziś”).
- Obejrzane w Edge na kopii bazy (1280 px i 390 px). Nie sprawdzone: ciemny motyw, tryb handlowy, `css-snapshot`.

## 2026-11-22 (205) — Przebudowa wizualna, etap 1: paleta, panel boczny, okazje

- **Wygląd:** nowa, chłodna paleta (jasnoszare tło zamiast beżu, świeższa zieleń marki), większe zaokrąglenia, delikatniejsze cienie. Panel boczny jest jasny, z podpisami przy ikonach od 1181 px szerokości (wcześniej od 1441 px), aktywna pozycja to miękka pigułka zamiast paska. Ciemny motyw bez zmian kolorów (panel boczny w nim został ciemny).
- **Układ przycisków:** przyciski akcji widoku („Dodaj książkę”, „Nowy skan”) są w górnym pasku obok wyszukiwarki, a nie w osobnym wierszu nad treścią. Filtry Okazji to pigułki (zaznaczona = zielona z ✓) zamiast zwykłych pól wyboru; na telefonie jeden wiersz przewijany w bok. Okazja to karta: tytuł (do 2 linii), liczby po prawej, a pod spodem wiersz akcji — „Kupiłem” jako główny przycisk, „Obejrzane / Odłóż / Nie dla mnie” cicho, ocena po prawej.
- Obejrzane na kopii bazy w Edge (komputer 1280 px i telefon 390 px), bez błędów JS; ciemny motyw, `css-snapshot` i prawdziwy dotyk nie sprawdzane. Dalsze etapy: lista książek, przyciski i formularze, ciemny motyw.

## 2026-11-22 (204) — Telefon: większe przyciski obserwowania

- Na telefonie „Obserwuj sprzedawcę”, „Obserwuj” na karcie paczki, „Pokaż wszystkie” i „Pokaż też droższe” mają co najmniej 44 px wysokości. Tylko CSS; nie oglądane na prawdziwym dotyku, `css-snapshot` nie uruchamiany.

## 2026-11-22 (203) — Okazje: bez ofert, których dawno nie widać

- **Błąd:** oferta „dostępna”, której skan nie widział od ponad 14 dni (np. ze źródła, którego już nie skanujemy), nadal mogła być okazją. W kopii Twojej bazy były to 3 z 202 okazji (2 z Dedalus, 1 z Vinted). Teraz oferty niewidziane 14 dni nie wchodzą do okazji ani do ich alertów.

## 2026-11-22 (202) — Paczki: tylko tańsze niż wycena

- Lista „Paczki sprzedawców” pokazuje domyślnie tylko paczki tańsze niż wycena; droższe są pod przyciskiem „Pokaż też droższe” (z liczbą), a licznik w nagłówku liczy tańsze. Na kopii Twojej bazy wszystkie 21 paczek były droższe niż wycena, więc lista była samym szumem. Dane z serwera bez zmian. Nie oglądane w przeglądarce po zmianie.

## 2026-11-22 (201) — Sprawdzian wycen: gdzie wycena myli się najbardziej

- „Jak trafne są wyceny” ma dwie dodatkowe tabele: według wartości samej wyceny (do 15, 15–30, 30–60, od 60 zł) i według tego, czy wycenę wspierała potwierdzona sprzedaż. Na kopii Twojej bazy (163 próby): wyceny oparte na potwierdzonej wcześniejszej sprzedaży trafiają w pas 0,8–1,2 w 59% przypadków, bez niej w 31% (105 prób). Wyceny poniżej 15 zł są najbardziej rozrzucone: w pasie tylko 4% (23 próby), a ceny sprzedaży to średnio 1,46× wyceny. Podział po cenie, za jaką książka się sprzedała, byłby błędny (wybiera po wyniku, więc tanie sprzedaże zawsze wyglądałyby na przewartościowane), dlatego tabela idzie po wycenie. Sprawdzone też, że współczynnik ceny ofertowej (obecnie 0,9) jest blisko optimum na tych danych (0,8–1,0 daje medianę 1,08–0,95, w pasie 36–42%); nic w liczeniu wyceny nie zmieniono. Tylko odczyt.

## 2026-11-22 (200) — Pierwszy przegląd na kopii bazy; Paczki: „drożej o”

- Nowe ekrany obejrzane na kopii Twojej bazy (Okazje z „Prawie okazje”, Paczki, Rynek z „Oknem przewagi” i sprawdzianem wycen, Zapas; komputer i telefon 390 px): bez błędów JS. **Błąd:** paczka sprzedawcy droższa niż wycena pokazywała „oszczędność -2,00 zł”; teraz „drożej o 2,00 zł” (w kopii wszystkie 21 paczek są droższe niż wycena). Wyniki z kopii: „Prawie okazje” 15 ofert (709 zaobserwowanych obniżek w całej bazie; ale tylko 2,2% ofert Vinted kiedykolwiek obniżyło cenę, 6,6% wśród starszych niż 14 dni — sygnał jest słaby), „Okno przewagi” za mało danych (26 okazji, 17 bez czasu wystawienia), sprawdzian wycen: mediana ceny sprzedaży do wyceny 1,03, ale w pasie 0,8–1,2 tylko 41% ofert (wysoka pewność 76%, średnia 41%, niska 31%).

## 2026-11-22 (199) — Okazje: „Prawie okazje” (po zwykłej obniżce)

- Pole „Prawie okazje (po zwykłej obniżce)” w Okazjach pokazuje oferty, które nie są jeszcze okazją, ale byłyby nią po obniżce takiej, jaką sprzedawcy zwykle robią (mediana wszystkich obserwowanych obniżek z historii cen; potrzeba co najmniej 30 takich zdarzeń, podpowiedź nie schodzi poniżej 0,6 ceny). Tylko oferty wiszące co najmniej 14 dni albo już raz obniżone; przy ofercie: „obniżona 2 razy, ostatnio −15%; po zwykłej obniżce (ok. 28 zł) byłaby okazją”. To podpowiedź do własnej propozycji ceny, nie cena docelowa; nie jest to alert ani zmiana rankingu okazji (osobna lista, domyślnie ukryta). Nie oglądane w przeglądarce ani na prawdziwych danych; na kopii Twojej bazy zmierzono: obniżyło cenę 2,2% ofert Vinted (6,6% wśród starszych niż 14 dni), więc lista jest wąska (ok. 15 ofert).

## 2026-11-22 (198) — Okazje: „zwykle odrzucasz”

- Gdy z ostatnich 90 dni odrzucasz okazje tego samego wydawcy lub sprzedawcy wyraźnie częściej, niż kupujesz (co najmniej 8 decyzji, np. 12 z 14; 3 z 3 nie wystarcza), okazja dostaje znacznik „zwykle odrzucasz: wydawca X (12 z 14)”. Pole „Ukryj zwykle odrzucane” (domyślnie wyłączone) chowa je z listy. Zakupy w Zapasie i oceny „dobra” liczą się jako głosy przeciw. Znacznika nie dostają oferty z Twoim celem „Kupuję do” ani od obserwowanego sprzedawcy; kolejność okazji bez zmian. Tylko znacznik — żadne reguły wyciszania nie powstają same. Nie oglądane w przeglądarce ani na prawdziwych danych; nie sprawdzono na kopii bazy, czy odrzucenia skupiają się na kilku cechach (jeśli są rozproszone, znacznik prawie nigdy się nie pojawi).

## 2026-11-22 (197) — Okno przewagi

- W „Rynku” zwijana sekcja „Okno przewagi”: mediana minut od wystawienia oferty do ogłoszenia okazji oraz czas życia okazji (połowa i 75% tych, które zniknęły). Oferty wciąż aktywne są liczone osobno (czas życia „co najmniej”), oferty bez czasu wystawienia też; poniżej 30 okazji „za mało danych”. Tylko odczyt, bez migracji i bez żądań; nie zmienia snajpera ani rankingu. Nie oglądane w przeglądarce ani na prawdziwych danych — nie wiadomo jeszcze, czy ogłoszone okazje mają wypełniony czas wystawienia.

## 2026-11-22 (196) — Obserwowany sprzedawca

- „Obserwuj sprzedawcę” przy okazji i „Obserwuj” na karcie paczki (migracja 147). Oferta obserwowanego sprzedawcy trafia do listy Okazji już wtedy, gdy jest poniżej dolnej granicy wyceny, choćby mniej niż o 20% i 5 zł (tylko na tej liście: alerty snajpera, plan dnia, statystyki fraz i eksport mają zwykłe progi), z plakietką „obserwowany”; pole „Tylko od obserwowanych sprzedawców” filtruje listę. Obserwacja nie zmienia kolejności innych okazji i nie wysyła żadnych żądań — widać tylko oferty, które skan i snajper i tak pobrały. Oferta bez id sprzedawcy nie ma przycisku. Nie oglądane w przeglądarce; nie zmierzono, czy obserwowanie ma sens (czy sprzedawcy z okazjami wystawiają kolejne) — to wymaga kopii Twojej bazy.

## 2026-11-22 (195) — Zapas: co przyniosło towar

- „Kupiłem” zapisuje teraz, jaka fraza i który sprzedawca przyniósł ofertę (zrzut w sztuce, więc zostaje, gdy oferta zniknie; migracja 146, starsze sztuki uzupełnione z oferty, o ile jeszcze istnieje). W Zapasie zwijana sekcja „Co przyniosło towar”: frazy i sprzedawcy z liczbą kupionych, sprzedanych i medianą dni do sprzedaży; poniżej 5 sztuk w grupie „za mało danych”, bez kwot. Oferta znaleziona kilkoma frazami liczy się do pierwszej z jej listy w chwili „Kupiłem”. Nie oglądane w przeglądarce ani na prawdziwych danych; wartość pojawi się po kilku tygodniach używania Zapasu.

## 2026-11-22 (194) — Etykiety: bez martwych filtrów; większe przyciski na dotyk

- W widoku katalogu **Etykiety** znikły sortowanie, „Tylko niekompletne” i „Filtry katalogu” (nic tam nie robiły); zostaje wyszukiwarka. Na urządzeniach bez myszy przyciski „×” i etykiety przy książkach mają 44 px (było 28), a menu etykiet jest przesunięte, żeby ich nie zakrywać. Tylko CSS; nie oglądane w przeglądarce ani na prawdziwym dotyku, `css-snapshot` nie uruchamiany.

## 2026-11-22 (193) — Okładki: przeciąganie i poprawka kolejności etykiety

- **Błąd:** w widoku Okładki z wybraną etykietą książki szły alfabetycznie zamiast w kolejności etykiety, jeśli nazwa etykiety zawierała małą literę „s” (np. „Kroniki szeptów”) — nazwa była źle normalizowana (błąd z wpisu 191). **Błąd:** przełączenie z Listy na Okładki nie odświeżało listy, więc po wyborze etykiety w Liście zostawała stara kolejność. Oba naprawione, z testem.
- **Okładki:** przy wybranej etykiecie przeciągnij okładkę na inną, aby **zamienić je miejscami** (zapis w kolejności etykiety, z „Cofnij”). Klawiatura: Ctrl+←/→ na okładce; telefon: przyciski ←/→; każda okładka ma numer miejsca, zmiany ogłasza czytnik ekranu. Gdy przeciąganie jest wyłączone (brak etykiety, inne sortowanie, aktywne filtry), nad okładkami jest zdanie wyjaśnienia. Działa tylko, gdy załadowana jest cała etykieta.
- **Etykiety:** w liście etykiet i wewnątrz etykiety jest „Układaj okładki” (otwiera katalog w widoku Okładki z tą etykietą). Lista książek etykiety z ↑↓ i przeciąganiem zniknęła; numer tomu i usuwanie książki z etykiety są w zwiniętej sekcji „Książki i numery tomów”, reszta (nazwa, „Ułóż według tomów”, Rynek, cel zbiorczy, dodawanie) bez zmian. Sprawdzone w Edge na izolowanej bazie (przeciąganie, klawiatura, cofnięcie, błąd zapisu, emulacja dotyku 390 px); prawdziwy dotyk, czytnik ekranu i `css-snapshot` nie. Przycisk „Układaj okładki” na liście etykiet wygląda na luźno przypięty pod kartą.

## 2026-11-22 (192) — Poprawki układu na telefonie (po audycie w przeglądarce)

- Nowe ekrany obejrzane po raz pierwszy na danych testowych (telefon 390 px i komputer 1280 px, jasny i ciemny motyw; ok. 100 zrzutów). **Błąd:** zakładki Okazji („Snajper”) były ucięte — teraz zawijają się do drugiego wiersza. **Błąd:** tabela „Jak trafne są wyceny” wystawała poza ekran — teraz przewija się w panelu. **Błąd:** pasek sum w Łowcy z „Kupiłem zaznaczone” chował się pod dolnym paskiem nawigacji (poprawka nie oglądana w działaniu). **Błąd:** długa etykieta przy książce nachodziła na liczbę wydań i ofert. Zapas: znacznik obniżki wyróżniony kolorem, tytuł sztuki wyrównany. Telefon: linki planu dnia i „ogłoszenie ↗”, „Obniżyłem cenę” i podsumowania „bez legalnego dostępu” oraz „Centrum skanowania” mają co najmniej 44 px. Koniec z błędem 404 przy ładowaniu ikony strony.
- Nie naprawione: przyciski „×” i etykiety przy okładkach na telefonie mają 28 px; w trybie Etykiety katalog nadal pokazuje filtry listy, które tam nic nie robią. Porównanie stylów (`css-snapshot`) przejrzano tylko częściowo (pierwsze 60 różnic, wszystkie w zmienionych selektorach); ciemny motyw i tryb handlowy poza zakresem. Karta „Ostatnie 7 dni” była zwinięta, więc jej zawartości nie obejrzano.

## 2026-11-22 (191) — Okładki sortowane według tomów etykiety

- W widoku **Okładki**, gdy w filtrach wybrana jest etykieta, książki układają się w kolejności tej etykiety (tom 1, 2, 3 — tak, jak ułożyłeś je w Etykietach), a nie alfabetycznie. W liście „Sortowanie katalogu” jest też opcja **Kolejność etykiety (tomy)** do ręcznego wyboru (działa także w widoku listy). Wybranie innego sortowania ręcznie zostaje; nowa etykieta zaczyna znów od własnej kolejności. Bez wybranej etykiety (albo przy „Bez etykiety”) opcja działa jak A–Z. Nie oglądane w przeglądarce.

## 2026-11-21 (190) — Poprawki Przeglądu okazji i backtestu wycen

- Komunikaty akcji w „Przeglądzie” (także błędy i „Nie ma czego cofać”) są widoczne jako toast i nie są zamazywane opisem kolejnej karty. Akcja kończąca się po zamknięciu i ponownym otwarciu Przeglądu nie psuje nowej kolejki. Po wyborze etykiety fokus wraca na panel, Esc działa także z listy etykiet, skróty milczą przy otwartej szufladzie oferty. **Błąd:** backtest wycen czytał historię cen wszystkich ofert i liczył się w kółko; teraz bierze tylko wydania ze sprzedażą w oknie, szuka cen binarnie i jest cache'owany do minuty (3000 ofert: 174 → 101 ms, wynik bez zmian). **Błąd:** oferta sprzedana lub niedostępna bez czasu zmiany liczyła się jako żywa cena; teraz jest pomijana. **Błąd:** profil snajpera zapisany starą metodą jest przeliczany przy najbliższym skanie, nie dopiero po dobie.

## Starsze wpisy

- Wpisy 26–189 (2026-11-10 – 2026-11-21): [docs/archive/CHANGELOG-do-2026-11-21.md](docs/archive/CHANGELOG-do-2026-11-21.md).
- Wpisy 1–25 (do 2026-11-09): [docs/archive/CHANGELOG-do-2026-11-09.md](docs/archive/CHANGELOG-do-2026-11-09.md).
