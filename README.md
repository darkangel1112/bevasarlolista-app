# Bevásárlólista

Modern, sötét vezérlőpult stílusú, telepíthető (PWA) magyar nyelvű bevásárlólista alkalmazás. Külső függőségek nélkül, tiszta HTML, CSS és JavaScript alapokon készül, minden erőforrás-hivatkozása relatív, így akár egy weboldal almappájából is hibátlanul fut.

## Mit tud az alkalmazás?

### 1. Listaáttekintő (Nyitóoldal)
- Kártyarácsban jeleníti meg a bevásárlólistákat: név, összes/hátralévő/megvásárolt tételszám, becsült végösszeg, létrehozás és utolsó módosítás dátuma.
- **Aktív / Archivált listák** váltó (az archivált listák nem keverednek a fő áttekintőbe).
- **„+ Új lista”** kártya és fejlécgomb saját modális ablakkal (üres név elutasítva).
- Gyors műveletek minden listakártyán: **Átnevezés**, **Másolás**, **Archiválás / Visszaállítás**, **Törlés** (megerősítő modállal, amely kiírja a lista nevét és tételszámát).

### 2. Lista nézet
- Egyértelmű **„← Vissza a listákhoz”** gomb és közvetlen **Karbantartás** elérés.
- Oldalsávos (mobilon kompakt felső) szűrés: állapot (**Összes / Megvásárolandó / Megvásárolt**), **Kategóriák** (színes pont + darabszám) és **Üzletek** (színes pont + darabszám), valamint valós idejű keresés.
- **Csoportosítás: Kategória / Üzlet** kapcsoló — a két szűrőszempont egymástól független marad.
- Szakaszfejléceken látszik a kategória/üzlet színes pontja, neve, a hátralévő tételek száma és a szakasz hátralévő becsült összege. A **„Bárhol”** külön szakaszban jelenik meg.
- Tételkártyák: név, mennyiség + mértékegység, kategória jelvény, **üzlet jelvény (színes ponttal)**, becsült tételár, állapot, **Megvásárolva / Szerkesztés / Törlés** gombok.
- **Visszavonható törlés (Undo):** egyedi tételtörlés és a **„Megvásároltak törlése”** után egy 9 másodperces visszajelző sáv jelenik meg **Visszavonás** gombbal.

### 3. Új tétel / Szerkesztés és Tételtörzs javaslatlista
- Mezők: Név, Mennyiség, Mértékegység, Kategória, **Üzlet** (alapértelmezett: „Bárhol”), **Tétel becsült ára összesen (Ft)** (tizedes árak pontos tárolása kerekítés nélkül, `step="any"`, 0 = nincs ár megadva).
- Gépelés közben automatikus **Tételtörzs javaslatlista** a Név mező alatt: minden egyezést mutat névvel, kategóriával, mértékegységgel, üzlettel, legutóbbi árral és használati számmal.
- Teljes billentyűzetkezelés (`Fel/Le` nyíl, `Enter` kiválasztás, `Esc` bezárja a javaslatlistát anélkül, hogy bezárná a modált). Kiválasztáskor automatikusan kitölti a mezőket és a **Mennyiség** mezőre teszi a fókuszt.

### 4. Karbantartás nézet
- **Listák:** az összes (aktív és archivált) lista kezelése, átnevezés, másolás, archiválás/visszaállítás és törlés megerősítéssel.
- **Üzletek:** új üzlet felvétele színválasztóval, szerkesztés, törlés megerősítéssel (kiírja, hány tételt érint, és hogy azok „Bárhol” értéket kapnak). A „Bárhol” rendszerérték nem szerkeszthető/törölhető.
- **Tételtörzs:** kereshető lista, új bejegyzés felvétele, szerkesztés, törlés megerősítéssel (a meglévő listák tételei nem törlődnek), valamint **Összevonás** modál (forrás és cél kiválasztása + választható megmaradó név).

### 5. Saját modálok és PWA
- Minden megerősítés és szövegbekérés saját, sötét dizájnú modális ablakban fut (`window.confirm` / `window.prompt` nélkül), fókuszcsapdával (`Tab`/`Shift+Tab`) és mobilon görgethető kialakítással.
- Telepíthető PWA offline működéssel (Service Worker + app shell cache) és beépített frissítési értesítéssel.
- Asztali és mobilos elrendezés biztonságos képernyőterület-kezeléssel (`viewport-fit=cover`, `env(safe-area-inset-*)`).

