# QA Assistant Desktop 1.0 RC 1

W katalogu desktop uruchom npm test i npm start. Użyj zatwierdzonego środowiska Electron. Jeżeli masz już node_modules z poprzedniej wersji, kod nie wymaga nowych zależności. Start.command weryfikuje sumy i uruchamia lokalny Electron.app w trybie offline. Wersja RC wymaga sprawdzenia na macOS i urządzeniu testowym. Używaj danych syntetycznych.

## Profile

- npm start uruchamia pełny interfejs offline. Dostępne są lokalne workflowy, rejestr przykładowego skilla, historia, analiza, audyt, ustawienia i sejf. Akcje wymagające usług zewnętrznych nie zadziałają.
- npm run connected pozwala czytać źródła GitHub, korzystać z OpenAI, lokalnego Android Bridge i otwierać wybraną stronę HTTPS w osobnym oknie. W tym trybie model może otrzymać dane misji i wybrany kontekst. Koszty obciążają konto dostawcy. Zapis do GitHub jest wyłączony.
- npm run publish-qa dodatkowo zezwala na zapisy artefaktów QA na GitHubie. Używaj tylko z autoryzowanymi repozytoriami i odpowiednio ograniczonym tokenem. Skonfigurowana archiwizacja może zapisywać przebiegi automatycznie.
- npm run demo otwiera dawny prototyp i jego osobną historię. Dane PWA i demo nie są automatycznie kopiowane do głównego widoku.

## Weryfikacja

1. Skills → Review skills. Sprawdź normalize-text, zatwierdź po PASS. W Missions → Workflow builder dodaj Load JSON z wartością "  Test   QA  ", Human decision i normalize-text. Po akceptacji sprawdź wynik Test QA w historii.
2. W trybie connected w Adapters → Sources dodaj repozytorium skilli. Sprawdź rewizję, źródła i kwarantannę. W Credentials odblokuj lokalny sejf hasłem. W Models zapisz limity. Proponowane wartości to 0,25 USD na misję, 1 USD dziennie i 5 USD miesięcznie. Do zapisu pierwszych limitów AI jest wstrzymane. Licznik tokenów dotyczy raportowanych wywołań bieżącej sesji, budżet jest lokalnym oszacowaniem. Denied obejmuje zachowane zdarzenia DENY.
3. Android wymaga kompilacji android-bridge z tej gałęzi. Podłącz własne urządzenie testowe przez USB. Użyj adb forward tcp:47831 tcp:47831 i sparuj kodem. Po teście usuń przekierowanie przez adb forward --remove tcp:47831. Sprawdź Refresh apps, Map application, eksport PDF i wznowienie checkpointu przy tym samym pakiecie oraz buildzie.
4. Adapters → Browser otwiera odizolowane okno. Nawiguj ręcznie, odśwież podgląd, sprawdź widoczny nagłówek. Zasoby z innych originów i pobieranie plików są zablokowane. Brak transmisji wideo i zdalnych kliknięć rozszerzenia. iOS pozostaje niedostępny.
5. Mission Chat i Workflow builder korzystają ze wspólnej logiki webowej. Sprawdź bramki, Stop all, Resume i historię. Maintenance i historia zawierają przegląd wyników, snapshoty, audyt, ocenę skilli oraz przegląd Lessons Learned.

Nie instaluj PWA. Sejf korzysta z hasła. Integracja z Keychain i biometria nie są częścią tej wersji.
