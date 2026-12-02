# BookFlip – Vinted Enhanced

Prywatne rozszerzenie Chrome/Edge. Nie wymaga publikacji w sklepie ani konta.
Korzysta z lokalnego BookFlip. Po sparowaniu tokenem wybrane akcje zapisują stan
Twojej kolekcji w BookFlip.
Sprawdzian na żywym Vinted w Chrome i Edge opisuje [lista kontrolna](CHECKLIST.md).

## Skróty klawiaturowe (0.14)

- **Alt+Shift+B** zwija lub rozwija panel oferty albo pasek listy.
- **Alt+Shift+N** przewija listę do kolejnej sprawdzonej oferty brakującego tomu.
  Gdy po drodze są karty czekające na sprawdzenie, przewiń listę i spróbuj ponownie.
- Skróty można zmienić w ustawieniach skrótów rozszerzeń przeglądarki. Raport „i”
  pokazuje lokalne liczniki poleceń dostarczonych do karty Vinted.

## Instalacja

1. Uruchom BookFlip na domyślnym adresie `http://127.0.0.1:4317`.
2. Otwórz `chrome://extensions` (lub `edge://extensions`).
3. Włącz tryb deweloperski, wybierz „Załaduj rozpakowane” i wskaż katalog
   `extension` w tym repozytorium.
4. Otwórz ogłoszenie na polskim Vinted. Panel pojawi się w prawym dolnym rogu.

### Stały identyfikator (od 0.5.1)

Manifest ma pole `key`, więc rozszerzenie zawsze dostaje ten sam identyfikator,
niezależnie od katalogu i komputera:

`cgdopfjjkbcgiaekpmgediafpakiplaf`

BookFlip domyślnie pozwala temu identyfikatorowi odczytywać dane przez ustalone
trasy GET. Akcje zapisu wymagają osobnego parowania tokenem.
Wymagana jest przeglądarka w wersji co najmniej 103 (`minimum_chrome_version`).
Klucz prywatny pary nie jest w repozytorium i nie jest potrzebny (nie publikujemy
w sklepie).

Zmienną `BOOKFLIP_EXTENSION_ID` ustawiasz tylko wtedy, gdy ładujesz inną kopię
rozszerzenia (np. bez pola `key`). Poprawna wartość zastępuje domyślny
identyfikator, a inna (np. `off`) wyłącza parowanie. Jeśli serwer zwraca 403, w jego
logu jest linia z gotowym ustawieniem „BOOKFLIP_EXTENSION_ID=…” (raz na proces i
identyfikator).

PowerShell (w katalogu repozytorium, podstaw rzeczywisty identyfikator):

```powershell
$env:BOOKFLIP_EXTENSION_ID = 'IDENTYFIKATOR_ROZSZERZENIA'
npm start
```

Linux/macOS: `BOOKFLIP_EXTENSION_ID=IDENTYFIKATOR_ROZSZERZENIA npm start`.

## Panel oferty

- Rozpoznanie ID oferty z adresu strony, odczyt istniejącej wyceny BookFlip.
- Cena z widocznego pola Vinted, osobno cena zapisana i czas obserwacji BookFlip.
- Ręczna analiza ISBN i opcjonalnie ceny poprzez istniejący endpoint Łowcy.
- Obsługa nieznanej oferty, niedostępnego silnika i nawigacji bez przeładowania.

Wtyczka nie wykonuje własnych zapytań do Vinted, nie kupuje i nie wysyła
wiadomości. Od 0.8.0 zapisuje w BookFlip tylko dwie szybkie akcje (sekcja
„Parowanie i szybkie akcje (0.8)”). ID oferty jest przekazywane wyłącznie
do lokalnego BookFlip. Pierwsza wersja obsługuje tylko lokalny port 4317,
nie Tailscale. Nie przypisuje automatycznie ofert do wydań.
Wycena ISBN dotyczy wskazanego wydania, nie gwarantuje identyfikacji oferty.
Prywatne użycie nie zwalnia z przestrzegania warunków Vinted.

## Listy ofert (0.2)

