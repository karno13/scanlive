# Najnowszy raport BookFlip

**Data:** 29.11.2026

Najważniejsze ustalenia: od poprzedniej analizy nie ma nowego commitu kodu w bookflip/main, Issues ani PR-ów. Potwierdzono, że NO_LEGAL_ACCESS jest egzekwowane w głównej ścieżce skanu, ale nadal można ominąć filtr przez local-scan i ręczny workflow; readSourceHtml nie sprawdza tej polityki. Potwierdzono też zależność image-cache od katalogu wskazanego przez BOOKFLIP_CATALOG_DB oraz brak wykluczenia data/image-cache w .gitignore. CI pomija typecheck. Nowy kandydat źródłowy Antykwariat Hobbit ma używane polskie książki i kompletne karty, lecz kategoria odpowiedziała 429, a automatyczny dostęp nie jest potwierdzony. Raport zawiera 10 zweryfikowanych ISBN-ów z Warhammera i Warcrafta oraz plan testu fraz serii.

[Pełny raport z 29.11.2026](archive/2026-11-29.md)

[Raport z 28.11.2026](archive/2026-11-28.md)

[Archiwum raportów](archive/)
