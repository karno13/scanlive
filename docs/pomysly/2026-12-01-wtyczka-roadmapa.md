# Wtyczka „Vinted Enhanced” — roadmapa na kilka cykli (2026-12-01)

Autor: product-innovator. Fakty z repozytorium oznaczone **[F]**, hipotezy **[H]**. Koszt: S (do 1 cyklu), M (2–3), L (4+).

## Punkt wyjścia

- **[F]** Wtyczka 0.4 (MV3, tylko `storage`, host `127.0.0.1`) jest dziś wyłącznie „czytnikiem”: wysyła do BookFlip ID kart, do 8 tytułów i ISBN z opisu, dostaje wyceny. Wszystkie wywołania to GET (`extension/background.js`, `src/api-routes.mjs:591-624`).
- **[F]** Strażnik dostępu pozwala wtyczce tylko na GET z ustalonej listy ścieżek i tylko przy `BOOKFLIP_EXTENSION_ID` (`src/tailscale-access.mjs:46-56`). Zapisy (POST) wymagają `Origin` i JSON, ale origin wtyczki jest dla nich dziś odrzucany.
- **[F]** `ingestScannedOffers` (`src/offer-ingest.mjs`) to jedyna droga zapisu ofert. Przyjmuje `ScannedOffer` (źródło, url, tytuł, cena w groszach, zdjęcie, `sellerId`, `conditionText`, opis oferty itd.). ISBN wyciąga `extractOfferISBN` z tekstu oferty, a nie z podobieństwa tytułu. Zapisuje ofertę, obserwację ceny, dowód ISBN i zadanie identyfikacji.
- **[F]** Wtyczka widzi to, co właściciel ogląda: karty, ceny, stronę oferty z opisem, profil sprzedawcy. Skan BookFlipa widzi tylko strumień kategorii i frazy. Różnica jest największą niewykorzystaną daną w całym układzie.
- **[H]** Wtyczka jest dziś dla właściciela nakładką „sprawdź mi”. Może być też „oczami” BookFlipa i „pilotem” Kolekcji.

## Pomysły (dywergencja)

### 1. Czujnik ofert (POST `sightings` → `offer-ingest`)
- **Teza:** każda karta i oferta, którą właściciel realnie ogląda na Vinted, trafia do katalogu jako oferta z oznaczeniem pochodzenia „wtyczka”, bez ani jednego żądania BookFlipa do Vinted.
- **Wartość:** wysoka. Oferty z niszowych fraz, które nie wchodzą do strumienia, są nowe i zero-wejściowe. Zgodne z „focus on new offers”. Dostarcza też stan „sprzedane/zdjęte”, którego skan nie potwierdzi.
- **Koszt:** M. **Ryzyko:** ToS średnie (patrz niżej), danych średnie (nowa ścieżka zapisu).
- **Szkic:** `POST /api/extension/sightings` `{v:1, page, items:[{id, title, price (grosze), currency, image, sellerId?, sold?, description?, conditionText?}]}`; do 40 pozycji i 64 KB. Serwer buduje `ScannedOffer {source:'Vinted', url:'https://www.vinted.pl/items/<id>', …}`. ISBN tylko z opisu strony oferty (`isbnEvidence:'extension:description'`), tytuł nigdy. Oznaczenie: opcjonalne pole `origin:'extension'` w `ScannedOffer`, a w dowodzie `sourceType:'extension:Vinted'` (dziś zawsze `scanner:<źródło>`, `offer-ingest.mjs:179`). Alternatywa bez zmiany ingestu: znacznik w `matchedQueries` (słabszy, bo to „frazy skanu”).
- **Pułapki [H], do sprawdzenia testem:**
  - Upsert nie może pogorszyć danych ze skanu (nie nadpisać `conditionText`, daty wystawienia, zdjęcia pustką z karty).
  - Nieobecność na stronie nie oznacza zdjęcia oferty, więc wtyczka nigdy nie ustawia „zniknęła”. Tylko jawny napis „sprzedane” na stronie oferty ustawia stan.
  - Okno obserwacji rzadkości (`collector-rarity.mjs`, ok. 4 tyg.) i statystyki podaży są obciążone, bo właściciel ogląda wybiórczo. Oferty z `origin:'extension'` nie liczą się do rzadkości, podaży ani „cichej ceny tomu”.
  - Cena na karcie musi być tą samą ceną co w parserze skanu (bez opłaty ochrony kupujących). Test zgodności na fixture, bo `extension/purchase.js` już czyta „jednoznaczną widoczną cenę”.
- **Kryterium akceptacji:**
  1. Test HTTP: POST z tytułem „Wiedźmin” bez ISBN tworzy ofertę bez dowodu ISBN.
  2. Test: oferta z ISBN w opisie dostaje dowód z `sourceType` zaczynającym się od `extension:`.
  3. Test: ponowne wysłanie tej samej karty nie dubluje oferty ani obserwacji z tą samą ceną.
  4. Test: karta nie zeruje pól wzbogaconych skanem.
  5. Test: oferta `extension` nie zmienia wyniku rzadkości.
  6. Odrzucenie przy złym origin, zbyt dużej paczce, nienumerycznym ID i cenie ≥ 10 000 zł (traktowana jako nieznana).

### 2. Nakładka Kolekcji: „brakuje”, „masz”, „dubel”, „Kupuję do”
- **Teza:** karta lub oferta pokazuje nie tylko wycenę rynkową, ale odpowiedź na pytanie kolekcjonera: „czy mi tego brakuje, w jakiej serii, czy mam już ten tom, czy to lepszy egzemplarz, czy cena mieści się w Kupuję do”.
- **Wartość:** bardzo wysoka. To główna linia produktu. Obecny znacznik „okazja” (cena ≤ 75% wyceny i ≥ 10 zł różnicy, `classifyCard`) ignoruje cel kolekcjonera: tom z brakującej serii za pełną cenę bywa lepszy niż „okazja” na tom, który właściciel już ma.
- **Koszt:** M. **Ryzyko:** ToS niskie (tylko odczyt), danych niskie (GET).
- **Szkic:** rozszerzenie `/api/extension/cards` o `collector: {status:'missing'|'owned'|'duplicate'|'better', collection, volume, buyUpTo}` dla ofert przypisanych po ISBN. Dla sugestii tytułowych wyłącznie etykieta „możliwy brak” (sugestia, nie dowód). Wymaga od collector-specialist funkcji „status wydania/dzieła w kolekcjach” (odczyt).
- **Kryterium akceptacji:**
  1. Test: oferta przypisana do brakującego tomu dostaje `missing`.
  2. Test: oferta z posiadanym tomem dostaje `owned`.
  3. Test: oferta bez ISBN, tylko z tytułem, nigdy nie dostaje `owned` ani `duplicate`.
  4. Smoke: plakietka widoczna na fixture strony katalogu.

### 3. Odznaka i popup z „listą zakupową”
- **Teza:** ikona wtyczki pokazuje liczbę okazji dla brakujących tomów, a popup to lista zakupowa: brakujący tom → jeden link „Szukaj na Vinted” (zwykły link, który właściciel sam klika).
- **Wartość:** wysoka. Zamyka pętlę: popup → właściciel klika wyszukanie → czujnik zbiera wyniki → nakładka oznacza trafienia. To „wyszukiwarka” bez skanu BookFlipa i bez wpisywania czegokolwiek.
- **Koszt:** M (potrzebne `alarms`; popup to nowy ekran). **Ryzyko:** ToS niskie, o ile nie otwieramy kart hurtowo, bo każdy link otwiera tylko właściciel.
- **Szkic:** `chrome.alarms` co 5–10 min wywołuje istniejący lub nowy GET (alerty/okazje trybu „Mój”). Odznaka = liczba. Popup: do 10 tomów z ceną „Kupuję do”, ostatnia okazja, przełącznik „wstrzymaj czujnik”.
- **Kryterium akceptacji:**
  1. Odznaka znika przy wyłączonym BookFlip i pokazuje „!” przy 403.
  2. Popup nie otwiera żadnej karty bez kliknięcia.
  3. Test jednostkowy budowy adresu wyszukiwania (kodowanie, brak ISBN-u z tytułu).

### 4. Szybkie akcje na stronie oferty (zero pisania)
- **Teza:** dwa przyciski w panelu: „Dodaj do Kolekcji” (przypina dopasowany tom) i „Kupione — w drodze” (istniejące `POST /api/collector/ordered`, idempotentne, `markVolumesOrdered`).
- **Wartość:** średnio-wysoka. Dziś „w drodze” trzeba ustawić w BookFlipie ręcznie po zakupie.
- **Koszt:** M (zależy od 1 i 2). **Ryzyko:** danych niskie, jeśli POST wymaga wyboru tomu przez właściciela, a nie zgadywania z tytułu.
- **Ograniczenie:** wtyczka nie czyta `/checkout` ani `/inbox` (robots Vinted je wyklucza, a to dane prywatne). Zakup oznacza właściciel kliknięciem.
- **Wariant:** strona ulubionych (przeczytana tylko, gdy właściciel ją otworzy) jako sygnał „ten tytuł mnie interesuje” → podpowiedź „Dodać do Kolekcji?”. Nie do wdrożenia w v1.
- **Kryterium akceptacji:**
  1. Jedno kliknięcie = jeden zapis.
  2. Drugie kliknięcie nie dubluje (test idempotencji).
  3. Bez wybranego tomu przycisk jest nieaktywny.

