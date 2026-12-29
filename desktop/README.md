# ASQO Hub · RC8.16

Kliknij kafelek, aby wyświetlić jeden profil. Przełącznik na kafelku działa niezależnie od wyboru. Zmiana widoku zachowuje uruchomione zadania i formularz Radaru w bieżącej sesji. Po ponownym otwarciu aplikacja przywraca wybór profilu. Karty planowane pokazują tylko opis i skille.

Rozpakuj do osobnego katalogu. Zamknij RC8.9 przed uruchomieniem RC8.16. Obie wersje korzystają z tej samej nazwy aplikacji Electron i mogą współdzielić dane lokalne. Przed testami zachowaj kopię danych RC8.9. Nie nadpisuj katalogu z lokalnymi zmianami.

W folderze zawierającym package.json użyj Node 22 lub nowszego i zatwierdzonego Electron. Jeśli Electron jest już w node_modules, nie trzeba instalować zależności. W świeżym katalogu użyj npm install (pakiet Electron ma odziedziczoną wersję latest, instalacja pobiera go z sieci). Następnie npm test oraz npm run connected. Tryb lokalny uruchamia npm start. npm run classic otwiera widok misji, jeśli QA jest włączony.

### AI Radar · pilotaż

Otwórz Asystenci → AI Radar → Przejdź do zadań. Rozwiń specyfikację. Wybierz „Wstaw przykład” i „Utwórz szkic”. Możesz dodać do 20 materiałów. Każdy wymaga własnego URL HTTPS, daty, kategorii i krótkiej notatki. Powtórzenie przykładu sprawdza blokadę duplikatów. Pobierz wynik jako TXT przed kolejnym uruchomieniem lub zamknięciem okna. Historia profilu zawiera czas, nazwę zadania i stan.

Wbudowana kopia skilla pochodzi z przemastro/asqo-ai-radar-skills (fbd07ac7ee6993114c9d60900431051693ce86ca). Walidator sprawdza kontrakt i syntetyczną próbę przed przekazaniem wpisów do izolowanego wykonania. Nie ma pobierania treści stron, wywołań modelu, automatycznej weryfikacji wiarygodności ani zapisu do Horyzontu. Aktualizacja skilla wymaga ponownego sprawdzenia i wydania kopii. Market brief pozostaje w planie.

### Próba w 2 minuty

1. Wybierz w Security zadanie „Monitoruj co 15 sekund” i kliknij „Zleć zadanie”. Pusty dziennik to prawidłowy wynik.
2. Wyłącz QA. Monitoring Security powinien działać nadal, a Missions pozostaje zablokowane.
3. Zatrzymaj monitoring. Włącz QA, wybierz „Podsumuj przebiegi QA” i zleć zadanie.
4. Wybierz Mission Chat i otwórz misję. O wykonaniu decydujesz w dotychczasowym widoku QA. Wróć przez Asystenci.
5. Sprawdź historie obu profili. Zachowujemy ostatnie 30 wpisów menedżera na profil oraz ostatni wybór zadania. Wyniki pełnych misji są w History. Po ponownym uruchomieniu profile pamiętają stan włączenia. Monitoring wymaga ponownego zlecenia.

### Granice prototypu

Profile są wbudowane. Security przetwarza lokalne kategorie i decyzje z dziennika ASQO. Nie skanuje systemu. Profile współdzielą proces interfejsu i ustawienia. Rozdział zadań w kodzie nie stanowi izolacji systemowej. Wyłącznik blokuje uruchamianie misji przez panel i widok Missions, nie wyłącza konfiguracji adapterów ani wspólnych usług RC8.9. Stop dotyczy wskazanego zadania, Stop all wszystkich misji. Zatrzymanie nie cofa wykonanych operacji. Po anulowaniu sprawdź stan urządzenia. Testowano interfejs w przeglądarce i testy Node, bez natywnego Electron na Macu i bez połączenia z telefonem.

## Poprzednie instrukcje desktopowe

W katalogu desktop uruchom npm test i npm start. Użyj zatwierdzonego środowiska Electron. Jeżeli masz już node_modules z poprzedniej wersji, kod nie wymaga nowych zależności. Start.command weryfikuje sumy i uruchamia lokalny Electron.app w trybie offline. Wersja RC wymaga sprawdzenia na macOS i urządzeniu testowym. Używaj danych syntetycznych.

## Profile

- npm start uruchamia pełny interfejs offline. Dostępne są lokalne workflowy, rejestr przykładowego skilla, historia, analiza, audyt, ustawienia i sejf. Akcje wymagające usług zewnętrznych nie zadziałają.
- npm run connected pozwala czytać źródła GitHub, korzystać z OpenAI. W tym trybie model może otrzymać dane misji i wybrany kontekst. Koszty obciążają konto dostawcy. Zapis do GitHub jest wyłączony.
- npm run publish-qa dodatkowo zezwala na zapisy artefaktów QA na GitHubie. Używaj tylko z autoryzowanymi repozytoriami i odpowiednio ograniczonym tokenem. Skonfigurowana archiwizacja może zapisywać przebiegi automatycznie.
- npm run demo otwiera dawny prototyp i jego osobną historię. Dane PWA i demo nie są automatycznie kopiowane do głównego widoku.