Na stronie głównej oraz stronach katalogu, profilu i ulubionych widoczne karty otrzymują wycenę
z lokalnej bazy. Przeglądarka wysyła partie do 8 ID (API przyjmuje do 20), cache trwa 2 minuty,
a po błędzie obowiązuje 30 sekund przerwy. Nie ma dodatkowych zapytań do Vinted.
Filtr wyróżnia, ale nie ukrywa kart, aby nie utracić nieznanych ofert.
Okazja oznacza cenę widoczną na Vinted do 75% wyceny i co najmniej 10 zł różnicy,
przy średniej/wysokiej pewności. Wiek obserwacji nie ma znaczenia (od 2026-12-01):
karta ocenia cenę ze strony, a bez widocznej ceny pokazuje „Sprawdź cenę na stronie”.
Od 0.15.0 cała karta ma ramkę w kolorze oceny: niebieska — diamentowa okazja (co najmniej
20 zł i połowa wyceny poniżej), zielona — okazja, czerwona — cena zbliżona lub powyżej wyceny,
szara — brak pewnej oceny. Przy okazji plakietka podaje „X zł poniżej wyceny”.
„Sprzedana wg bazy” pojawia się tylko wtedy, gdy nie widać ceny na stronie. Zestawy nie są
wyceniane jako pojedyncze książki. Po aktualizacji przeładuj rozszerzenie i kartę.

## Identyfikacja nowych ofert (0.3)

- Przy braku oferty lub jej przypisania panel sprawdza widoczny tytuł i
  oznaczone ISBN w opisie. ISBN jest weryfikowany sumą kontrolną.
- Sprzeczne numery, niezgodność tytułu oraz podejrzenie zestawu nie dają
  pewnego dopasowania. Tytuł bez ISBN daje wyłącznie sugestie katalogowe.
- Wyświetlane są maksymalnie 5 możliwych wydań z danymi bibliograficznymi
  i dostępnymi wycenami. Duża lub niejednoznaczna grupa nie dostaje
  automatycznej wyceny na karcie.
- Karty nowych ofert mogą pokazać orientacyjną wartość sugestii wydania,
  jeśli opis alternatywny zdjęcia dostarcza użyteczny tytuł. Taka karta
  nigdy nie dostaje zielonego oznaczenia okazji na podstawie sugestii.
- Dopasowanie używa lokalnego indeksu tytułów (cache 60 s), bez połączeń
  z zewnętrznymi katalogami, bez zapisu i bez pobierania dodatkowych stron.
- Zawsze sprawdź konkretny egzemplarz przed zakupem.

## Analiza zakupu i sprzedaży (0.4)

- Panel odczytuje jednoznaczną widoczną cenę w PLN. Gdy pole jest niedostępne albo
  występują sprzeczne ceny, wpisz kwotę ręcznie. Cena z Vinted zasila kalkulator,
  a zapis BookFlip pozostaje dostępny obok wyceny.
- Kalkulator odejmuje cenę zakupu, dostawę i ochronę oraz koszty sprzedaży od
  oczekiwanej ceny odsprzedaży. ROI to zysk podzielony przez całkowity koszt.
  Wycena BookFlip jest edytowalną propozycją ceny odsprzedaży.
- Na listach można wyróżniać oferty według ceny maksymalnej i minimalnej
  różnicy względem wyceny. Ustawienia zapisują się lokalnie w rozszerzeniu.
  Ranking pokazuje do 10 okazji na załadowanych
  kartach, według różnicy ceny i wyceny, przed kosztami. Niezgodność odczytanej
  ceny ze stanem BookFlip wyklucza kartę z rankingu do aktualizacji danych.
- Przycisk **Analizuj szafę** działa na profilu sprzedawcy. BookFlip analizuje
  do 500 ostatnio widzianych kwalifikujących się ofert tego sprzedawcy,
  pokazuje 20 najlepszych i proponuje do 10 różnych wydań o największej
  dodatniej różnicy względem wyceny. Suma nie uwzględnia rabatów ani wysyłki.
- Wybierz lokalne zdjęcie okładki lub kodu kreskowego. Odczyt odbywa się
  w przeglądarce. Detektory kodów i OCR zależą od wersji przeglądarki
  oraz systemu. Przy braku detektora można wkleić wynik OCR albo wpisać ISBN.
  Do BookFlip trafia tekst po kliknięciu wyszukiwania. Sprawdź sugestię w katalogu.
- Asystent tworzy edytowalny szkic do skopiowania z tytułem, ISBN, stanem
  i proponowaną ceną. Uzupełnij stan egzemplarza i sprawdź ISBN przed użyciem.