### 5. Fundament: stały identyfikator, kanarek selektorów, parowanie
- **Teza:** usunąć tarcie instalacji i wykrywać zmianę układu Vinted, zanim właściciel zauważy, że wtyczka „zgasła”.
- **Wartość:** wysoka dla utrzymania. `extension/README.md` sam przyznaje, że „selektory zależą od HTML Vinted”.
- **Koszt:** S. **Ryzyko:** niskie.
- **Szkic:**
  - Pole `key` w `manifest.json` daje stały ID, więc `BOOKFLIP_EXTENSION_ID` może mieć domyślną wartość i nie wymaga restartu z zmienną.
  - Kanarek: gdy strona wygląda na katalog (adresy `/items/` w DOM), a parser zwrócił 0 kart, wtyczka raz na dobę zgłasza `GET /api/extension/health?...` albo pokazuje czerwoną kropkę w popupie.
  - Fixture-y stron Vinted w `fixtures/`, uruchamiane w `scripts/extension-smoke.mjs`.
- **Kryterium akceptacji:**
  1. Świeża instalacja działa bez ustawiania zmiennej.
  2. Test: fixture z zmienionymi `data-testid` wywołuje kanarka.

### 6. Rejestr „Widziane przeze mnie” jako sygnał zainteresowania
- **Teza:** czas na stronie oferty (np. ≥ 10 s) i otwarcie karty to niejawna lista życzeń. Tytuły książek nieobecnych w katalogu zasilają „Odkrywcę” i „Radar” jako propozycje, a nie dowody.
- **Wartość:** średnia (zero-wejściowa, ale nie zmienia decyzji o zakupie). **Koszt:** M. **Ryzyko:** danych średnie (historia przeglądania, choć tylko lokalnie).
- **Warunek:** przechowywanie wyłącznie kategorii książek, retencja 30 dni, przełącznik w popupie.
- **Kryterium akceptacji:** sygnał nie tworzy żadnego przypisania, a jedynie podpowiedź w „Odkrywcy”.

### 7. Sprzedawca z wieloma moimi brakami
- **Teza:** na profilu lub w ofercie: „ten sprzedawca ma jeszcze 3 Twoje braki”, na bazie istniejącego `wardrobe` plus Kolekcji.
- **Wartość:** średnia. Pomiar z 29.11 pokazał, że łączna wysyłka oszczędza tylko 2,4% (`docs/pomysly/2026-11-29-plan-zakupu-kolekcji.md`). Wartość leży w odkryciu, nie w oszczędności.
- **Koszt:** S–M. **Ryzyko:** niskie (to samo GET). Wtyczka nie pisze wiadomości z propozycją pakietu.
- **Kryterium akceptacji:** test: sprzedawca z 3 brakami ma plakietkę „3 braki”, bez ISBN-u z tytułu to „możliwe”.

### 8. Allegro: odczyt otwartej strony
- **Teza:** nakładka na Allegro tylko pokazuje wycenę po ISBN z ustrukturyzowanych parametrów oferty, bez zapisu do bazy.
- **Wartość:** średnia. Allegro ma twardy ISBN w parametrach, co czyni dopasowanie pewniejszym niż na Vinted.
- **Koszt:** M. **Ryzyko: wysokie.** `docs/SOURCES-ACCESS-2026-11.md` ustala brak legalnego dostępu i dotyczy każdego automatycznego odczytu. Allegro ma agresywną ochronę przed botami, a wtyczka czytająca DOM mieści się w zakresie zakazu zbierania danych (hipoteza, regulamin trzeba przeczytać przed pracą).
- **Rekomendacja:** odłożyć. Rozważyć najwyżej poziom 0 (czytanie ISBN z otwartej oferty i pokazanie wyceny, bez zapisu i bez wysyłania tytułu), dopiero po sukcesie czujnika i po przeczytaniu aktualnego regulaminu. Poziom 1 (zapis do katalogu) odrzucam.

### 9. Telefon (Tailscale)
- **[H]** Chrome na Androidzie nie obsługuje rozszerzeń, a aplikacja Vinted na telefonie to natywna aplikacja, więc wtyczka tam nie zadziała. Wymaga sprawdzenia (Firefox Android, Edge Android).
- **Zamiast wtyczki:** „Udostępnij → BookFlip” (Web Share Target w PWA przez Tailscale Serve, które daje HTTPS). Link oferty z menu udostępniania trafia do BookFlipa, a ten rozpoznaje ofertę i pokazuje wycenę oraz status Kolekcji. Odczyt strony szczegółów tylko przez bramkę i jedno żądanie na kliknięcie.
- **Wartość:** średnio-wysoka dla używania w terenie. **Koszt:** M–L (PWA, manifest, ścieżka). **Ryzyko:** niskie-średnie. Jedno żądanie na ręczne udostępnienie to czynność użytkownika.
- **Kryterium akceptacji:** udostępnienie adresu `vinted.pl/items/<id>` otwiera widok oferty w BookFlipie na telefonie.

### 10. Rozpoznanie ISBN ze zdjęcia na stronie oferty
- **Teza:** OCR kodu kreskowego z widocznych zdjęć oferty (obraz już pobrany przez przeglądarkę właściciela), a nie z osobnego żądania.
- **Wartość:** wysoka dla ofert bez ISBN w opisie. **Koszt:** L. **Ryzyko:** średnie (zależne od przeglądarki; wynik to dowód tylko po sumie kontrolnej i jawnie oznaczony jako „ze zdjęcia”).
- **Uwaga:** to najmocniejsza droga do nowych dowodów ISBN, bo większość ofert Vinted nie ma ISBN w opisie. Wcześniej wymaga eksperymentu skuteczności na 30 zdjęciach.

### 11. Menu kontekstowe i skróty
- **Teza:** prawy przycisk myszy na zdjęciu → „Sprawdź w BookFlip”. Wartość niska, koszt S. Zrobić przy okazji innych prac.

### 12. Kalkulator zakupu/szkic ogłoszenia
- **Stan:** wersja 0.4 ma kalkulator i szkic (strona sprzedażowa zaparkowana). Nie rozwijać. Rozważyć ukrycie za przełącznikiem trybu handlu, żeby panel był lżejszy.

## Ocena zbiorcza

| # | Pomysł | Wartość | Koszt | Ryzyko ToS | Ryzyko danych |
| - | ------ | ------- | ----- | ---------- | ------------- |
| 5 | Fundament (ID, kanarek) | wysoka (utrzymanie) | S | brak | niskie |
| 1 | Czujnik ofert | wysoka | M | średnie | średnie |
| 2 | Nakładka Kolekcji | b. wysoka | M | niskie | niskie |
| 3 | Odznaka + popup + lista zakupowa | wysoka | M | niskie | niskie |
| 4 | Szybkie akcje | śr.-wysoka | M | niskie | niskie |
| 10 | ISBN ze zdjęcia | wysoka | L | niskie | średnie |
| 9 | Telefon (udostępnij) | śr.-wysoka | M–L | niskie | niskie |
| 7 | Sprzedawca z moimi brakami | średnia | S–M | niskie | niskie |
| 6 | Widziane przeze mnie | średnia | M | niskie | średnie |
| 8 | Allegro | średnia | M | **wysokie** | niskie |
| 11 | Menu kontekstowe | niska | S | brak | brak |
| 12 | Kalkulator | niska (zaparkowane) | — | brak | brak |

## Ryzyko ToS (Vinted), uczciwie

- **[F, wyszukiwanie 2026-12-01]** regulamin Vinted zakazuje „zewnętrznych narzędzi, w tym botów, programów scrapujących, crawlerów”. Źródłem jest starsza wersja (luty 2024), a aktualnego tekstu (grudzień 2025) nie udało się odczytać. Przed wdrożeniem czujnika trzeba przeczytać bieżący regulamin vinted.pl.
- **[H]** Sama nakładka na kartach (0.1–0.4) wysyła na zewnątrz tylko ID, więc jest daleko od „scrapowania”. **Czujnik wysyła tytuł, cenę i opis do lokalnej bazy, więc jest bliżej „zbierania danych”**, choć odbywa się wyłącznie w przeglądarce zalogowanego człowieka, na stronach, które sam otworzył. Według źródła wtórnego typową sankcją jest blokada konta, a nie pozew (niezweryfikowane).
- **Ograniczenia obowiązujące czujnik:**
  - zero własnych żądań, zero automatycznego przewijania, otwierania, paginacji i prefetchu;
  - tylko to, co jest w DOM w danej chwili;
  - brak odczytu `/member/`, `/inbox`, `/checkout` w v1, poza istniejącą analizą szafy na żądanie;
  - limity: ≤ 40 pozycji na paczkę i ≥ 2 s odstępu;
  - przełącznik „wstrzymaj czujnik” w popupie, domyślnie włączony tylko po pierwszym świadomym kliknięciu „Włącz czujnik”;
  - brak CAPTCHA-obejść, bo wtyczka nie wykonuje żadnych żądań do Vinted.
