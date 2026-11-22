# Szczegóły Vinted najpierw dla kandydatów na okazje (pomysł nr 10) — odrzucone, brak zmiany kodu

Data: 2026-11-22. Pomiar na kopii projektu (`data/bookflip-catalog.sqlite`, tylko odczyt).

## Jak jest dziś

- `filterVintedPolishOffers` (`scan-engine.mjs`) czyta stronę szczegółów **każdej** oferty Vinted z wyniku wyszukiwania, która nie jest w pamięci podręcznej (`vinted_detail_cache`), bo strona jest potrzebna do ustalenia języka (filtr „tylko polskie”). Limitu na skan nie ma; kolejność odczytu nie zmienia liczby żądań ani tego, które oferty zostaną przyjęte.
- Tempo: 1 nowe żądanie na sekundę, 2 równolegle, przez bramkę. Pamięć podręczna: 11 358 wpisów.
- Jedyny przypadek, w którym kolejność ma znaczenie: odczyt przerwany blokadą (`stopped`) — wtedy reszta listy przepada. Przerwanie przy blokadzie to zachowanie celowe (nie obchodzimy blokad), a sortowanie ofert przez kryterium ceny nie zmieni liczby żądań.

## Pomiar

- Oferty Vinted w kopii: 6668; bez `listed_at`: 2437 (36,5%); bez liczby zdjęć: 2335.
- Brak `listed_at` wynika głównie ze starych wierszy sprzed zapisu pól szczegółów i z decyzji z pamięci podręcznej (te nie niosą pól). Nie z limitu skanu.
- Ile z tych 2437 to kandydaci na okazje (cena <= 0,8 wyceny lub cel „Kupuję do”): nie zmierzono — wynik nie wpłynąłby na decyzję.

## Decyzja

Teza pomysłu („37% ofert bez czasu, bo nie pobrano szczegółów; pobierać tylko dla kandydatów”) nie opisuje stanu kodu: szczegóły są pobierane dla wszystkich nowych ofert i to jest warunek filtra języka, więc lejek „tani filtr, potem drogie potwierdzenie” nie ma co oszczędzać bez utraty ofert polskich (cena nie mówi nic o języku). Zmiana: brak. Ewentualna oszczędność żądań wymagałaby pominięcia odczytu dla ofert drogich, czyli rezygnacji z ich widoczności w katalogu — to zmiana produktowa, nie porządkowa.