> **Adatkezelés és szerveres szinkronizáció:**  
> Az alkalmazás **SQLite + REST API** háttérrel szinkronizál (`python server.py`), miközben megőrzi az offline `localStorage` működést. Ha a szerver adatbázisa üres és a böngészőben már vannak helyi adatok, az első csatlakozáskor automatikus, egyszeri **`localStorage → SQLite` import** történik.

### 6. AI asszisztens (OpenAI-kompatibilis)
- **Mozgatható, lebegő ikon (`#ai-fab`):** egérrel és érintéssel szabadon áthelyezhető a képernyőn belül (a pozíció `localStorage`-ban megmarad, `safe-area` figyelembevételével), rövid kattintásra megnyitja/bezárja a chatablakot.
- **Végpont és API kulcs szerveroldali tárolása:** a Beállítások nézetben (fogaskerék ikon) adható meg az OpenAI-kompatibilis végpont URL (pl. `https://api.openai.com/v1` vagy `http://127.0.0.1:11434/v1`) és az API kulcs. A kulcs kizárólag a szerveren tárolódik, a kliens felé csak maszkolva jelenik meg (`hasApiKey`, `apiKeyMasked`), és bármikor törölhető.
- **Modell lekérdezés:** a **„Modellek lekérdezése”** gomb a `POST ./api/ai/models` végponton keresztül betölti az elérhető modelleket a legördülő listába (kézi modell-ID megadására is van lehetőség).
- **Asszisztens neve és rendszerpromptok:** testreszabható név, előre definiált rendszerprompt sablonok (`presets`) és szerkeszthető *System prompt*.
- **Eszközhasználat (tool calling) és jóváhagyás törlésnél:** az AI közvetlenül képes listákat és tételeket kezelni (a végrehajtott műveletek zöld/türkiz jelvénykártyán látszanak), a törlő műveletek viszont **Jóváhagyás / Elvetés** kártyát jelenítenek meg (`POST ./api/ai/confirm`). Adatváltozás esetén a felület automatikusan újraszinkronizál (`BevasarlolistaData.initServerSync()`).
- **Diktálás és csatolmányok:** magyar nyelvű hangalapú diktálás a Web Speech API-val (`hu-HU`), valamint szöveges fájlok (`.txt`, `.csv`, `.md`, `.json`), képek (kliensoldalon max. `1280px` JPEG-re átméretezve) és PDF dokumentumok csatolása.
- **AI REST API végpontok:** `GET/PUT ./api/ai/settings`, `POST ./api/ai/models`, `POST ./api/ai/chat`, `POST ./api/ai/confirm`.

## Helyi indítás

A SQLite adatbázis, a REST API, a Service Worker és a PWA funkciók miatt az alkalmazást a beépített Python szerverrel indítsd:

### Elsődleges: Python szerver (SQLite + REST API + statikus PWA)

```bash
cd D:\GPT_Projekt\T3Code\Bevasarlolista
python server.py
```

Majd nyisd meg a böngészőben: `http://127.0.0.1:8080`

- **SQLite adatbázis helye:** `data/bevasarlolista.db` (automatikusan létrejön az első indításkor).
- **Automatikus import:** ha a szerveres SQLite adatbázis üres, és a böngésző `localStorage`-ában már szerepelnek adatok, a `Data.initServerSync()` egyszeri importtal feltölti azokat a szerverre.
- **Környezeti változók:**
  - `PORT` – figyelő port (alapértelmezett: `8080`)
  - `HOST` – kötési cím (alapértelmezett: `127.0.0.1`)
  - `DB_PATH` – az SQLite adatbázisfájl útvonala (alapértelmezett: `data/bevasarlolista.db`)
- **REST API végpontok:**
  - `GET ./api/health` – szerver és adatbázis állapotellenőrzés
  - `GET ./api/snapshot` – teljes állapot lekérdezése (listák, tételek, üzletek, tételtörzs)
  - `POST ./api/import` – egyszeri `localStorage → SQLite` adatimport
  - `GET/POST/PUT/DELETE ./api/lists` – bevásárlólisták kezelése
  - `GET/POST/PUT/DELETE ./api/items` – tételek kezelése
  - `GET/POST/PUT/DELETE ./api/stores` – üzletek kezelése
  - `GET/POST/PUT/DELETE ./api/catalog` – tételtörzs kezelése (beleértve az összevonást)