- Rekomendacja: czujnik zapisuje dane wyłącznie dla książek (po kategorii w DOM lub dopasowaniu tytułu do katalogu), nie dla całej odzieży z innych stron.

## Kolejność wdrożenia (top 5)

1. **Fundament (5)** — S. Stały ID, kanarek selektorów i fixture. Odblokowuje bezpieczny zapis.
   - *Pierwszy eksperyment:* dodać `key` do manifestu i sprawdzić, że ID się nie zmienia po ponownym załadowaniu. Zapisać kanarek w teście na fixture bez kart.
2. **Czujnik ofert (1)** — M. Najpierw tylko strony katalogu i oferty, bez profili.
   - *Pierwszy eksperyment (bez ryzyka dla danych):* test jednostkowy `ingestScannedOffers` na bazie w pamięci z 20 kartami z fixture, wynik porównany z danymi parsera skanu pod kątem ceny i ID. Potem tydzień użycia na kopii `data/bookflip-catalog.sqlite`, nie na bazie właściciela: ile nowych ofert oraz ile z nich pasuje do braków.
3. **Nakładka Kolekcji (2)** — M. Największa wartość dla właściciela, gdy czujnik już dostarcza dane.
   - *Pierwszy eksperyment:* na kopii policzyć, dla ilu ofert Vinted przypisanych po ISBN odpowiedź „brakuje/masz/dubel” jest jednoznaczna. Próg wdrożenia: ≥ 90% poprawnych w 30 próbkach.
4. **Popup z listą zakupową (3)** — M.
   - *Pierwszy eksperyment:* wersja z samą listą linków (bez alarmów) przez dwa dni, sprawdzić, czy właściciel faktycznie klika.
5. **Szybkie akcje (4)** — M. Po 1–3, bo wymagają pewnego tomu.
   - *Pierwszy eksperyment:* jeden przycisk „Kupione — w drodze” na ofercie ze 100% pewnym dopasowaniem po ISBN.

Później: ISBN ze zdjęcia (10, najpierw pomiar na 30 zdjęciach), telefon przez „Udostępnij” (9), sprzedawca z brakami (7). Allegro (8) tylko po przeczytaniu regulaminu i zgodzie koordynatora na poziom 0.

## Kwestionowane założenia

- **„Wtyczka nie zapisuje danych w bazie”** (`extension/README.md`, `AGENTS.md:6`, `FEATURE-NOTES.md`). Powód był słuszny (bezpieczeństwo), ale ochronę daje walidacja po stronie serwera, a nie zakaz. Zakaz zapisu marnuje najlepsze źródło nowych ofert. Do zmiany: dopisać wyjątek „POST `sightings` przez `ingestScannedOffers`” w `AGENTS.md`, `FEATURE-NOTES.md` i `PRODUCT-DIRECTION.md`.
- **„Okazja = ≤ 75% wyceny i ≥ 10 zł”** (`src/extension-cards.mjs:25`) to myślenie handlowe. W głównej linii (Kolekcja) o okazji decyduje brak tomu i „Kupuję do”.
- **„Tylko port 4317, nie Tailscale”**: słuszne, bo wtyczki nie ma na telefonie. Telefon wymaga innego mechanizmu (udostępnianie), a nie rozszerzenia przeglądarki.
- **Kalkulator i szkic w panelu** to zaparkowana strona sprzedażowa, a rośnie przy wtyczce. Nie rozwijać dalej.
- **„Skan to jedyny sposób zdobywania ofert”**: właściciel i tak ogląda oferty codziennie. Skan z bramką jest drogi i ograniczony limitami, a przeglądanie przez człowieka jest darmowe.

## Dla zespołu

- [2026-12-01] product-innovator → scanner-specialist (pytanie): czy `ScannedOffer` może dostać opcjonalne `origin:'extension'` i czy `upsertOffer` nie nadpisze pól ze skanu (stan, data wystawienia, zdjęcie) pustką z karty? Jakie wartości `availability` istnieją dla „sprzedane”; `src/offer-ingest.mjs:128-149`.
- [2026-12-01] product-innovator → market-intelligence, collector-specialist (ostrzeżenie): oferty z czujnika wtyczki są obciążone wyborem właściciela. Nie wolno ich liczyć do rzadkości (`collector-rarity.mjs`), podaży ani „cichej ceny tomu”; potrzebny filtr po `origin`.
- [2026-12-01] product-innovator → collector-specialist (pytanie): czy można wystawić funkcję odczytu „status wydania/dzieła w kolekcjach” (brak / mam / dubel / lepszy egzemplarz + Kupuję do) do użycia w `extensionCards`; `src/extension-cards.mjs:55`.

---

# Runda 2 (2026-12-01)

Stan wyjściowy **[F]**: 0.5.0 (kontekst Kolekcji w panelu i na kartach), 0.5.1 (stały ID `cgdopfjjkbcgiaekpmgediafpakiplaf`, kanarek, wydajność, testy tras); w toku 0.6.0 (cena „w Twojej cenie” na kartach brakujących tomów, filtr „tylko brakujące”, popup z listą brakujących i „Szukaj na Vinted”, odznaka, wydania nie-PL jako „inne wydanie”). Z rundy 1 zrobione: pomysły 2, 3, 5; czeka 4 (zapis), 1 (czujnik), 7, 9, 10.

## Decyzje

### D1. Czujnik ofert (pomysł 1): ODRZUCONY w wersji pasywnej
- **[F, odczyt vinted.pl/terms-and-conditions, 2026-12-01, sekcja „Nie wolno Ci”]** zakazane są „zewnętrzne narzędzia programowe”, w tym „boty, programy do automatycznego pobierania danych ze stron internetowych, programy indeksujące, roboty internetowe”, oraz „eksploracja danych, zgrywanie zawartości ekranu, indeksowanie”; poza tym brak wykorzystania komercyjnego treści Witryny. Wyjątek tylko tam, gdzie Vinted to zezwoli. **Nie znalazłem zdania o rozszerzeniach przeglądarki.** Strona była obcięta w odczycie, więc późniejsze sekcje i wersja po zmianach z października 2026 nie zostały potwierdzone. Wyszukiwanie nie dało żadnego źródła pierwotnego o rozszerzeniach.
- **Argument:** pasywne zapisywanie wszystkiego, co właściciel ogląda, to „automatyczne pobieranie danych ze stron” i „zgrywanie zawartości ekranu” w sensie dosłownym. Fakt, że robi to przeglądarka człowieka, nie zmienia zapisu regulaminu, a typową sankcją jest blokada konta (jedno konto właściciela jest tu jedynym aktywem po stronie Vinted). Zysk (kilkadziesiąt dodatkowych ofert dziennie, obciążonych wyborem właściciela, których i tak nie wolno liczyć do rzadkości i podaży) jest mniejszy niż ryzyko. Do tego strumień skanu przez bramkę już dostarcza oferty.
- **Wersja minimalnego ryzyka, którą wdrażamy (cykl 4):** jawny przycisk „Zapisz w BookFlip” na stronie JEDNEJ oferty, jedno kliknięcie = jedna oferta. Działa jak zakładka właściciela, nie jak zbieranie. Ograniczenia obowiązujące na stałe:
  - brak jakiegokolwiek zapisu bez kliknięcia, brak zapisu z list, profili i z obserwacji w tle; brak „trybu czujnika” i przełącznika, który go włącza;
  - wysyłane tylko: ID oferty (z adresu), tytuł, cena (grosze), URL zdjęcia głównego, stan z karty oferty, ISBN już zwalidowany sumą kontrolną (wyciągnięty z opisu w przeglądarce) — **pełny opis i dane sprzedawcy nie są wysyłane ani zapisywane**;
  - brak limitu „sprzedane/zdjęte” z wtyczki (stan ustala skan);
  - oferta z `origin:'extension'` nie liczy się do rzadkości, podaży ani „cichej ceny tomu” (ostrzeżenie z rundy 1 pozostaje w mocy).
- Uwaga: nawet ta wersja jest zapisem treści z Witryny na dysk. Jest to jednak czynność jednego człowieka na jednej ofercie, równoważna ręcznemu skopiowaniu danych do notatki. Zostawiamy świadomie i oznaczamy w README jako „zapis na żądanie właściciela”. Gdyby Vinted w pełnym regulaminie wprost zakazało rozszerzeń, cykl 4 jest jedynym, który wylatuje (pozostałe to odczyt z lokalnego BookFlipa).
- Pozostałe pozycje rundy 1 powiązane z czujnikiem (6 „Widziane przeze mnie”) także odrzucam z tych samych powodów.

