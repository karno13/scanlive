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
nie Tailscale, listy wyników ani automatyczne dopasowanie nieznanego wydania.
Wycena ISBN dotyczy wskazanego wydania, nie gwarantuje identyfikacji oferty.
Prywatne użycie nie zwalnia z przestrzegania warunków Vinted.

## Testy

```sh
node --test test/extension-mvp.test.mjs
npm run verify
```

Test ręczny: znana oferta, nieznana oferta, błędny ISBN, wyłączony serwer,
przejście na kolejne ogłoszenie, przejście na stronę główną i zwinięcie panelu.
