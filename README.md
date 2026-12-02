# BookFlip — skaner ofert i katalog książek

BookFlip to lokalna aplikacja na Windows, która skanuje oferty używanych książek, rozpoznaje książki i wydania (ISBN, tytuł, seria, tom) i prowadzi katalog w bazie SQLite, z interfejsem w przeglądarce. Główny serwer to `local-app.mjs`. **GitHub Pages jest tylko demonstracją**, nie uruchamia skanów ani nie przechowuje Twojego katalogu.

## Cel produktu

BookFlip pomaga znaleźć i kupić używane książki z **fantastyki i science fiction** — do własnej kolekcji i, docelowo, do odsprzedaży na Vinted. Ma dwa tryby, wybierane na ekranie startowym:

- **Moja kolekcja** — moduł **Kolekcja**: Twoje kolekcje, tomy i egzemplarze, braki z ofertami, alarm ceny tomu, czytanie i historia.
- **Cały rynek** — cały rynek: skaner, kolejka weryfikacji, katalog, okazje, snajper, Łowca.

Handel w pełnym sensie (zysk, koszty, sprzedaż) jest odłożony i domyślnie ukryty. Zasady, co jest odłożone i historia zmian kierunku: [Kierunek produktu](docs/PRODUCT-DIRECTION.md).

## Uruchomienie (Windows 11)

1. Zainstaluj Node.js **24 LTS (zalecany)** albo **22.16 lub nowszy z gałęzi 22**. W Node 22 moduł `node:sqlite` pozostaje eksperymentalny; wymagane API kopii SQLite pojawiło się w 22.16. Node 23 nie jest wspierany.
2. Pobierz aktualne repozytorium i rozpakuj je w osobnym folderze aplikacji.
3. Uruchom **`Uruchom BookFlip Scanner.cmd`** (lub `npm start`).
4. Otwórz `http://127.0.0.1:4317`.

Pozostaw serwer uruchomiony, gdy skanujesz lub identyfikujesz książki. Aplikacja domyślnie nasłuchuje **wyłącznie na localhost**; nie udostępniaj portu 4317 bez osobnego, przetestowanego rozwiązania uwierzytelnienia i sieci prywatnej.