### D2. Zabezpieczenie zapisów: token parowania, nie sam origin
- **Analiza zagrożeń [F+H]:** `key` w repozytorium jest publiczny, więc origin `chrome-extension://cgdo…` nie jest tajemnicą: dowolna kopia wtyczki załadowana z tym kluczem go ma. Strona WWW nie może sfałszować origin wtyczki (przeglądarka go ustawia), ale lokalny proces może wysłać dowolny `Origin` (to samo dotyczy dziś `http://127.0.0.1:4317`, więc token nie chroni przed procesem właściciela). Prawdziwe ryzyko: sklonowana lub złośliwa kopia rozszerzenia z tym samym kluczem oraz przyszłe trasy zapisu na tej samej liście co odczyt. Odczyty zostają bez tokena (GET z listy, zmiana poza zakresem), zapisy wymagają go bezwzględnie.
- **Rozwiązanie:**
  1. Aplikacja (Ustawienia, sekcja „Wtyczka”) generuje token 32 bajty (`crypto.randomBytes`), pokazuje go raz do skopiowania, zapisuje tylko skrót SHA-256 w ustawieniach (istniejący magazyn ustawień, bez migracji; jeśli brak miejsca na ustawienie, to jeden nowy plik w katalogu danych, nie migracja). Przycisk „Wygeneruj nowy” unieważnia stary.
  2. Wtyczka (popup, pole „Token parowania”) zapisuje go w `chrome.storage.local`. **Nie `storage.sync`** (nie opuszcza komputera), nie w skrypcie treści (skrypt treści działa w kontekście strony Vinted; token czyta i wysyła wyłącznie `background.js`).
  3. Zapis idzie nagłówkiem `X-BookFlip-Token`, porównanie `timingSafeEqual` na skrótach. Brak lub błąd → 403 `TOKEN_REQUIRED`.
  4. `tailscale-access.mjs` dostaje drugą listę: `EXTENSION_WRITE_ROUTES` (dokładnie 3 trasy, metoda i ścieżka, nie wyrażenie z `\d{1,20}`), dopuszczone tylko przy `origin` wtyczki ORAZ poprawnym tokenie; reszta POST/PUT z origin wtyczki zostaje odrzucona jak dziś.
  5. Brak CORS: skoro `host_permissions` obejmuje `127.0.0.1`, fetch z `background.js` nie podlega CORS; nie dodajemy żadnych nagłówków `Access-Control-*` (nie ma ich dziś w `src/`).
- **Obowiązkowe testy:** zapis bez tokena = 403, ze złym tokenem = 403, ze starym po regeneracji = 403, z poprawnym i origin `http://evil` = 403, odczyt GET bez tokena nadal działa, trasa spoza listy z tokenem = 403.

### D3. Szybkie akcje: trzy, każda idempotentna i na pewnym tomie
- „Kupuję do” (zapis ceny granicznej tomu, istniejące `PUT /api/collector/volumes/:id`), „Kupione — w drodze” (`POST /api/collector/ordered`, `markVolumesOrdered`), „Dodaj do kolekcji” (przypięcie dopasowanego tomu przez `.../link` lub `adopt`). Przyciski tylko przy statusie dopasowania „pewne” (ISBN lub wydanie przypisane), nigdy przy sugestii tytułowej. Wtyczka wysyła ID tomu i wartość, nie tekst z Vinted. Stary błąd z 29.11 (nieidempotentne POST-y przez `Promise.all`) obowiązuje jako reguła testu: drugie kliknięcie nie zmienia nic i nie rzuca błędu.
- **Kupione:** zakup potwierdza wyłącznie kliknięcie właściciela. Wtyczka nie czyta `/checkout`, `/inbox` ani stanów zamówień.

### D4. Historia ceny tomu w panelu: tylko rozkład, nie krzywa
- **[F, scanner-specialist, 29.11]** 2,2% ofert ma więcej niż jeden punkt ceny; okno danych to 3 tygodnie. Krzywa trendu byłaby fikcją. Zamiast tego panel pokazuje: „w katalogu 7 ofert tego wydania z ostatnich 4 tygodni: 18–42 zł, mediana 27 zł; ta oferta jest 3. najtańsza”. Dane: `first_seen_at` i ostatnia cena aktywnych i zdjętych ofert wydania (bez zapisu, bez żądań). Bez słowa „trend”.

### D5. „Taniej u…”: tak, jako GET z katalogu, i to jest wartość nr 1 tej rundy
- Dla oferty z pewnym wydaniem: do 3 innych aktywnych ofert tego samego wydania w katalogu, tańszych od ceny na stronie (i obserwowanych ≤ 24 h), z odnośnikiem i źródłem, z wyłączeniem oferty aktualnie oglądanej i ofert tego samego sprzedawcy. Pokazywane jest łącznie z „Kupuję do”. Zero zapytań do Vinted: link kliknie właściciel. Etykieta: „zapisana cena, sprawdź aktualną”. Zgodne z zasadą „ISBN evidence only”: porównujemy po wydaniu, nigdy po tytule.

### D6. ISBN ze zdjęcia na stronie oferty: bez nowego kodu w tej rundzie
- Czytanie obrazu z DOM Vinted wymaga ponownego pobrania zdjęcia z CDN-u (canvas z obrazem cross-origin jest „skażony”, a `BarcodeDetector` nie działa na takim obrazie bez CORS), czyli własnego żądania do Vinted, a tego nie robimy. Zostaje wersja 0.4 (lokalne zdjęcie wybrane przez właściciela). **Eksperyment bez kodu:** na 30 ofertach właściciel zapisuje zrzut ekranu zdjęcia i przepuszcza przez istniejący czytnik; ocena skuteczności. Jeśli ≥ 50% daje ISBN z sumą kontrolną, rozważyć przycisk „Zrób zrzut zdjęcia” (zrzut kafelka wymaga `activeTab` + `tabs.captureVisibleTab`, bez żądań do Vinted).

### D7. Telefon: najpierw „Udostępnij → BookFlip” po prostu jako link, nie PWA
- Chrome na Androidzie nie ładuje rozszerzeń. Wersja minimalna bez PWA: trasa `GET /m/ofertę?url=…` w BookFlipie (przez Tailscale Serve), do której właściciel wkleja link ze schowka (aplikacja Vinted ma „Kopiuj link”); aplikacja robi to, co dziś robi `GET /api/offers/Vinted:<id>` i odpowiada wyceną i statusem Kolekcji. **Żadnego pobierania strony Vinted przez BookFlip** (dane tylko z katalogu; nieznana oferta = „nie ma w katalogu, wpisz ISBN”). Web Share Target (instalacja PWA, HTTPS) dopiero, gdy właściciel potwierdzi, że używa telefonu w terenie.

## Cykle do wdrożenia (kolejność)

### Cykl 1 (S) — domknięcie 0.6.0
- **Zakres:** dokończyć „w Twojej cenie”, filtr „tylko brakujące”, popup, odznakę i „inne wydanie”. Przejrzeć popup pod kątem odznaki „!” przy 403 i braku BookFlipa.
- **Pliki:** `extension/popup.*`, `extension/card-state.js`, `extension/background.js`, `src/extension-shopping.mjs`, `test/extension-shopping.test.mjs`, `extension/manifest.json` (wersja 0.6.0 i `alarms`), `extension/README.md`, `CHANGELOG.md`.
- **Akceptacja:** `npm run verify` zielony; smoke wtyczki przechodzi; test: popup nie otwiera kart bez kliknięcia; test: wydanie spoza PL dostaje „inne wydanie”, nie „brakuje”.
- **Ryzyko:** niskie. Ryzyko ukryte: `alarms` powiększa uprawnienia, więc należy opisać to w README.

### Cykl 2 (M) — „Taniej u…” i rozkład cen wydania (0.7.0, tylko GET)
- **Zakres:** D4 i D5. Nowe pole `others` w odpowiedzi `/api/extension/collection` (albo osobna trasa `/api/extension/others?id=` dodana do listy GET w `tailscale-access.mjs`), panel pokazuje „Taniej u…” (do 3) i jednolinijkowy rozkład „4 tyg.: n ofert, min–max, mediana”.
- **Pliki:** `src/extension-collection.mjs` (lub nowy `src/extension-others.mjs` plus wiersz w `docs/REPOSITORY-MAP.md`), `src/api-routes.mjs`, `src/tailscale-access.mjs`, `extension/panel.js` (lub plik panelu, który istnieje), `test/extension-others.test.mjs`, `scripts/extension-smoke.mjs`.
- **Akceptacja:**
  1. test: tańsza oferta tego samego wydania pojawia się, droższa nie, ta sama oferta nie, oferta bez pewnego wydania nie dostaje listy;
  2. test: oferty bez znanej ceny lub ≥ 10 000 zł wykluczone;
  3. zapytanie ≤ 10 ms na kopii `data/bookflip-catalog.sqlite` (pomiar, indeks po `edition_id`);
  4. brak żądań do Vinted (smoke liczy żądania sieciowe na hosty inne niż 127.0.0.1).
