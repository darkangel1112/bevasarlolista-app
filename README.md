**[Magyar nyelvű dokumentáció (README.hu.md)](README.hu.md)**

# Shopping List PWA (Bevásárlólista PWA) — v1.1.0

A modern, dark-dashboard style Progressive Web App (PWA) for managing shopping lists with an **SQLite database**, **multiple lists**, **store-based grouping**, a **smart item catalog**, **searchable help**, **Hungarian/English UI & currency support**, an **optional OpenAI-compatible AI assistant** with voice dictation, and a built-in **MCP Server (`POST /mcp`)**.

No `npm install`, no `pip install`, no build step — runs purely on **Python 3.12+ standard library** (or Docker).

> [!WARNING]
> **Security Notice — No Built-in Login / Authentication:**  
> The web interface and management API (`/api/*`, including AI settings, MCP token management, and one-click updates) do **not** have user login or password authentication. Run this application **only on a trusted private network**, behind a VPN such as **Tailscale**, or protected by an authenticating reverse proxy. **Never expose the web UI directly to the public internet without external authentication.**  
> The `POST /mcp` endpoint always requires a per-client Bearer token and restricts connections to private/Tailscale networks unless `MCP_ALLOW_PUBLIC=true` is explicitly set.

---

## Features

- **Multiple Shopping Lists:** Card-based overview, create, rename, duplicate, archive/restore, and delete with confirmation.
- **Stores & Grouping:** 10 preloaded stores plus a protected *Anywhere* (*Bárhol*) system entry, custom store creation with color picker, **Store + Category / Category / Creation Order** grouping modes (sorting items inside each store in supermarket aisle category order), and per-section subtotals.
- **Mobile View:** Compact one-handed item rows, **44×44 px** touch-friendly checkboxes, bottom navigation bar, and quick **Store + Category** sorting while shopping.
- **Automatic Background Refresh:** Checks the lightweight `GET /api/revision` endpoint immediately when the app returns to the foreground and every **12 seconds** while open, fetching a full snapshot only when remote changes occur — while protecting any open form or pending local edits.
- **Desktop & Mobile PWA:** Installable as a standalone app on desktop (Chrome / Edge) as well as mobile devices, with `localStorage` caching and Service Worker offline resilience.
- **Smart Item Catalog (Price- & Quantity-Free):** Accent-insensitive partial-word autocomplete while typing. The catalog stores only item name, category, default unit, and default store — **never prices or quantities**, which are always set per list.
- **Maintenance & Safety:** Manage lists, stores, and catalog entries (including merging duplicates) in one place. **10-second Undo** on item deletion and clearing purchased items; confirmation dialogs for list, store, and catalog deletions.
- **Optional AI Assistant (OpenAI-compatible):** Draggable floating chat widget, custom endpoint & API key (stored server-side only), model discovery, custom assistant name, 4 system prompt presets, voice dictation, text/image/PDF attachments, tool calling, and **confirmation cards** for every destructive action.
- **Bilingual UI & Currency:** Switch between Hungarian and English interface and choose your preferred currency.
- **Offline PWA + SQLite Sync:** All data lives in `data/bevasarlolista.db`, backed by browser `localStorage` caching and a Service Worker for offline resilience.

---

## Installing as a Desktop or Mobile PWA

You can install the app as a standalone window (without browser tabs/bars) on both desktop and mobile:

### Desktop (Chrome / Edge)

1. Open the app in **Google Chrome** or **Microsoft Edge** (on `http://127.0.0.1:8080`, `http://localhost:8080`, or over `https://`).
2. Click the **Install** icon (monitor with a down arrow / `+` icon) on the right side of the address bar, or open the browser menu (`⋮` / `⋯`) → **Install Shopping List PWA** (or **Apps → Install this site as an app**).
3. Confirm **Install** — the app will appear in your Start menu / Applications / Dock and launch in its own window.

### Mobile (Android / iOS)

- Requires **HTTPS** (except on `localhost`).
- **Android (Chrome):** Tap the menu (`⋮`) → **Install app** / **Add to Home screen**.
- **iOS (Safari):** Tap the **Share** button → **Add to Home Screen**.

---

## Screenshots

Place project screenshots in `docs/screenshots/` (for example `docs/screenshots/desktop-lists.png`, `docs/screenshots/mobile-pwa.png`, `docs/screenshots/ai-assistant.png`) and reference them here.

---

## Step-by-Step Installation

### 1. Clone the Repository

```bash
git clone https://github.com/darkangel1112/bevasarlolista-app.git
cd bevasarlolista-app
```

