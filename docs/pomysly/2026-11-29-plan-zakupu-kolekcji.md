# Plan zakupu kolekcji (pomiar 2026-11-29, wynik: nie wdrażać)

**Pomysł:** najtańszy zestaw ofert na wszystkie brakujące tomy, z jedną wysyłką na sprzedawcę (przeszukiwanie lokalne: najtańsza oferta na tom, potem przenoszenie tomów i całych paczek do sprzedawców już w planie).

**Pomiar** na kopii bazy (6 kolekcji z gotowych list, 291 braków, 174 z ofertą, oferty do 21.11), 19–32 ms:

| Wariant                                                     | Razem    | Bez planu | Oszczędność   |
| ----------------------------------------------------------- | -------- | --------- | ------------- |
| Sprzedawca = źródło, gdy brak numeru sprzedawcy (błędnie)   | 8 206 zł | 14 732 zł | 44%           |
| Rzetelnie: sprzedawca tylko po numerze, książka liczona raz | 9 107 zł | 9 335 zł  | 228 zł (2,4%) |

Na kolekcję: od 0 zł (Prymarchowie, Age of Sigmar) do 91 zł (Bibliografia). 93 paczki na 116 książek: Vinted ma dużo sprzedawców z jedną książką, a sklepy bez numeru sprzedawcy nie dają się łączyć bez zgadywania. Pierwszy wynik (44%) był złudzeniem: Allegro Lokalnie i Tezeusz liczone jako jeden sprzedawca, a ta sama książka z dwóch kolekcji kupowana dwa razy w wariancie „bez planu”.

**Decyzja:** nie wdrażać jako osobnej zakładki; „Od jednego sprzedawcy” (Braki) pokazuje już te paczki, które coś dają. Wrócić, gdy: (a) kolekcje właściciela będą miały wiele braków u tych samych sprzedawców, (b) sklepy dostaną numer sprzedawcy albo stałą stawkę wysyłki w danych ofert. Kod szkicu (`collector-plan.mjs`, algorytm `planPurchase`) jest w historii tej notatki — do odtworzenia w ~1 h.
