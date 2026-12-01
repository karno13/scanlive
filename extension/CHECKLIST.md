# Lista kontrolna wtyczki na żywym Vinted (Edge)

Wtyczka była dotąd sprawdzana tylko na symulowanej stronie. Ta lista to jednorazowy
przegląd na prawdziwym vinted.pl w Edge. Przy każdym punkcie wpisz wynik: **OK**,
**nie działa** albo **inaczej niż w opisie** (z jednym zdaniem, co widać). Na końcu
kroku 10 skopiowany raport diagnostyczny wystarczy, żeby ustalić, co się zmieniło na
stronie — nie zawiera treści strony, tytułów, cen, ID ofert ani tokena.

Wersja wtyczki: ______ (edge://extensions) · Data: ______ · Wersja Edge: ______

## 1. Załadowanie

`edge://extensions` → tryb dewelopera → „Załaduj rozpakowane” → katalog `extension`.
Brak czerwonego „Błędy” przy wtyczce; wersja 0.11.1.

Wynik: ______________________________

## 2. Identyfikator wtyczki

W `edge://extensions` pod nazwą wtyczki jest ID: `cgdopfjjkbcgiaekpmgediafpakiplaf`.
Inny identyfikator oznacza, że wtyczka została załadowana z innej kopii (bez klucza z
manifestu) i BookFlip odpowie 403.

Wynik: ______________________________

## 3. Parowanie tokenem

**Uwaga: to Ty uruchamiasz polecenie, na własnej bazie.** Agenci nigdy nie uruchamiają
go na Twojej bazie. W katalogu repozytorium: `npm run extension-token` (token jest
wypisany raz; stary przestaje działać). Wklej go w opcjach wtyczki
(`edge://extensions` → Szczegóły → Opcje rozszerzenia) i zapisz. Bez parowania
wszystko oprócz zapisów działa, a przyciski „Kupuję do”, „Dodaj do kolekcji” i paczki
są ukryte.

Wynik: ______________________________

## 4. Panel na ofercie

Otwórz ogłoszenie książki na vinted.pl (BookFlip uruchomiony). W prawym dolnym rogu
panel „BookFlip Enhanced”: wycena albo komunikat „brak oferty”, blok „Kolekcja” dla
książki z Twojej kolekcji, brak błędów czerwonych.

Wynik: ______________________________

## 5. Karty na katalogu

Otwórz listę wyszukiwania (np. `/catalog?search_text=pratchett`). Pod kartami
pojawiają się plakietki (wycena, „brakuje w kolekcji”, „masz”), pasek na dole z filtrem.

Wynik: ______________________________

## 6. Filtr

W pasku wybierz „Wyróżnij brakujące tomy” albo wpisz „Cena do”. Karty są wyróżnione,
żadna nie znika.

Wynik: ______________________________

## 7. Popup

Kliknij ikonę wtyczki na pasku narzędzi. Lista zakupowa (brakujące tomy z ofertami w
Twojej cenie), sekcje sprzedawców i „Dokup do mety”; linki „Szukaj na Vinted” otwierają
się po kliknięciu.

Wynik: ______________________________

## 8. Odznaka

Na ikonie wtyczki liczba brakujących tomów w Twojej cenie (lub brak odznaki, gdy nie
ma nic do pokazania); czerwony „!” oznacza odrzucone parowanie — wróć do kroku 3.

Wynik: ______________________________

## 9. Akcja „Kupuję do”

Na ofercie brakującego tomu kliknij „Ustaw Kupuję do” (propozycja z serwera). Przycisk
najpierw prosi o potwierdzenie, drugie kliknięcie zapisuje; w BookFlip w „Mój” tom ma
ustawiony limit. Nic się nie zapisuje przy niepewnym dopasowaniu.

Wynik: ______________________________

## 10. Raport diagnostyczny

W panelu oferty albo na pasku listy kliknij małe „i” → raport trafia do schowka
(gdy schowek jest zablokowany, tekst pojawia się zaznaczony do skopiowania). Wklej go
tutaj albo do notatnika i sprawdź: wersja, typ strony, liczby trafień selektorów
(0 przy „podejrzany” = Vinted mógł zmienić układ), połączenie z BookFlip (ok / 403 /
brak połączenia / przekroczony czas), sparowanie, kanarek. Zrób raport na ofercie i na
liście.

Raport z oferty:

```
```

Raport z listy:

```
```

## Podsumowanie

Punkty OK: ___ / 10. Najważniejsze, co nie działa: ______________________________
