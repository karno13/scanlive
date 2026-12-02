# BookFlip – Vinted Enhanced (MVP)

Prywatne rozszerzenie Chrome/Edge. Nie wymaga publikacji w sklepie ani konta.
Korzysta z istniejącego lokalnego BookFlip i nie modyfikuje katalogu.

## Instalacja

1. Uruchom BookFlip na domyślnym adresie `http://127.0.0.1:4317`.
2. Otwórz `chrome://extensions` (lub `edge://extensions`).
3. Włącz tryb deweloperski, wybierz „Załaduj rozpakowane” i wskaż katalog
   `extension` w tym repozytorium.
4. Jeśli serwer zwraca HTTP 403, skopiuj identyfikator rozszerzenia z tej strony,
   ustaw `BOOKFLIP_EXTENSION_ID` zgodnie z opisem poniżej i uruchom BookFlip ponownie.
5. Otwórz ogłoszenie na polskim Vinted. Panel pojawi się w prawym dolnym rogu.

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

Wtyczka nie wykonuje własnych zapytań do Vinted, nie kupuje, nie wysyła
wiadomości i nie zapisuje danych w bazie. ID oferty jest przekazywane wyłącznie
do lokalnego BookFlip. Pierwsza wersja obsługuje tylko lokalny port 4317,
nie Tailscale. Nie przypisuje automatycznie ofert do wydań.
Wycena ISBN dotyczy wskazanego wydania, nie gwarantuje identyfikacji oferty.
Prywatne użycie nie zwalnia z przestrzegania warunków Vinted.

## Listy ofert (0.2)

Na stronach katalogu, profilu i ulubionych widoczne karty otrzymują wycenę
z lokalnej bazy. Przeglądarka wysyła partie do 8 ID (API przyjmuje do 20), cache trwa 2 minuty,
a po błędzie obowiązuje 30 sekund przerwy. Nie ma dodatkowych zapytań do Vinted.
Filtr wyróżnia, ale nie ukrywa kart, aby nie utracić nieznanych ofert.
Okazja oznacza cenę do 75% wyceny i co najmniej 10 zł różnicy,
przy średniej lub wysokiej pewności. Karta pokazuje źródło ceny obok oceny. Dla aktywnej oferty jednoznaczna widoczna cena Vinted może zastąpić starszą cenę z bazy.
Zawsze porównaj zapisaną cenę z aktualną ceną Vinted. Zestawy nie są
wyceniane jako pojedyncze książki. Po aktualizacji przeładuj rozszerzenie i kartę.

## Identyfikacja nowych ofert (0.3)

- Przy braku oferty lub jej przypisania panel sprawdza widoczny tytuł i
  oznaczone ISBN w widocznym opisie. Pomija ukryte warianty nagłówka i opisu. ISBN jest weryfikowany sumą kontrolną.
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
- Wpisz opcjonalny oczekiwany zysk, aby zobaczyć maksymalną cenę zakupu.
  Przy odsprzedaży za 60 zł, dostawie i ochronie za 8 zł, kosztach sprzedaży
  2 zł i oczekiwanym zysku 20 zł możesz zapłacić za egzemplarz do 30 zł.
  Po przejściu do innej oferty pole oczekiwanego zysku jest czyszczone.
- Na listach można wyróżniać oferty według ceny maksymalnej i minimalnej
  różnicy względem wyceny. Ustawienia zapisują się lokalnie w rozszerzeniu.
  Ranking pokazuje do 10 okazji na załadowanych
  kartach, według różnicy ceny i wyceny, przed kosztami. Sprzeczne widoczne ceny produktu wykluczają kartę z rankingu do czasu uzyskania jednoznacznej ceny.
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

## Testy

```sh
node --test test/extension-background.test.mjs test/extension-mvp.test.mjs test/extension-identification.test.mjs test/extension-purchase.test.mjs test/seller-bundles.test.mjs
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

## Ocena widocznych ofert

Na stronie głównej, w katalogu, ulubionych i szafie kolor ramki pokazuje ocenę BookFlip.

- Diamentowa, błękitno-fioletowa ramka oznacza okazję co najmniej 20 zł i 50% poniżej wyceny.
- Zielona ramka oznacza dobrą okazję według BookFlip.
- Czerwona ramka oznacza słabą okazję przy cenie zbliżonej do wyceny lub wyższej.
- Szara ramka oznacza brak pewnej oceny, np. przy niepotwierdzonym wydaniu lub nieaktualnych danych.

Filtry ograniczają wyróżnienia. Kafelki są analizowane podczas przewijania bez otwierania ofert. Krótka poświata zielonej ramki respektuje systemowe ograniczenie ruchu.

Panel filtrów można zwinąć, klikając nagłówek BookFlip. Etykieta okazji pokazuje też, o ile cena jest niższa od wyceny BookFlip. Różnica jest liczona przed kosztami zakupu i sprzedaży.

Gdy kafelek pokazuje cenę produktu w złotych, BookFlip porównuje ją z wyceną przy średniej lub wysokiej pewności wyceny, również gdy cena w bazie jest starsza. Kwota łączna z ochroną kupujących jest osobna. Ukryte warianty ceny są pomijane. Gdy na kafelku widać dwie różne ceny produktu, BookFlip wstrzymuje ocenę okazji i pomija ofertę w rankingu. Jeśli ceny produktu nie można odczytać, ocena zależy od danych zapisanych w BookFlip. Karta pokazuje widełki, gdy BookFlip zwraca różne granice, oraz poziom pewności wyceny. Zestawy mają osobne oznaczenie i nie uczestniczą w rankingu pojedynczych książek.

Po przejściu do kolejnego ogłoszenia panel odrzuca spóźnione odpowiedzi dla poprzedniej oferty, także przy nawigacji bez przeładowania strony. Panel przypisanej oferty pokazuje kolekcję, numer tomu i stan egzemplarzy z BookFlip. Przy problemach z połączeniem rozróżnia niedostępny serwer, przekroczenie limitu 10 sekund i nieczytelną odpowiedź. Limit obejmuje także odbieranie treści po otrzymaniu nagłówków.

Oferta oznaczona w bazie jako nieaktywna pozostaje poza rankingiem nawet przy widocznej cenie. Test fixture uruchamia polecenie node scripts/extension-smoke.mjs, a kontrolę publicznego DOM w obu przeglądarkach node scripts/extension-live-check.mjs (z testową odpowiedzią cenową).