## Kolekcja w panelu i na kartach (0.5)

- Panel oferty ma blok „Kolekcja” (tryb „Mój”): brakuje Ci tomu, masz go (ze
  stanem egzemplarza), tom jest w drodze albo go pomijasz; przy brakującym tomie
  pokazuje „Kupuję do” i porównuje je z ceną widoczną na stronie.
  „Lepszy egzemplarz niż Twój?” pojawia się tylko, gdy znany jest i stan oferty
  (zapisany w BookFlip), i stan Twojego egzemplarza, a oferta jest ściśle lepsza.
- Podstawą jest dopasowanie oferty do wydania albo ISBN z opisu (suma kontrolna,
  zgodność tytułu). Samo dopasowanie po tytule jest wyraźnie oznaczoną sugestią
  i nie pokazuje ani limitu ceny, ani „lepszego egzemplarza”.
- Karty na listach dostają dopisek „brakuje w kolekcji”, „masz” lub „w drodze”
  tylko przy pewnym dopasowaniu oferty (partia kart, bez dodatkowych żądań).
- Trasa `GET /api/extension/collection` jest tylko do odczytu i jest na liście
  tras sparowanej wtyczki. Zapis do Kolekcji z wtyczki dochodzi dopiero w 0.8.

## Odporność i diagnostyka (0.5.1)

- **Kanarek selektorów:** na liście (katalog, profil, ulubione) z co najmniej dwoma
  odnośnikami do ofert, gdy parser nie rozpoznał żadnej karty przez 3 sekundy, pasek
  pokazuje „Wtyczka nie rozpoznaje kart — Vinted mógł zmienić układ.”.
- **Komunikaty błędów:** osobno brak odpowiedzi w 10 s, odpowiedź, której nie da się
  odczytać (JSON) i brak połączenia z BookFlip. Ręczna cena w panelu jest sprawdzana
  przed wysłaniem (format, zero, wartość ujemna, powyżej 99 999,99 zł).
- **Wydajność list:** cena strony jest czytana raz na kartę, plakietki są rysowane
  tylko dla kart w pobliżu widoku, filtry mają 200 ms opóźnienia, a obserwator DOM
  reaguje na zmiany `href` tylko w odnośnikach do ofert.
- **Po przeładowaniu rozszerzenia** stara karta z osieroconym skryptem sama usuwa
  pasek i plakietki (odśwież kartę, aby wrócić do działania).

## Lista zakupowa, popup i plakietka „w Twojej cenie” (0.6)

- **Karty list:** gdy książka z karty jest pewnie brakującym tomem z limitem „Kupuję do”, a **widoczna** cena jest nie wyższa, karta zaczyna się od „★ W Twojej cenie (do X zł)” na wyraźnym żółtym tle — w Kolekcji okazją jest brakujący tom, nie rabat. Bez widocznej ceny (jeszcze się nie wczytała) wtyczka niczego nie twierdzi; cena oferty nie zawiera dostawy.
- **Filtr „Wyróżnij brakujące tomy”** na pasku list: obrysowuje karty brakujących tomów, niczego nie ukrywa i nie przyciemnia. Pasek pokazuje też liczbę „brakuje w kolekcji”.
- **Popup** (ikona wtyczki): do 10 brakujących tomów, kolekcje najbliższe skompletowania najpierw, z limitem „Kupuję do”, najtańszą ofertą z bazy i linkiem **Szukaj na Vinted** (tytuł + nazwisko autora, nigdy ISBN). Link otwiera się dopiero po Twoim kliknięciu w nowej karcie; wtyczka niczego z Vinted nie pobiera. Książka będąca tomem dwóch kolekcji albo już posiadana w innej jest na liście raz.
- **Odznaka** na ikonie: liczba brakujących tomów z ofertą w bazie w cenie ≤ „Kupuję do”. Odświeżana przy starcie przeglądarki, co 15 minut (uprawnienie `alarms`) i przy otwarciu popupu — jedno lokalne GET. Gdy BookFlip nie działa, odznaka jest pusta; „!” oznacza odmowę parowania (403).
- **Wydanie nie-polskie** nie dostaje „brakuje” ani werdyktu limitu (jak alarmy Kolekcji): panel pisze „Inne wydanie (język: …)”. Książka wypełniająca kilka tomów jednej kolekcji, z których część masz, jest „masz część tomów”, nie „masz”.
- Trasa `GET /api/extension/shopping` jest tylko do odczytu i na liście tras sparowanej wtyczki. Po aktualizacji przeładuj rozszerzenie (nowe uprawnienie `alarms` i popup).
- Błędna wartość `BOOKFLIP_EXTENSION_ID` (nie `off` i nie 32 litery a–p) daje jednorazowe ostrzeżenie w logu serwera.