- **Ryzyko:** niskie; największe: „taniej” oparte na starej cenie → etykieta „zapisana cena” i filtr obserwacji ≤ 24 h.

### Cykl 3 (M) — zabezpieczenie zapisu i 3 szybkie akcje (0.8.0)
- **Zakres:** D2 i D3. Token parowania (Ustawienia w aplikacji + pole w popupie), `EXTENSION_WRITE_ROUTES`, przyciski „Kupuję do”, „Kupione — w drodze”, „Dodaj do kolekcji” przy pewnym dopasowaniu.
- **Pliki:** `src/extension-pairing.mjs` (nowy, `// @ts-check`, wiersz w `docs/REPOSITORY-MAP.md`), `src/tailscale-access.mjs`, `src/api-routes.mjs` (trasa generowania tokena tylko z originu aplikacji, nie wtyczki), `app/views/settings.js` (lub widok Ustawień), `extension/popup.*`, `extension/background.js`, `extension/manifest.json` (bez nowych uprawnień), `test/extension-writes.test.mjs`, `docs/FEATURE-NOTES.md`, `extension/README.md` (usunąć zdanie „nie zapisuje danych w bazie”), `CLAUDE.md` i `docs/PRODUCT-DIRECTION.md` w tym samym commicie (zmiana ustalenia).
- **Akceptacja:** testy z D2 (wszystkie 6) i test idempotencji z D3; smoke: kliknięcie dwa razy daje jeden zapis; bez tokena przyciski są nieaktywne z podpowiedzią „Sparuj wtyczkę w Ustawieniach”.
- **Ryzyko:** średnie (pierwsza ścieżka zapisu z wtyczki). Łagodzenie: tylko 3 trasy, zapisy tylko po ID tomu, nigdy z tekstu Vinted, token tylko w `background.js`. Wymagany przegląd qa-reviewer przed scaleniem.

### Cykl 4 (M) — „Zapisz w BookFlip” na jednej ofercie (0.9.0)
- **Zakres:** D1 w wersji minimalnej. Jeden przycisk w panelu oferty, `POST /api/extension/save-offer` z tokenem, ładowane pola jak w D1, serwer buduje `ScannedOffer` z `origin:'extension'` i przepuszcza przez `ingestScannedOffers`. Filtr `origin` w rzadkości (`collector-rarity.mjs`), podaży i „cichej cenie tomu”.
- **Pliki:** `src/extension-save.mjs` (nowy), `src/offer-ingest.mjs` (opcjonalne `origin`, dowód `extension:Vinted`), `src/collector-rarity.mjs` oraz moduły podaży (filtr), `src/tailscale-access.mjs`, `extension/panel.js`, `test/extension-save.test.mjs`, `docs/FEATURE-NOTES.md`.
- **Akceptacja:** sześć testów z pomysłu 1 (poprawione: bez opisu i bez sprzedawcy), plus: zapis nie zeruje pól ze skanu (stan, data wystawienia, zdjęcie), ponowne kliknięcie nie dubluje, oferta `extension` nie zmienia rzadkości (test z wynikiem przed/po), odrzucenie ceny ≥ 10 000 zł i ID nienumerycznego.
- **Ryzyko:** średnie (ToS; obciążenie danych). Zależność: odpowiedź scanner-specialist na pytanie o `upsertOffer` z rundy 1 PRZED startem. Wycofanie: usunąć przycisk i trasę, istniejące oferty mają `origin`, więc można je odfiltrować.

### Cykl 5 (S) — sprzedawca z moimi brakami (0.9.1, tylko GET)
- **Zakres:** pomysł 7. Na stronie oferty: „ten sprzedawca ma w katalogu jeszcze 3 Twoje braki (pewne, po ISBN)”; bez wymuszania pakietów, bez wiadomości. Dane z `wardrobe` plus status Kolekcji; liczba tylko z pewnych dopasowań.
- **Pliki:** `src/extension-collection.mjs` (lub `extension-others.mjs`), `extension/panel.js`, `test/extension-others.test.mjs`.
- **Akceptacja:** test: sprzedawca z 3 pewnymi brakami ma „3”, ze „możliwymi” po tytule ma 0 i osobną etykietę; zapytanie ≤ 15 ms na kopii. Pamiętać, że łączna wysyłka oszczędza tylko 2,4%: komunikat nie obiecuje oszczędności.
- **Ryzyko:** niskie. Pułapka: źródła bez numeru sprzedawcy (nie dotyczy Vinted).

### Cykl 6 (S–M) — telefon: trasa „Wklej link” (bez PWA) i eksperyment ISBN ze zrzutu
- **Zakres:** D7 (jedna trasa i widok w aplikacji, dostępne przez Tailscale; tylko dane z katalogu) oraz eksperyment D6 (30 zrzutów przez istniejący czytnik, wynik w `docs/pomysly/`). Bez zmian w wtyczce.
- **Pliki:** `src/routes/offer-routes.mjs` lub `api-routes.mjs`, `app/views/` (mały widok „Sprawdź link”), `test/`, nota w `docs/pomysly/`.
- **Akceptacja:** wklejenie `https://www.vinted.pl/items/<id>-slug` pokazuje wycenę i status Kolekcji dla oferty z katalogu, a dla nieznanej „nie ma w katalogu” bez żądania do Vinted (test: `fetcher` nie wywołany); ocena skuteczności ISBN na 30 zrzutach zapisana liczbą.
- **Ryzyko:** niskie. Warunek startu: właściciel faktycznie używa telefonu w terenie (ostatni pomiar `docs/TAILSCALE.md`); inaczej cykl 6 spada na koniec kolejki.

## Kolejność i uzasadnienie

1. Cykl 1 (0.6.0) — w toku, domknąć.
2. Cykl 2 („Taniej u…”) — najwyższa wartość i zero ryzyka: tylko GET, bez nowej powierzchni ataku.
3. Cykl 3 (token + szybkie akcje) — wymaga rozstrzygnięcia bezpieczeństwa przed jakimkolwiek zapisem; daje właścicielowi pętlę „zobaczył → kupił → oznaczył” bez wracania do aplikacji.
4. Cykl 4 („Zapisz w BookFlip”) — dopiero po 3 (korzysta z tokena) i po odpowiedzi scannera; może wypaść, jeśli pełny regulamin zakaże rozszerzeń.
5. Cykl 5 (sprzedawca z brakami) — tani dodatek na istniejących danych.
6. Cykl 6 (telefon, eksperyment ISBN) — warunkowy.

## Założenia, które kwestionuję w tej rundzie

- **„Okazja = niska cena względem wyceny”** utrzymuje się w wtyczce mimo przejścia na Kolekcję. Karta „brakuje, w Twojej cenie” (0.6.0) jest ważniejsza niż znacznik „okazja”; znacznik handlowy można ukryć za przełącznikiem trybu handlu.
- **„Wtyczka, której nie wolno pisać do bazy” jako zasada bezpieczeństwa.** Bezpieczeństwo daje autoryzacja (token) i walidacja serwera; zakaz zapisu zablokował pętlę „kupione”.
- **„Czujnik nie niesie ryzyka, bo robi go człowiek przez przeglądarkę.”** Regulamin Vinted zakazuje pobierania danych i zgrywania zawartości ekranu bez względu na sposób; ten argument nie wystarcza.
- **„Historia ceny tomu da trend.”** Dane z kopii pokazują krzywą dla 2,2% ofert; wartość leży w rozkładzie ofert.
- **„Rozpoznawanie ISBN ze zdjęcia z DOM.”** Wymaga własnego żądania do CDN Vinted, więc w obecnych zasadach odpada bez zrzutu ekranu.

## Dla zespołu (runda 2)

- [2026-12-01] product-innovator → koordynator (ustalenie): czujnik pasywny odrzucony (Vinted, „Nie wolno Ci”: boty, automatyczne pobieranie danych, zgrywanie zawartości ekranu, indeksowanie; brak zdania o rozszerzeniach, odczyt obcięty). Zostaje jawny „Zapisz w BookFlip” na jednej ofercie (cykl 4), bez opisu i danych sprzedawcy; `docs/pomysly/2026-12-01-wtyczka-roadmapa.md` runda 2.
- [2026-12-01] product-innovator → qa-reviewer, scanner-specialist (pytanie): cykl 3 dodaje pierwsze trasy zapisu z originu wtyczki (token w `chrome.storage.local`, nagłówek `X-BookFlip-Token`, lista 3 tras w `src/tailscale-access.mjs:86`). Proszę o przegląd modelu zagrożeń i o odpowiedź na pytanie o `upsertOffer`/`origin` z rundy 1 przed cyklem 4.
- [2026-12-01] product-innovator → collector-specialist (pytanie): cykl 2 i 5 potrzebują odczytu „inne aktywne oferty tego samego wydania” i „pewne braki u sprzedawcy” w jednym zapytaniu; czy istnieje funkcja, którą mogę wskazać, czy dodać w `extension-collection.mjs`?



