# Rytm Snu

Dziennik snu niemowlęcia (PWA), który uczy się rytmu dziecka i podpowiada porę kolejnej drzemki, jej długość, godzinę wybudzenia i prognozę nocy.

> **To narzędzie pomocnicze, a nie porada medyczna.**

## Instalacja

Potrzebujesz tylko komputera z [Dockerem](https://docs.docker.com/get-started/get-docker/) (Windows i macOS: Docker Desktop, Linux: Docker Engine z Compose) i [Gita](https://git-scm.com/downloads). Docker musi być uruchomiony.

**1. Pobierz aplikację**

```sh
git clone https://github.com/donmsz/monitor-snu.git
cd monitor-snu
```

**2. Utwórz folder na dane**

```sh
mkdir data
```

Tylko Linux: folder musi należeć do użytkownika o uid 1000. Jeśli `id -u` pokazuje inną liczbę, wykonaj `sudo chown 1000 data`.

**3. Uruchom**

```sh
docker compose up -d --build
```

Pierwsze uruchomienie trwa kilka minut, bo Docker pobiera obrazy, buduje aplikację i uruchamia testy.

**4. Otwórz w przeglądarce** <http://localhost:8091>

Na telefonie w tej samej sieci Wi-Fi wpisz adres komputera, np. `http://192.168.1.10:8091`. Adres pokaże `ipconfig` (Windows) albo `ip addr` (Linux).

**5. Ustaw aplikację pod swoje dziecko.** Ekran startowy pojawi się sam. Możesz na nim też obejrzeć aplikację na danych przykładowych. Wszystko zmienisz potem w **Ustawieniach**.

| Ustawienie | Do czego służy |
|---|---|
| Data urodzenia (wymagana) | podpowiada typowe wartości dla wieku |
| Pora zasypiania i liczba drzemek | na nich opiera się plan dnia |
| Dokładniejsze: okna czuwania, sen w dzień i w nocy, najdłuższa drzemka | popraw, jeśli u Was jest inaczej |

To tylko punkt startowy: z każdym wpisem aplikacja coraz bardziej opiera się na danych dziecka. Profil jest przygotowany dla dzieci do 12 miesięcy.

> **Aplikacja nie ma logowania.** Każdy w Twojej sieci może czytać i zmieniać dane. Nie wystawiaj jej do internetu bez zabezpieczenia, np. Cloudflare Access lub hasła w serwerze proxy.

### Codzienna obsługa

| Co chcesz zrobić | Polecenie w folderze aplikacji |
|---|---|
| Zatrzymać | `docker compose down` (dane zostają) |
| Uruchomić ponownie | `docker compose up -d` |
| Zaktualizować | `git pull`, potem `docker compose up -d --build` |
| Zobaczyć błędy | `docker compose logs --tail 50` |
| Zrobić kopię danych | skopiuj folder `data` w inne miejsce |

### Gdy coś nie działa

| Objaw | Rozwiązanie |
|---|---|
| `Cannot connect to the Docker daemon` | uruchom Docker Desktop i poczekaj, aż wystartuje |
| `port is already allocated` | utwórz plik `.env` z wierszem `PORT=9000` i uruchom ponownie; adres to wtedy `http://localhost:9000` |
| Zmiany nie zapisują się na serwerze, w logach `EACCES` | Linux: `sudo chown -R 1000 data`, potem `docker compose restart sen-api` |

### Bez Dockera, dla programistów

Wymaga Node.js 22.12 lub nowszego. Tryb deweloperski działa bez serwera danych, więc zapisuje tylko w przeglądarce.

```sh
npm install
npm run dev     # tryb deweloperski
npm test        # testy
npm run build   # wersja produkcyjna w dist/ i dist-server/
```

Instalacja na ekranie telefonu i praca offline działają tylko przez HTTPS, czyli pod własną domeną, a nie pod adresem IP.

## Architektura

Vite, React, TypeScript, Tailwind i własne wykresy SVG. Dane trzyma mały serwer w Node.js.

- `src/engine/`: czysta logika, bez Reacta i bez zapisu
  - `baseline.ts`: profil bazowy według wieku
  - `days.ts`: składanie wpisów w doby (od pobudki do pobudki)
  - `learn.ts`: uczenie parametrów, trendy, historia nauki
  - `recommend.ts`: plan reszty dnia, podpowiedzi i ich uzasadnienia
- `src/storage/`: interfejs `Repository`, zapis lokalny, synchronizacja z serwerem, walidacja danych
- `src/lib/`: czas, akcje na wpisach z walidacją, dane przykładowe
- `src/components/`, `src/views/`: interfejs
- `public/sw.js`, `public/theme.js`: praca offline i motyw ustawiany przed pierwszym rysowaniem

## Algorytm

**Uczenie.** Każdy parametr (okna czuwania według numeru, długość i liczba drzemek, sen w dzień i w nocy, pora zasypiania i pobudki) to mieszanka profilu bazowego i średniej ważonej dziecka:

- waga dnia spada o połowę co 5 dni, liczone jest ostatnie 28 dni,
- profil waży na początku tyle co 3,5 dnia obserwacji i słabnie z czasem. Udział danych dziecka to ok. 25% po 1 dobie, 40% po 2 i 70% po tygodniu,
- pomiary skrajne są przycinane, a doba z podejrzanie długą przerwą (pewnie brak wpisu) nie liczy się do sum.

**Plan.** Silnik sprawdza układy od 0 do 6 kolejnych drzemek o różnej długości i wybiera ten, który najmniej odbiega od okien czuwania, typowej długości i liczby drzemek oraz dziennego celu snu, a kończy się blisko zwykłej pory nocy. Po drzemce krótszej niż 35 min następne okno jest o 10% krótsze.

**Wybudzenie.** Górna granica sugerowanej długości: planowana długość + 15%, a gdy w dziennym celu zostaje niewykorzystany sen, do 30 min więcej. Nigdy ponad żadne z trzech ograniczeń: najdłuższa drzemka z Ustawień (domyślnie 2 h), dzienny cel snu + 30 min, noc najwyżej 45 min później niż zwykle. Rano: godzina po zwykłej pobudce, ale nie przed przespaniem 90% zwykłej nocy; prognoza pobudki nie wychodzi poza tę godzinę.

**Noc.** Wyuczony sen nocny skorygowany o 30% różnicy między dzisiejszym a typowym snem w dzień.

**Trend.** Ostatnie 3 pełne doby wobec 3–7 wcześniejszych.

Współczynniki (5 dni, 3,5 dnia, 30%, 45 min itd.) są dobrane ręcznie, nie pochodzą z badań. Suma snu w profilu mieści się w [zaleceniu AASM](https://aasm.org/advocacy/position-statements/child-sleep-duration-health-advisory/) (12–16 h od 4. do 12. miesiąca); okna czuwania to orientacyjne wartości z poradników.

## Dane

Dziennik jest na serwerze, w `data/dziennik.json`, wspólny dla wszystkich urządzeń. Przeglądarka trzyma kopię roboczą w `localStorage`, więc aplikacja działa bez sieci i dosyła zmiany po jej powrocie.

- `server/`: mały serwer bez zależności. `GET /api/state?rev=N` i `PUT /api/state` z numerem wersji; zapis na podstawie starej wersji dostaje 409.
- `src/storage/sync.ts`, `merge.ts`: synchronizacja co 15 s i łączenie zmian wpis po wpisie. Ten sam sen kliknięty na dwóch telefonach zostaje jeden. Przy kolizji godzin wygrywa wpis z serwera, a aplikacja mówi, co pominęła.
- `data/kopie/`: kopia przed pierwszą zmianą dnia (dzień liczony w UTC) i przed usunięciem wielu wpisów, ostatnie 60. Przywracanie: `docker compose stop sen-api`, skopiuj plik na `data/dziennik.json` z polem `rev` większym niż obecne, `docker compose start sen-api`.
- `data/` nie trafia do Gita. Kopie leżą na tym samym dysku, więc nie chronią przed jego awarią.

Dane przykładowe zostają tylko w przeglądarce, pod osobnym kluczem.
