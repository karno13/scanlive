# BookFlip i Vinted Enhanced

- Rozwijaj rozszerzenie na jego gałęzi. Scalaj z main dopiero po weryfikacji i uzgodnieniu.
- Utrzymuj rozszerzenie jako prywatne Manifest V3 dla Chrome i Edge. Panel i odczyt widocznego DOM należą do `extension/`. Wyceny, katalog, identyfikacja i analizy rynku należą do BookFlip.
- Używaj istniejących modułów i SQLite. W testach używaj baz w pamięci lub tymczasowych plików. Produkcyjna baza służy wyłącznie do normalnej pracy użytkownika.
- Wywołania rozszerzenia kieruj do dozwolonych operacji GET lokalnego BookFlip. Jedyny zapis (od 0.8.0, ustalenie z 2026-12-01) to `POST /api/extension/action` z nagłówkiem `X-BookFlip-Token` (token z `npm run extension-token`, czytany wyłącznie w `background.js`), tylko przy pewnym dopasowaniu; nie dodawaj kolejnych tras zapisu bez przeglądu bezpieczeństwa. Waliduj nadawcę, identyfikatory, wielkość partii, czas oczekiwania i odpowiedzi po zmianie strony.
- Odczytuj tylko dane już widoczne na otwartej stronie. Zakres projektu wyklucza automatyczne zakupy, publikowanie, wiadomości i obchodzenie zabezpieczeń Vinted.
- Podawaj źródło ceny oraz pewność dopasowania. Kwoty przesyłaj w groszach. Traktuj odczyt okładki i dopasowanie tytułu jako sugestie do sprawdzenia.
- Uruchamiaj lint, typecheck, kontrolę formatu i testy. Zmiany DOM sprawdzaj na lokalnych fixture i osobno w Chrome/Edge z otwartą stroną Vinted. Aktualizuj instrukcję w `extension/README.md`.
