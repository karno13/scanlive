# Kierunek produktu BookFlip

Stan na 2026-11-30. Ten plik opisuje **obecny** kierunek; jak do niego doszliśmy — [CHANGELOG](../CHANGELOG.md) i [archiwum](archive/README.md). Zmiana ustalonej decyzji trafia tu i do pierwszej sekcji `CLAUDE.md` w tym samym commicie.

## Czym jest BookFlip

Lokalna aplikacja na Windows dla jednej osoby (właściciela), otwierana w przeglądarce pod `http://127.0.0.1:4317`, z dostępem z telefonu przez Tailscale. Nie jest usługą: bez kont, hostingu, wielu użytkowników i chmury.

Służy do **znajdowania i kupowania używanych książek z fantastyki i science fiction** — do własnej kolekcji i, docelowo, do odsprzedaży na Vinted. Punktem odniesienia dla cen są oferty z Vinted, domyślnie tylko polskie wydania.

## Dwa tryby (od 2026-11-28)

Ekran startowy pyta o tryb (raz na sesję przeglądarki).

- **„Mój” — kolekcjoner (bieżący główny kierunek).** Stroną startową jest moduł **„Kolekcja”**: kolekcje, podserie i tomy właściciela, egzemplarze (stan, cena, data, źródło, zdjęcie), braki z ofertami teraz i listą na kiermasz, alarm ceny tomu, czytanie (status, ocena, notatka, rok w książkach, seria po kolei), historia i wartość półki. Kolekcja korzysta z danych katalogu (okładki, oferty, wyceny) i sama zasila resztę aplikacji: okazje trybu „Mój”, powiadomienia, miejsca snajpera, Łowcę i „Kupiłem”.
- **„Piaskownica” — cały rynek.** Skaner, kolejka weryfikacji, katalog, etykiety, kanon serii, okazje, rynek, snajper, Odkrywca, Łowca. Tu powstają dane, z których korzysta kolekcja.

## Ustalone zasady (nie pytać ponownie)

- **Fokus: fantastyka i SF** (2026-11-29, właściciel: „Piaskownica stała się jednym wielkim syfem”). Dzieła z innymi gatunkami BN i dzieła bez gatunku z tytułem szkolnym są usuwane odwracalnie (`genre-focus.mjs`); przywrócenie przez właściciela zawsze wygrywa. Manga może dojść później.
- **Nisza plus wybrane tytuły, nie całe autorstwa** (pomiar 2026-11-27): frazy na całego autora z szerokiego rynku odpadają, konkretne bestsellery zostają.
- **Tylko dowód ISBN.** Tytuł może wybrać frazę albo zaproponować ISBN, ale nigdy nie przypisuje oferty do wydania. Jedyny wyjątek to ceny odniesienia Empiku (opis: `PRODUCTION-CATALOG.md`, „Zasady integralności”).
- **Ręczne przypisania, zestawy i decyzje właściciela zawsze wygrywają z automatyką**; każda automatyczna decyzja jest odwracalna i widoczna w „Ostatnich decyzjach”.
- **Źródła tylko legalnie.** Allegro, OLX i Dedalus nie mają legalnej drogi dostępu ([rozpoznanie](SOURCES-ACCESS-2026-11.md)); nie obchodzimy CAPTCHA ani blokad, każde zapytanie idzie przez bramkę `marketplace-gate.mjs`.
- **Dane wychodzące z komputera:** tylko powiadomienia Web Push, zaszyfrowane dla telefonu właściciela, bez nazwy hosta i tailnetu (`BOOKFLIP_PUSH=0` wyłącza).
- **Wtyczka przeglądarkowa może zapisywać — wąsko (2026-12-01, wolna ręka właściciela, zatwierdził koordynator):** od wersji 0.8.0 jedna trasa zapisu `POST /api/extension/action` („Ustaw Kupuję do”, „Kupione — w drodze”), wyłącznie z tokenem parowania (`npm run extension-token`, w bazie tylko SHA-256), tylko przy pewnym dopasowaniu (dopasowanie oferty albo ISBN z sumą kontrolną, nigdy tytuł). Reszta wtyczki pozostaje tylko do odczytu; wtyczka nadal niczego nie kupuje, nie publikuje i nie wysyła wiadomości.
- **Prosto i tanio w utrzymaniu:** Node bez frameworka, bundlera i zależności produkcyjnych, `node:sqlite`, czysty JS w przeglądarce; nowe narzędzie tylko przy wyraźnej oszczędności.

## Co jest odłożone

- **Strona sprzedaży i handel w pełnym sensie:** zysk, koszty, prowizje, rejestr transakcji, szkice ogłoszeń, kalibracja szansy sprzedaży (właściciel 23.11 i 26.11: „nie zajmujcie się na razie sprzedażą”). Te ekrany są ukryte za `body.trading-mode` (localStorage `bookflip.tradingMode=1`).
- **Okazje** porównują cenę z wyceną wydania albo z ceną wskazaną przez właściciela („Kupuję do”, alarm ceny tomu) — bez kosztów i zysku.
- **Rejestr zapasu** trzyma stany i daty, bez kwot (`stock.mjs`).

## Jak oceniać nowy pomysł

- Czy pomaga **znaleźć, sprawdzić albo kupić** książkę z fantastyki/SF — do kolekcji albo okazyjnie?
- Czy działa **bez dodatkowej pracy właściciela** (dane z 22.11: cele cen, triage i zapas nie były używane)? Funkcje wymagające wpisywania danych mają sens głównie w „Kolekcji”, którą właściciel prowadzi sam.
- Czy wymaga nowych zapytań do serwisów, migracji albo zwiększa ryzyko dla danych właściciela?
- Czy da się go zbudować w małym pliku z testem zachowania i bez nowych zależności?

## Historia ważnych zmian kierunku

- **2026-11-07** — skaner, katalog i weryfikacja przed handlem; handel odłożony.
- **2026-11-15** — wraca „Okazje”: cena poniżej wyceny wydania.
- **2026-11-20** — indeks rynku (szansa sprzedaży 30 dni) i snajper.
- **2026-11-21** — właściciel daje zespołowi wolną rękę; etykiety jako własne kolekcje; „Kupuję do”.
- **2026-11-23** — Łowca jako narzędzie terenowe (aparat, bez sieci), powiadomienia push, strumień Vinted.
- **2026-11-26/27** — Odkrywca rynku; pomiar nisza / szeroki rynek.
- **2026-11-28** — dwa tryby; „Kolekcja” jako osobny moduł kolekcjonera „najlepszy na rynku”; właściciel: „nie skupiaj się na razie na samym handlu”.
- **2026-11-29** — fokus fantastyka i SF; próbne frazy Odkrywcy wyłączone.
- **2026-12-01** — wtyczka dostaje wąską ścieżkę zapisu (jedna trasa, token parowania, pewne dopasowanie).