## „Taniej u…” i rozkład cen wydania (0.7)

- Gdy wydanie oferty jest pewne (przypisanie oferty w BookFlip albo ISBN z opisu
  z sumą kontrolną, dokładnie jedno wydanie; nigdy sam tytuł), panel pokazuje do
  3 tańszych ofert tego wydania z katalogu: cena, źródło, „widziana … temu” i
  odnośnik, który otwierasz sam. To zapisane ceny — sprawdź aktualną. Pomijane są
  oferty sprzedane i niedostępne, zestawy i ceny od 10 000 zł. Gdy nic nie jest
  tańsze od ceny widocznej na stronie: „Najtańsza znana oferta tego wydania”.
- Jedna linia „Ceny w bazie: n ofert, min–max, mediana” ze wszystkich zapisanych ofert
  wydania (także sprzedanych), bez okna czasowego. Bez krzywej i bez słowa „trend”.
- Popup: kliknięcie tytułu otwiera BookFlip (Kolekcja), a wiersz z ofertą w Twojej
  cenie ma link „Otwórz ofertę” do tej oferty (dowolne źródło z katalogu).
- Trasa `GET /api/extension/edition-market`: tylko odczyt, zero żądań wtyczki do
  Vinted, na liście tras sparowanej wtyczki.
- Po aktualizacji przeładuj rozszerzenie i kartę. Poprawka z 0.6.0: link „Szukaj
  na Vinted” zamieniał każde „s” na spację.

## „Ten sprzedawca ma jeszcze N Twoich braków” (0.9)

- Panel oferty: aktywne oferty tego samego sprzedawcy z katalogu, pewnie dopasowane do brakujących tomów Twoich kolekcji (tylko wydania polskie, bez zestawów i sprzedanych), do 5 pozycji z ceną, tomem i linkiem, suma cen i „w Twojej cenie” przy tych w limicie „Kupuję do”. To zapisane ceny — sprawdź aktualne. Książka z dwóch kolekcji liczy się raz; otwarte ogłoszenie nie liczy się do „jeszcze”.
- Sprzedawca pochodzi z bazy (oferta znana) albo z jedynego odnośnika `/member/ID` widocznego na stronie (odczyt DOM, bez żądań); baza ma pierwszeństwo.
- Profil sprzedawcy: w pasku „N Twoich braków u tego sprzedawcy”. Popup: „Sprzedawcy z wieloma Twoimi brakami” (3, od 2 braków) z linkiem do profilu.
- Trasy `GET /api/extension/seller-gaps` i `GET /api/extension/gap-sellers`: tylko odczyt, zero żądań wtyczki do Vinted. „Ustaw Kupuję do” jest odrzucane i ukryte dla ogłoszenia wypełniającego kilka tomów jednej kolekcji.

## Proponowany „Kupuję do”, „Dodaj do kolekcji” i paczka kończąca kolekcję (0.10)

- Brakujący tom bez limitu: obok „Ustaw Kupuję do <cena ogłoszenia>” jest „Ustaw Kupuję do <mediana z bazy>” (≥ 3 zapisane oferty wydania, bez okna czasowego, w dół do pełnych zł). Wtyczka wysyła tylko `basis: "median"`, kwotę liczy serwer (`limitProposal` w `extension-market.mjs`); `GET /api/extension/edition-market` zwraca ją jako `limitProposal`.
- „Dodaj do «X»” (od 0.11 bez numeru tomu na etykiecie; akcja `adopt` w `POST /api/extension/action`, z `collectionId`): tylko dla pewnej książki (dopasowanie oferty lub ISBN, wydanie polskie), która nie jest tomem żadnej kolekcji, a pasuje do kolekcji (`collectorFitsOfWork`); serwer sam wylicza kandydatów, zapis przez `adoptWork`. `GET /api/extension/collection` zwraca wtedy `{status:'none', fits:[…]}`.
- „Kupując N tomów u tego sprzedawcy kończysz «X»”: `completes` w `seller-gaps` i `gap-sellers`.
- Podpowiedź sprzedawcy ze strony (`sellerFromLinks`): jeden profil w bloku sprzedawcy, nie w menu/komentarzach; odpowiedź ma `sellerBy: "page"`, gdy oferta jest nieznana.

