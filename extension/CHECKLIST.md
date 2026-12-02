# Lista kontrolna wtyczki na żywym Vinted (Chrome i Edge)

Wypełnij tę listę osobno w Chrome i Edge na prawdziwym vinted.pl.
Przy każdym punkcie wpisz wynik: **OK**,
**nie działa** albo **inaczej niż w opisie** (z jednym zdaniem, co widać). Na końcu
kroku 10 skopiowany raport diagnostyczny wystarczy, żeby ustalić, co się zmieniło na
stronie — nie zawiera treści strony, tytułów, cen, ID ofert ani tokena.

Wersja wtyczki: ______ · Data: ______ · Przeglądarka i wersja: ______

## 1. Załadowanie

`chrome://extensions` lub `edge://extensions` → tryb dewelopera → „Załaduj rozpakowane” → katalog `extension`.
Sprawdź brak błędów i wersję 0.14.0.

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

## 7a. „W drodze” i „Dotarło”

Oznacz w BookFlip (albo przyciskiem „Kupione — w drodze” na ofercie) jakiś tom jako
kupiony. W popupie na górze jest sekcja „W drodze (N)” z liczbą dni. Kliknij „Dotarło” przy
jednej książce: znika z listy, a w BookFlip („Mój”) tom ma stan „Mam”. „Dotarło wszystko”
pyta o potwierdzenie (drugie kliknięcie zadziała dopiero po chwili). Bez sparowania
przycisków nie ma. Ikona wtyczki na pasku to książka na zielonym tle.

Wynik: ______________________________

## 8. Odznaka

Na ikonie wtyczki liczba brakujących tomów w Twojej cenie (lub brak odznaki, gdy nie
ma nic do pokazania); czerwony „!” oznacza odrzucone parowanie — wróć do kroku 3.

Wynik: ______________________________

## 8a. Powiadomienie o nowej ofercie w Twojej cenie

W opcjach wtyczki „Powiadamiaj o nowych ofertach w mojej cenie” jest włączone.
Pierwsze odświeżenie po instalacji tylko ustala stan (bez powiadomienia). Gdy po
kolejnym skanie BookFlip pojawi się nowa oferta brakującego tomu w cenie ≤ „Kupuję do”
(sprawdź w popupie), w ciągu 15 minut (alarm odznaki) przychodzi jedno zbiorcze
powiadomienie systemowe z dopiskiem „zapisana cena, sprawdź aktualną”. Klik w nie
otwiera ofertę (jedna) albo BookFlip (kilka). Między 22:00 a 7:00 powiadomień nie
ma (zaległe po 7:00); najwyżej jedno na 30 minut. Wyłączenie przełącznika zatrzymuje je.
Jeśli system (Windows: Skupienie / Nie przeszkadzać) wycisza powiadomienia Edge,
sprawdź to najpierw.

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

## 11. Skróty klawiaturowe

Na ofercie oraz na liście sprawdź, czy **Alt+Shift+B** zwija i rozwija panel lub pasek.
Na liście sprawdź, czy **Alt+Shift+N** przewija do następnego sprawdzonego braku.
Przejdź do innej listy bez przeładowania strony i powtórz próbę.
W raporcie „i” powinny pojawić się liczniki obu poleceń.

Wynik: ______________________________

## Podsumowanie

Najważniejsze, co nie działa: ______________________________
