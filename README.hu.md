**[English documentation (README.md)](README.md)**

# Bevásárlólista PWA — v1.1.0

Modern, sötét vezérlőpult stílusú, telefonra is telepíthető (PWA) bevásárlólista alkalmazás **SQLite adatbázissal**, **több lista kezeléssel**, **üzletenkénti csoportosítással**, **okos tételtörzzsel**, **kereshető súgóval**, **magyar/angol felülettel és pénznem-választással**, **beépített, opcionális OpenAI-kompatibilis AI asszisztenssel**, valamint beépített **MCP szerverrel (`POST /mcp`)**.

Nincs `npm install`, nincs `pip install`, nincs build lépés — **kizárólag Python 3.12+ standard library-vel** (vagy Dockerrel) fut.

> [!WARNING]
> **Biztonsági figyelmeztetés — Nincs beépített bejelentkezés / hitelesítés:**  
> A webes felület és a kezelő API (`/api/*`, beleértve az AI beállításokat, az MCP tokenkezelőt és az egykattintásos frissítőt) **nem rendelkezik** felhasználói bejelentkezéssel vagy jelszavas védelemmel. Kizárólag **megbízható helyi hálózaton**, VPN / **Tailscale** mögött vagy külső hitelesítést adó reverse proxyval használd. **Soha ne tedd ki a webes felületet közvetlenül a nyilvános internetre külső hitelesítés nélkül!**  
> A `POST /mcp` végpont minden esetben kötelező kliensenkénti Bearer tokent kér, és alapértelmezetten csak privát / Tailscale hálózatról fogad kérést (`MCP_ALLOW_PUBLIC=false`).

---

## Mit tud az alkalmazás?

- **Több bevásárlólista:** listaáttekintő kártyákkal, új lista, átnevezés, másolás, archiválás / visszaállítás, törlés megerősítéssel.
- **Üzletek és csoportosítás:** 10 előre felvett üzlet + védett *Bárhol* rendszerérték, új üzlet színválasztóval, **Üzlet + kategória / Kategória / Felvétel sorrendje** rendezési módok (az üzleteken belül bolti kategóriasorrendben), valamint szakaszonkénti részösszegek.
- **Mobil nézet:** Tömör, egy kézzel is kényelmes sorok, **44×44 px**-es érintőbarát kipipáló gombok, alsó navigációs sáv és gyors **Üzlet + kategória** rendezés vásárlás közben.
- **Automatikus frissítés:** Előtérbe kerüléskor azonnal, nyitott állapotban pedig **12 másodpercenként** ellenőrzi a könnyű `GET /api/revision` végpontot, és csak valódi szerveroldali változáskor tölt le új állapotot — miközben védi a nyitott űrlapokat és a még szinkronizálásra váró helyi módosításokat.
- **Asztali és mobil PWA:** Önálló alkalmazásként telepíthető asztali gépre (Chrome / Edge) és telefonra is, `localStorage` gyorsítótárral és Service Workerrel.
- **Ár- és mennyiségmentes tételtörzs:** automatikus, ékezetmentes részszó-javaslatok gépelés közben. A törzs **nem tárol árat és mennyiséget** (csak nevet, kategóriát, alapértelmezett mértékegységet és üzletet) — árazni és mennyiséget megadni mindig magán a listán lehet.
- **Karbantartás és biztonság:** listák, üzletek és tételtörzs kezelése egy helyen (törzsbejegyzések összevonása is). Tétel törlésénél és „Megvásároltak törlése” gombnál **10 másodperces Visszavonás (Undo)**; lista-, üzlet- és törzstörlésnél megerősítő ablak.
- **Opcionális OpenAI-kompatibilis AI asszisztens:** mozgatható lebegő chat ikon, végpont + API kulcs (csak a szerveren tárolva), modell-lekérdezés, saját név, 4 rendszerprompt sablon, diktálás, szöveg/kép/PDF csatolmányok, tool calling és **jóváhagyási gomb** minden törlő műveletnél.
- **Magyar / angol felület és pénznem:** váltható nyelv és pénznem a beállításokban.
- **Offline PWA + SQLite szinkron:** minden adat a `data/bevasarlolista.db` SQLite fájlban él, mellette a böngészőben `localStorage` gyorsítótárral és Service Workerrel.

---

## Telepítés asztali gépre és mobilra (PWA)

Az alkalmazás önálló ablakban (böngészősávok nélkül) telepíthető asztali gépre és telefonra is:

### Asztali gép (Chrome / Edge)

