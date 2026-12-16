# QA Assistant Desktop 0.3.1 · offline prototype
Rozpakuj osobno. W katalogu z package.json uruchom npm install, następnie npm start. Electron pobierany z npm (latest, bez przypięcia). Alternatywnie użyj zainstalowanego Electrona z 0.1, podając mu katalog 0.3. npm run classic otwiera starszy interfejs. npm test uruchamia testy Node.
W Maintain kliknij Validate, sprawdź kod i po PASS wybierz Approve. W Missions → Workflow otwórz Inspector, wpisz syntetyczny tytuł z powtarzającymi się spacjami i wybierz Run. History przechowuje do 50 wyników lokalnie. Po ponownym otwarciu ponów walidację.
Widoki bazują na sześciu makietach. Workflow ma stały układ, Chat to szablon lokalny, Map to przykładowe dane, Connections pokazuje stan offline. Brak AI, urządzeń i połączeń z repozytoriami. Używaj wyłącznie danych syntetycznych. CLASSIC.md opisuje starą wersję. build.mjs dotyczy starego interfejsu i może usunąć nowe pliki.

Budget pokazuje tylko koszty lokalnego trybu offline (bez wywołań AI). Limity orientacyjne w USD: misja 0,25, dzień 1, miesiąc 5. Brak synchronizacji z kontem dostawcy i PWA. Skills pokazuje gotowe skille, Links aktywne adaptery, Runs zapisane przebiegi (do 50).