# Runda 3 (2026-12-01)

Autor: product-innovator. **[F]** = fakt z repozytorium lub odczytanego źródła, **[H]** = hipoteza. Rozmiar: S (do 1 cyklu), M (2–3), L (4+).
Uwaga redakcyjna: ta sekcja leży w osobnym pliku, bo agent nie miał narzędzia edycji; należy ją dopiąć na końcu `2026-12-01-wtyczka-roadmapa.md` (`cat` na koniec) albo zostawić jako plik obok.

## Stan wyjściowy

- **[F]** Wtyczka 0.10.0 (manifest): uprawnienia `storage`, `alarms`, host tylko `127.0.0.1`, skrypty treści tylko na `vinted.pl`. Zapis tylko przez `POST /api/extension/action` z tokenem. W toku 0.11.0 (kolejka paczki, „cała paczka w drodze”, „kończy «X»” na kartach).
- **[F]** Selektory DOM Vinted są w 3 plikach: `cards.js` (7 wywołań `querySelector`/`data-testid`), `content.js` (10), `collection.js` (1). Kanarek (`page-check.js`) wykrywa tylko „0 kart na liście”, nie mówi który selektor padł.
- **[F]** BookFlip ma presety kolekcji (`collectorPresets()`, `src/collector.mjs:137`: Herezja Horusa 47 tomów, polska bibliografia Warhammera 93, Warhammer 40 000 46) i `createCollection({ text })` z parserem wklejonej listy (`parseCanon`, `src/series-canon.mjs:83`). Własna seria spoza presetów = wklejony tekst.
- **[F]** 16 antykwariatów jest już skanowanych przez bramkę (`ANTIQUARIAN_SOURCES`, `src/antiquarian-sources.mjs:759`), więc ich oferty są w katalogu bez udziału wtyczki.
- **[F]** Wtyczka nie używa `commands`, `notifications` ani `contextMenus` (grep po `extension/` = 0).

## Oceny zasad stron spoza Vinted (tylko odczyt otwartych stron, 2026-12-01)

- **lubimyczytac.pl [F, odczyt „informacje-prawne”, regulamin §2 ust. 6, odczyt obcięty w §18]:** zakazane są m.in. „pobieranie w sposób automatyczny i w jakimkolwiek celu” elementów serwisu i bazy (pkt 2), „używanie programów (botów) generujących zapytania do serwerów” (pkt 11), kopiowanie części lub całości serwisu (pkt 1); §6 ust. 4 zastrzega prawo do bazy danych, §9 ust. 6 kopiowanie treści tylko za zgodą. O rozszerzeniach przeglądarki brak zdania w odczytanej części. `robots.txt`: ścieżki `/cykl/` i `/serie` nie są zablokowane dla `*`; boty AI (GPTBot, ClaudeBot, CCBot…) zablokowane w całości. **Wniosek:** wtyczka, która z otwartej strony serii wyciąga listę tytułów i zapisuje ją w BookFlip, jest „automatycznym pobieraniem” i „kopiowaniem” — nie robimy tego. Dopuszczalny, lekki wariant: odczyt jednego tytułu/autora/ISBN z otwartej strony książki i wysłanie go do lokalnego BookFlipa wyłącznie po status („masz / brakuje w «X»”), bez zapisu i bez własnych żądań (to samo, co robimy na Vinted).
- **Goodreads [H, nieodczytane w tej rundzie]:** znane z zakazu scrapingu i zamkniętego API; zakładam jak lubimyczytac i nie planuję pracy. Do sprawdzenia przed jakąkolwiek decyzją, nie przed zamknięciem tej rundy.
- **Biblioteka Narodowa [H]:** katalog to dane publiczne, BookFlip już czyta BN przez adapter metadanych, więc nakładka na stronę katalogu BN nie daje nic, czego aplikacja nie ma. Odpada z wartości, nie z zasad.
- **Antykwariaty [F]:** oferty już są w katalogu (skan przez bramkę). Nakładka na stronie sklepu dałaby tylko „czy ta pozycja jest brakiem w Kolekcji” — wartość realna, ale zależna od tego, czy właściciel w ogóle otwiera te sklepy ręcznie (nie wiemy). Decyzja przez pomiar (cykl 5).

## Główny wniosek rundy (kwestionowanie założenia)

**„Wejście do Kolekcji z zewnętrznej strony wymaga wtyczki” — fałsz.** Najtańsze, w pełni zgodne z regulaminem wejście to kopiuj-wklej wykonany przez właściciela (zaznacz stronę serii, Ctrl+C) do istniejącego pola „wklejona lista” w kreatorze Kolekcji. Brakuje tylko sprawdzenia, czy `parseCanon` radzi sobie z surowym tekstem takiej strony (numeracja „Tom 3”, powtórzenia tytułów, wydania). To zadanie dla collector-specialist, bez zmian w wtyczce: eksperyment = właściciel wkleja jedną serię z lubimyczytac, mierzymy poprawnie rozpoznane tomy. Pomysł „utwórz kolekcję z serii jednym kliknięciem we wtyczce” **odrzucam** (ToS wyżej).

## Pomysły (dywergencja, krótko)

| # | Pomysł | Wartość | Rozmiar | Ryzyko |
| - | ------ | ------- | ------- | ------ |
| A | Raport diagnostyczny + jeden plik selektorów + lista kontrolna „na żywo” | wysoka (utrzymanie) | S | niskie |
| B | Powiadomienia systemowe o nowej ofercie w cenie z odznaki | wysoka | S–M | niskie (szum) |
| C | Porównanie ofert (przypinanie, tabela w popupie) + 3 skróty klawiszowe | średnia | M | niskie |
| D | „W drodze” w popupie z jednym kliknięciem „Dotarło” | średnio-wysoka | S–M | niskie |
| E | Inne strony: najpierw pomiar, potem adapter (antykwariat albo status na lubimyczytac) | niepewna | L | średnie (ToS) |
| F | Własna seria z lubimyczytac przez wklejenie (parser, bez wtyczki) | wysoka | S | brak |
| G | Menu kontekstowe „Sprawdź w BookFlip” na zaznaczonym tytule | niska | S | brak |
| H | Szafa sprzedawcy jako „lista do przejrzenia” w popupie | niska (jest w panelu) | S | niskie |
| I | Zapis ofert w tle / czujnik / OCR zdjęć z CDN | — | — | odrzucone w rundzie 2 |
| J | Telefon (trasa „Wklej link”) | zależna od użycia telefonu | S–M | niskie |

Trzy najlepsze: **A, B, D** (A odblokowuje wszystko inne, bo agenci nie widzą żywego Vinted; B zamienia pasywną odznakę w sygnał; D domyka pętlę kupna). Porównanie (C) jest czwarte, E piąte i warunkowe.

## Cykle (kolejność wdrożenia)

### Cykl 1 (S, 0.11.1) — Diagnostyka i lista kontrolna „na żywo”
- **Teza:** agenci nie mogą otworzyć logowanego Vinted, więc każda zmiana układu strony wychodzi dopiero u właściciela. Dajemy mu jedną czynność: „Skopiuj raport” — i jeden plik, w którym selektory leżą razem.
- **Zakres:** (1) nowy `extension/selectors.js` (czysty obiekt nazwa → selektor/funkcja, ładowany jako pierwszy skrypt treści; reszta kodu bierze selektory stąd — dziś 18 wywołań w `cards.js`, `content.js`, `collection.js`); (2) raport w opcjach i w panelu: wersja wtyczki, typ strony (oferta/lista/profil), dla każdej nazwy selektora „znaleziono N / 0”, liczba kart, wynik kanarka, status połączenia z BookFlipem (kod 200/403/brak) — **bez treści ze strony** (żadnych tytułów, cen, nazw, adresów poza typem strony); (3) `docs/pomysly/wtyczka-lista-kontrolna-vinted.md`: 10 punktów do odhaczenia przez właściciela na żywym Vinted (oferta znana/nieznana, lista wyszukiwania, profil, ulubione, zmiana ceny po nawigacji bez przeładowania, 403 po usunięciu tokena, „W Twojej cenie”, popup, odznaka, akcje zapisu), po każdym „skopiuj raport”.
- **Pliki:** `extension/selectors.js` (nowy), `extension/manifest.json` (kolejność skryptów, wersja), `extension/cards.js`, `content.js`, `collection.js`, `page-check.js`, `options.html/.js`, `scripts/extension-smoke.mjs`, nowy test `test/extension-selectors.test.mjs`, `docs/REPOSITORY-MAP.md`, `extension/README.md`, `CHANGELOG.md`.
- **Akceptacja:** (a) test: każdy `data-testid`/selektor użyty w kodzie wtyczki jest zadeklarowany w `selectors.js` (statyczny przegląd listy nazw, nie tekstu źródła — raport zwraca nazwy i zgodnie z testem muszą się pokrywać z użytymi kluczami); (b) smoke: fixture ze zmienionymi `data-testid` daje raport z listą nazw „0” i czerwoną kropką kanarka; (c) test: raport nie zawiera żadnego ze stringów z fixture (tytuł, cena, nazwa sprzedawcy); (d) `npm run verify` zielony.
- **Ryzyko:** niskie. Pułapka: kolejność skryptów w manifeście i `scripts/extension-smoke.mjs` (wpis scanner-specialist z 2026-12-01). Refaktor selektorów nie może zmienić zachowania — porównać wyniki smoke przed/po.
- **Pierwszy eksperyment:** dodać sam raport (bez przenoszenia selektorów) i poprosić właściciela o jedno wklejenie na żywo; resztę robić dopiero po zobaczeniu realnych „0”.

