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

## Zakres MVP

- Rozpoznanie ID oferty z adresu strony, odczyt istniejącej wyceny BookFlip.
- Cena zapisana w bazie i czas ostatniej obserwacji (nie cena na żywo).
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
Okazja oznacza zapisaną cenę do 75% wyceny i co najmniej 10 zł różnicy,
przy średniej/wysokiej pewności oraz obserwacji nie starszej niż 24 godziny.
Zawsze porównaj zapisaną cenę z aktualną ceną Vinted. Zestawy nie są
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
- Aktualna cena oferty nie jest jeszcze automatycznie odczytywana.
  Selektory Vinted wymagają sprawdzenia na żywo; przy braku danych pozostaje
  ręczny ISBN. Zawsze sprawdź konkretny egzemplarz przed zakupem.

## Testy

```sh
node --test test/extension-mvp.test.mjs test/extension-identification.test.mjs
npm run verify
```

Test ręczny: znana oferta, nieznana oferta, błędny ISBN, wyłączony serwer,
przejście na kolejne ogłoszenie, przejście na stronę główną i zwinięcie panelu.
