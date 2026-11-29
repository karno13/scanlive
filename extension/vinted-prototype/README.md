# BookFlip for Vinted — prototype 0.1

Minimalny prototyp do sprawdzenia, czy rozszerzenie Chrome może działać na stronie oferty Vinted.

## Co robi

- Uruchamia content script na `https://www.vinted.pl/`.
- Rozpoznaje adresy ofert w formacie `/items/123456789-...`.
- Próbuje odczytać ID, tytuł, cenę i obraz z metadanych lub DOM strony.
- Wyświetla panel BookFlip w prawym dolnym rogu.
- Obsługuje nawigację SPA i przycisk ponownego skanowania.

## Czego jeszcze nie robi

- Łączy się wyłącznie z lokalnym API BookFlip pod `127.0.0.1:4317`.
- Nie odczytuje ani nie zapisuje SQLite bezpośrednio.
- Pobiera kandydatów z katalogu i wyceny istniejącego silnika `market-valuation.mjs`; nie wybiera automatycznie wydania.
- Nie wykonuje żadnych działań zakupowych.
- Wysyła tytuł strony do lokalnego BookFlip na tym samym komputerze; nie wysyła go do zewnętrznego serwisu.

## Połączenie z lokalnym BookFlip

1. Uruchom BookFlip na komputerze i sprawdź, czy działa pod `http://127.0.0.1:4317`.
2. W `chrome://extensions` skopiuj **ID** tego rozszerzenia.
3. W PowerShell ustaw zmienną środowiskową (wstaw własne ID):

   ```powershell
   setx BOOKFLIP_EXTENSION_ID "ID_ROZSZERZENIA"
   ```

4. Zamknij i uruchom ponownie BookFlip, aby odczytał nową zmienną.
5. Przeładuj rozszerzenie w Chrome.

Serwer dopuszcza origin tego jednego skonfigurowanego rozszerzenia wyłącznie dla `POST /api/extension/valuation`. Pozostałe reguły Host/Origin pozostają bez zmian. Zapytanie jest tylko do odczytu i nie zapisuje oferty ani nie zmienia katalogu.

## Instalacja w Chrome

1. Pobierz repozytorium lub skopiuj katalog `extension/vinted-prototype` na komputer.
2. Otwórz `chrome://extensions`.
3. Włącz **Tryb dewelopera**.
4. Wybierz **Załaduj rozpakowane**.
5. Wskaż katalog `vinted-prototype` (ten, w którym znajduje się `manifest.json`).
6. Otwórz lub odśwież stronę pojedynczej oferty na `vinted.pl`.

Panel powinien pojawić się w prawym dolnym rogu. Po zmianie kodu kliknij **Odśwież** na karcie rozszerzenia i odśwież stronę Vinted.

## Ograniczenia testu

Vinted może zmieniać strukturę DOM, metadane i sposób prezentowania cen. Dlatego cena może nie zostać wykryta w pierwszym podejściu, mimo że panel i wykrywanie ID działają. W takim przypadku potrzebny będzie zrzut ekranu strony oferty i jej HTML/DOM (bez danych prywatnych), żeby dopasować ekstraktor.

Na razie manifest obejmuje wyłącznie polską domenę `www.vinted.pl` i `vinted.pl`.