### Cykl 2 (S–M, 0.12.0) — Powiadomienia o ofercie w cenie
- **Teza:** odznaka na ikonie wymaga, żeby właściciel na nią spojrzał; jedna cicha systemowa notyfikacja „Nowa oferta w Twojej cenie: «Tom 5», 18 zł” zamienia sygnał w działanie.
- **Zakres:** `chrome.notifications` (nowe uprawnienie `notifications`, opisane w README jak `alarms`). Przy odświeżeniu odznaki (co 15 min, istniejący GET `shopping`) liczymy oferty w cenie, które nie były w ostatnim stanie (klucz: id oferty + cena). Pierwsze uruchomienie = tylko baza odniesienia, bez powiadomienia. Jedno zbiorcze powiadomienie na odświeżenie, najwyżej 1 na 30 min, cisza 22:00–7:00 (czas lokalny), przełącznik „Powiadomienia” w opcjach (domyślnie włączony, jedno pole, zero wpisywania). Kliknięcie otwiera stronę oferty z katalogu (link jak „Otwórz ofertę” w popupie) w nowej karcie — tylko po kliknięciu. Stan (ostatnie 200 kluczy) w `chrome.storage.local`.
- **Pliki:** `extension/notify.js` (czysta logika `newDeals(previous, current)`, importowana przez `background.js`; `// @ts-check` jeśli pasuje do `shared.mjs`), `extension/background.js`, `extension/options.*`, `extension/manifest.json`, `test/extension-notify.test.mjs`, `docs/FEATURE-NOTES.md`, `extension/README.md`, `CHANGELOG.md`.
- **Akceptacja:** testy czystej funkcji: baza odniesienia nie powiadamia; ta sama oferta w tej samej cenie nie powiadamia ponownie; spadek ceny tej samej oferty powiadamia; 403 i brak BookFlipa nie powiadamiają; cisza nocna i limit 30 min; ≥ 3 nowe oferty = jedna notyfikacja z liczbą; wyłączony przełącznik = zero notyfikacji.
- **Ryzyko:** szum (łagodzone limitem i ciszą). Uczciwe ograniczenie **[H]**: świeżość powiadomienia = świeżość skanu BookFlipa (wtyczka niczego nie sprawdza na Vinted), więc notyfikacja mówi „BookFlip właśnie zobaczył”, a nie „jest teraz”; tekst musi pisać „zapisana cena, sprawdź aktualną”. Zależność: pole id oferty i linku w odpowiedzi `shopping` (popup już je pokazuje) — potwierdzić z collector-specialist.
- **Pierwszy eksperyment:** tydzień z włączonymi powiadomieniami, licznik w storage (ile wysłano, ile kliknięto) widoczny w raporcie z cyklu 1.

### Cykl 3 (M, 0.13.0) — „W drodze” w popupie z jednym kliknięciem „Dotarło”
- **Teza:** wtyczka potrafi już „Kupione — w drodze”; brakuje drugiej połowy, więc stan „w drodze” gnije do ręcznej zmiany w aplikacji.
- **Zakres:** sekcja „W drodze (N)” w popupie (z `GET /api/extension/shopping` lub nowej trasy tylko do odczytu); przycisk „Dotarło” przy tomie → nowa akcja `received` w `POST /api/extension/action` (serwer sam ustala tom z ID wydania/oferty, stan egzemplarza z oferty lub „dobry” jako wartość domyślna do poprawienia w aplikacji; idempotentne: drugie kliknięcie nic nie zmienia). Wymaga funkcji w `collector*.mjs`, która zamienia egzemplarz „w drodze” na „mam” — **sprawdzić, czy istnieje** (collector-specialist); jeśli tak, to tylko adapter w `extension-actions.mjs`.
- **Pliki:** `src/extension-actions.mjs`, `src/extension-shopping.mjs` (lista w drodze), `extension/popup.*`, `extension/background.js`, `test/extension-writes.test.mjs`, `docs/FEATURE-NOTES.md`.
- **Akceptacja:** test: `received` bez tokena = 403; dwa kliknięcia = jeden egzemplarz „mam”, drugie bez błędu; tom bez egzemplarza „w drodze” = 409 z czytelnym kodem, nie zapis; nie rusza ręcznie ustawionego stanu egzemplarza; popup po akcji odświeża listę.
- **Ryzyko:** niskie-średnie (zapis). Obowiązuje reguła z wpisów QA: wszystkie zapisy przez jedną transakcję, wynik idempotentny. Uwaga o danych **[F, pamięć projektu]**: funkcje wymagające wpisów właściciela były nieużywane; tu wpis to jedno kliknięcie, więc wartość trzeba zmierzyć (ile „w drodze” starszych niż 14 dni na kopii).
- **Pierwszy eksperyment:** policzyć na kopii egzemplarze „w drodze” starsze niż 14 dni (jeśli 0 — cykl spada niżej).

### Cykl 4 (M, 0.14.0) — Porównanie ofert i skróty klawiszowe
- **Teza:** kolekcjoner często waha się między dwiema–trzema ofertami tego samego tomu (cena, stan, sprzedawca z innymi brakami). Dziś porównuje je w głowie na kilku kartach.
- **Zakres:** przycisk „Porównaj” w panelu oferty (do 6 pozycji w `chrome.storage.local`, bez wysyłania treści), nowa zakładka popupu „Porównanie”: tabela cena zapisana / stan (z BookFlipa) / źródło / wydanie / „w Twojej cenie” / „N Twoich braków u sprzedawcy” / link, sortowanie po cenie. Dane z nowej trasy `GET /api/extension/compare?ids=…` (≤ 6 ID, tylko odczyt, składanie z `collectionCards`, `sellerGaps`, `edition-market`). Skróty (`commands` w manifeście, bez nowych uprawnień): `Alt+Shift+B` zwiń/rozwiń panel, `Alt+Shift+N` przewiń do następnej karty „brakuje/w Twojej cenie” (przewija stronę właściciel, wtyczka nie wykonuje żądań), `Alt+Shift+P` dodaj ofertę do porównania.
- **Pliki:** `src/extension-compare.mjs` (nowy, wiersz w `docs/REPOSITORY-MAP.md`), `src/api-routes.mjs`, `src/tailscale-access.mjs` (lista GET), `extension/panel`/`content.js`, `extension/popup.*`, `extension/manifest.json`, `test/extension-compare.test.mjs`.
- **Akceptacja:** test: ≥ 7 ID = 400; oferta nieznana w katalogu = wiersz „brak w katalogu”, nie błąd całej trasy; sugestia po tytule nigdy nie dostaje „w Twojej cenie”; kolejność stabilna przy równych cenach; smoke: skrót dodaje i usuwa pozycję, 0 żądań poza 127.0.0.1.
- **Ryzyko:** niskie. Skróty mogą kolidować ze skrótami przeglądarki (użytkownik zmienia je w `chrome://extensions/shortcuts`; domyślne wybrać z `Alt+Shift`).
- **Pierwszy eksperyment:** same skróty `B` i `N` (S) przez tydzień, przed budową tabeli; jeśli właściciel ich nie używa, porównanie spada.