1. Nyisd meg az alkalmazást **Google Chrome** vagy **Microsoft Edge** böngészőben (`http://127.0.0.1:8080`, `http://localhost:8080`, vagy `https://` címen).
2. Kattints a címsor jobb szélén megjelenő **Telepítés** ikonra (monitor nyíllal / `+` ikon), vagy nyisd meg a böngésző menüjét (`⋮` / `⋯`) → **Bevásárlólista PWA telepítése** (vagy **Alkalmazások → Webhely telepítése alkalmazásként**).
3. Erősítsd meg a **Telepítés** gombbal — ezután az app megjelenik a Start menüben / Alkalmazások között, és saját ablakban indul.

### Mobil (Android / iOS)

- Távoli szerverről **HTTPS** kapcsolat szükséges (`localhost` kivételével).
- **Android (Chrome):** Menü (`⋮`) → **Alkalmazás telepítése** / **Hozzáadás a kezdőképernyőhöz**.
- **iOS (Safari):** **Megosztás** gomb → **Főképernyőhöz adás**.

---

## Képernyőképek

A projekt képernyőképeit a `docs/screenshots/` mappába helyezheted el (például `docs/screenshots/desktop-lists.png`, `docs/screenshots/mobile-pwa.png`, `docs/screenshots/ai-assistant.png`), és itt hivatkozhatsz rájuk.

---

## Telepítés lépésről lépésre

### 1. Projekt letöltése GitHubról

```bash
git clone https://github.com/darkangel1112/bevasarlolista-app.git
cd bevasarlolista-app
```

---

### 2A. Indítás Docker Compose-zal (ajánlott szerverre)

Előfeltétel: telepített `docker` és `docker compose`.

1. *(Opcionális)* Másold át a minta konfigurációt, és töltsd ki, ha módosítanál a beállításokon:
   ```bash
   cp .env.example .env
   ```
2. Indítsd el egyetlen paranccsal:
   ```bash
   docker compose up -d --build
   ```
3. Nyisd meg a böngészőben:
   - Helyi gépen: `http://127.0.0.1:8080`
   - Szerveren: `http://<szerver-ip>:8080` (telefonra telepítéshez lásd lent a **HTTPS** részt!)

A `data/` mappa kívül marad a konténeren (`./data:/app/data`), ezért konténer-újraindításkor és frissítéskor **minden adatod megmarad**.

---

### 2B. Indítás Linuxon — Docker nélkül (Python 3)

Előfeltétel: `python3` (3.10+, ajánlott 3.12+).

```bash
chmod +x start.sh
./start.sh
```

A script ellenőrzi a Python 3-at, létrehozza a `.env` fájlt a `.env.example` alapján (ha még nincs), létrehozza a `data/` mappát, és elindítja a `server.py`-t. Első induláskor automatikusan elkészül az üres `data/bevasarlolista.db` az alapértelmezett üzletekkel és prompt sablonokkal.

> **Tipp:** Ha azt akarod, hogy a Linux szerveren **hálózatról** is elérhető legyen, a `.env` fájlban állítsd át: `HOST=0.0.0.0`

---

### 2C. Indítás Windowson — duplakattintással

Előfeltétel: telepített Python (`python.org`, telepítésnél pipáld be az **„Add Python to PATH”** opciót).

- Kattints duplán a **`start.bat`** fájlra!
- A script ellenőrzi a Pythont, létrehozza a `.env` fájlt (ha még nincs), és elindítja a szervert.
- Nyisd meg a böngészőben: **`http://127.0.0.1:8080`**

---

## Adatvesztés nélküli frissítés (Release-alapú biztonságos frissítés)

**Minden adatod biztonságban marad frissítéskor**, mert a `data/bevasarlolista.db`, a `data/backups/` és a `.env` fájl nincs benne a Git repóban (a `.gitignore` kizárja őket), így a frissítés sosem írja felül őket. Ha változik az adatbázis szerkezete, a `server.py` induláskor automatikusan, tranzakcióban lefuttatja a szükséges migrációt.

A backend tartalmaz egy **release-alapú verziófigyelőt** (`GET /api/version`, `GET /api/version/check`), amely **kizárólag** a kiadott GitHub Release-eket (`/releases/latest`) ellenőrzi (soha nem ágvégi commitot), valamint egy **biztonságos frissítő végpontot** (`POST /api/update`, `{ "confirm": true }` megerősítéssel):

