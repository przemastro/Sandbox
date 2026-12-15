# QA Assistant Desktop 0.1 · macOS · Build 214

Prototyp offline do oceny na danych syntetycznych. Nie jest dopuszczony do pracy z danymi banku. Nie wymaga IntelliJ, npm, globalnego Node.js ani pobierania bibliotek przy uruchomieniu. Zawiera gotowy katalog aplikacji Electron i źródła, bez binariów Electron, podpisu aplikacji i DMG.

## Co sprawdzić z IT

Czy organizacja dopuszcza uruchamianie lokalnego projektu przez Electron.app? Potrzebny jest zatwierdzony, aktualizowany runtime macOS darwin-arm64 (Apple Silicon, w tym M1) lub darwin-x64 (Intel), z obsługą protocol.handle. Wewnętrzny rejestr npm z pakietem electron nie potwierdza dostępności binariów. IT może dostarczyć gotowy runtime np. z wewnętrznego repozytorium RAW. Wersję i SHA-256 dystrybucji należy zweryfikować według firmowego katalogu. Nie przekazuj tokenów ani adresu Nexusa. Jeśli wymagany jest podpisany pakiet, przekaż źródła do firmowego procesu budowania i podpisywania.

## Uruchomienie na dopuszczonym stanowisku testowym

Rozpakuj ZIP. Przy Electron.app w /Applications otwórz Start.command. Dla innej zatwierdzonej lokalizacji w katalogu projektu użyj polecenia

    QA_ELECTRON_APP="/ścieżka/Electron.app" ./Start.command

Skrypt sprawdza sumy plików i podpis runtime. Suma dołączona do archiwum wykrywa przypadkowe uszkodzenia. Nie uwierzytelnia autora. Nie wyłączaj Gatekeepera. Brak uprawnień lub blokada aplikacji wymaga kontaktu z IT.

## Scenariusz odbioru

1. Connections → Sources → Review skills. Rozwiń opis lokalnego normalize-text. Sprawdź manifest, kod oraz wynik testu syntetycznego. Nowa rewizja jest w kwarantannie.
2. W Orchestrator → Workflow dodaj Load JSON z wartością "  Test   QA  " (wraz z cudzysłowami), Human decision oraz normalize-text. Próba wykonania bez zatwierdzenia powinna być zablokowana.
3. Po PASS w Review skills zaznacz skill i wybierz Approve selected. Po ponownym uruchomieniu wykonaj ponownie Review skills, aby odświeżyć walidację.
4. Uruchom workflow, przechodź przez kolejne kroki i zatwierdź dane na bramce. Wynik powinien brzmieć „Test QA”. Sprawdź History i audyt. Wybierz Keep in quarantine i potwierdź ponowną blokadę.
5. Używaj tylko danych syntetycznych. Historia i zgody są w lokalnym profilu Electron, osobno od PWA.

## Zakres techniczny

Katalog ui zawiera moduły PWA Build 214 z adaptacjami desktopowymi. Map i Chat zachowują interfejs. Połączenia do urządzeń, modeli, GitHub i GitLab są wyłączone w profilu offline. Nie wpisuj sekretów. W produkcie nie ma jeszcze Keychain, integracji Nexusa, natywnego runnera procesów ani pełnego layoutu z makiet. Wykonanie przykładu wykorzystuje istniejący mechanizm iframe + Worker. Polityka sesji ogranicza ruch renderera. Nie jest to izolacja całego systemu operacyjnego ani ochrona przed zmianą lokalnych plików aplikacji.

Testy deweloperskie wymagają Node.js 24. Uruchom node --test test.mjs. Test syntetyczny uruchamia wyłącznie dołączony, znany przykład w Node. Nie potwierdza działania Chromium. Skrypt build.mjs służy wyłącznie do regeneracji ui w repozytorium obok ../dist z Build 214. Po każdej zmianie potrzebny jest nowy proces pakowania i aktualizacja sum.

Dokumentacja Electron
https://www.electronjs.org/docs/latest/tutorial/installation
https://www.electronjs.org/docs/latest/tutorial/security