### Cykl 5 (L, warunkowy) — Inne strony: pomiar, potem jeden adapter
- **Teza:** wtyczka jako „wejście” z innych serwisów ma sens tylko tam, gdzie właściciel faktycznie kupuje, a BookFlip nie ma jeszcze danych.
- **Krok 0 (S, bez wtyczki, wykonać zaraz):** na kopii `data/bookflip-catalog.sqlite` policzyć, z których z 16 źródeł antykwariackich pochodzą oferty pewnie dopasowane do brakujących tomów w presetach, oraz ile z nich BookFlip ma w ogóle dziś (tabela źródło → oferty → brakujące tomy z ofertą). Jeśli antykwariaty dają < 10% trafień w braki, adapter sklepu nie ma sensu (oferty już są w katalogu, a nakładka powielałaby aplikację).
- **Krok 1 (tylko jeśli krok 0 uzasadni):** architektura adapterów: `extension/sites/<host>.js` z deklaracją selektorów (ISBN, cena, tytuł) i **opcjonalnymi** uprawnieniami hosta (`optional_host_permissions` + `chrome.scripting.registerContentScripts`, prośba o zgodę per sklep w opcjach), żeby manifest nie dostał 16 hostów naraz. Pierwszy adapter: sklep z największą liczbą trafień z kroku 0. Pokazuje ten sam panel „Kolekcja / Taniej u…” po ISBN ze strony produktu. Zero zapisu do katalogu, tylko GET lokalny.
- **Krok 1b (osobna, niezależna decyzja):** status „masz / brakuje w «X»” na stronie książki lubimyczytac (jeden tytuł, autor, ISBN z otwartej strony → lokalny GET; bez list i bez serii). Wcześniej: sprawdzić, czy właściciel w ogóle używa lubimyczytac w procesie zakupu (inaczej nie robić) i doczytać §18 regulaminu (odczyt był obcięty).
- **Pliki (krok 1):** `extension/sites/*.js`, `extension/manifest.json`, `extension/options.*`, `scripts/extension-smoke.mjs`, fixture strony produktu (zapisany przez właściciela ręcznie, nie pobierany przez agentów).
- **Akceptacja:** (krok 0) tabela liczb w `docs/pomysly/`; (krok 1) smoke na fixture, brak zapytań poza 127.0.0.1, wtyczka bez zgody na host nie ładuje się na stronie sklepu.
- **Ryzyko:** średnie (zależność od HTML sklepu, regulamin sklepu nieczytany). Rozmiar L, dlatego dopiero po cyklach 1–4.

### Poza wtyczką (do przekazania, bez cyklu wtyczki)
- **F — własna seria z lubimyczytac przez wklejenie (collector-specialist, S):** sprawdzić `parseCanon` na surowym tekście skopiowanym przez właściciela ze strony serii; dopisać tolerancję (prefiks „Tom N”, „#N”, nawiasy z rokiem, powtórzone tytuły) i test na krótkim, własnym, syntetycznym tekście (nie na skopiowanej treści serwisu). Kryterium: ≥ 90% tomów rozpoznanych w 3 seriach wklejonych przez właściciela.
- **J — telefon:** bez zmian w stosunku do rundy 2 (D7), wciąż warunkowy.

## Kolejność i uzasadnienie

1. **Cykl 0.11.0** (w toku) — dokończyć.
2. **Cykl 1 (diagnostyka, S)** — pierwszy, bo każdy następny cykl dotyka selektorów i potrzebuje sprzężenia zwrotnego z żywego Vinted; koszt mały, ryzyko niskie.
3. **Cykl 2 (powiadomienia, S–M)** — największy zysk na „zero-wejściowość”: właściciel nie musi niczego otwierać ani klikać, żeby dowiedzieć się o okazji.
4. **Cykl 3 (Dotarło, M)** — domyka pętlę kupna; po pomiarze starych „w drodze”.
5. **Cykl 4 (porównanie i skróty, M)** — wygoda, nie nowa zdolność; skróty najpierw jako tani test użycia.
6. **Cykl 5 (inne strony, L)** — krok 0 zrobić od razu (to zapytanie na kopii), resztę dopiero z liczbą.

## Założenia, które kwestionuję w tej rundzie

- **„Wtyczka to wejście do Kolekcji z innych stron.”** Dla serii wystarczy Ctrl+C i istniejące pole wklejania; wtyczka tylko dodaje ryzyko ToS (lubimyczytac §2 ust. 6 pkt 1, 2, 11).
- **„Odznaka wystarcza jako powiadomienie.”** Wymaga spojrzenia na pasek; zero-wejściowa wartość leży w jednej notyfikacji.
- **„Więcej stron = więcej wartości.”** Oferty 16 antykwariatów są już w katalogu; nakładka na ich stronach ma wartość tylko, jeśli właściciel je ręcznie przegląda — to do zmierzenia, nie do założenia.
- **„Lista kontrolna jakości wystarczy.”** Bez raportu, który wraca do agentów, lista skończy się „działa chyba”; dlatego raport jest częścią cyklu 1.
- **„Selektory w trzech plikach to koszt akceptowalny.”** Przy 18 wywołaniach każda zmiana Vinted to przeszukiwanie kodu; jeden plik konfiguracji to najtańsze utrzymanie, choć nie usuwa zależności od cudzego HTML.

## Dla zespołu (runda 3)

- [2026-12-01] product-innovator → koordynator (ustalenie): runda 3 w `docs/pomysly/2026-12-01-wtyczka-runda3.md` (do dopięcia na koniec roadmapy). Kolejność: 1 diagnostyka/selektory (0.11.1), 2 powiadomienia (0.12.0), 3 „Dotarło” (0.13.0), 4 porównanie + skróty (0.14.0), 5 inne strony (pomiar najpierw). „Utwórz kolekcję z serii” z lubimyczytac przez wtyczkę odrzucone (regulamin §2 ust. 6 pkt 1, 2, 11).
- [2026-12-01] product-innovator → collector-specialist (pytanie): (a) czy istnieje funkcja zamieniająca egzemplarz „w drodze” na „mam” do użycia w akcji `received`? (b) czy odpowiedź `shopping` ma id oferty i link na wiersz (potrzebne do klucza powiadomień)? (c) sprawdź `parseCanon` na wklejonym tekście strony serii (cel ≥ 90% tomów); `src/series-canon.mjs:83`, `src/extension-shopping.mjs`.
- [2026-12-01] product-innovator → market-intelligence (pytanie): krok 0 cyklu 5 — tabela „źródło antykwariackie → oferty pewnie dopasowane do brakujących tomów” na kopii `data/bookflip-catalog.sqlite`; czy masz gotowe zapytanie?

## Pomiar kroku 0 (2026-12-01)

Kopia `data/bookflip-catalog.sqlite` z 2026-11-22 (tylko odczyt, kopia usunięta), 6 kolekcji z `collectorPresets()` utworzonych na kopii (291 tomów, bez kopii posiadanych, więc każdy nieodłożony tom to brak). Liczone: aktywne `offer_matches` -> wydania (nie `is_unknown`) dzieł przypisanych do tomów (bez `excluded`), edycje PL (`polski`/`pol`/brak języka), bez ofert-zestawów (`offer_sets`). Oferty „kupowalne” = `available`/`unconfirmed`. Skrypt: scratchpad `m.mjs` (nie w repo).

Oferty kupowalne pewnie dopasowane do braków: 449 ofert, 174 tomy mają trafienie (z 178 przy wszystkich aktywnych: 481 ofert).

| Źródło | Oferty | Udział | Tomy z trafieniem | Tomy tylko stąd |
| --- | --- | --- | --- | --- |
| Vinted | 154 | 34,3% | 121 | 30 |
| Tezeusz.pl | 75 | 16,7% | 63 | 4 |
| Allegro Lokalnie | 65 | 14,5% | 63 | 5 |
| Vanaheim (antykw.) | 61 | 13,6% | 83 | 0 |
| Lagano (antykw.) | 54 | 12,0% | 73 | 0 |
| Empik | 27 | 6,0% | 34 | 0 |
| Skupszop.pl | 7 | 1,6% | 13 | 0 |
| BlackBooks.pl (antykw.) | 5 | 1,1% | 8 | 2 |
| Antykwariat Gryf | 1 | 0,2% | 2 | 2 |
| pozostałe 12 źródeł z `ANTIQUARIAN_SOURCES` | 0 | 0% | 0 | 0 |

(Tomy liczone po wierszach tom x kolekcja, więc kolekcje o wspólnych tomach liczą je wielokrotnie; ofert jest mniej niż „tomów”, bo jedna oferta pasuje do tomów kilku kolekcji.)

Razem 4 źródła antykwariackie: 121 ofert = 26,9% trafień (25,2% przy wszystkich aktywnych), z trafieniem w 96 z 174 tomów. Tomy, których jedynym źródłem jest antykwariat: 13 z 174 (7,5%), z czego Vanaheim i Lagano same nie są jedynym źródłem żadnego tomu (nakładają się z Vinted/Tezeusz); wyłączność dają tylko BlackBooks (2) i Gryf (2) oraz kombinacje antykwariatów.

Wniosek: formalnie próg „< 10% trafień” nie odpada (27%), ale prawie całość to dwa sklepy (Vanaheim, Lagano = 25,6 pp), a oferty i tak są w katalogu przez skan, więc wtyczka nic nie dodaje do pokrycia, tylko nakładkę „to brak w Kolekcji” na stronie sklepu. 12 z 16 źródeł nie ma żadnego trafienia w braki. Rekomendacja: nie budować ogólnej architektury adapterów (krok 1); jeśli w ogóle, to jednorazowy adapter Vanaheim, i tylko gdy właściciel potwierdzi, że otwiera ten sklep ręcznie. Ograniczenia: kopia ma 9 dni, 12 źródeł mogło dostać skan po jej wykonaniu, brak danych o tym, co właściciel przegląda ręcznie (brak danych nie dowodzi braku zainteresowania). Najtańszy test: zapytać właściciela, czy otwiera Vanaheim/Lagano ręcznie.