- **Előellenőrzés:** Helyi módosítások esetén (`git status` nem tiszta) `409 Conflict` hibával megáll, Dockerben pedig a hoston futtatandó parancsot adja vissza.
- **Online SQLite mentés:** A frissítés előtt automatikusan mentést készít a `data/backups/bevasarlolista-pre-<verzió>-<időbélyeg>.db` fájlba.
- **Ellenőrzés és visszaállítás (Rollback):** A release tag checkoutja után lefuttatja a `python -m py_compile server.py` ellenőrzést; hiba esetén automatikusan visszaállítja mind a Git állapotot, mind az SQLite adatbázist a mentésből.

**Frissítés Dockerrel:**
```bash
cd bevasarlolista-app
git pull
docker compose up -d --build
```

**Frissítés Pythonnal (Linux / Windows):**
1. Állítsd le a futó szervert (`Ctrl + C`).
2. Töltsd le az új verziót:
   ```bash
   git pull
   ```
3. Indítsd újra (`./start.sh` vagy `start.bat` vagy `python3 server.py`).
4. A böngészőben / telefonon kattints a megjelenő felső **„Frissítés”** sávra (vagy nyomj `Ctrl + Shift + R`-t), hogy a legújabb PWA verzió töltsön be.

> **Biztonsági mentés:** elég időnként lemásolni a `data/bevasarlolista.db` fájlt (emellett az önfrissítés automatikusan ment a `data/backups/` mappába).

---

## MCP Szerver (`POST /mcp`)

Az alkalmazás beépített **Model Context Protocol (MCP)** Streamable HTTP szervert (`JSON-RPC 2.0`, `2025-03-26` protokoll) biztosít a `POST /mcp` végponton, így külső AI asszisztensek (például **Muse** Tailscale-en vagy helyi hálózaton keresztül) közvetlenül tudják olvasni és kezelni a bevásárlólistákat.

### Bekapcsolás és hálózati védelem

