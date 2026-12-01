# Mapa repozytorium — aktualny BookFlip

**Bieżący kierunek:** dwa tryby — „Mój” (moduł „Kolekcja”) i „Piaskownica” (skaner, katalog, okazje), fokus na fantastyce i SF; handel i sprzedaż odłożone ([Kierunek produktu](PRODUCT-DIRECTION.md)).

Jedna linijka na plik: do czego służy. Kod serwera leży w `src/` (od 2026-11-30; wcześniej w katalogu głównym), interfejs w `app/`, testy w `test/`, narzędzia w `scripts/`, migracje w `migrations/`. Szczegóły zachowań (trasy, parametry, progi, liczby) są w [CHANGELOG](../CHANGELOG.md) i w komentarzach na początku plików. Zmienne środowiskowe: [PRODUCTION-CATALOG.md](../PRODUCTION-CATALOG.md#konfiguracja).

## Aktywna aplikacja

### Serwer i uruchamianie

- `Uruchom BookFlip Scanner.cmd` — Start serwera na Windows (to samo co `npm start`)
- `Uruchom BookFlip przez Tailscale.cmd`, `scripts/start-tailscale.ps1` — Start z prywatnym dostępem z telefonu przez Tailscale Serve
- `scripts/windows-autostart.ps1` — Opcjonalny autostart przy logowaniu (Status/Enable/Disable); aplikacja nigdy go sama nie włącza
- `src/local-app.mjs` — Serwer HTTP: rozdział żądań, pliki interfejsu, start procesu i trasy zależne od stanu trwającego skanu (`/api/search`, `/api/today`, `/api/events`)
- `src/routes/image-routes.mjs` — Trasy zdjęć ofert i okładek
- `src/routes/review-routes.mjs` — Trasy kolejki weryfikacji: zadania identyfikacji, decyzje, decyzje wsadowe, sprawdzanie ISBN
- `src/routes/catalog-routes.mjs` — Trasy katalogu: dzieła, wydania, warianty, serie, osoby, zasilanie z BN, skup, eksport historii
- `src/routes/offer-routes.mjs` — Trasy ofert i zestawów
- `src/routes/source-routes.mjs` — Trasy widoku „Źródła”: stan źródeł i profile skanowania
- `src/routes/export-routes.mjs` — Pobieranie CSV (okazje, frazy, kolekcje): `GET /api/export/deals.csv`, `/api/export/phrases.csv`, `/api/export/collector.csv`
- `src/routes/collector-photo-routes.mjs` — Zdjęcia egzemplarzy kolekcji: `PUT`/`GET`/`DELETE /api/collector/copies/:id/photo` (zapis jako data URL w JSON, większy limit ciała)
- `src/exports.mjs` — `toCsv(rows, columns)` dla polskiego arkusza (BOM, średnik, przecinek dziesiętny, ceny z groszy) i zestawy kolumn okazji i fraz
- `src/app-runtime.mjs` — Wspólne dla procesu: otwarty katalog, usługa skupu, dziennik zdarzeń, stan skanu w pliku, blokada zapisu historii, `send` / `readJson`
- `src/scan-engine.mjs` — Przebieg skanu: walidacja żądania, odczyt źródeł z ponowieniami i stronicowaniem, kontrola języka Vinted, zapis ofert w trakcie skanu
- `src/background-jobs.mjs` — Zadania w tle po każdym przebiegu identyfikacji (`schedule*`): strony ofert, propozycje, ISBN, zestawy, cykl życia ofert, braki wydań
- `src/router.mjs` — Tabela tras: wzorce `/api/x/:id`, pierwsze dopasowanie wygrywa
- `src/api-routes.mjs` — Proste trasy JSON `/api/...` (tabela `apiRoutes`, handler zwraca wynik): katalog, kolejka, reguły, ustawienia, kopie, tryb handlu. Trasa z parametrem `catalog` w handlerze dostaje otwarty katalog albo żądanie kończy się 503
- `src/static-asset-path.mjs` — Które ścieżki plików interfejsu wolno serwować
- `src/static-files.mjs` — Pliki interfejsu z gzip, `ETag` i odpowiedzią 304
- `src/app-shell.mjs` — Pliki potrzebne do startu strony (graf importów od `/app.js`, arkusze) → linki `modulepreload` w index.html i identyfikator wersji dla service workera
- `src/tailscale-access.mjs` — Dopuszcza tylko host Tailscale Serve i tożsamość właściciela
- `src/live-events.mjs` — Strumień zdarzeń `/api/events` (skan, kolejka, źródła) zamiast odpytywania

### SQLite i dane

- `src/catalog-production.mjs` — Otwiera bazę, składa źródła metadanych, uruchamia `src/startup-jobs.mjs`
- `src/catalog-migrations.mjs` — Stosuje migracje z `migrations/` z kontrolą sum
- `migrations/NNN_*.sql` — **Niezmienne** migracje (`001`–`007`, `099`–`137`); nowa zmiana = kolejny numer
- `docs/SCHEMA.sql`, `scripts/dump-schema.mjs`, `test/schema-doc.test.mjs` — Aktualny schemat bazy w jednym pliku (generowany z migracji); test pilnuje, by był aktualny
- `docs/pomysly/*.md` — Bieżące pomysły i analizy agentów (jeszcze nie wdrożone); starsze w `docs/archive/pomysly/`
- `src/startup-jobs.mjs` — Naprawy danych przy starcie jako zadania jednorazowe z flagą (`runOnce`)
- `src/catalog-data-location.mjs` — Ścieżka bazy w `%LOCALAPPDATA%` i kopia przed migracjami
- `src/auto-backup.mjs` — Codzienna kopia bazy w `backups` (7 najnowszych), opcjonalnie druga lokalizacja
- `src/backup-verify.mjs` — „Sprawdź kopię”: nagłówek i rozmiar (ucięty plik), `integrity_check`, liczba tabel; `POST /api/data/backup/verify`
- `src/safety-backup.mjs` — Kopia bazy tuż przed krokiem nieodwracalnym (scalanie duplikatów przy starcie): `VACUUM INTO`, kontrola integralności, 3 najnowsze
- `src/catalog-repository.mjs` — Interfejs repozytorium katalogu (metody bazowe)
- `src/sqlite-catalog-repository.mjs` — Repozytorium SQLite: dzieła, wydania, oferty, zadania identyfikacji
- `src/sqlite-numbered-params.mjs` — Zapytania z `?1`, `?2` (numerowane parametry) działają też na Node 22 (CI): przy `prepare` repozytorium zamienia je na zwykłe `?` i ustawia wartości w kolejności
- `src/sqlite-single-store.mjs` — Zapis skanu i ręcznych akcji w SQLite (jedyny tryb magazynu)
- `src/offer-ingest.mjs` — Jedyna droga zapisu ofert ze skanu (typ `ScannedOffer`)
- `src/offer-identity.mjs` — Normalizacja adresu oferty i identyfikator ogłoszenia w źródle
- `src/offer-history.mjs` — Funkcje pomocnicze dawnego formatu historii ofert (ISBN, struktura)
- `src/history-brief.mjs` — Lekkie etykiety książek dla listy ofert
- `src/sqlite-history-read.mjs` — Odczyt zgodny z dawnym `/api/history` (tylko eksport i narzędzia)
- `src/price-analysis.mjs` — Agregaty cen książek dla eksportu historii
- `src/catalog-api.mjs` — Odczyty list: dzieła, wydania, oferty, grupy ofert
- `src/review-queue.mjs` — Kolejka weryfikacji: zadania, koszyki, plan „Szybkie”, decyzje, kandydaci lokalni
- `src/offer-workspace-api.mjs` — Notatki, cena docelowa i obserwowanie ofert
- `src/scan-profiles-api.mjs` — Zapisane profile skanowania w SQLite
- `src/work-series-api.mjs` — Serie właściciela: „Seria i tom” przy książce oraz własne serie (`own_series`) — tworzenie, dodawanie i usuwanie książek, zmiana nazwy i grupy

### Skanowanie i źródła

- `src/marketplaces.mjs` — Adaptery źródeł, `readSourceHtml`, filtr książek
- `src/antiquarian-sources.mjs` — Antykwariaty czytane po kategorii: adresy kategorii, stronicowanie i parsery list
- `src/html-text.mjs` — Tekst i atrybuty z HTML bez DOM (wspólne dla parserów)
- `src/marketplace-gate.mjs` — Wspólne, adaptacyjne tempo zapytań na źródło; każde zapytanie przechodzi tędy
- `src/local-scan.mjs` — Hosty źródeł i uruchomienie skanu z wiersza poleceń
- `src/search-policy.mjs` — Dopasowanie oferty do frazy i odsiewanie nie-książek
- `src/query-yield.mjs` — Analiza fraz na zapisanych wynikach: duplikaty, szum, propozycje fraz
- `src/scan-schedule.mjs` — Harmonogram skanów profilu i szybki skan najnowszych
- `src/vinted-stream.mjs` — „Strumień” snajpera: najnowsze ogłoszenia całej kategorii książek Vinted (przez bramkę), pamięć widzianych id, dopasowanie tytułów do fraz dzieł katalogu; co 5 min przy włączonym snajperze (`streamTick` w `src/scan-schedule.mjs`) skan „najnowsze” tylko dopasowanych fraz; nowo przeczytane ogłoszenia spoza katalogu (bez zestawów) są zapisywane na 21 dni, do 250 000 wierszy, w `stream_listings` (migracja 152; klucz klastra, tytuł, cena, czas odczytu) dla „Odkrywcy rynku”
- `src/market-discovery.mjs` — „Odkrywca rynku”: grupuje tytuły ze `stream_listings` w klastry (dwa pierwsze znaczące słowa po stemie 6 liter, bez nazwiska autora i słów opisowych; `reclusterListings` przelicza klucze raz przy starcie), pomija tytuły pasujące do fraz katalogu i usuniętych dzieł, liczy ogłoszenia 7/30 dni, kwartyle ceny, linki; ranking częstość × mediana ceny; `GET /api/discovery`, sekcja „Na rynku, a nie w katalogu” w „Rynku”
- `src/scan-cancellation.mjs` — Anulowanie trwającego skanu
- `src/scan-diagnostics.mjs` — Ograniczona diagnostyka przebiegu skanu
- `src/source-blocks.mjs` — Źródła blokujące odczyt i „brak legalnego dostępu” (Allegro, OLX)
- `src/source-status.mjs` — Czy źródło działa, od kiedy nie i dlaczego
- `src/source-details.mjs` — Fakty ze strony produktu (JSON-LD, atrybuty)
- `src/vinted-detail.mjs` — Odczyt strony ogłoszenia Vinted: język, ISBN, stan, zdjęcia
- `src/vinted-detail-cache.mjs`, `src/vinted-detail-sqlite-cache.mjs` — Pamięć podręczna stron Vinted: w procesie i w SQLite
- `src/language-policy.mjs` — „Tylko polskie wydania”: odrzucanie wydań obcojęzycznych
- `src/starter-profiles.mjs` — Profile skanowania tworzone przy pierwszym uruchomieniu
- `src/reference-parsers.mjs` — Parsery stron przeniesione z dawnego skanera

### Identyfikacja: ISBN i metadane

- `src/isbn.mjs` — Odczyt ISBN z oferty (tylko dowody, bez zgadywania)
- `src/isbn-normalization.mjs` — Czyszczenie i walidacja ISBN, formy 10/13
- `src/catalog-resolver.mjs` — ISBN → wydanie: wybór rekordu BN / Open Library
- `src/identification-worker.mjs` — Przetwarzanie zadań identyfikacji i kierowanie do weryfikacji
- `src/identification-scheduler.mjs` — Kadencja partii identyfikacji, wznowienie po restarcie
- `src/identification-retry.mjs` — Ponowienie zadań, gdy ISBN trafił już do katalogu
- `src/metadata-lookup.mjs` — Zapytanie o ISBN w kolejnych źródłach z cache SQLite
- `src/metadata-http.mjs` — Limity zapytań do dostawców i krótki cache w procesie
- `src/metadata-record.mjs` — Wspólny kształt rekordu metadanych
- `src/metadata-sources/bn.mjs` — Biblioteka Narodowa (pierwsze źródło)
- `src/metadata-sources/open-library.mjs` — Open Library
- `src/metadata-sources/e-isbn.mjs` — e-ISBN, krajowy rejestr ISBN
- `src/metadata-sources/google-books.mjs` — Google Books, tylko z kluczem
- `src/metadata-sources/lubimyczytac.mjs` — lubimyczytac.pl, tylko przez `src/isbn-lookups.mjs`
- `src/isbn-lookups.mjs` — Szukanie nieznanych ISBN na lubimyczytac.pl w tle
- `src/bn-marc.mjs` — Odczyt rekordu MARC 21 z BN: osoby, serie, tomy
- `src/catalog-bibliography.mjs` — Osoby z rolami, serie i opis fizyczny wydań
- `src/catalog-title-isbn.mjs` — Kandydaci ISBN po tytule
- `src/title-proposals.mjs` — Propozycje wydań po tytule dla ofert bez ISBN
- `src/title-consistency.mjs` — Wykrywanie ISBN niepasującego do tytułu oferty
- `src/title-repair.mjs` — Poprawa tytułów wielkimi literami lub bez polskich znaków
- `src/publisher-names.mjs` — Jedna pisownia wydawców
- `src/name-aliases.mjs` — Ręczne łączenie wariantów nazw wydawców i serii

### Weryfikacja i decyzje

- `src/offer-enrichment.mjs` — Dane ze strony oferty w tle, ponowienia po blokadzie
- `src/offer-editions.mjs` — Wydania tworzone z ogłoszenia, gdy nikt nie zna ISBN
- `src/offer-assignment.mjs` — Ręczna zmiana lub odłączenie przypisania oferty
- `src/game-material.mjs` — Podręczniki do gier i wydania obcojęzyczne poza katalogiem
- `src/bundle-detection.mjs` — Wykrywanie zestawów po słowach i tytułach z katalogu
- `src/broad-phrase.mjs` — Szeroka jednowyrazowa fraza skanu: oferta znaleziona tylko nią nie zakłada nowego dzieła (do weryfikacji)
- `src/junk-works.mjs` — Dzieła powstałe tylko z szerokich fraz: lista kandydatów i usunięcie zbiorcze (przez catalog-removal)
- `src/rejected-offers.mjs` — Odrzucanie powtórek wcześniej odrzuconych ofert
- `src/catalog-removal.mjs` — „Usuń z katalogu”: ukrycie dzieła, odrzucenie jego ofert (także przyszłych), przywracanie
- `src/rejection-rules.mjs` — Reguły „odrzucaj takie zawsze” (sprzedawca, fraza, cena)
- `src/review-batches.mjs` — Decyzje wsadowe „Szybkie” i „Do dodania”, cofane w całości
- `src/empik-references.mjs` — Odwracalne przypisanie cen odniesienia Empiku do dzieła

### Katalog: dzieła, wydania, serie

- `src/work-grouping.mjs` — Grupowanie wydań w dzieła i kandydaci na duplikaty
- `src/distinct-works.mjs` — „To różne książki”: odwracalne rozdzielenie duplikatów
- `src/edition-variants.mjs` — Warianty cenowe wydań i „Wydanie nieustalone”
- `src/edition-gaps.mjs` — Uzupełnianie wydawcy i roku wydań ze źródeł (odwracalne)
- `src/edition-series.mjs` — Cykl i tom z ogłoszeń i e-ISBN
- `src/catalog-series.mjs` — Widok serii: uniwersum → cykl → tom
- `src/universes.mjs` — Uniwersa jako dane (tabela `universes`)
- `src/catalog-seeding.mjs` — Zasilanie katalogu z BN po autorze, wydawcy lub tytule
- `src/catalog-insights.mjs` — Kompletność danych i braki w katalogu
- `src/catalog-authors.mjs` — Autorzy katalogu (jeden na osobę) i filtr dzieł po autorze
- `src/catalog-labels.mjs` — Etykiety: własne znaczniki na książkach (`work_labels`), lista, filtr katalogu
- `src/label-collections.mjs` — Etykiety jako kolekcje: tworzenie, zmiana nazwy i scalanie, kolejność i numer tomu, kopiowanie własnych serii do etykiet (migracja 143)
- `src/label-groups.mjs` — Podetykiety w etykiecie: tworzenie, zmiana nazwy, usuwanie (książki wracają na główną listę), przypisywanie książek (`work_labels.group_id`, migracja 148); tylko widok etykiety, nie znaczniki
- `src/label-market.mjs` — „Rynek” etykiety: najtańsza dostępna polska oferta na książkę (wycena i oszczędność jak w Okazjach), „brak ofert”, luki w ręcznej numeracji tomów; tylko SELECT, `GET /api/catalog/labels/:name/market` (cel całej etykiety: `PUT .../target`)
- `src/collector-export.mjs` — „Eksport kolekcji”: CSV wszystkich kolekcji albo jednej (tom, stan, egzemplarze z ceną i źródłem, czytanie, przypięte książki; `collectorCsv`, trasa `/api/export/collector.csv` w `src/routes/export-routes.mjs`)
- `src/collector-import.mjs` — „Kolekcja z etykiety”: etykieta właściciela jako kolekcja jednym kliknięciem (jeden tom na tytuł, numery z etykiety, podetykiety jako podserie, książki przypięte ręcznie; `collectionFromLabel`, `labelsForCollections`)
- `src/collector-photos.mjs` — „Zdjęcia egzemplarzy” (migracja 161): zdjęcie właściciela przy egzemplarzu, typ sprawdzany po bajtach, zdjęcie posiadanego egzemplarza jako okładka tomu; trasy w `src/routes/collector-photo-routes.mjs`
- `src/collector-upgrade.mjs` — „Szukam lepszego egzemplarza”: tomy, które właściciel chce wymienić na lepszy stan (`app_preferences` `collector_upgrades`), i najtańsze oferty w tym stanie albo lepszym (`collectorUpgrades`, Braki → „Lepszy egzemplarz”)
- `src/collector-rarity.mjs` — „Rzadkość tomu”: jak często tom pojawia się na rynku (ogłoszenia wydań przypiętych książek w ostatnich 365 dniach, nie dłużej niż aplikacja widzi oferty), poziom rzadki / czasem / częsty / nie widziano (`volumePulses`, w szczegółach kolekcji, Brakach i Kiermaszu)
- `src/collector-sellers.mjs` — „Od jednego sprzedawcy”: sprzedawcy z co najmniej 2 brakującymi książkami kolekcji naraz (oferty wydań przypiętych książek, najtańsza na tom, jedna książka = jedna pozycja), w odpowiedzi `/api/collector/hunt` (`sellers`)
- `src/collector-value.mjs` — „Wartość półki w czasie”: jeden punkt dziennie (wartość półki, tomy, wydane, dokończenie) zapisany przy otwarciu Półki w `app_preferences` `collector_value_days` (400 dni), zmiana w 30 dni na Półce i linia w Historii (`valueTrend` w `/api/collector` i `/api/collector/history`)
- `src/collector-budget.mjs` — „Budżet miesiąca” w Brakach: kwota na miesiąc w `app_preferences` `collector_budget` (grosze), wydane w tym miesiącu z cen egzemplarzy, plan braków z ofertą, które mieszczą się w reszcie (`budget` w `/api/collector/hunt`, `PUT /api/collector/budget`)
- `src/genre-focus.mjs` — „Fokus: fantastyka i SF”: odwracalne usuwanie dzieł spoza gatunku (BN) i szkolnych tytułów bez gatunku, przy starcie i po każdym przebiegu identyfikacji; `GET /api/genre-focus`, `POST /api/genre-focus/restore`; karta w Ustawieniach (`app/views/genre-focus.js`)
- `src/collector-digest.mjs` — „Od ostatniej wizyty” na Półce: nowe oferty i obniżki brakujących tomów (przez ISBN przypiętych książek, tylko polskie wydania), książki przypięte przez dopasowanie, nowe egzemplarze od „Przejrzane” (`app_preferences` `collector_seen_at`); w odpowiedzi `/api/collector` (`digest`), `PUT /api/collector/digest/seen`
- `src/collector-reading-year.mjs` — „Kolekcja” - Rok w książkach (bez migracji, cele w `app_preferences`): roczny cel czytelniczy (`setReadingGoal`), tempo i prognoza (`readingPace`), podsumowanie roku z okładkami, oceną, najlepszym miesiącem i kolekcją roku (`readingYear`; `GET /api/collector/reading-year`, `PUT /api/collector/reading-goal`)
- `src/collector.mjs` — „Kolekcja”, osobny moduł kolekcjonera (migracja 157): kolekcje z gotowych lub wklejonych list, tomy, dopasowanie tomów do katalogu (`matchCollection`, ręczne przypięcia i odpięcia wygrywają), egzemplarze, półka (`collectorShelf`) i kolekcja (`collectionDetail`) z okładkami, ofertami i wyceną, oferty tomu (`volumeOffers`) i okładka wybrana z nich, książki etykiety bez tomu (`unassignedLabelBooks`, `ignoreWork`), oferty jednej książki (`workOffers`); kreator: podserie (`editSection`), tomy (`addVolume`, `editVolume`, `deleteVolume`), nazwa i uniwersa (`renameCollection`); Polowanie (`collectorHunt`), Historia (`collectorHistory`), lista na kiermasz (`collectorFairList`) i zasilanie aplikacji: Okazje „Mój”, powiadomienia, snajper, „Kupiłem” (`collectorWantedWorkIds`, `collectorWorkSeries`, `collectorPhrases`, `collectorMarkOrdered`); trasy `/api/collector…`
- `src/collector-alarm.mjs` — „Alarm ceny tomu” (bez migracji): „Kupuję do” brakującego tomu kolekcji jako cel ceny; `collectorAlarms` zwraca dla oferty (wydanie, dzieło, cena) alarm tomu, jeśli cena jest w limicie (tylko przez wydanie/ISBN przypiętej książki, polskie wydania); `listDeals` dodaje taką ofertę jako okazję z polem `alarm`, stąd „Nowe okazje”, Web Push i „Okazje” trybu „Mój”
- `src/collector-reading.mjs` — „Kolekcja” - Czytanie (migracja 160): status tomu (nieprzeczytany, czytam, przeczytany), data, ocena 1–5 i notatka (`setReading`, `PUT /api/collector/volumes/:id/reading`), „następny do przeczytania” i postęp czytania kolekcji (`readingSummary`, `shelfReading`), statystyki do Historii (`readingHistory`)
- `src/collection.mjs` — Tryb „Mój” jako kolekcja: stan książki „Mam” / „W drodze” / „Pomiń” albo brak (`collection_items`, migracja 153), postęp serii i koszt dokończenia (`seriesProgress`); `PUT /api/collection`
- `src/my-series.mjs` — Tryb „Mój”: etykiety wybrane jako „moje serie” (`app_preferences` `my_series`), ich książki, rynek każdej (`src/label-market.mjs`) , filtr Okazji do ich książek, frazy dla snajpera (`mySeriesPhrases`), nowe oferty z 7 dni (`recentOffers`), cel ceny dla brakujących (`setMissingTarget`), propozycje z katalogu (`seriesCandidates`, `addSeriesCandidates`), sprzedawcy z kilkoma brakującymi (`missingBySeller`), „Najbardziej chcę” (`setPriority`, `priorityWorkIds`), zakup → „w drodze” (`markOrderedOnPurchase`), stan dla Łowcy (`workInMySeries`, `mySeriesWorks`) i przełącznik powiadomień tylko z nich (`GET/PUT /api/my-series`, `GET /api/my-series/overview`, `GET /api/deals?scope=mine`)
- `src/series-canon.mjs` — Kanon serii: lista tomów etykiety (`series_volumes`, migracja 154; parser wklejonej listy), dopasowanie książek katalogu do tomów i nadanie numerów (`canonProposal`, `applyCanon`), kolekcja po tomach (`canonVolumes`), stan tomu bez książki (`series_volume_status`, migracja 155), frazy snajpera dla tomów spoza katalogu
- `src/series-canon-presets.mjs` — Gotowe listy tomów podane przez właściciela („Herezja Horusa”, 47; polska bibliografia Warhammera, 93, i jej części `canonPart`; Warhammer 40,000, 46), do wyboru w edytorze każdej etykiety, proponowane etykiecie o tej nazwie
- `src/catalog-measures.mjs` — Cztery miary ekranu „Dziś” z trendem
- `src/today.mjs` — Dane ekranu „Dziś” w jednym zapytaniu
- `src/week-report.mjs` — Raport „Ostatnie 7 dni” (tylko odczyt): 7 pełnych dób Europe/Warsaw, skany, okazje, źródła, frazy, prognozy, zapas; strzałka wobec poprzedniego tygodnia (`GET /api/report/week?to=`)
- `src/data-health.mjs` — Wskaźniki zdrowia danych na źródło: nowe oferty tydzień do tygodnia, brak ISBN i ceny, podejrzany spadek (`GET /api/data-health`)
- `src/review-unlock.mjs` — Kolejka weryfikacji w ofertach na decyzję: ile ofert odblokowuje top-N decyzji (`queue.unlock` w `/api/today`)
- `src/day-plan.mjs` — Plan dnia: uporządkowane karty (okazje, decyzje odblokowujące kolejkę, szybkie książki bez podaży) w `plan` z `/api/today`
- `src/deal-triage.mjs` — Skrzynka okazji: stan pracy nad okazją (obejrzane / odłożone / nie dla mnie), powrót po obniżce lub po czasie, mediana czasu reakcji; tylko widoczność, bez wpływu na ranking
- `src/phrase-stats.mjs` — „Frazy”: co przynosi każda fraza skanu (nowe oferty, okazje, bez ISBN), werdykt szum / ok / za mało danych, odwracalne wyłączanie dla skanów z harmonogramu (`/api/phrases`)
- `src/phrase-yield.mjs` — Fraze snajpera o najlepszej wygladzonej wydajnosci okazji na zadanie Vinted z 14 dni (scan_runs + okazje + offer_queries); 2 sloty partii (`SNIPER_YIELD_SLOTS`)
- `src/sniper-trials.mjs` — „Odkrywca” v2: próbne frazy snajpera z najlepszych klastrów `src/market-discovery.mjs` (≥ 5 ogłoszeń w 21 dni, mediana ≥ 20 zł); jedno miejsce w partii, pamięć prób w `app_preferences`, po 3 próbach bez przypisania po ISBN fraza odpada na 30 dni
- `src/isbn-rotation.mjs` — Obieg wyszukiwań po ISBN w snajperze: polskie wydania z ISBN-13 bez dostępnej oferty (bez usuniętych dzieł), od najdawniej szukanego; pamięć w `app_preferences` (kiedy, ile wyników), odstęp 3/7/14/30 dni po pustym wyniku; drugie miejsce ISBN partii (`SNIPER_ISBN_ROTATION_SLOTS`)
- `src/listing-card.mjs` — „Karta wystawienia”: trzy ceny (szybko / środek / cierpliwie) z orientacyjną szansą sprzedaży, konkurencja i gotowy tytuł z opisem na Vinted (`GET /api/editions/:id/listing-card`, bez sieci)
- `src/price-targets.mjs` — „Kupuję do … zł”: cena docelowa dla wydania albo dzieła (polskie wydania); oferta w tej cenie jest okazją niezależnie od wyceny (`/api/price-targets`, migracja 141)
- `src/stock.mjs` — Rejestr zapasu: sztuki jako stany i daty bez kwot (kupione → wystawione → sprzedane, odpuszczone), dziennik zmian z cofnięciem ostatniej, mediany czasów, „sprzedane w 30 dni” (`/api/stock`, migracja 142)
- `src/stock-aging.mjs` — Przypomnienie o obniżce dla sztuk „wystawione” leżących dłużej niż mediana sprzedaży indeksu (sugestia z progów karty wystawienia, tylko wyświetlana), „Obniżyłem cenę” / „Zostaw”, kalibracja szansy po ≥ 20 sprzedanych (`/api/stock/aging`, migracja 145)
- `src/activity.mjs` — „Puls rynku”: dzienne liczby (dni warszawskie, ostatnie 30) — nowe oferty w skanach, oferty, które zniknęły, ogłoszone okazje; tylko odczyt (`/api/activity?days=`)
- `src/deal-lifetime.mjs` — „Okno przewagi”: mediana opóźnienia „wystawiono → ogłoszono okazję” i czas życia okazji (oferty wciąż aktywne cenzurowane, grupa < 30 bez liczb), tylko odczyt (`/api/deals/lifetime`)
- `src/triage-learning.mjs` — „Zwykle odrzucasz”: wydawca lub sprzedawca, którego okazje właściciel odrzuca (≥ 8 głosów, dolna granica Wilsona ≥ 0,6; zakupy i werdykt „dobra” to głosy przeciw); tylko znacznik w Okazjach i opcjonalny filtr, nic nie jest ukrywane ani wyciszane
- `src/price-drops.mjs` — Obniżki cen ofert z historii cen (rośnie ≠ obniżka) i podpowiedź niższej ceny z mediany obniżek (≥ 30 zdarzeń, nie niżej niż 0,6 ceny); z niej lista „Prawie okazje” w `src/deals.mjs` (`near`, tylko dla `/api/deals`)
- `src/stock-attribution.mjs` — „Co przyniosło towar”: sztuki zapasu pogrupowane po frazie i sprzedawcy ze zrzutu z chwili „Kupiłem” (migracja 146), same liczby i dni, grupa < 5 sztuk bez wskaźnika (`/api/stock/attribution`)
- `src/watched-sellers.mjs` — „Obserwowany sprzedawca”: znacznik na id sprzedawcy źródła (migracja 147, `/api/watched-sellers`); oferta obserwowanego wchodzi do okazji już przy cenie poniżej wyceny, znacznik i filtr, bez zmiany rankingu i bez własnych żądań
- `src/seller-bundles.mjs` — „Paczki sprzedawców”: sprzedawcy z co najmniej 3 dostępnymi książkami o wiarygodnej wycenie, suma ceny i wartości (`/api/seller-bundles`, tylko SELECT)
- `src/entity-search.mjs` — „Szukaj”: sprzedawcy, autorzy i serie wydawnicze bez rozróżniania wielkości liter i polskich znaków; karta sprzedawcy (aktywne oferty z wycenami, zniknięte w 30 dni, mediana odchylenia) i autora/serii (obrót z indeksu rynku, żywe oferty, mediana ceny); `/api/search/entities?q=`, tylko SELECT
- `src/inflow-profile.mjs` — Napływ nowych ofert po godzinach tygodnia i z niego odstępy snajpera (15-60 min, budżet skanów nie rośnie; za mało danych = stały odstęp)
- `src/hunter.mjs` — „Łowca”: ISBN (i cena z półki) wobec katalogu: wydanie, wycena, szansa sprzedaży, oferty teraz, werdykt, „opłaca się do”, cel „Kupuję do”, sztuki w zapasie; ISBN spoza katalogu wyceniony z ofert z tym ISBN (`GET /api/hunter`, bez sieci)
- `src/hunter-pack.mjs` — „Łowca bez sieci”: paczka wszystkich ISBN, które Łowca umie ocenić (te same reguły co `src/hunter.mjs`), dla telefonu (`GET /api/hunter/pack`, bez sieci)
- `src/push-notify.mjs` — „Powiadomienia na telefonie”: subskrypcje (migracja 151), klucz VAPID, jedno powiadomienie o nowych okazjach po `recordDealAlerts` (`/api/push*`, `BOOKFLIP_PUSH=0`)
- `src/web-push.mjs` — Web Push bez bibliotek: szyfrowanie RFC 8291 (aes128gcm), podpis VAPID RFC 8292, wysyłka tylko do znanych usług powiadomień
- `src/deal-forecasts.mjs` — Rozliczenie prognoz okazji: sprzedaż w 30 dni ogłoszonych okazji vs. grupa kontrolna, Brier (`GET /api/deal-forecasts`)

### Oferty, zestawy i sygnał sprzedaży

- `src/offer-observations.mjs` — Stan egzemplarza, sprzedawca, opłaty, zdjęcia, surowe dane ogłoszenia
- `src/offer-kinds.mjs` — Rodzaj oferty: sklep / antykwariat / prywatna
- `src/offer-availability.mjs` — Oznaczanie ofert, których pełny skan już nie zwraca
- `src/offer-status.mjs` — Historia stanów oferty, przedział sprzedaży, ponowne wystawienia
- `src/offer-lifecycle.mjs` — Sprawdzanie stron ofert, które zniknęły ze skanów
- `src/offer-images.mjs` — Walidacja i lokalne proxy zdjęć oraz okładek
- `src/offer-sets.mjs` — Zestawy: jedna oferta z kilkoma wydaniami
- `src/listing-age-backfill.mjs` — Data wystawienia zapisanych ofert Vinted ze strony ogłoszenia (kilka co 4 min) oraz jednorazowa naprawa wieku „wczoraj”
- `src/shipping-backfill.mjs` — Koszt dostawy zapisanych ofert Vinted ze strony ogłoszenia
- `src/set-descriptions.mjs` — Skład zestawu z opisu ogłoszenia
- `src/price-stats.mjs` — Statystyki cen w SQL, w groszach
- `src/deals.mjs` — „Okazje”: dostępne oferty wyraźnie poniżej wyceny swojego wydania (`/api/deals`) i ocena właściciela, czy okazja była trafna (`deal_verdicts`)
- `src/offer-worth.mjs` — „Warta ~X zł” oferty dla szuflady (`worth` w `/api/offers/:id`): ta sama wycena wydania co w „Okazjach” (bez tej oferty, dla jej stanu); null bez wiarygodnych cen
- `src/market-valuation.mjs` — Wycena rynkowa książki/wydania: przedział, wiarygodność, uzasadnienie
- `src/market-index.mjs` — Indeks rynku: wycena, szansa sprzedaży w 30 dni i obrót każdego wydania (`/api/market/index`); cele snajpera, frazy po ISBN najcenniejszych wydań (`isbnTargets`), frazy wyuczone z ogłoszeń (`learnedPhrases`)
- `src/valuation-backtest.mjs` — Backtest wycen (tylko odczyt): ostatnia cena zniknętych (sprzedanych) ofert do wyceny sprzed zniknięcia, bez danych z przyszłości (`/api/valuation/backtest`)
- `scripts/valuation-backtest.mjs` — Backtest progów wiarygodności (tylko odczyt, na kopii bazy): błąd mediany i n per poziom oraz warianty progów; `test/valuation-backtest-script.test.mjs`
- `src/deal-alerts.mjs` — „Nowe okazje”: okazja na świeżej ofercie ogłaszana raz (`deal_alerts`), sonda `deals` w `/api/events`
- `test/deal-precheck.test.mjs` — Sprawdzenie strony Vinted przed ogłoszeniem okazji (sprzedane/zarezerwowane odpadają, limit 3, odmowa bez ponowień)
- `src/buyback-quotes.mjs`, `src/buyback-skupksiazek.mjs` — Ceny skupu hurtowego (skupksiazek.pl)

### Rozszerzenie przeglądarki „Vinted Enhanced”

- `extension/` — Prywatne rozszerzenie Chrome/Edge (Manifest V3, instalacja „Załaduj rozpakowane”): panel na stronie ogłoszenia Vinted, wyceny na kartach list, identyfikacja nowych ofert, analiza szafy sprzedawcy, kalkulator zakupu; czyta tylko widoczną stronę, pyta wyłącznie lokalny BookFlip. Instrukcja: `extension/README.md`
- `src/extension-cards.mjs` — `GET /api/extension/cards`: wyceny kart ogłoszeń po ID ofert Vinted (do 20 naraz)
- `src/extension-identification.mjs` — `GET /api/extension/identify`: dopasowanie ogłoszenia spoza bazy po ISBN z opisu (suma kontrolna) albo sugestie po tytule; bez zapisu i bez przypisania
- `src/extension-collection.mjs` — `GET /api/extension/collection` i plakietki kart: kontekst „Kolekcji” dla ogłoszenia (brakuje / masz / w drodze, „Kupuję do”, lepszy egzemplarz) po dopasowaniu oferty lub ISBN; tytuł tylko jako oznaczona sugestia; tylko odczyt
- `src/extension-market.mjs` — `GET /api/extension/edition-market`: „Taniej u…” (do 3 tańszych aktywnych ofert tego samego pewnego wydania) i rozkład cen z 4 tygodni dla panelu wtyczki; tylko odczyt
- `test/extension-market.test.mjs` — „Taniej u…”, rozkład cen, mediana, pominięcia (sprzedane, zestawy, ≥ 10 000 zł), trasa HTTP
- `src/extension-seller-gaps.mjs` — `GET /api/extension/seller-gaps` i `/gap-sellers`: „ten sprzedawca ma jeszcze N Twoich braków” (aktywne oferty tego sprzedawcy pewnie dopasowane do brakujących tomów, PL, bez zestawów; książka z dwóch kolekcji raz) i top 3 sprzedawców z ≥ 2 brakami dla popupu; tylko odczyt
- `test/extension-adopt.test.mjs` — Wtyczka 0.10: proponowany „Kupuję do” (serwer liczy kwotę), „Dodaj do kolekcji” (kandydaci, idempotencja, brak zapisu bez pewnego dopasowania), „paczka kończy kolekcję”, zestaw, wybór sprzedawcy ze strony
- `test/extension-bundle.test.mjs` — Wtyczka 0.11: cała paczka (weryfikacja per oferta, obcy sprzedawca, idempotencja, transakcja), „Dokup do mety”, „kończy «X»” na kartach, przycisk z potwierdzeniem
- `test/extension-seller-gaps.test.mjs` — Braki u sprzedawcy: pominięcia (inny sprzedawca, nie-PL, sprzedane, zestawy), dedupliki, wskazówka z profilu, trasy HTTP, ścieżki wiadomości, teksty panelu
- `src/extension-shopping.mjs` — `GET /api/extension/shopping`: lista zakupowa popupu wtyczki (brakujące tomy, najbliższe mety najpierw, „Kupuję do”, najtańsza oferta w bazie; tylko odczyt)
- `extension/popup.html`, `extension/popup.js`, `extension/popup.css` — Popup wtyczki: lista zakupowa z linkami „Szukaj na Vinted” (zwykły link, otwiera go właściciel); `extension/card-state.js` — czysta logika kart list (stan, plakietka „w Twojej cenie”, ranking)
- `test/extension-shopping.test.mjs` — Lista zakupowa, plakietki kart z limitem, wydanie obce, omnibus, link wyszukiwania, logika kart, ostrzeżenie o błędnym ID
- `extension/selectors.js` — jedyne miejsce z selektorami i wzorcami DOM Vinted (karty, cena, tytuł, opis z ISBN, link sprzedawcy, typ strony); pierwszy skrypt treści, liczniki trafień dla raportu
- `src/extension-transit.mjs` — wtyczka 0.13: `GET /api/extension/in-transit` („W drodze”: egzemplarze zamówione, najstarsze pierwsze, książka z dwóch kolekcji raz) i akcja `received` („Dotarło”: w drodze → mam przez `updateCopy`, jedna transakcja, idempotentna)
- `extension/transit.mjs` — czyste teksty i wiersze sekcji „W drodze” popupu; `extension/icons/` + `scripts/extension-icons.mjs` — ikony PNG wtyczki (16/32/48/128) i ich generator bez zależności
- `test/extension-transit.test.mjs` — „W drodze”: lista, `received` (stan, idempotencja, cofnięcie transakcji, złe ID), trasa HTTP z tokenem, wiadomości tylko z popupu, ikony w manifeście
- `extension/notify.mjs` — Powiadomienia wtyczki (0.12): czyste decyzje (nowe ID ofert, pierwsze uruchomienie, odstęp 30 min, cisza 22–7, limit 500 ID) i `runNotify` z `chrome` jako argumentem (stan zapisany przed `notifications.create`)
- `test/extension-notify.test.mjs` — Powiadomienia: wybór nowych ID, baza przy pierwszym uruchomieniu, odstęp, granice ciszy nocnej, limit stanu, teksty, runner z atrapą chrome
- `extension/CHECKLIST.md` — 10 punktów do odhaczenia przez właściciela na żywym Vinted w Edge (z miejscem na wyniki i raporty)
- `extension/page-check.js` — Raport diagnostyczny („i” w panelu i na pasku: liczby trafień, połączenie, sparowanie, bez treści strony) i kanarek selektorów: czy strona listy Vinted ma odnośniki do ofert, a parser kart nic nie rozpoznał (komunikat na pasku wtyczki)
- `test/extension-routes.test.mjs` — Trasy `/api/extension/*` przez HTTP (kody 400, stany kart, tylko odczyt), stały ID z klucza manifestu, kanarek, walidacja ceny i strażnik bezpieczeństwa kodu rozszerzenia
- `src/extension-pairing.mjs` — token parowania wtyczki: tworzenie (32 B, w bazie tylko SHA-256 w `app_preferences`) i sprawdzenie (`timingSafeEqual`)
- `src/extension-actions.mjs` — `POST /api/extension/action`: „Ustaw Kupuję do” i „Kupione — w drodze” tylko dla tomów pewnie dopasowanych do ogłoszenia; idempotentne
- `scripts/extension-token.mjs` — `npm run extension-token`: nowy token parowania wtyczki dla bazy wskazanej jak w aplikacji, wypisany raz
- `extension/options.html`, `extension/options.js`, `extension/options.css` — Strona opcji wtyczki: wklejenie tokena do `chrome.storage.local` (czyta go tylko `background.js`)
- `test/extension-writes.test.mjs` — Token, trasa zapisu (brak/zły/stary token, obca trasa i origin), idempotencja akcji, brak zapisu bez pewnego dopasowania
- `scripts/extension-smoke.mjs` — Test rozszerzenia w Chrome (Playwright) na symulowanej stronie Vinted
- `AGENTS.md` — Zasady pracy nad rozszerzeniem dla agentów innych niż Claude Code

### Frontend

- `app/index.html` — Szkielet: sześć zakładek (Dziś, Kolejka, Książki, Oferty, Źródła, Ustawienia)
- `app/app.js` — Powłoka: zakładki, adres URL, łączenie widoków
- `app/sw.js` — Service worker: pełna kopia plików aplikacji jednej wersji (strona i ~80 modułów), z której start jest obsługiwany od razu i bez sieci; nowa wersja pobierana w tle w całości; `/api` nigdy nie trafia do kopii
- `app/manifest.webmanifest` — Opis aplikacji dla „Dodaj do ekranu początkowego” (na iPhonie warunek powiadomień)
- `app/styles/*.css` — Style w 16 plikach dołączanych z `index.html` w stałej kolejności (= kolejność kaskady): `tokens` (kolory jako zmienne, motyw ciemny zmienia tylko wartości), `base`, `shell` (pasek boczny i górny, nawigacja mobilna), `components`, potem obszary `today`, `queue`, `catalog`, `offers`, `sets`, `sources`, `settings`, `hunter`, `phrases`, `trading`, potem `design` (warstwa wyglądu „rewolucja” 2026-11: tło z poświatą, pływający panel boczny, przyciski-pigułki z gradientem, hero w „Dziś” i „Łowcy”, galeria kart w Okazjach; nadpisuje wcześniejsze pliki, więc nowy wygląd zmienia się tu, a nie w obszarach) i na końcu `collector` (moduł „Kolekcja”). Jedna reguła na selektor w danym kontekście; reguła, która musi przyjść po regule późniejszego pliku, stoi tam pod notatką „Z obszaru …”
- `app/frontend-utils.js` — Pomocnicze funkcje przeglądarki bez DOM
- `app/scan-stream.js` — Odczyt strumienia wyników skanu (NDJSON)
- `app/core/nav-groups.js` — Model nawigacji: grupy menu (pasek boczny i telefon) i ich zakładki; czyste dane bez DOM
- `app/core/api.js` — Wspólne zapytanie HTTP JSON
- `app/core/app-mode.js` — Dwa tryby aplikacji „Mój” i „Piaskownica”: grupy menu i zakładki każdego trybu, pamięć trybu (localStorage) i pytanie na starcie raz na sesję (sessionStorage)
- `app/core/barcode.js` — Kod kreskowy książki (EAN-13 978/979) z aparatu: `BarcodeDetector` przeglądarki albo własny dekoder linii obrazu, bez bibliotek
- `app/core/push.js` — Subskrypcja powiadomień tej przeglądarki przez service worker; teksty stanu
- `app/core/bibliography.js` — Czytelne etykiety BN, okładki i miniatury
- `app/core/detail-navigation.js` — Powrót ze szczegółów do listy bez utraty formularza
- `app/core/dialogs.js` — Dostępne okna potwierdzeń zamiast `confirm`/`alert`
- `app/core/formatters.js` — Formatowanie dat, kwot i HTML
- `app/core/valuation.js` — Wycena rynkowa w interfejsie: linia na liście, ramka na stronie książki
- `app/core/identification-progress.js` — Postęp kolejki identyfikacji
- `app/core/live.js` — Połączenie ze strumieniem `/api/events`, ponowne łączenie
- `app/core/preferences.js` — Preferencje interfejsu w `localStorage`
- `app/core/scan-limits.js` — Limit fraz skanu i profilu (wspólny dla interfejsu i serwera)
- `app/core/ux.js` — Etykiety stanów, niezapisane zmiany, odczyt kwot
- `app/core/view-history.js` — Widok ↔ adres URL (bez DOM)
- `app/views/today.js` — Ekran „Dziś”: kafle, źródła, skany, miary
- `app/views/pulse.js` — „Puls rynku” w „Dziś”: trzy małe wykresy słupkowe SVG (każdy z własną skalą, kolory serii --wp-s1/2/3), tooltip i tabela danych; czyste budowniczowie markup w teście
- `app/views/market-map.js` — „Mapa rynku” w Rynku: wykres punktowy SVG wydań z wiarygodną wyceną (szansa sprzedaży × wycena w skali log, wielkość = obrót), klik otwiera książkę; czysty markup w teście
- `app/views/price-chart.js` — Wykres historii cen wydania (kropki odczytów + linie ofert) w „Historii obserwacji cen”; czysty markup w teście
- `app/views/since-last-visit.js` — Moment poprzedniej wizyty dla „Dziś”
- `app/views/dashboard.js` — Zwinięty „Stan katalogu” na dole „Dziś”
- `app/views/queue.js` — „Kolejka”: zakładki typów decyzji i wspólne skróty
- `app/views/review.js` — Weryfikacja ofert: lista, propozycje, decyzje
- `app/views/review-bulk.js` — Zaznaczanie wielu ofert i jedna akcja dla wszystkich
- `app/views/review-batch.js` — Siatka kart w „Szybkie” i „Do dodania”
- `app/views/review-photo.js` — Powiększenie zdjęcia, zdjęcie obok okładki
- `app/views/reject-rule.js` — Okno „Odrzuć z regułą…” i lista reguł
- `app/views/duplicates.js` — „Możliwe duplikaty dzieł”
- `app/views/book-page.js` — Góra strony książki: kafelki cen (z ceną skupu), pasek akcji, lista ofert z linkami do ogłoszeń
- `app/views/removed-works.js` — „Usuń z katalogu” (bez potwierdzenia, z „Cofnij”) na stronie książki i na liście, panel „Usunięte z katalogu”
- `app/views/title-conflicts.js` — „Podejrzane przypisania” (tytuł niezgodny z wydaniem)
- `app/views/sets.js` — Zestawy: lista i skład
- `app/views/set-trading.js` — Koszt i scenariusz zestawu (tryb handlu)
- `app/views/catalog.js` — „Książki”: dzieła, wydania, filtry braków
- `app/views/catalog-names.js` — „Wydawcy i serie”: łączenie nazw, uniwersa
- `app/views/catalog-seeds.js` — Panel zasilania katalogu z BN
- `app/views/series.js` — Adnotacje serii i tomów w przeglądarce
- `app/views/edition-history.js` — Historia cen wydania z zapisanych obserwacji
- `app/views/work-prices.js` — Ceny książki we wszystkich wydaniach i wariantach
- `app/views/buyback.js` — Cena skupu przy wydaniach
- `app/views/offers.js` — „Oferty”: lista, filtry, szczegóły, grupowanie „Wg książki”
- `app/views/offer-reject.js` — „Odrzuć ofertę” w szczegółach oferty (także oferty z katalogu, po potwierdzeniu)
- `app/views/offer-worth.js` — Linia „warta ~X zł · −N% od wyceny” obok ceny w szufladzie oferty (dane z `worth` w `/api/offers/:id`)
- `app/views/offer-assignment.js` — Zmiana lub odłączenie wydania oferty
- `app/views/offer-workspace.js` — Notatki i obserwowanie ofert
- `app/views/deals.js` — „Okazje”: lista ofert poniżej wyceny, filtr wiarygodności, sortowanie
- `app/views/deals-keys.js` — „Okazje”: klawisze listy na komputerze (J/K, O, W/L/N, B, D, ?) — czysta logika: mapowanie klawiszy, następna karta, fokus po usunięciu, kiedy klawisze milczą
- `app/views/deals-keys.test.mjs` — Test tej logiki (bez DOM)
- `app/views/deals-swipe.js` — „Okazje” na telefonie: przesunięcie karty (lewo „Nie dla mnie”, prawo „Obejrzane”) — czysta logika: kierunek, próg, szybkość, kiedy gest się nie zaczyna
- `app/views/deals-swipe.test.mjs` — Test tej logiki (bez DOM)
- `app/views/deal-review.js` — „Okazje” → „Przegląd”: okazje jedna po drugiej, klawisze K/L/O/N/S/Z, przyciski dla telefonu, cofanie
- `app/views/deal-review.test.mjs` — Test klawiszy, licznika i podglądu oferty w Przeglądzie okazji
- `app/views/subtabs.js` — Pasek zakładek aktywnej grupy nawigacji pod nagłówkiem widoku (model: `core/nav-groups.js`)
- `app/views/hunter.js` — „Łowca”: sprawdzenie książki po ISBN i cenie z półki (`/api/hunter`), skanowanie aparatem (także ciągłe, z dźwiękiem i wibracją), pasek werdyktu pod aparatem, sesja w sklepie; czyste funkcje renderujące
- `app/views/hunter-pack.js` — Paczka Łowcy na telefonie: zapis w pamięci przeglądarki, odpowiedź w kształcie `/api/hunter` przy braku połączenia, stan i odświeżanie
- `app/views/hunter-search.js` — Łowca bez kodu kreskowego: szukanie po tytule, autorze lub wydawcy w paczce Łowcy (z siecią i bez), lista wydań do wyboru; „Ściąga na kiermasz” (co wypatrywać, „bierz do”, druk)
- `app/views/hunter-series.js` — „Seria” w Łowcy: czysty stan serii skanowania (nowy kod do sprawdzenia, ten sam w ciągu 3 s pomijany, późniejszy duplikat tylko podbija licznik), liczniki i znaczniki listy z dużym werdyktem; test obok
- `app/views/push-panel.js` — Przyciski „Włącz powiadomienia na tym urządzeniu” i „Wyślij próbne” w panelu snajpera
- `app/views/listing-card.js` — Panel „Wystaw” w szczegółach wydania: trzy ceny, konkurencja, tytuł i opis do skopiowania
- `app/views/price-targets.js` — „Kupuję do … zł”: panel celu w szczegółach wydania i książki, znaczek „Twoja cena ≤ X” w Okazjach, zwijana lista „Moje ceny docelowe”
- `app/views/stock.js` — „Zapas” (podwidok Łowcy): trzy kolumny stanów, przyciski przejść, mediany czasów („-” bez danych), pomocnicze „Kupiłem” (Okazje) i „Wystawiłem” (panel Wystaw)
- `app/views/bundles.js` — „Paczki sprzedawców” w Okazjach: zwijana sekcja kart sprzedawców z kilkoma wycenionymi książkami (`/api/seller-bundles`), cena wobec wyceny
- `app/views/entity-search.js` — Pole „Szukaj” w pasku u góry (klawisz `/`, wpis w palecie): karty sprzedawców, autorów i serii z `/api/search/entities`
- `app/views/phrases.js` — „Frazy”: statystyki fraz skanu (`/api/phrases`) i przełącznik wyłączenia (`PUT /api/phrases/disabled`), czyste funkcje filtra, podsumowania i tabeli
- `app/views/sniper.js` — „Okazje” → Snajper: włączanie, stan, lista ogłoszonych okazji, powiadomienia
- `app/views/market.js` — „Okazje” → „Rynek”: indeks wydań (wartość, szansa sprzedaży, obrót)
- `app/views/labels.js` — Etykiety: edytor na stronie książki, znaczniki na liście, filtr katalogu
- `app/views/label-collections.js` — Katalog → „Etykiety”: lista kolekcji, „Nowa etykieta”, zmiana nazwy (scalanie po potwierdzeniu), „Układaj okładki” (otwiera katalog w widoku Okładki), zwinięta lista książek z numerem tomu, dodawanie z wyszukiwarki
- `app/views/poster-canvas.js` — Wspólne elementy plakatów kolekcji (canvas): kolory i czcionka z tokenów, wczytanie okładek przez proxy obrazów, kadrowanie okładki, pasek postępu, PNG, pobranie albo udostępnienie na telefonie
- `app/views/collector-year-poster.js` — „Plakat roku”: „Rok w książkach” jako PNG (mozaika przeczytanych okładek z gwiazdkami, cel i postęp, pięć liczb roku)
- `app/views/collector-poster.js` — „Plakat kolekcji”: ściana okładek kolekcji z postępem jako PNG (canvas, okładki przez proxy obrazów aplikacji, kolory z tokenów), pobranie albo udostępnienie na telefonie
- `app/views/collector-read-poster.js` — „Przeczytane od A do Z”: plakat serii (kolekcji albo podserii) przeczytanej do końca, z datami pierwszej i ostatniej lektury; używa układu plakatu kolekcji
- `app/views/collector.js` — „Kolekcja” (strona startowa trybu „Mój”): cztery zakładki Półka · Braki (przełącznik „Oferty teraz” = dawne Polowanie z sekcjami i „Pokaż więcej” / „Na kiermasz (do druku)” = dawny Kiermasz) · Czytanie (czytam teraz, seria po kolei, rok w książkach z celem, przeczytane od A do Z, lektury) · Historia (nabytki z miniaturami, wydatki, skompletowane); półka z jedną linią „czytam teraz”, ściana okładek z filtrami i podseriami, karta kolekcji z menu „Więcej”, szuflada tomu (stan jako przełącznik Mam / W drodze / Brak, czytanie, oferta, zwijane „Kupuję do”, egzemplarze, przypięte książki, notatka); styl w `app/styles/collector.css`
- `app/views/my-series.js` — „Moje serie” (strona startowa trybu „Mój”): wybór etykiet jako serii, podsumowanie i rynek każdej serii (wiersze jak w „Rynku” etykiety)
- `app/views/cover-order.js` — Katalog → Okładki z etykietą: zamiana okładek miejscami (przeciąganie, Ctrl+←/→, przyciski ←/→), numer miejsca, zapis przez trasę kolejności etykiety z cofnięciem
- `app/views/sources.js` — „Źródła”: stan każdego źródła nad formularzem skanu
- `app/views/scanner.js` — Start skanu i śledzenie jego strumienia
- `app/views/scan-run.js` — Panel „Przebieg skanu”
- `app/views/scan-insights.js` — Diagnostyka lokalnego skanu
- `app/views/scan-profiles.js` — Zapisane wyszukiwania (profile)
- `app/views/scan-series.js` — „Szukaj po etykiecie”: książki wybranej etykiety (tytuł + autor) albo uzgodnione listy serii („Gotowe serie”) wstawiane jako frazy
- `app/views/scan-series-titles.js` — Listy tytułów grupy „Gotowe serie” w „Szukaj po etykiecie”: Świat Dysku, Herezja Horusa, Gotrek i Felix oraz całe uniwersa (Warhammer, Forgotten Realms, Dragonlance)
- `app/views/scan-schedule.js` — Automatyczny skan profilu co N godzin
- `app/views/trading-controls.js` — Przyciski następnych kroków pod panelem przebiegu
- `app/views/settings.js` — Ustawienia, skuteczność fraz, diagnostyka identyfikacji
- `app/views/data-tools.js` — Ustawienia → Dane: sprawdzenie ostatniej kopii (wynik po polsku), linki do eksportów CSV
- `app/views/palette.js` — Paleta poleceń `Ctrl+K`

### Testy i kontrole

- `test/*.test.mjs`, `test/*.test.js`, `app/**/*.test.mjs`, `scripts/*.test.mjs` — Testy Node (`node:test`); wszystkie testy serwera są w `test/`
- `scripts/run-tests.mjs`, `scripts/isolated-runtime.mjs` — `npm test`: każdy proces testowy na tymczasowym katalogu danych
- `scripts/network-failures.mjs`, `scripts/isolated-runtime.mjs` — Rozpoznaje testy, które padły wyłącznie z błędem sieci maszyny (zapchane porty lokalne); `run-tests.mjs` ponawia takie pliki (do 2 razy), prawdziwych błędów nie ukrywa
- `src/sqlite-concurrency-worker.mjs` — Proces pomocniczy testu równoległego zapisu SQLite
- `scripts/verify.mjs` — `npm run verify`: lint, typy, formatowanie, testy; stop na pierwszym błędzie
- `eslint.config.mjs`, `tsconfig.typecheck.json` — Reguły lintu (z `no-undef`) i lista plików `// @ts-check`
- `test/typecheck-coverage.test.mjs` — Pilnuje, by każdy plik `// @ts-check` był w `tsconfig.typecheck.json`
- `test/theme-tokens.test.mjs`, `test/documentation-current.test.mjs` — Kolory tylko przez tokeny; wymagane frazy dokumentacji
- `src/app-styles.mjs` — Arkusze stylów z `index.html` (w kolejności `<link>`) jako sparsowane reguły — dla testów zasad struktury, niezależnie od formatowania
- `fixtures/` — Zapisane strony źródeł dla testów parserów
- `scripts/browser-smoke.mjs` — Test Chromium: widoki, oba motywy, kontrast, ukryte elementy, pola 16 px / 44 px na telefonie, widoczny fokus, ograniczenie ruchu (Playwright)
- `scripts/css-snapshot.mjs` — Style obliczone każdego elementu we wszystkich widokach i stanach; `--verify` porównuje rewizję z drzewem roboczym (zmiany CSS bez zmiany wyglądu)
- `scripts/snapshot-store.mjs` — Zapis i odczyt przechwycenia css-snapshot: NDJSON strumieniowany przez gzip (bez limitu długości napisu); czyta też stary format

### Narzędzia i pomiary

- `scripts/backup-catalog.mjs`, `scripts/restore-catalog.mjs` — `npm run backup` / `npm run restore` z kontrolą integralności
- `scripts/lookup-isbn.mjs` — Ręczne sprawdzenie ISBN w źródłach metadanych
- `scripts/benchmark-scan.mjs`, `scripts/benchmark-identification.mjs` — Pomiary na syntetycznej bazie, bez internetu
- `scripts/query-yield-report.mjs` — Raport fraz na kopii bazy (bez internetu); test w `test/query-yield.test.mjs`
- `scripts/ux-review-measure.mjs` — Zrzuty i pomiary na kopii bazy (port 4399)
- `scripts/ux-shots.mjs` — Zrzuty widoków w obu motywach, przewijanie i cele dotykowe
- `scripts/ux-review-acceptance.mjs` — Kontrola układu przy 390, 1100, 1440 i 1920 px
- `scripts/ux-review-contact.mjs` — Zestawienia zrzutów do kontroli wizualnej
- `scripts/measure-quick-tab.mjs` — Liczba akcji w zakładce „Szybkie” (na kopii bazy)
- `scripts/measure-isbnless.mjs` — Pomiar ofert bez ISBN i precyzji podpowiedzi po tytule (tylko odczyt, na kopii bazy; odmawia folderu danych właściciela)
- `scripts/measure-network.mjs` — Zapytania i bajty interfejsu przy starcie i po przejściu widoków
- `scripts/page-settle.mjs` — Czekanie na ciszę w sieci z pominięciem `/api/events`

### Zespół agentów (lokalnie)

- `docs/AGENT-TEAM.md` — Architektura lokalnego, ciągłego cyklu pracy agentów, granice autonomii i uruchomienie
- `docs/TABLICA-ZESPOLU.md` — Wspólna tablica zespołu: pytania, przekazania, ostrzeżenia i ustalenia między agentami (czytana przed pracą, uzupełniana po)
- `.claude/agents/product-triage.md` — Triage produktu i priorytetyzacja backlogu
- `.claude/agents/scanner-specialist.md` — Specjalista skanera i źródeł
- `.claude/agents/catalog-specialist.md` — Specjalista katalogu, ISBN i weryfikacji
- `.claude/agents/ui-ux-specialist.md` — Specjalista interfejsu: spójność wizualna, UX przepływów, responsywność, dostępność
- `.claude/agents/product-innovator.md` — Niezależny wizjoner produktu: nowe możliwości, funkcje, AI, kwestionowanie wizji; `docs/pomysly/` i małe izolowane prototypy
- `.claude/agents/qa-reviewer.md` — Niezależny przegląd zmian, domyślnie tylko do odczytu
- `.claude/agents/market-intelligence.md` — Ekspert rynku książek używanych: wyceny, płynność, anomalie cenowe, strategie zakupowe
- `.claude/agents/reliability-engineer.md` — Niezawodność, wydajność, odporność na awarie i integralność danych
- `.claude/agents/collector-specialist.md` — Specjalista modułu „Kolekcja”: kolekcje, tomy, dopasowanie, Polowanie, Historia, Łowca z kolekcjami

### Dokumentacja

- `README.md` — Uruchomienie, obszary aplikacji, dane i kopie, testowanie, spis dokumentacji
- `CLAUDE.md` — Brief dla agentów: ustalenia, sposób pracy, polecenia, przepisy „jak dodać…”, co aktualizować
- `CHANGELOG.md` — Numerowane zmiany od wpisu 190 (2026-11-21); starsze w `docs/archive/CHANGELOG-do-*.md`
- `PRODUCTION-CATALOG.md` — Przepływ identyfikacji, źródła metadanych, wszystkie zmienne środowiskowe
- `docs/PRODUCT-DIRECTION.md` — Kierunek produktu: czym jest BookFlip, dwa tryby, ustalone zasady, co odłożone, historia zmian kierunku
- `docs/FEATURE-NOTES.md` — Notatki dla agentów (po angielsku): co wolno i czego nie wolno każdemu obszarowi, prośby właściciela, zmierzone liczby
- `docs/SCHEMA.sql` — Aktualny schemat bazy (generowany)
- `docs/DATA-MIGRATION.md` — Aktualizacja programu, migracje, dawne narzędzia JSON
- `docs/TAILSCALE.md` — Dostęp z telefonu przez Tailscale
- `docs/SOURCES-ACCESS-2026-11.md` — Dlaczego Allegro i OLX nie są skanowane (rozpoznanie legalnego dostępu)
- `docs/archive/` — Historia: stare raporty, przegląd interfejsu z 11.2026, archiwum changelogu. Nie opisuje stanu bieżącego
- Gałąź `gh-pages` — Publiczne demo bez produkcyjnego API

## Elementy historyczne

Moduły nieosiągalne z `src/local-app.mjs`, zachowane do diagnostyki dawnych danych i parserów; każdy ma własny test:

- `src/import-json-v2-to-sqlite.mjs` — Import dawnej historii JSON do SQLite
- `src/migration-rehearsal.mjs`, `scripts/rehearse-history-migration.mjs` — Próba migracji historii na kopii bazy
- `src/history-parity.mjs`, `scripts/check-history-parity.mjs` — Porównanie historii JSON i SQLite (tylko odczyt)
- `src/historical-reidentification.mjs`, `scripts/catalog-resolver.mjs` — Ponowna identyfikacja dawnych ofert z wiersza poleceń

Nieaktywny runner GitHub (`run.mjs`, `process.mjs`, `continuation.mjs`, `enrich.mjs`, `page-cursor.mjs`) oraz dawne odczyty kanałów i skan wsadowy (`feed.mjs`, `rss.mjs`, `local-batch-scan.mjs`) zostały usunięte. Pliki w `.github/workflows/` uruchamia GitHub tylko przy pushu do `main`, pull requeście albo ręcznie. Stare raporty i dokumenty jednorazowe są w `docs/archive/`; usunięte materiały pozostają w historii Git.

## Bezpieczne sprzątanie

1. Usuwaj tylko nieużywane komponenty z potwierdzonym brakiem importów w aplikacji, testach i skryptach.
2. **Nigdy nie usuwaj ani nie modyfikuj historycznych migracji SQL**.
3. Nie publikuj plików SQLite, skanów, danych użytkownika, plików WAL ani tokenów.
4. Każda zmiana musi przejść `npm run verify` (lint, typy, formatowanie, testy), a zmiana interfejsu także `node scripts/browser-smoke.mjs`.