---

### 2A. Run with Docker Compose (Recommended for Servers)

Prerequisites: `docker` and `docker compose`.

1. *(Optional)* Copy the example config and customize values if needed:
   ```bash
   cp .env.example .env
   ```
2. Start the container:
   ```bash
   docker compose up -d --build
   ```
3. Open in your browser:
   - Local machine: `http://127.0.0.1:8080`
   - Server: `http://<server-ip>:8080` (see **HTTPS & PWA** below for mobile installation)

The `data/` directory is mounted from the host (`./data:/app/data`), so **all your data persists** across container restarts and updates.

---

### 2B. Run on Linux (Without Docker)

Prerequisites: Python 3.10+ (3.12+ recommended).

```bash
chmod +x start.sh
./start.sh
```

The script checks for Python 3, creates `.env` from `.env.example` if missing, ensures `data/` exists, and starts `server.py`. On first launch, an empty `data/bevasarlolista.db` is created automatically with the default stores and prompt presets.

> **Tip:** To make the server reachable on your local network, set `HOST=0.0.0.0` in `.env`.

---

### 2C. Run on Windows

Prerequisites: Python installed (`python.org`, with **"Add Python to PATH"** checked).

- Double-click **`start.bat`**.
- The script checks Python, creates `.env` if missing, and starts the server.
- Open **`http://127.0.0.1:8080`** in your browser.

---

## Updating Without Data Loss (Release-Based Safe Update)

Your data remains safe during updates because `data/bevasarlolista.db`, `data/backups/`, and `.env` are excluded by `.gitignore` and never overwritten. Any schema migrations run automatically in a transaction on startup.

The backend includes a **release-based version checker** (`GET /api/version`, `GET /api/version/check`) that checks **only** published GitHub Releases (`/releases/latest`) — never unverified branch-head commits — and a **safe self-update endpoint** (`POST /api/update` with `{ "confirm": true }`):

- **Pre-update checks:** Refuses to overwrite if the local Git working tree has uncommitted changes (`409 Conflict`), or if running inside Docker (shows the Docker command instead).
- **Online SQLite Backup:** Automatically creates `data/backups/bevasarlolista-pre-<version>-<timestamp>.db` before checking out the release tag.
- **Verification & Rollback:** Runs `python -m py_compile server.py` after checkout; if anything fails, automatically rolls back both Git (`git checkout <previous-commit>`) and the SQLite database from the backup.

**Docker:**
```bash
cd bevasarlolista-app
git pull
docker compose up -d --build
```

**Python (Linux / Windows):**
1. Stop the running server (`Ctrl + C`).
2. Pull the latest release/changes:
   ```bash
   git pull
   ```
3. Restart (`./start.sh` or `start.bat` or `python3 server.py`).
4. Click the **"Update" / "Frissítés"** banner in the browser (or press `Ctrl + Shift + R`) to load the latest PWA assets.

> **Backup:** Simply copy `data/bevasarlolista.db` periodically (or check `data/backups/` created automatically before self-updates).

---

## MCP Server (`POST /mcp`)

The application includes a built-in **Model Context Protocol (MCP)** Streamable HTTP server (`JSON-RPC 2.0`, protocol `2025-03-26`) at `POST /mcp`, allowing external AI assistants (such as **Muse** over Tailscale or local networks) to read and manage your shopping lists directly.

### Enabling & Network Protection