## Kolejka paczki (0.11)

- **Cała paczka:** w panelu ogłoszenia i na pasku profilu przycisk „Kupione — w drodze: cała paczka (N tomów)”, gdy sprzedawca ma w katalogu co najmniej dwie oferty z Twoimi brakami (`bundle` w `seller-gaps`: `offerIds` do 10, `volumes`; oglądane ogłoszenie jest w paczce jako pierwsze). Wymaga sparowania i potwierdzenia w panelu: pierwsze kliknięcie pyta, drugie wysyła jedno żądanie (`POST /api/extension/action`, `action: "ordered_bundle"`, `sellerId`, `offerIds`).
- Serwer (`orderBundle` w `extension-actions.mjs`) sprawdza każdą ofertę osobno: ten sam `seller_id`, oferta aktywna i kupowalna (te same reguły co „braki u sprzedawcy”), pewne dopasowanie (aktywne przypisanie, wydanie polskie, nie zestaw), tom nadal brakuje; zapisuje w jednej transakcji (`markVolumesOrdered`) i zwraca `saved` oraz `rejected` z powodem (`UNKNOWN_OFFER`, `OTHER_SELLER`, `NOT_ACTIVE`, `NOT_CERTAIN`, `ALREADY`, `DUPLICATE_VOLUME`, `TOO_MANY`). Powtórzone żądanie nic nie zmienia (`ALREADY`). Więcej niż 10 ofert albo błędne ID to 400.
- **Popup:** sprzedawcy z `completes` są na górze (także z jednym brakiem); sekcja „Dokup do mety” (`finish` w `gap-sellers`) — kolekcje, którym brakuje 1–2 tomów, a wszystkie ma jeden sprzedawca, z sumą cen ofert.
- **Karty list:** dopisek „kończy «X»” (`finishes` w `/api/extension/cards`, tylko dla aktywnych, pewnie brakujących książek; do 20 sprzedawców na partię).
- Poprawki po przeglądzie 0.10.0: propozycja „Kupuję do” liczy z ofert dostępnych, niepotwierdzonych i sprzedanych, bez oglądanej oferty; akcja `limit` zwraca zapisaną kwotę (`price`); „Dodaj do «X»” bez numeru tomu; tekst „Kupując ten i jeszcze N tomów…” przy oglądanym ogłoszeniu w paczce.

## Diagnostyka i selektory (0.11.1)

- Wszystkie selektory i wzorce strony Vinted są w `selectors.js` (ładowany jako pierwszy
  skrypt treści). Gdy Vinted zmieni układ, to jedyny plik do poprawienia.
- Małe „i” w panelu oferty i na pasku list kopiuje raport: wersja wtyczki, typ strony,
  liczba trafień każdego selektora (0 tam, gdzie powinny być trafienia, to „podejrzany”),
  połączenie z BookFlip (ok / 403 / brak połączenia / przekroczony czas), sparowanie
  i kanarek układu. Raport nie zawiera treści strony, tytułów, cen, ID ofert ani tokena.
  Gdy przeglądarka zablokuje schowek, tekst pojawia się zaznaczony do skopiowania.
- Lista kontrolna do przejścia na żywym Vinted w Edge: [CHECKLIST.md](CHECKLIST.md).
- Poprawki po przeglądzie 0.11.0: drugie kliknięcie „cała paczka” działa dopiero po
  700 ms od pierwszego; na ogłoszeniu paczka musi zawierać oglądaną ofertę; „kończy «X»”
  na kartach tylko dla ofert z listy sprzedawcy (dostępne, bez „złe dopasowanie”),
  z pamięcią podręczną na 60 s.

## „W drodze” i „Dotarło” (0.13.0)

