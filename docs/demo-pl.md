# QA Orchestrator — demo 15 grudnia

Wybieram aplikację i wpisuję „Przetestuj historyjkę QA-102”. Pokażę cztery decyzje, które podejmuje orkiestrator.

1. **Dobór skilli.** W teście mieliśmy tysiąc przykładowych skilli. Orkiestrator wybrał lokalnie szesnaście i tylko ich opisy przygotował dla modelu. Katalog zmalał o 98,4% w znakach. W Mission Chat otwórz Skill quarantine. Po zatwierdzeniu potrzebnych rewizji pokaż liczniki w Estimate planning cost. Wynik dla bieżącego repozytorium będzie inny.
2. **Kontrola dostępu.** Kliknij Send. Przy pierwszym użyciu w Skill quarantine rozwiń wpis i pokaż źródło oraz commit. Wybierz Reject revision dla zbędnego skilla. Zatwierdź potrzebne przez Approve revision. Kliknij Send, a przy zgodzie na udostępnienie opisów wybierz Cancel. Model nie otrzymał zapytania. Ponów Send, zaakceptuj listę i ponownie kliknij Send. Akceptacja opisów nie uruchamia testów. Wykonanie wymaga Approve and run.
3. **Routing i budżet.** Pokaż oszacowanie kosztu i ustawiony limit. Po przebiegu porównaj je z modelem i zużyciem w raporcie.
4. **Wznowienie.** W przebiegu obsługującym checkpointy zatrzymaj misję po zakończeniu kroku. Wznów ją z zachowaniem konfiguracji. Sprawdź, czy zakończony krok nie został powtórzony.

Przed wystąpieniem przećwicz na docelowym urządzeniu. Zgody Mission Chat są lokalne dla przeglądarki. Nowy commit repozytorium wymaga ponownego przeglądu nawet po zmianie niezwiązanej ze skillem.