- **Enabled by default:** `MCP_ENABLED=true` (set `MCP_ENABLED=false` in `.env` to disable; returns `503`).
- **Private / Tailnet by default:** `MCP_ALLOW_PUBLIC=false` restricts `POST /mcp` to loopback, private LAN, link-local, and Tailscale (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`) client IPs. Public IPs receive `403 Forbidden`.
- **Mandatory Bearer Token:** Every request to `POST /mcp` requires a valid, non-revoked `Authorization: Bearer bvl_...` header (even inside a Tailnet). Tokens are stored as SHA-256 hashes only, and all tool calls are recorded in the SQLite `mcp_audit_log` (without tokens).

> **Security Warning:** Never expose the app publicly without authentication. If you ever enable `MCP_ALLOW_PUBLIC=true` or use a reverse proxy / Funnel, expose **only** the `/mcp` endpoint with strong Bearer tokens and TLS, never the unauthenticated `/api/*` admin endpoints.

### Issuing a Token for an External Assistant (e.g. Muse over Tailscale)

1. Create a client token via the admin API:
   ```bash
   curl -X POST http://127.0.0.1:8080/api/mcp/tokens \
     -H "Content-Type: application/json" \
     -d '{"name":"Muse"}'
   ```
   Copy the returned one-time `token` (`bvl_...`) immediately — it cannot be retrieved again. You can list (`GET /api/mcp/tokens`), revoke (`DELETE /api/mcp/tokens/<id>`), and inspect tool audit logs (`GET /api/mcp/logs?limit=100`).
2. Configure your MCP client (e.g. Muse over Tailscale):
   - **Endpoint URL:** `http://<tailscale-ip>:8080/mcp` (or `https://<tailscale-hostname>/mcp`)
   - **Header:** `Authorization: Bearer <your-bvl-token>`

### Available MCP Tools

- **Lists:** `list_all_lists`, `get_list_items`, `create_list`, `rename_list`, `archive_list`, `unarchive_list`, `duplicate_list`
- **Items:** `add_items` (never invents prices; `estimatedPrice` is only set if provided), `update_item`, `toggle_item_purchased`
- **Stores:** `list_stores`, `create_store`, `update_store`
- **Catalog:** `search_catalog` (accent-/case-insensitive partial-word search; price- and quantity-free), `create_catalog_entry`, `update_catalog_entry`, `merge_catalog_entries`
- **Summary:** `get_summary` (per-list and `byStore` + `Anywhere` breakdown, `missingPricePendingCount`, `pendingTotalFormatted`, `closingSummary`)
- **Destructive Tools (`confirm: true` required):** `delete_list`, `delete_item`, `clear_purchased_items`, `delete_store`, `delete_catalog_entry` — calling without `confirm: true` never deletes anything and returns `confirmationRequired: true` with exact target details and affected counts.

---

## API Key Configuration (AI Assistant)

All list, item, store, and catalog features work **100% without an API key**. If you want to use the AI assistant with a remote OpenAI-compatible provider, configure it in one of two ways:

1. **From the UI:** Click the floating chat button → gear icon (**Settings**) → enter your endpoint (e.g., `https://api.openai.com/v1` or a local Ollama endpoint `http://127.0.0.1:11434/v1`) and API key → **Fetch Models** → select a model → **Save**.
2. **From `.env`:** Set `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` in `.env`. Non-empty environment variables override values stored in SQLite, keeping your API key out of the database file.

*(Local endpoints on `127.0.0.1`, `localhost`, or `::1` do not require an API key.)*

---

## Settings & Environment Variables

In the UI settings, you can configure the **language** (Hungarian / English), **currency**, and AI assistant preferences. Server-side environment variables in `.env`:

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` (Docker: `0.0.0.0`) | Network interface to bind |
| `PORT` | `8080` | Server port |
| `DB_PATH` | `data/bevasarlolista.db` | Path to the SQLite database file |
| `AI_BASE_URL` | *(empty)* | OpenAI-compatible API base URL |
| `AI_API_KEY` | *(empty)* | API key (overrides DB-stored key) |
| `AI_MODEL` | *(empty)* | Default model ID |
| `AI_ASSISTANT_NAME` | `Bevásárló Asszisztens` | Assistant display name |
| `AI_PRESET_ID` | `general` | Default system prompt preset ID |
| `AI_SYSTEM_PROMPT` | *(empty)* | Custom system prompt (overrides DB-stored prompt) |
| `MCP_ENABLED` | `true` | Enable or disable the `POST /mcp` server |
| `MCP_ALLOW_PUBLIC` | `false` | Allow public IPs on `/mcp` (keep `false` unless behind TLS + strict token auth) |
| `GITHUB_REPO` | `darkangel1112/bevasarlolista-app` | GitHub repository (`owner/repo`) for release-based update checks |

---

## Privacy

All shopping lists, items, stores, and catalog entries stay on **your own server** inside your local SQLite database (`data/bevasarlolista.db`). There is **no telemetry, no analytics, and no external data collection**. External requests are only made when you explicitly use a remote AI provider.

---

## Known Limitations

- **Single-user / No authentication:** There is no built-in multi-user login or authentication layer; run behind a reverse proxy with auth if exposed to the internet.
- **Voice dictation:** Uses the browser's Web Speech API, so availability and accuracy depend on the browser and OS.
- **PWA installation & HTTPS:** Installing the app on mobile devices and using Service Worker offline features require **HTTPS** (except on `localhost` / `127.0.0.1`). Use a reverse proxy (e.g., Caddy, Nginx, or Cloudflare Tunnel) for HTTPS on a server.

---

## License

[MIT License](LICENSE) — © 2026 darkangel1112 • MIT