- Popup ma na górze sekcję „W drodze (N)”: książki, które oznaczyłeś jako kupione (egzemplarz
  „w drodze”), od najstarszej, z liczbą dni („w drodze od 5 dni”). Książka z dwóch kolekcji to
  jeden wiersz. Dane: `GET /api/extension/in-transit` (tylko odczyt, `extensionTransit`).
- „Dotarło” przy książce i „Dotarło wszystko” (pierwsze kliknięcie pyta, drugie — najwcześniej
  po 700 ms — wysyła) wysyłają jedno żądanie `POST /api/extension/action` z `action: "received"`
  i listą ID egzemplarzy z listy serwera. Serwer sprawdza każdy egzemplarz (nadal „w drodze”),
  zmienia go na „mam” tą samą funkcją co przycisk „Dotarła” w aplikacji (`updateCopy`), wszystko
  w jednej transakcji; odpowiedź ma `saved` i `rejected` (`ALREADY`, `UNKNOWN_COPY`). Powtórzenie
  niczego nie zmienia. Stan, cena i data nie pochodzą z wtyczki. Wymaga sparowania; bez niego
  popup pokazuje listę bez przycisków.
- Gdy najstarsza przesyłka czeka dłużej niż 14 dni, sekcja pisze „Najstarsza czeka od N dni —
  sprawdź przesyłkę”. To tylko informacja: nic nie blokuje i nie zmienia odznaki.
- Ikony wtyczki (16/32/48/128 px, `extension/icons/`, generator `scripts/extension-icons.mjs`)
  są w manifeście i w powiadomieniach.
- Poprawki po przeglądzie 0.12.0: stan powiadomień zapisywany przed `notifications.create`, jeden
  odświeżacz naraz; odcisk kolekcji dla „kończy «X»” widzi też serie i podmienione werdykty, a
  pamięć podręczna ma limit 200 sprzedawców; nazwy sond kanarka są wspólną stałą
  (`PROBE_NAMES`); strażnik: `options.js` używa tokena tylko do zapisu i usunięcia.

## Powiadomienia (0.12.0)

- Uprawnienie `notifications`. Przy tym samym odświeżeniu co odznaka (start przeglądarki,
  co 15 minut) wtyczka sprawdza, czy na liście zakupowej pojawiła się **nowa** oferta
  brakującego tomu w cenie ≤ „Kupuję do” (klucz: ID oferty w BookFlip; serwer zwraca je
  w polu `deals` odpowiedzi `shopping`). Jedno zbiorcze powiadomienie systemowe:
  „2 nowe oferty w Twojej cenie: «Tom 1», «Tom 2» — zapisana cena, sprawdź aktualną”.
  To cena zapisana przez BookFlip przy skanie, nie sprawdzenie na żywo.
- Pierwsze odświeżenie (brak zapisanego stanu) tylko ustala stan — bez powiadomienia.
  Stan „już widziane” (ostatnie 500 ID) jest w `chrome.storage.local`; ta sama oferta nie
  powiadamia drugi raz. Najwyżej jedno powiadomienie na 30 minut; cisza nocna 22:00–7:00
  (czas lokalny, zaległe oferty pokazuje po 7:00).
- Kliknięcie otwiera ofertę z katalogu (jedna nowa) albo BookFlip (kilka). Dwa przełączniki
  w opcjach wtyczki (oba domyślnie włączone): powiadomienia i cisza nocna. Wyłączone
  powiadomienia nie gromadzą zaległości — po ponownym włączeniu ruszają od stanu bieżącego.
- Poprawka: przycisk „cała paczka” na ogłoszeniu znika, gdy paczka z serwera nie zawiera
  oglądanego ogłoszenia (wtyczka by ją odrzuciła).
- Po aktualizacji przeładuj rozszerzenie (nowe uprawnienie); Edge może poprosić o jego
  zatwierdzenie.

## Parowanie i szybkie akcje (0.8)

Odczyt działa od razu. Zapis (dwie szybkie akcje) wymaga tokena, bo to pierwsza
droga, którą wtyczka zmienia Twoje dane.

1. W katalogu BookFlip uruchom `npm run extension-token`. Skrypt używa tej samej
   bazy co aplikacja (`BOOKFLIP_CATALOG_DB` lub domyślnej), zapisuje w niej tylko
   skrót SHA-256 i wypisuje token **raz**.