- **Alapértelmezés szerint aktív:** `MCP_ENABLED=true` (kikapcsolásához állítsd `MCP_ENABLED=false`-ra a `.env` fájlban; ilyenkor `503` választ ad).
- **Alapértelmezetten privát / Tailnet-korlátozott:** `MCP_ALLOW_PUBLIC=false` esetén a `POST /mcp` kizárólag loopback, privát LAN, link-local és Tailscale (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`) IP-címekről érhető el. Publikus IP esetén `403 Forbidden` választ ad.
- **Kötelező Bearer token:** Minden `POST /mcp` kéréshez érvényes, nem visszavont `Authorization: Bearer bvl_...` fejléc szükséges (Tailneten belül is!). A tokenek kizárólag SHA-256 hash formájában tárolódnak az adatbázisban, minden eszközhívás pedig bekerül az SQLite `mcp_audit_log` naplóba (token nélkül).

> **Biztonsági figyelmeztetés:** Nyilvános internetes elérést kizárólag erős hitelesítéssel (és TLS mögött) szabad engedélyezni! Ha `MCP_ALLOW_PUBLIC=true`-t vagy reverse proxyt használsz, **kizárólag a `/mcp` végpontot** tedd elérhetővé a külső kliens számára, a hitelesítés nélküli `/api/*` végpontokat soha!

### Token kiadása külső asszisztensnek (pl. Muse Tailscale-en keresztül)

1. Hozz létre egy klienstoken-t az admin API-n keresztül:
   ```bash
   curl -X POST http://127.0.0.1:8080/api/mcp/tokens \
     -H "Content-Type: application/json" \
     -d '{"name":"Muse"}'
   ```
   A visszakapott egyszeri `token` (`bvl_...`) értéket azonnal mentsd el, mert később már nem kérdezhető le. A tokenek listázhatók (`GET /api/mcp/tokens`), visszavonhatók (`DELETE /api/mcp/tokens/<id>`), az audit napló pedig lekérhető (`GET /api/mcp/logs?limit=100`).
2. Állítsd be az MCP klienst (pl. Muse Tailscale-en):
   - **Végpont URL:** `http://<tailscale-ip>:8080/mcp` (vagy `https://<tailscale-hosztnev>/mcp`)
   - **Fejléc:** `Authorization: Bearer <sajat-bvl-token>`

### Elérhető MCP eszközök

- **Listák:** `list_all_lists`, `get_list_items`, `create_list`, `rename_list`, `archive_list`, `unarchive_list`, `duplicate_list`
- **Tételek:** `add_items` (sosem talál ki árat; az `estimatedPrice` csak akkor kerül be, ha a hívó megadta), `update_item`, `toggle_item_purchased`
- **Üzletek:** `list_stores`, `create_store`, `update_store`
- **Tételtörzs:** `search_catalog` (ékezet- és kis-/nagybetű-független részszó-keresés; ár- és mennyiségmentes), `create_catalog_entry`, `update_catalog_entry`, `merge_catalog_entries`
- **Összesítés:** `get_summary` (listánkénti és üzletenkénti `byStore` + `Bárhol`/`Anywhere` bontás, `missingPricePendingCount`, `pendingTotalFormatted`, `closingSummary`)
- **Törlő eszközök (`confirm: true` kötelező!):** `delete_list`, `delete_item`, `clear_purchased_items`, `delete_store`, `delete_catalog_entry` — `confirm: true` nélkül sosem törölnek, hanem `confirmationRequired: true` strukturált választ adnak vissza a pontos névvel és érintett elemszámmal.

---

## API-kulcs beállítása (AI asszisztens)

A lista-, tétel-, üzlet- és tételtörzs-kezelés **teljes mértékben működik API-kulcs nélkül**. Ha távoli OpenAI-kompatibilis AI szolgáltatót szeretnél használni, kétféleképpen állíthatod be:

1. **A felületről:** kattints a lebegő chat ikonra → fogaskerék (**Beállítások**) → add meg a végpontot (pl. `https://api.openai.com/v1` vagy helyi Ollama esetén `http://127.0.0.1:11434/v1`) és az API kulcsot → **Modellek lekérdezése** → válassz modellt → **Mentés**.
2. **`.env` fájlból:** töltsd ki az `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` értékeket a `.env` fájlban. A nem üres környezeti változók felülírják az adatbázisban tároltakat — így az API kulcsnak a `.db` fájlba sem kell kerülnie.

*(A lokális `127.0.0.1`, `localhost` vagy `::1` végpontokhoz nem kötelező API kulcsot megadni.)*

---

## Beállítások és környezeti változók

A felület beállításaiban választható a **nyelv** (magyar / angol), a **pénznem**, valamint az AI asszisztens paraméterei. A szerver `.env` környezeti változói:

| Változó | Alapértelmezett | Leírás |
| --- | --- | --- |
| `HOST` | `127.0.0.1` (Docker: `0.0.0.0`) | Melyik hálózati címen figyeljen a szerver |
| `PORT` | `8080` | Szerver portja |
| `DB_PATH` | `data/bevasarlolista.db` | SQLite adatbázis útvonala |
| `AI_BASE_URL` | *(üres)* | OpenAI-kompatibilis API végpont |
| `AI_API_KEY` | *(üres)* | API kulcs (felülírja a DB-ben tárolt kulcsot) |
| `AI_MODEL` | *(üres)* | Alapértelmezett modell azonosító |
| `AI_ASSISTANT_NAME` | `Bevásárló Asszisztens` | Asszisztens neve |
| `AI_PRESET_ID` | `general` | Alapértelmezett prompt sablon |
| `AI_SYSTEM_PROMPT` | *(üres)* | Egyedi rendszerprompt (felülírja a DB-ben tároltat) |
| `MCP_ENABLED` | `true` | A `POST /mcp` szerver engedélyezése / tiltása |
| `MCP_ALLOW_PUBLIC` | `false` | Publikus IP-k engedélyezése a `/mcp` végponton (alapból `false`) |
| `GITHUB_REPO` | `darkangel1112/bevasarlolista-app` | GitHub repo (`owner/repo`) a release-alapú frissítésfigyeléshez |

---

## Adatvédelem

Minden bevásárlólista, tétel, üzlet és tételtörzs-adat a **felhasználó saját szerverén**, a helyi SQLite adatbázisban (`data/bevasarlolista.db`) marad. Az alkalmazás **nem tartalmaz telemetriát, analitikát vagy külső adatgyűjtést**. Külső hálózati kérés kizárólag akkor történik, ha távoli AI szolgáltatót állítasz be és használsz.

---

## Ismert korlátok

- **Nincs több-felhasználós hitelesítés / bejelentkezés:** az alkalmazás egyfelhasználós használatra készült; internetre publikálva érdemes reverse proxy mögé tenni saját hitelesítéssel.
- **Diktálás (Web Speech API):** a hangalapú diktálás a böngésző beépített Web Speech API-ját használja, így támogatottsága és pontossága böngésző- és operációsrendszer-függő.
- **PWA telepítéshez HTTPS szükséges:** a telefonos alkalmazásként való telepítés és a Service Worker offline funkciók **HTTPS** kapcsolatot igényelnek (a `localhost` / `127.0.0.1` kivételével). Szerveren ehhez használj reverse proxyt (pl. Caddy, Nginx vagy Cloudflare Tunnel).

---

## Licenc

[MIT License](LICENSE) — © 2026 darkangel1112 • MIT