## Weryfikacja

1. Sources → Verify. Sprawdź normalize-text, zatwierdź po PASS. W Missions → Workflow builder dodaj Load JSON z wartością "  Test   QA  ", Human decision i normalize-text. Po akceptacji sprawdź wynik Test QA w historii.
2. W trybie connected w Sources dodaj repozytorium skilli. Sprawdź rewizję, źródła i kwarantannę. W Credentials odblokuj lokalny sejf hasłem. W Models zapisz limity. Proponowane wartości to 0,25 USD na misję, 1 USD dziennie i 5 USD miesięcznie. Do zapisu pierwszych limitów AI jest wstrzymane. Licznik tokenów dotyczy raportowanych wywołań bieżącej sesji, budżet jest lokalnym oszacowaniem. Denied obejmuje zachowane zdarzenia DENY.
3. Adapters → Android (automatyczne wykrywanie, Refresh ponawia skan). Wybierz autoryzowany telefon lub emulator i rozwiń wiersz. Wymagane ADB w PATH, ANDROID_HOME lub ~/Library/Android/sdk/platform-tools. Odblokuj ekran i potwierdź debugowanie USB. Diagnostyka działa lokalnie również w npm start. UI Automator odczytuje bieżącą hierarchię i zwraca liczbę elementów. Wybór pakietu ustawia kontekst sesji. Po Select otwórz Missions → Map application. Start uruchamia aplikację lokalnie i odczytuje pierwszy ekran. W trybie offline misja zatrzyma się przed pierwszą decyzją. Do eksploracji uruchom npm run connected, ustaw klucz OpenAI i zapisz limity. Po wyrażeniu zgody model otrzymuje etykiety dostępnych kontrolek i historię ruchów. W Sources dodaj przemastro/asqo-action-skills i zatwierdź app-inspector po PASS. Zweryfikowany App Inspector pozwala modelowi wybierać dotknięcie, przewijanie, powrót lub zakończenie. Limit wynosi 20 ruchów. Filtr etykiet nie gwarantuje braku zmian danych. Używaj aplikacji testowej i danych syntetycznych. Pause wstrzymuje kolejne ruchy, Resume ponownie sprawdza ekran. Po eksploracji Save map zachowuje lokalnie etykiety i ruchy bez zrzutów ekranu. Saved maps pozwala otworzyć lub usunąć zapis i wyeksportować PDF albo JSON. Mapa w pamięci porównuje strukturę kontrolek, więc podobne ekrany mogą się zlewać. Zmiana celu lub zamknięcie okna usuwa mapę.
4. Mission Chat i Workflow builder korzystają ze wspólnej logiki webowej. Sprawdź bramki, Stop all, Resume i historię. Maintenance i historia zawierają przegląd wyników, snapshoty, audyt, ocenę skilli oraz przegląd Lessons Learned.

Nie instaluj PWA. Sejf korzysta z hasła. Integracja z Keychain i biometria nie są częścią tej wersji.

## RC8.16 · ASQO Hub

Lewe menu zawiera wspólne widoki. Wybierz Asystenci → QA Assistant, aby otworzyć Missions, History lub Maintain.

- OpenAI w trybie connected — Models → OpenAI → Manual → gpt-5.4-mini. Auto zachowuje modele GPT-4.1. Stawki orientacyjne GPT-5.4 mini (USD za milion tokenów) wynoszą 0,75 za wejście, 0,075 za wejście z pamięci podręcznej i 4,50 za wyjście.
- Lokalnie — uruchom Ollamę na tym samym komputerze i przygotuj lokalny model GGUF obsługujący JSON. W Electronie wybierz Models → Ollama · local → Refresh local models, wskaż model i kliknij Test local QA. Test wysyła fikcyjną historyjkę i sprawdza strukturę odpowiedzi. Nie instaluje modeli.
- ASQO łączy się wyłącznie z lokalnym serwerem Ollamy na 127.0.0.1:11434 przez proces główny. Używaj zaufanej instancji z wyłączoną chmurą (OLLAMA_NO_CLOUD=1). Brak automatycznego przełączenia do OpenAI. Limit odpowiedzi wynosi 60 sekund. Pilot obejmuje tekst i JSON, bez mapowania i sterowania Androidem.
- Wybór dostawcy dotyczy żądań modelu. Połączenia z GitHubem w trybie connected są niezależne. Do pracy bez dostępu do zewnętrznych usług uruchom npm start. Funkcje wymagające pobrania źródeł z GitHuba będą niedostępne.