Ustawienia przez zmienne środowiskowe (port, wyłączanie zadań w tle, klucze źródeł, druga kopia zapasowa) opisuje tabela w [PRODUCTION-CATALOG.md](PRODUCTION-CATALOG.md#konfiguracja).

### Dostęp z telefonu (Tailscale)

BookFlip można otworzyć z telefonu przez **prywatną sieć Tailscale i Tailscale Serve** (HTTPS, bez publicznego portu, bez Funnel). Na komputerze i telefonie potrzebny jest Tailscale na tym samym koncie; komputer musi być włączony.

Na Windows zamknij stary serwer BookFlip i uruchom **`Uruchom BookFlip przez Tailscale.cmd`**. Skrypt wykryje adres MagicDNS i konto właściciela, uruchomi prywatne proxy `tailscale serve --bg 4317` i lokalny serwer w trybie zgodnym z Tailscale. Na telefonie włącz Tailscale i otwórz wyświetlony adres HTTPS. Działanie lokalne na `127.0.0.1` pozostaje bez zmian.

**Nie stosuj `tailscale funnel`, przekierowania portu ani `0.0.0.0`.** Serwer dopuszcza wyłącznie dokładny host Tailscale Serve i tożsamość właściciela, nadal nasłuchując wyłącznie na localhost. Szczegóły konfiguracji, wyłączania i rozwiązywania problemów: [BookFlip przez Tailscale na telefonie](docs/TAILSCALE.md).

## Obszary aplikacji

Menu (pasek boczny, na telefonie dolny pasek) ma grupy z zakładkami: **Kolekcja**, **Dziś**, **Okazje** (Okazje, Paczki, Kupuję do, Rynek, Snajper), **Łowca** (Łowca, Zapas), **Kolejka**, **Książki** (Książki, Oferty), **Skan** (Źródła, Frazy) i **Ustawienia**. Tryb „Moja kolekcja” pokazuje Kolekcję, Okazje, Łowcę i Ustawienia i otwiera się na Kolekcji; w trybie „Cały rynek” aplikacja otwiera się na ekranie **Dziś**.

- **Kolekcja** — półka (regał kolekcji), ściana okładek, szuflada tomu z egzemplarzami, zakładki Braki (oferty teraz, lista na kiermasz), Czytanie i Historia.
- **Dziś** — co zmieniło się od ostatniej wizyty: nowe oferty i zmiany cen, liczba decyzji w kolejce, stan każdego źródła (czy działa, a jeśli nie, od kiedy i dlaczego), ostatni i następny skan oraz cztery miary z trendem. Każdy kafel otwiera przefiltrowaną listę; na telefonie przycisk „Nowy skan” otwiera formularz skanu.
- **Okazje** — oferty wyraźnie poniżej wyceny wydania albo w cenie, którą wskazałeś („Kupuję do”); indeks rynku i snajper (automatyczny skan najnowszych ogłoszeń Vinted, domyślnie wyłączony).
- **Łowca** — sprawdzenie książki w terenie: kod kreskowy aparatem, wyszukiwanie po tytule, wycena, praca bez sieci z paczki na telefonie.
- **Kolejka** — wszystko, co czeka na decyzję, w zakładkach: Weryfikacja ofert, Zestawy do uzupełnienia, Podejrzane przypisania i Możliwe duplikaty dzieł. Skróty są wspólne: ↑/↓ wybór, Enter akcja, X odrzuć, S pomiń. Zakładki „Szybkie” i „Do dodania” otwierają się jako siatka pewnych decyzji (zdjęcie oferty obok okładki), które zatwierdzasz jednym Enterem i cofasz w całości w „Ostatnich decyzjach”. Przy odrzuceniu (klawisz R) możesz zapisać regułę „odrzucaj takie zawsze”; reguły są w Ustawieniach.
- **Książki** — dzieła, wydania i serie. Dodruki tej samej książki trafiają do jednego dzieła; „Braki w katalogu” pokazują wydania bez wydawcy lub roku; „Wydawcy i serie” to jedna pisownia nazw i uniwersa; katalog można zasilać z Biblioteki Narodowej po autorze, wydawcy lub serii.
- **Oferty** — zapisane ogłoszenia z filtrami, historią cen i szczegółami (stan egzemplarza, sprzedawca, zdjęcia); grupowanie „Wg książki”. Zestawy (jedna oferta z kilkoma wydaniami, cena dotyczy całości) są tu i w Kolejce.
- **Skan** — Źródła: stan źródeł, formularz i przebieg skanu, harmonogram (automatyczny skan profilu co N godzin, domyślnie wyłączony), „Tylko polskie wydania”; Frazy: skuteczność fraz i profili skanu.
- **Ustawienia** — interfejs (motyw, tryb handlu), reguły odrzucania, dane i kopie zapasowe, diagnostyka identyfikacji i ręczne ponowienie kolejki.

`Ctrl+K` otwiera paletę poleceń w całej aplikacji. Stan na ekranie aktualizuje się na żywo: serwer wysyła zdarzenia (`/api/events`), a po zerwaniu połączenia strona łączy się ponownie i pobiera stan od nowa.

**Weryfikacja:** ISBN najpierw pokazuje propozycję; przypisanie następuje po zatwierdzeniu. Oferty bez ISBN dostają propozycje po tytule („pewna / możliwa propozycja”) — propozycja tylko wypełnia ISBN i uruchamia zwykły podgląd. ISBN nieznany źródłom zostaje w kolejce zamiast znikać. Znalezienie ISBN w źródłach zewnętrznych nie gwarantuje automatycznego przypisania: sprzeczne lub słabe dowody kierują ofertę do ręcznej weryfikacji. Z klawiatury: `1`–`5` propozycja, `Enter` zatwierdź, `X` odrzuć, `S` pomiń, `Z` zestaw, `J`/`K` następna/poprzednia, `F` tryb skupienia.

**Decyzje automatyczne (zawsze do cofnięcia w „Ostatnich decyzjach”):** ponownie wystawiona kopia ręcznie odrzuconej oferty (ten sam tytuł w tym samym źródle albo ten sam ISBN) jest odrzucana od razu; przy włączonym „Tylko polskie wydania” (domyślnie włączone) odrzucane są wydania obcojęzyczne. Ceny odniesienia z Empiku są w osobnej zakładce weryfikacji; pewne dopasowanie tytułu do katalogu może automatycznie przypisać dzieło z wydaniem „nieustalonym”, a cofniętej decyzji automat nie ponawia. Ręczne przypisania i zestawy nigdy nie są zmieniane automatycznie. Wydanie jest wybierane tylko, gdy ogłoszenie je wskazuje — inaczej oferta trafia do „Wydanie nieustalone” tej książki.

**Zdjęcia i okładki:** skaner zapisuje zdjęcie ogłoszenia; obrazy są pobierane przez lokalny serwer i trzymane w `image-cache` obok bazy.

**Tryb handlu** (Ustawienia → Interfejs) pokazuje statusy zakupu, ceny docelowe i koszty; domyślnie wyłączony.

## Dane i kopie zapasowe

**Nowa instalacja niczego nie importuje ze starego katalogu programu.**

- Windows: `%LOCALAPPDATA%\BookFlip\data\bookflip-catalog.sqlite`
- Linux: `$XDG_DATA_HOME/BookFlip/data/bookflip-catalog.sqlite` lub `~/.local/share/BookFlip/data/bookflip-catalog.sqlite`
- Plik stanu: `scan-status.json`, a log diagnostyczny: `local-app.log` — w tym samym katalogu danych.
- Zmienna `BOOKFLIP_CATALOG_DB` pozwala świadomie wskazać inną bazę.
- Stary `scan-results/` pozostaje nieużywany przez nowy domyślny magazyn SQLite; jego usunięcie nie jest wymagane i może pozbawić Cię archiwum.

**Aktualizacja:** zamknij BookFlip, wymień tylko pliki programu i uruchom ponownie. Nie usuwaj katalogu `%LOCALAPPDATA%\BookFlip\data`. Przed zmianami struktury istniejącej bazy program wykonuje kopię w podfolderze `backups`. Migracje bazy są niezmienne (nowa zmiana schematu to nowy plik w `migrations/`); co wnosi każda, opisuje [CHANGELOG](CHANGELOG.md).

### Kopia zapasowa

Serwer codziennie sam tworzy kopię w `backups` (zostaje 7 najnowszych); drugą kopię w innym miejscu włącza zmienna opisana w [PRODUCTION-CATALOG.md](PRODUCTION-CATALOG.md#konfiguracja). Kopię można też utworzyć w **Ustawienia → Dane i kopie zapasowe** albo poleceniem:

```powershell
npm run backup
npm run backup -- "D:\\Backups\\bookflip.sqlite"
```

Backup używa API SQLite (uwzględnia WAL), sprawdza integralność i nie nadpisuje istniejącej kopii. Zawiera katalog, historię cen, obserwowane oferty, notatki, serie i profile skanowania. Kopia na tym samym dysku nie chroni przed awarią dysku — trzymaj kopie także na innym.

### Przywracanie

1. Zamknij aplikację BookFlip przed przełączaniem plików katalogu.
2. Uruchom `npm run restore -- "ścieżka/do/kopii.sqlite" "ścieżka/do/odzyskanego.sqlite"`.
3. Narzędzie sprawdza integralność i wymagane tabele, a następnie tworzy **nowy** plik.
   Odmawia nadpisania istniejącej bazy, więc oryginał pozostaje nietknięty.
4. Uruchom aplikację ze zmienną `BOOKFLIP_CATALOG_DB` wskazującą odzyskany plik
   i zweryfikuj liczniki oraz przykładowe dane.
5. Dopiero po sprawdzeniu zdecyduj o zastąpieniu starej bazy. Nie podmieniaj pliku
   SQLite, kiedy serwer pracuje.

Nie commituj prawdziwych baz SQLite, historii skanów, cookies, kluczy ani innych danych prywatnych.

### Przeniesienie na inny komputer

Kod jest w prywatnym repozytorium `karno13/scanlive` (jedna gałąź `main`), a kopia bazy — jako spakowany załącznik wydania `db-RRRR-MM-DD` w tym samym repozytorium (baza ma ponad 100 MB, więc nie mieści się w samym repo). Na nowym komputerze (Node 22.16+ lub 24+, `gh auth login`):

```powershell
gh repo clone karno13/scanlive bookflip; cd bookflip
npm install
gh release download db-2026-12-02 -R karno13/scanlive -p "bookflip-catalog.sqlite.gz" -D $env:TEMP
# rozpakuj, np. 7-Zip albo Git Bash: gzip -d "$TEMP/bookflip-catalog.sqlite.gz"
npm run restore -- "$env:TEMP\bookflip-catalog.sqlite" "$env:LOCALAPPDATA\BookFlip\data\bookflip-catalog.sqlite"
npm start
```

`restore` sprawdza integralność i nie nadpisze istniejącej bazy. Sumę SHA-256 rozpakowanego pliku podaje opis wydania. Nową kopię do przeniesienia robi `npm run backup -- "<plik>.sqlite"`, potem `gzip -9` i `gh release create db-<data> <plik>.sqlite.gz`.

## Testowanie

```powershell
npm install          # jednorazowo: ESLint, Prettier, TypeScript (devDependencies)
npm run verify       # lint, typy, formatowanie i testy — po kolei, stop na pierwszym błędzie
npm test             # same testy; jeden plik: npm test -- test/rejected-offers.test.mjs
# test przeglądarkowy; jednorazowo: npm install --no-save --no-package-lock playwright@1.55.1 && npx playwright install chromium
node scripts/browser-smoke.mjs
```

`npm run verify` to kontrola przed zakończeniem pracy. `npm test` izoluje katalog SQLite, log i stan skanowania w katalogu tymczasowym osobno dla każdego procesu testowego i ogranicza czas testu do 30 sekund; uruchamiaj testy przez ten skrypt, aby nie korzystały z plików stanu użytkownika.

Test przeglądarkowy (`scripts/browser-smoke.mjs`) uruchamia Chromium na izolowanej niepustej bazie: wszystkie widoki w motywie jasnym i ciemnym, na komputerze i telefonie, z kontrolą kontrastu tekstu do tła (co najmniej 3:1). Nie zastępuje pełnego testu skanowania rzeczywistych portali. Repozytorium nie ma zdalnej kopii, więc pliki w `.github/workflows/` się nie uruchamiają — kontrolą jest `npm run verify`.

## Dokumentacja — gdzie co jest

| Pytanie                                                    | Dokument                                                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Jak uruchomić, zrobić kopię, przywrócić dane               | ten plik                                                                                                        |
| Co ustalone, jak pracować nad kodem, przepisy „jak dodać…” | [CLAUDE.md](CLAUDE.md) (po angielsku, czytany przez agenta na początku każdej sesji)                            |
| Po co jest produkt, dwa tryby, co odłożone                 | [Kierunek produktu](docs/PRODUCT-DIRECTION.md)                                                                  |
| Co wolno każdemu obszarowi (notatki dla agentów)           | [docs/FEATURE-NOTES.md](docs/FEATURE-NOTES.md) (po angielsku)                                                   |
| Jak pracuje zespół agentów i co sobie przekazują           | [docs/AGENT-TEAM.md](docs/AGENT-TEAM.md), [tablica zespołu](docs/TABLICA-ZESPOLU.md), pomysły w `docs/pomysly/` |
| Który plik do czego służy                                  | [Mapa repozytorium](docs/REPOSITORY-MAP.md)                                                                     |
| Jak wygląda baza                                           | [docs/SCHEMA.sql](docs/SCHEMA.sql) (generowany z migracji)                                                      |
| Jak działa identyfikacja i jakie są zmienne środowiskowe   | [Katalog i konfiguracja](PRODUCTION-CATALOG.md)                                                                 |
| Aktualizacja programu, migracje, dawne narzędzia JSON      | [Dane i migracje](docs/DATA-MIGRATION.md)                                                                       |
| Telefon przez Tailscale                                    | [docs/TAILSCALE.md](docs/TAILSCALE.md)                                                                          |
| Dlaczego nie ma Allegro, OLX i Dedalusa                    | [Rozpoznanie dostępu](docs/SOURCES-ACCESS-2026-11.md)                                                           |
| Co się zmieniło i kiedy                                    | [CHANGELOG](CHANGELOG.md); starsze wpisy i dawne raporty w `docs/archive/` (tylko historia)                     |

## Pomiar wydajności (bez internetu)

Pomiar kolejki identyfikacji: `npm run bench:identification -- --offers 1000`. Tworzy syntetyczne oferty bez ISBN w bazie pamięciowej i mierzy ich przekazanie do ręcznej weryfikacji. Nie korzysta z danych użytkownika ani z internetu; nie mierzy czasu odpowiedzi BN/Open Library ani skuteczności rozpoznawania książek.

Pomiar zapisu skanu: `npm run bench:scan -- --offers 1000`, a następnie `npm run bench:scan -- --offers 10000` — porównuje zapis nowych ofert z ponownym skanem zmieniającym 10% cen. Narzędzie tworzy osobną **syntetyczną** bazę w katalogu tymczasowym, nie łączy się z marketplace'ami, nie dotyka prywatnego katalogu i po pomiarze usuwa dane testowe. Opcja `--matched` przypisuje przed powtórnym skanem każdą ofertę do osobnego wydania (koszt analizy wielu grup; przygotowanie przypisań nie jest wliczane do czasu).

Wynik JSON zawiera czas obu operacji w milisekundach, liczbę ofert, zmian cen, obserwacji cenowych, rozmiar SQLite i RSS. Porównuj wyniki w podobnych warunkach (system, wersja Node, obciążenie). To nie jest pomiar rzeczywistego Vinted ani obietnica konkretnej szybkości.

## Opcjonalny autostart Windows

Serwer można uruchamiać w tle przy logowaniu bieżącego użytkownika. Rejestrację wykonuje właściciel; instalacja aplikacji ani start serwera nie włączają autostartu.

W PowerShell, w katalogu projektu:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/windows-autostart.ps1 -Action Enable
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/windows-autostart.ps1 -Action Status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/windows-autostart.ps1 -Action Disable
```

`Enable` zapisuje zadanie „BookFlip Local Server” na następne logowanie, bez jego natychmiastowego uruchomienia. `Disable` usuwa autostart, ale nie zatrzymuje już działającego serwera. Skrypt nie nadpisuje istniejącego zadania. Po przeniesieniu repozytorium wyłącz autostart i włącz go z nowego katalogu. Node.js musi być dostępny w PATH użytkownika.

Logi: `%LOCALAPPDATA%\BookFlip\logs\autostart.log` i `autostart-error.log`. Okno aplikacji otwórz pod `http://127.0.0.1:4317`. Harmonogram działa tylko przy uruchomionym serwerze; autostart nie wybudza uśpionego komputera. Skrypt sprawdza, czy serwer już odpowiada, zanim uruchomi nowy proces.
