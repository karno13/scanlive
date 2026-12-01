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
- **Wartość:** średnia-wysoka dla używania w terenie. **Koszt:** M–L (PWA, manifest, ścieżka). **Ryzyko:** niskie-średnie. Jedno żądanie na ręczne udostępnienie to czynność użytkownika.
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