2. Skopiuj token. W `edge://extensions` (lub `chrome://extensions`) otwórz
   BookFlip → Szczegóły → „Opcje rozszerzenia”, wklej token i kliknij „Zapisz
   token”. Strona opcji pokaże „Wtyczka jest sparowana”.
3. Ponowne uruchomienie `npm run extension-token` unieważnia poprzedni token
   (wklej nowy). „Usuń token” w opcjach wyłącza zapis w tej przeglądarce.
4. Po aktualizacji przeładuj rozszerzenie i kartę.

Szybkie akcje w panelu oferty pojawiają się tylko przy **pewnym** dopasowaniu
(dopasowanie oferty w BookFlip albo ISBN z opisu z sumą kontrolną; nigdy sam tytuł,
nigdy wydanie nie-polskie) i tylko dla brakującego tomu:

- **Ustaw Kupuję do [cena widoczna]** — ustawia limit tomu, jeśli nie miał go
  jeszcze; nigdy nie nadpisuje limitu ustawionego przez Ciebie;
- **Kupione — w drodze** — dodaje egzemplarz „w drodze” (to samo, co w Kolekcji).

Przycisk jest zablokowany w trakcie żądania, a powtórzenie niczego nie dubluje.
Token chroni przed obcą kopią wtyczki z tym samym kluczem; z originu samej aplikacji trasa działa jak inne zapisy aplikacji. **Uwaga dla agentów:** `npm run extension-token` uruchamiaj wyłącznie z `BOOKFLIP_CATALOG_DB` wskazującym kopię — bez niej skrypt zapisuje w żywej bazie właściciela.

Bez tokena panel pokazuje „Sparuj wtyczkę: npm run extension-token, wklej w
opcjach”. Zapisuje wyłącznie trasa `POST /api/extension/action`; serwer sam ustala
tomy z ID ogłoszenia, wtyczka nie podaje identyfikatorów tomów. „Dodaj do
kolekcji” nie jest zrobione (wymaga wyboru kolekcji).

## Testy

```sh
node --test test/extension-writes.test.mjs test/extension-routes.test.mjs test/extension-collection.test.mjs test/extension-shopping.test.mjs test/extension-mvp.test.mjs test/extension-identification.test.mjs test/extension-purchase.test.mjs test/extension-seller-gaps.test.mjs test/extension-adopt.test.mjs test/extension-bundle.test.mjs test/seller-bundles.test.mjs
npm run verify
node scripts/extension-smoke.mjs
```

Smoke rozszerzenia wymaga Playwright i zainstalowanego Chrome. Symuluje stronę
Vinted oraz odpowiedzi BookFlip. Dla Edge ustaw `BOOKFLIP_SMOKE_CHANNEL=msedge`.

Test ręczny: znana oferta, nieznana oferta, błędny ISBN, wyłączony serwer,
przejście na kolejne ogłoszenie, przejście na stronę główną i zwinięcie panelu.
Sprawdź też aktualizację ceny po nawigacji, zachowanie ręcznej korekty,
rozbieżność ceny na karcie, ranking po zmianie filtrów, profil sprzedawcy,
odczyt okładki oraz skopiowanie szkicu. Uruchamiaj testy na bazie tymczasowej.

## Przegląd implementacji PR #5

- Cache kart mógł zamaskować niepełną odpowiedź, gdy zawierał wpis z poprzedniej
  partii. Kompletność jest teraz sprawdzana przed aktualizacją cache.
- Nieaktualna cena mogła premiować kartę mimo innej ceny widocznej na stronie.
  Jawna rozbieżność wstrzymuje oznaczenie okazji i udział w rankingu.
- Szerokie dopasowanie tytułu budowało pełną mapę trafień przed sprawdzeniem
  limitu. Przerywa po 301 różnych wydaniach, a numer tomu jest liczony raz.
- Zapytanie szafy ogranicza sprzedawcę w SQL, korzysta z indeksu
  `(source, seller_id)` i zwraca wyłącznie pola wykorzystywane przez panel.
  Worker wyprowadza ID sprzedawcy z adresu karty i kieruje żądanie GET do
  stałego adresu loopback. Limit czasu zapytania wynosi 10 s.
- Selektory zależą od HTML Vinted. Zmiany w rzeczywistym układzie ofert,
  kompletność domyślnego OCR i czas zapytań na dużej bazie wymagają
  weryfikacji na konkretnym środowisku.