### Alternatív (csak statikus, helyi tárhelyes mód)

Ha háttérszerver nélkül, kizárólag `localStorage` módban szeretnéd kipróbálni:

```bash
cd D:\GPT_Projekt\T3Code\Bevasarlolista
npx --yes serve -l 8080 .
```

Majd nyisd meg a böngészőben: `http://localhost:8080`

## Feltöltés szerverre

1. Másold fel a projekt statikus fájljait (`index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `js/`, `icons/`) a tárhelyedre.
2. Mivel minden hivatkozás relatív (`./...`), a fájlok gyökérkönyvtárba és almappába (pl. `https://pelda.hu/bevasarlolista/`) is feltölthetők módosítás nélkül.
3. **HTTPS kötelező:** A Service Worker, az offline működés és a telefonos telepíthetőség csak **HTTPS** kapcsolaton keresztül működik (kivéve a helyi `localhost` / `127.0.0.1` címet).
4. Új verzió kiadásakor frissítsd a `CACHE_NAME` értékét a `sw.js` fájlban, hogy a felhasználóknál megjelenjen a frissítési sáv.

## Telepítés telefonra

### Android (Chrome / Edge)
1. Nyisd meg az alkalmazás HTTPS URL-jét a böngészőben.
2. Koppints az oldalsávban / szűrősávban megjelenő **„Alkalmazás telepítése”** gombra, vagy válaszd a böngésző menüjéből a **„Telepítés” / „Hozzáadás a kezdőképernyőhöz”** opciót.

### iPhone / iPad (iOS Safari)
1. Nyisd meg az alkalmazás HTTPS URL-jét **Safari** böngészőben.
2. Koppints a **Megosztás** ikonra.
3. Válaszd a **„Főképernyőhöz adás”** (*Add to Home Screen*) lehetőséget, majd erősítsd meg a jobb felső sarokban.

## Fájlstruktúra

- `index.html` – alkalmazás szerkezet (áttekintő, lista, karbantartás nézetek, modálok), PWA meta tagek
- `styles.css` – sötét vezérlőpult dizájn, reszponzív asztali és mobil nézet
- `server.py` – Python alapú SQLite adatbázis + REST API + statikus PWA kiszolgáló
- `data/bevasarlolista.db` – helyi SQLite adatbázis (automatikusan létrejön indításkor; a `.gitignore` kizárja Gitből, hogy csak tiszta kód menjen fel)
- `.env.example` – példa konfiguráció a `HOST`, `PORT`, `DB_PATH` és `AI_*` (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_ASSISTANT_NAME`, `AI_PRESET_ID`, `AI_SYSTEM_PROMPT`) környezeti változókhoz (ha be vannak állítva, felülírják a DB-ben tárolt AI értékeket, a `.env` fájl pedig Gitből kizárt)
- `.gitignore` – kizárja a `data/*.db*`, `.env` és `__pycache__/` fájlokat
- `js/data.js` – adatmodell, `localStorage` + SQLite szerveres szinkron (`initServerSync`, `syncNow`), összesítők és tételtörzs
- `js/ui.js` – felületi megjelenítés, szinkron státuszjelző, nézetváltás, szűrés, csoportosítás, autocomplete és modálok (kizárólag `BevasarlolistaData` API-n keresztül)
- `js/pwa.js` – Service Worker regisztráció, telepítési folyamat és verziófrissítés kezelése
- `js/ai.js` – mozgatható lebegő AI chat asszisztens, beállítások, csatolmánykezelés, diktálás és jóváhagyási kártyák
- `manifest.webmanifest` – webalkalmazás-jegyzék (név, színek, ikonok)
- `sw.js` – Service Worker cache (`bevasarlolista-cache-v4`), `/api/` útvonalak kihagyása és offline működés
- `icons/` – SVG és PNG alkalmazásikonok (`192×192`, `512×512`, `maskable`, `apple-touch-icon`)
