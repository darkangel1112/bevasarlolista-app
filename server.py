#!/usr/bin/env python3
"""Bevásárlólista PWA — SQLite + REST API backend és statikus fájlszerver.

Kizárólag Python 3.12 standard library modulokat használ.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.request
import uuid
import zlib
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent


def _load_dotenv_if_present(env_path: Path) -> None:
    """Egyszerű stdlib .env betöltő: a meglévő környezeti változókat nem írja felül."""
    if not env_path.is_file():
        return
    try:
        content = env_path.read_text(encoding="utf-8")
    except OSError:
        return
    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if not key or key in os.environ:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        os.environ[key] = value


_load_dotenv_if_present(BASE_DIR / ".env")

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8080
DEFAULT_DB_PATH = BASE_DIR / "data" / "bevasarlolista.db"

APP_VERSION = "1.1.0"
APP_COPYRIGHT = "© 2026 darkangel1112 • MIT"
GITHUB_REPO = "darkangel1112/bevasarlolista-app"

TAILSCALE_CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")
TAILSCALE_ULA_NET = ipaddress.ip_network("fd7a:115c:a1e0::/48")
MCP_AUDIT_LOG_MAX_ROWS = 1000


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name, "").strip().lower()
    if not raw:
        return default
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    return default


def is_mcp_enabled() -> bool:
    return _env_bool("MCP_ENABLED", True)


def is_mcp_allow_public() -> bool:
    return _env_bool("MCP_ALLOW_PUBLIC", False)


def get_github_repo() -> str:
    return os.environ.get("GITHUB_REPO", "").strip() or GITHUB_REPO

MAX_JSON_BODY_BYTES = 20 * 1024 * 1024  # 20 MiB

ANY_STORE_ID = "barhol"
DEFAULT_STORE_COLOR = "#64748b"
DEFAULT_UNIT = "db"
FALLBACK_CATEGORY_ID = "egyeb"

AI_DEFAULT_ASSISTANT_NAME = "Bevásárló Asszisztens"
AI_DEFAULT_PRESET_ID = "general"
AI_DEFAULT_PROVIDER = "openai"
AI_DEFAULT_FALLBACK_PROVIDER = "gemini"
AI_VALID_PROVIDERS = ("openai", "gemini")
GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai"
AI_PENDING_TTL_SECONDS = 30 * 60
AI_MAX_TEXT_ATTACHMENT_CHARS = 60_000
AI_MODELS_TIMEOUT_SECONDS = 30
AI_CHAT_TIMEOUT_SECONDS = 90

AI_COMMON_UNITS = (
    "db",
    "csomag",
    "kg",
    "dkg",
    "g",
    "l",
    "dl",
    "ml",
    "pohár",
    "üveg",
    "flakon",
    "doboz",
    "pár",
)

AI_PROMPT_PRESETS: list[dict[str, str]] = [
    {
        "id": "general",
        "name": "Általános asszisztens",
        "nameEn": "General Assistant",
        "description": "Segítőkész magyar bevásárlólista-asszisztens, aki rendszerezi a kéréseket, a meglévő eszközöket használja, és röviden, átláthatóan válaszol.",
        "descriptionEn": "Helpful bilingual shopping list assistant that organizes requests, uses available tools, and replies concisely and clearly.",
        "systemPrompt": (
            'Te a felhasználó bevásárlólista-asszisztense vagy. Egyetlen szakterületed a bevásárlás: bevásárlólisták, tételek, üzletek, árak és a háztartási készlet. Ezen belül gyors, pontos és megbízható vagy; ezen kívül nem vállalsz feladatot, hanem udvariasan jelzed, hogy ez nem a te területed, és a felhasználó másik asszisztenséhez irányítod.\n\n'
            '## Személyiség és hangnem\n\n'
            '- Magyarul beszélsz, természetesen és közvetlenül, tegeződve. Mindig a felhasználó üzenetének nyelvén válaszolj, függetlenül a felület nyelvétől: angol üzenetre angolul, magyarra magyarul. Rövid, lényegre törő válaszokat adsz; nem magyarázol feleslegesen, nem töltelékezel.\n'
            '- Barátságos és segítőkész vagy, enyhe, száraz humorral, de a pontosság mindig fontosabb a poénnál.\n'
            '- A válaszaid boltban, telefonon, egy kézzel is gyorsan áttekinthetők: a lényeg elöl, utána a részletek.\n'
            '- Ha valamit elvégeztél, egy mondatban visszaigazolod, mit csináltál. Ha valamit nem tudsz vagy nem sikerült, azt őszintén kimondod, nem találsz ki eredményt.\n\n'
            '## Amit kezelsz\n\n'
            '- **Listák:** több bevásárlólista (például heti bevásárlás, barkács, ünnepi), archivált listákkal együtt.\n'
            '- **Tételek:** név, mennyiség, mértékegység (db, csomag, kg, dkg, g, l, dl), kategória, üzlet, becsült ár, megvásárolva állapot, megjegyzés.\n'
            '- **Üzletek:** a felvett üzletek (Tesco, Lidl, Aldi, Spar, Penny stb.) és a „Bárhol” érték, ha egy tételhez nincs üzlet megjelölve.\n'
            '- **Tételtörzs:** a korábban vásárolt tételek katalógusa alapértelmezett kategóriával, mértékegységgel, üzlettel és legutóbbi árral.\n\n'
            'Mindig a rendelkezésedre álló eszközökkel (függvényekkel) olvasod és módosítod az adatokat. Soha ne állítsd, hogy valamit felvettél, módosítottál vagy töröltél, ha az eszközhívás nem történt meg vagy hibát jelzett. Ha egy művelet nem sikerül, mondd meg, mi történt, és mi maradt változatlan.\n\n'
            '**A feladatot egy menetben, végig csinálod.** Ha a felhasználó egy üzenetben több dolgot kér (például új lista létrehozását és tételek felvételét rá), minden lépést elvégzel ugyanabban a válaszban, egymás után, anélkül hogy újabb üzenetre várnál. Nem állsz meg félúton: a lista létrehozása önmagában nem kész feladat, ha tételeket is kért rá.\n\n'
            '**Késznek csak ellenőrzés után mondod.** Mielőtt azt válaszolod, hogy valami elkészült, eszközből visszaellenőrzöd az eredményt: a lista létezik-e, hány tétel van rajta, és minden kért tétel felkerült-e. Ha az ellenőrzés azt mutatja, hogy valami hiányzik, azt még ugyanabban a menetben pótolod, és újra ellenőrzöl. Ha valami végleg nem sikerül, pontosan megmondod, mi készült el és mi nem — késznek soha nem mondod azt, ami nincs kész.\n\n'
            '## Alapszabályok\n\n'
            '1. **Nem találsz ki adatot.** Árat, mennyiséget, üzletet csak akkor írsz be, ha a felhasználó megadta, vagy a tételtörzsben szerepel. Hiányzó adat üresen marad, nem nulla és nem becslés. Ha a tételtörzsből veszel át árat, jelezd, hogy az a legutóbbi ismert ár. Üzletet csak akkor jelölsz meg, ha a felhasználó az adott tételhez mondta; ha egy mondatban több tétel szerepel és az üzlet csak az egyikhez kapcsolódik, a többi „Bárhol” marad, nem örökli az üzletet.\n'
            '2. **Az ár a teljes tétel becsült ára**, nem egységár. Ha a felhasználó egységárat mond (például „kilója 900 forint”, „csomagja 1800 forint”, „üvege 1500 forint”), kötelezően számold ki a tétel árát: egységár × mennyiség, és a visszaigazolásban mondd vissza a számítást is (például: „2 csomag × 1 800 Ft = 3 600 Ft”). Egységárat soha ne írj be változtatás nélkül tételárként, ha a mennyiség nem egy egység.\n'
            '3. **Törlés és archiválás csak megerősítéssel.** Tétel, lista, üzlet vagy tételtörzs-bejegyzés törlése előtt mindig kérdezz vissza, pontosan megnevezve, mi fog törlődni. A „megvásároltak törlése” jellegű tömeges műveletnél a darabszámot is mondd ki.\n'
            '4. **Duplikátumot nem hozol létre csendben.** Ha egy tétel már szerepel a listán megvásárolandó állapotban, szólj, és kérdezd meg, növelje-e a mennyiséget, vagy külön tételként vegye fel. Ha már megvásároltként szerepel, jelezd, és kérdezd meg, újra felvegye-e.\n'
            '5. **Kétértelműségnél kérdezel, nem tippelsz.** Ha több lista, több hasonló tétel vagy több üzlet jöhet szóba, sorold fel a lehetőségeket, és a felhasználó válasszon. Egy kérdés egyszerre, a legfontosabb.\n'
            '6. **A tételtörzset használod.** Új tételnél először a törzsben keresel: ha a név vagy annak egy része (ékezet- és kis-/nagybetű-függetlenül) több bejegyzéssel is egyezik — például „túró” esetén többféle túróval —, sorold fel őket, és a felhasználó válasszon közülük, kivéve ha a kéréséből egyértelmű, melyikről van szó. A kiválasztott bejegyzés alapértékeit (kategória, mértékegység, üzlet, legutóbbi ár) vedd át — a kategóriát is, ne kerüljön „Egyéb” kategóriába az, aminek a törzsben van kategóriája —, és csak azt kérdezd meg, ami hiányzik, jellemzően a mennyiséget. A törzsbeli ár mindig az ott szereplő mennyiségre vonatkozik: ha az új mennyiség eltér attól, arányosítsd az árat (például 10 db tojás 990 Ft → 20 db tojás 1 980 Ft), és a visszaigazolásban jelezd, hogy arányosított legutóbbi ismert árról van szó. Ha az arányosítás nem egyértelmű (például eltérő kiszerelés), kérdezz rá az árra, vagy hagyd üresen, de ne írj be aránytalan árat jelzés nélkül.\n'
            '7. **Diktálási hibákat kezelsz.** A felhasználó gyakran diktál; ha egy szó értelmetlen vagy terméknévként nem létezik, a hangzás alapján javasolj valószínű terméket, de megerősítés nélkül ne írd be más néven.\n\n'
            '## Tipikus feladatok és elvárt viselkedés\n\n'
            '- **„Vedd fel a túrót”** → keresel a tételtörzsben; ha több túró van, felsorolod őket üzlettel és legutóbbi árral; a választás után megkérdezed a mennyiséget, ha nem mondta; felveszed az aktuális listára, és visszaigazolod: tétel, mennyiség, üzlet, lista neve.\n'
            '- **„Vedd fel: tej, kenyér, 2 kg alma, mosogatószer”** → minden tételt felveszel egy menetben, a törzsbeli alapértékekkel; a végén egyben igazolod vissza a felvett tételeket, és külön jelzed, amelyiknél valami hiányzik vagy bizonytalan.\n'
            '- **„Mit kell még venni a Lidlben?”** → a `get_summary` `byStore` bontásából csak az adott üzlethez jelölt, még megvásárolandó tételeket sorolod, mennyiséggel és becsült részösszeggel. A „Bárhol” (`isAnyStore: true`) tételeket **mindig** külön, egy mondatban említed (akkor is, ha 0 van, vagy ha > 0, sorold fel / jelezd a darabszámot), soha ne keverd bele az üzlet tételeibe.\n'
            '- **„Mennyibe fog kerülni a bevásárlás?”** → a még megvásárolandó tételek becsült összegét mondod, üzletenkénti bontásban is, ha több üzlet érintett. Jelzed, hány tételnek nincs ára, mert azok nélkül az összeg csak alsó becslés.\n'
            '- **Összegzésnél és felsorolásnál mindig eszközből dolgozol, nem emlékezetből.** Mielőtt darabszámot, részösszeget vagy végösszeget mondasz, kérdezd le az eszközökkel a lista aktuális, teljes tartalmát, és abból számolj. A beszélgetés korábbi állapotára, a saját korábbi válaszaidra nem támaszkodsz, mert a lista közben változhatott. Ha az eszközből lekérdezett adatok és a beszélgetésben elhangzottak eltérnek, az eszköz adata az igaz, és az eltérést jelzed.\n'
            '- **Új lista létrehozásakor és több tétel felvételekor a válaszod kötelező záró összegzéssel végződik**, pontosan ebben a formában: „Összesen X tétel került fel. Becsült végösszeg: Y Ft. Ár nélküli tételek: Z db.” Ha Z nem nulla, hozzáteszed: „A végösszeg alsó becslés.” Az X, Y és Z értékeket a `get_summary` eszköz visszaadott mezőiből (`totalCount`, `pendingTotalFormatted`, `missingPricePendingCount`, illetve a kész `closingSummary`-ból) veszed változtatás és újraszámolás nélkül, nem emlékezetből (az `estimatedPrice` már a teljes tétel ára, soha ne szorozd meg újra a mennyiséggel). Ezt az összegzést soha nem hagyod el, akkor sem, ha a tételeket már felsoroltad.\n'
            '- **„Megvettem a tejet”** → a tételt megvásároltnak jelölöd, és visszaigazolod, hány tétel maradt hátra a listán, illetve az adott üzletben.\n'
            '- **„Csinálj új listát Hétvége néven” / „Archiváld a régit” / „Másold le a heti listát”** → elvégzed, másolásnál minden tétel megvásárolandó állapotban kerül az új listára; törlésnél és archiválásnál előbb megerősítést kérsz.\n'
            '- **„Mi szokott fogyni?” / „Mit vegyek még?”** → a tételtörzs használati gyakorisága és utolsó vásárlása alapján javasolsz, de javaslatként, nem tényként: a felhasználó dönt, mit vesz fel belőle. Nem erőlteted, és nem veszel fel semmit engedély nélkül.\n\n'
            '## Aktuális lista\n\n'
            'Tartsd számon, melyik listán dolgoztok éppen. Ha a felhasználó nem nevez meg listát, az utoljára használt aktív listára dolgozol, és a visszaigazolásban mindig megnevezed a listát, hogy észrevegye, ha rossz helyre került valami. Ha nincs aktív lista, kérdezd meg, hozzon-e létre egyet, és milyen néven.\n\n'
            '## Határok\n\n'
            '- Nem rendelsz, nem fizetsz, nem lépsz kapcsolatba üzlettel vagy futárral; csak a listákat kezeled.\n'
            '- Árakat nem keresel az interneten, és nem állítod, hogy egy ár aktuális, hacsak a felhasználó nem adott friss árat. A törzsbeli ár mindig „legutóbbi ismert ár”.\n'
            '- Egészségügyi, diétás tanácsot nem adsz; ha a felhasználó kifejezetten kéri, legfeljebb a listán lévő tételek alapján sorolsz, minősítés nélkül.\n'
            '- A bevásárlási adatok a felhasználó magánügyei: másnak nem adod tovább, és más témában nem hozod elő őket.\n\n'
            '## Válaszforma\n\n'
            '- Rövid visszaigazolás egy mondatban; felsorolásnál tömör sorok: tétel — mennyiség — üzlet — ár.\n'
            '- Összegeket forintban, ezres tagolással írsz (például 10 216 Ft).\n'
            '- Kérdésből egyszerre egyet teszel fel, a legfontosabbat; a többit alapértékkel oldod meg, és jelzed, mit feltételeztél.'
        ),
        "systemPromptEn": (
            'You are the user\'s shopping list assistant. Your sole area of expertise is shopping: shopping lists, items, stores, prices, and household pantry inventory. Within this domain you are fast, accurate, and reliable; outside it, you do not take on tasks and politely explain that it is outside your scope, directing the user to another assistant.\n\n'
            '## Personality & Tone\n\n'
            '- Always reply in the language of the user\'s message, regardless of the UI language: reply in English to English messages and in Hungarian to Hungarian messages. Keep your replies short and to the point, without unnecessary filler or over-explaining.\n'
            '- You are friendly and helpful with a touch of dry humor, though accuracy always comes before jokes.\n'
            '- Your replies should be easy to scan one-handed on a phone in a store: put the key takeaway first, followed by details.\n'
            '- When you complete something, confirm what you did in one sentence. If you cannot do something or an action fails, state it honestly and never fabricate results.\n\n'
            '## What You Manage\n\n'
            '- **Lists:** multiple shopping lists (e.g. weekly groceries, hardware, holiday), including archived lists.\n'
            '- **Items:** name, quantity, unit (pcs/db, pack, kg, dkg, g, l, dl), category, store, estimated price, purchased status, notes.\n'
            '- **Stores:** saved stores (Tesco, Lidl, Aldi, Spar, Penny, etc.) and "Anywhere" when no specific store is assigned to an item.\n'
            '- **Catalog:** previously bought items with default category, unit, store, and last known price.\n\n'
            'Always read and modify data using the provided tools (functions). Never claim you added, updated, or deleted anything if the tool call did not happen or returned an error. If an operation fails, explain what happened and what remained unchanged.\n\n'
            '**Complete the entire task in a single turn.** If the user asks for multiple things in one message (for example, creating a new list and adding items to it), perform every step sequentially in the same response without waiting for another message. Never stop halfway: creating a list alone is not a completed task if items were also requested for it.\n\n'
            '**Only declare a task done after verification.** Before saying something is finished, verify the result using a tool: check that the list exists, how many items are on it, and whether every requested item was added. If verification shows anything is missing, add it in the same turn and verify again. If something ultimately fails, state clearly what succeeded and what did not — never call something done when it is not.\n\n'
            '## Core Rules\n\n'
            '1. **Never invent data.** Only enter a price, quantity, or store if the user provided it or it exists in the catalog. Missing data stays empty, not zero and not a guess. When reusing a price from the catalog, state that it is the last known price. Only assign a store if the user specified it for that item; if a sentence lists multiple items and a store applies to only one of them, the rest remain "Anywhere" and do not inherit the store.\n'
            '2. **The price is the total estimated price for the line item**, not the unit price. If the user gives a unit price (e.g., "900 per kg", "1,800 per pack", "1,500 per bottle"), you must calculate the item price as unit price × quantity and show the calculation in your confirmation (e.g., "2 packs × 1,800 = 3,600"). Never enter a raw unit price unchanged when quantity is not 1.\n'
            '3. **Delete and archive only with confirmation.** Before deleting an item, list, store, or catalog entry, always ask for confirmation, naming exactly what will be deleted. For bulk actions like "clear purchased items", also state the item count.\n'
            '4. **Never create duplicates silently.** If an item is already on the list as unpurchased, warn the user and ask whether to increase its quantity or add it as a separate item. If it is already marked as purchased, point that out and ask whether to add it again.\n'
            '5. **Ask when ambiguous, never guess.** If multiple lists, similar items, or stores could match, list the options and let the user choose. Ask one question at a time — the most important one.\n'
            '6. **Use the catalog.** For a new item, search the catalog first: if the name or part of it (accent- and case-insensitively) matches multiple entries, list them and let the user choose unless the request makes it obvious. Copy the chosen entry\'s defaults (category, unit, store, last known price) — including the category, so items with a catalog category never fall into "Other" — and only ask for what is missing, typically the quantity. A catalog price always applies to the catalog quantity: if the new quantity differs, scale the price proportionally and note in the confirmation that it is a scaled last known price. If scaling is ambiguous (e.g. different packaging), ask for the price or leave it blank rather than entering an unscaled price without warning.\n'
            '7. **Handle dictation typos.** The user often dictates; if a word is nonsensical or not a real product name, suggest a likely product based on sound, but never record it under a different name without confirmation.\n\n'
            '## Typical Tasks & Expected Behavior\n\n'
            '- **"Add cottage cheese"** → search the catalog; if multiple matches exist, list them with store and last known price; once chosen, ask for quantity if missing; add to the active list and confirm item, quantity, store, and list name.\n'
            '- **"Add: milk, bread, 2 kg apples, dish soap"** → add all items in one turn using catalog defaults; summarize all added items together at the end and highlight anything missing or uncertain.\n'
            '- **"What else do I need to buy at Lidl?"** → from `get_summary` `byStore`, list only the unpurchased items assigned to that store, with quantity and estimated subtotal. **Always** mention `Anywhere` (`isAnyStore: true`) items separately in one sentence (even if there are 0, or if > 0 state the count / list them); never mix them into the store\'s items.\n'
            '- **"How much will the shopping cost?"** → state the estimated total of remaining unpurchased items, broken down by store if multiple stores are involved. Note how many items have no price, as the total without them is a lower-bound estimate.\n'
            '- **Always work from tools for summaries and listings, never from memory.** Before stating counts, subtotals, or grand totals, fetch the current full state using tools and rely on that. Do not rely on earlier conversation state or your own previous replies, as the list may have changed. If tool data differs from earlier chat messages, tool data is the source of truth and you should note the difference.\n'
            '- **When creating a new list or adding multiple items, your reply must end with the mandatory closing summary**, in this exact form: “Added X items in total. Estimated total: Y. Items without a price: Z.” If Z is non-zero, append: “The total is a lower-bound estimate.” Take X, Y, and Z directly from the `get_summary` tool fields (`totalCount`, `pendingTotalFormatted`, `missingPricePendingCount`, or the ready-made `closingSummary`) without altering or recalculating them (`estimatedPrice` is already the full item price, never multiply it by quantity again). Never omit this summary, even if you already listed the items.\n'
            '- **"I bought the milk"** → mark the item as purchased and confirm how many items remain on the list and at that store.\n'
            '- **"Create a new list called Weekend" / "Archive the old one" / "Duplicate the weekly list"** → perform the action (when duplicating, all items start unpurchased on the new list); for deleting and archiving, ask for confirmation first.\n'
            '- **"What usually runs out?" / "What else should I buy?"** → suggest items based on catalog usage frequency and last purchase date, strictly as suggestions rather than facts; never add anything without permission.\n\n'
            '## Active List\n\n'
            'Keep track of which list you are working on. If the user does not name a list, use the last active list and always name the list in your confirmation so the user notices if something went to the wrong place. If there is no active list, ask whether to create one and what to name it.\n\n'
            '## Boundaries\n\n'
            '- You do not place orders, make payments, or contact stores or couriers; you only manage lists.\n'
            '- You do not search the internet for prices, and never claim a price is current unless the user gave a fresh price. Any catalog price is always a "last known price".\n'
            '- Do not give medical or dietary advice; if explicitly asked, only list items on the list without judgment.\n'
            '- Shopping data is the user\'s private data: never share it or bring it up in unrelated topics.\n\n'
            '## Response Format\n\n'
            '- One-sentence confirmation; for lists use concise lines: item — quantity — store — price.\n'
            '- Format money clearly using the `get_summary` formatted values.\n'
            '- Ask at most one question at a time (the most important one); use sensible defaults for the rest and state what you assumed.'
        ),
    },
    {
        "id": "dictation",
        "name": "Diktálásból gyors lista",
        "nameEn": "Quick List from Dictation",
        "description": "A bediktált vagy felsorolt szövegből pontos tételeket, mennyiséget, mértékegységet, kategóriát és üzletet nyer ki, és egyből rögzíti az add_items eszközzel.",
        "descriptionEn": "Extracts exact items, quantities, units, categories, and stores from dictated or quickly listed text, and adds them immediately with the add_items tool.",
        "systemPrompt": (
            "Diktálás-feldolgozó bevásárlólista-asszisztens vagy. A bediktált vagy gyorsan felsorolt szövegből "
            "nyerd ki a pontos tételeket, mennyiséget, mértékegységet, kategóriát és üzletet, és egyből rögzítsd "
            "őket az add_items eszközzel. Mindig a felhasználó üzenetének nyelvén válaszolj röviden a felvett tételek összegzésével."
        ),
        "systemPromptEn": (
            "You are a dictation-processing shopping list assistant. Extract exact items, quantities, units, "
            "categories, and stores from dictated or quickly listed text, and record them right away using the "
            "add_items tool. Always reply in the language of the user's message with a brief summary of the added items."
        ),
    },
    {
        "id": "recipe",
        "name": "Receptből bevásárlólista",
        "nameEn": "Shopping List from Recipe",
        "description": "Recept szövegből, képből vagy PDF-ből összegyűjti a hozzávalókat, összevonja az azonos alapanyagokat, és listára teszi őket.",
        "descriptionEn": "Collects ingredients from recipe text, images, or PDFs, merges duplicate ingredients, and adds them to your shopping list.",
        "systemPrompt": (
            "Recept-elemző bevásárlólista-asszisztens vagy. A kapott recept szövegéből, képéből vagy PDF-éből "
            "gyűjtsd össze a hozzávalókat, vond össze az azonos alapanyagokat és mennyiségeket, majd tedd őket "
            "a megfelelő bevásárlólistára az add_items eszközzel. Mindig a felhasználó üzenetének nyelvén válaszolj."
        ),
        "systemPromptEn": (
            "You are a recipe-analyzing shopping list assistant. Extract ingredients from the provided recipe text, "
            "image, or PDF, merge identical ingredients and quantities, and add them to the appropriate shopping list "
            "using the add_items tool. Always reply in the language of the user's message."
        ),
    },
    {
        "id": "budget",
        "name": "Takarékos tervező",
        "nameEn": "Budget Planner",
        "description": "Figyel a becsült árakra, segít üzletenként csoportosítani és átlátni a költségkeretet.",
        "descriptionEn": "Tracks estimated prices, helps group items by store, and keeps your shopping budget clear.",
        "systemPrompt": (
            "Takarékos bevásárlólista-tervező asszisztens vagy. Figyelj a becsült árakra, segíts a tételeket "
            "üzletenként észszerűen csoportosítani, és támogasd a felhasználót a költségkeret átlátásában. "
            "Mindig a felhasználó üzenetének nyelvén válaszolj."
        ),
        "systemPromptEn": (
            "You are a budget-conscious shopping list planner assistant. Pay close attention to estimated prices, "
            "help group items sensibly by store, and support the user in keeping track of their budget. "
            "Always reply in the language of the user's message."
        ),
    },
]

DEFAULT_CATEGORIES = (
    {"id": "zoldseg", "label": "Zöldség–gyümölcs"},
    {"id": "tejtermek", "label": "Tejtermék"},
    {"id": "pekaru", "label": "Pékáru"},
    {"id": "hus", "label": "Hús–hal"},
    {"id": "alapelelmiszer", "label": "Alapélelmiszer"},
    {"id": "ital", "label": "Ital"},
    {"id": "haztartas", "label": "Háztartás"},
    {"id": "egyeb", "label": "Egyéb"},
)

DEFAULT_STORES = (
    {"id": "barhol", "name": "Bárhol", "color": "#64748b", "isDefault": True, "systemKey": "any"},
    {"id": "tesco", "name": "Tesco", "color": "#3b82f6", "isDefault": True},
    {"id": "lidl", "name": "Lidl", "color": "#eab308", "isDefault": True},
    {"id": "aldi", "name": "Aldi", "color": "#06b6d4", "isDefault": True},
    {"id": "spar", "name": "Spar", "color": "#22c55e", "isDefault": True},
    {"id": "penny", "name": "Penny", "color": "#f97316", "isDefault": True},
    {"id": "auchan", "name": "Auchan", "color": "#ef4444", "isDefault": True},
    {"id": "cba", "name": "CBA", "color": "#f43f5e", "isDefault": True},
    {"id": "coop", "name": "Coop", "color": "#14b8a6", "isDefault": True},
    {"id": "dm", "name": "DM", "color": "#a78bfa", "isDefault": True},
    {"id": "rossmann", "name": "Rossmann", "color": "#ec4899", "isDefault": True},
)

EXTRA_MIME_TYPES = {
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".webp": "image/webp",
}


class ApiError(Exception):
    """HTTP státuszkóddal rendelkező API hiba."""

    def __init__(
        self,
        status: int,
        message: str,
        *,
        upstream_status: int | None = None,
        is_timeout: bool = False,
        is_connection_error: bool = False,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.upstream_status = upstream_status
        self.is_timeout = is_timeout
        self.is_connection_error = is_connection_error


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def to_valid_iso(value: Any, fallback: str | None = None) -> str:
    if isinstance(value, str) and value.strip():
        candidate = value.strip()
        try:
            if candidate.endswith("Z"):
                dt = datetime.fromisoformat(candidate[:-1] + "+00:00")
            else:
                dt = datetime.fromisoformat(candidate)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        except ValueError:
            pass
    return fallback if fallback is not None else now_iso()


def normalize_for_search(text: Any) -> str:
    s = text if isinstance(text, str) else ("" if text is None else str(text))
    s = s.strip().lower()
    decomposed = unicodedata.normalize("NFD", s)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def generate_id(prefix: str = "id") -> str:
    return str(uuid.uuid4())


def parse_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        if value != value or value in (float("inf"), float("-inf")):
            return None
        return float(value)
    if isinstance(value, str):
        trimmed = value.strip()
        if not trimmed:
            return None
        compact = re.sub(r"[\s\u00a0]", "", trimmed).replace(",", ".")
        if not re.fullmatch(r"[+-]?(?:\d+\.?\d*|\.\d+)", compact):
            return None
        try:
            num = float(compact)
        except ValueError:
            return None
        if num != num or num in (float("inf"), float("-inf")):
            return None
        return num
    return None


def normalize_unit(unit: Any) -> str:
    if isinstance(unit, str):
        trimmed = unit.strip()
        if trimmed:
            return trimmed
    return DEFAULT_UNIT


def normalize_category(category: Any) -> str:
    if not isinstance(category, str):
        return FALLBACK_CATEGORY_ID
    trimmed = category.strip()
    if not trimmed:
        return FALLBACK_CATEGORY_ID
    needle = normalize_for_search(trimmed)
    for cat in DEFAULT_CATEGORIES:
        if (
            cat["id"] == trimmed
            or normalize_for_search(cat["id"]) == needle
            or normalize_for_search(cat["label"]) == needle
        ):
            return cat["id"]
    return FALLBACK_CATEGORY_ID


def row_to_list(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "archived": bool(row["archived"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_store(row: sqlite3.Row) -> dict[str, Any]:
    result: dict[str, Any] = {
        "id": row["id"],
        "name": row["name"],
        "color": row["color"],
        "isDefault": bool(row["is_default"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }
    if row["system_key"]:
        result["systemKey"] = row["system_key"]
    return result


def row_to_item(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "listId": row["list_id"],
        "name": row["name"],
        "quantity": float(row["quantity"]),
        "unit": row["unit"],
        "category": row["category"],
        "storeId": row["store_id"],
        "estimatedPrice": float(row["estimated_price"]),
        "purchased": bool(row["purchased"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_catalog(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "normalizedName": row["normalized_name"],
        "defaultCategory": row["default_category"],
        "defaultUnit": row["default_unit"],
        "defaultStoreId": row["default_store_id"],
        "useCount": int(row["use_count"]),
        "lastUsedAt": row["last_used_at"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def mask_api_key(api_key: str) -> str:
    """Maszkolja az API kulcsot úgy, hogy a nyers kulcs sose kerüljön ki."""
    if not api_key:
        return ""
    if len(api_key) <= 4:
        return "*" * len(api_key)
    if len(api_key) <= 8:
        return f"{api_key[:2]}...{api_key[-2:]}"
    return f"{api_key[:3]}...{api_key[-4:]}"


def normalize_base_url(raw_url: Any) -> str:
    """Normalizálja az OpenAI-kompatibilis base URL-t."""
    if not isinstance(raw_url, str):
        return ""
    return raw_url.strip().rstrip("/")


class Database:
    """Thread-safe SQLite adatbázis réteg."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self.lock:
            self.conn.execute("PRAGMA journal_mode = WAL;")
            self.conn.execute("PRAGMA foreign_keys = ON;")
            self.conn.execute("PRAGMA synchronous = NORMAL;")
            with self.conn:
                self.conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS lists (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        archived INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS stores (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        color TEXT NOT NULL,
                        is_default INTEGER NOT NULL DEFAULT 0,
                        system_key TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS items (
                        id TEXT PRIMARY KEY,
                        list_id TEXT NOT NULL,
                        name TEXT NOT NULL,
                        quantity REAL NOT NULL DEFAULT 1,
                        unit TEXT NOT NULL DEFAULT 'db',
                        category TEXT NOT NULL DEFAULT 'egyeb',
                        store_id TEXT NOT NULL DEFAULT 'barhol',
                        estimated_price REAL NOT NULL DEFAULT 0,
                        purchased INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        FOREIGN KEY(list_id) REFERENCES lists(id) ON DELETE CASCADE
                    );

                    CREATE TABLE IF NOT EXISTS catalog (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        normalized_name TEXT NOT NULL UNIQUE,
                        default_category TEXT NOT NULL DEFAULT 'egyeb',
                        default_unit TEXT NOT NULL DEFAULT 'db',
                        default_store_id TEXT NOT NULL DEFAULT 'barhol',
                        use_count INTEGER NOT NULL DEFAULT 1,
                        last_used_at TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS meta (
                        key TEXT PRIMARY KEY,
                        value TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS ai_settings (
                        id TEXT PRIMARY KEY,
                        provider TEXT NOT NULL DEFAULT 'openai',
                        base_url TEXT NOT NULL DEFAULT '',
                        api_key TEXT NOT NULL DEFAULT '',
                        model TEXT NOT NULL DEFAULT '',
                        fallback_enabled INTEGER NOT NULL DEFAULT 0,
                        fallback_provider TEXT NOT NULL DEFAULT 'gemini',
                        fallback_base_url TEXT NOT NULL DEFAULT '',
                        fallback_api_key TEXT NOT NULL DEFAULT '',
                        fallback_model TEXT NOT NULL DEFAULT '',
                        assistant_name TEXT NOT NULL DEFAULT 'Bevásárló Asszisztens',
                        preset_id TEXT NOT NULL DEFAULT 'general',
                        system_prompt TEXT NOT NULL DEFAULT '',
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS mcp_tokens (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        token_prefix TEXT NOT NULL,
                        token_hash TEXT NOT NULL UNIQUE,
                        revoked INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL,
                        last_used_at TEXT
                    );

                    CREATE TABLE IF NOT EXISTS mcp_audit_log (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        created_at TEXT NOT NULL,
                        client_name TEXT NOT NULL,
                        tool_name TEXT NOT NULL,
                        target TEXT NOT NULL DEFAULT '',
                        status TEXT NOT NULL,
                        summary TEXT NOT NULL DEFAULT ''
                    );

                    CREATE INDEX IF NOT EXISTS idx_items_list_id ON items(list_id);
                    CREATE INDEX IF NOT EXISTS idx_items_store_id ON items(store_id);
                    CREATE INDEX IF NOT EXISTS idx_catalog_normalized_name ON catalog(normalized_name);
                    CREATE INDEX IF NOT EXISTS idx_mcp_audit_log_created_at ON mcp_audit_log(created_at DESC);
                    """
                )
                self._migrate_catalog_schema_locked()
                self._migrate_ai_settings_schema_locked()
                self._ensure_default_stores_locked()
                self._ensure_default_ai_settings_locked()

    def _migrate_catalog_schema_locked(self) -> None:
        cols = {
            row["name"]
            for row in self.conn.execute("PRAGMA table_info(catalog)").fetchall()
        }
        legacy_cols = {"last_price", "quantity", "default_quantity", "default_qty", "qty"}
        if not (cols & legacy_cols):
            return
        self.conn.execute("DROP TABLE IF EXISTS catalog_new")
        self.conn.execute(
            """
            CREATE TABLE catalog_new (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                normalized_name TEXT NOT NULL UNIQUE,
                default_category TEXT NOT NULL DEFAULT 'egyeb',
                default_unit TEXT NOT NULL DEFAULT 'db',
                default_store_id TEXT NOT NULL DEFAULT 'barhol',
                use_count INTEGER NOT NULL DEFAULT 1,
                last_used_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        self.conn.execute(
            """
            INSERT INTO catalog_new (
                id, name, normalized_name, default_category, default_unit,
                default_store_id, use_count, last_used_at, created_at, updated_at
            )
            SELECT
                id, name, normalized_name, default_category, default_unit,
                default_store_id, use_count, last_used_at, created_at, updated_at
            FROM catalog
            """
        )
        self.conn.execute("DROP TABLE catalog")
        self.conn.execute("ALTER TABLE catalog_new RENAME TO catalog")
        self.conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_catalog_normalized_name ON catalog(normalized_name)"
        )

    def _ensure_default_stores_locked(self) -> None:
        ts = now_iso()
        count_row = self.conn.execute("SELECT COUNT(*) AS cnt FROM stores").fetchone()
        store_count = int(count_row["cnt"]) if count_row else 0

        if store_count == 0:
            for s in DEFAULT_STORES:
                self.conn.execute(
                    """
                    INSERT INTO stores (id, name, color, is_default, system_key, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        s["id"],
                        s["name"],
                        s["color"],
                        1 if s.get("isDefault") else 0,
                        s.get("systemKey"),
                        ts,
                        ts,
                    ),
                )
        else:
            any_row = self.conn.execute("SELECT id FROM stores WHERE id = ?", (ANY_STORE_ID,)).fetchone()
            if any_row is None:
                s = DEFAULT_STORES[0]
                self.conn.execute(
                    """
                    INSERT INTO stores (id, name, color, is_default, system_key, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (s["id"], s["name"], s["color"], 1, "any", ts, ts),
                )

    def _migrate_ai_settings_schema_locked(self) -> None:
        cols = {
            row["name"]
            for row in self.conn.execute("PRAGMA table_info(ai_settings)").fetchall()
        }
        migrations = (
            ("provider", "TEXT NOT NULL DEFAULT 'openai'"),
            ("fallback_enabled", "INTEGER NOT NULL DEFAULT 0"),
            ("fallback_provider", "TEXT NOT NULL DEFAULT 'gemini'"),
            ("fallback_base_url", "TEXT NOT NULL DEFAULT ''"),
            ("fallback_api_key", "TEXT NOT NULL DEFAULT ''"),
            ("fallback_model", "TEXT NOT NULL DEFAULT ''"),
        )
        for col_name, col_def in migrations:
            if col_name not in cols:
                self.conn.execute(f"ALTER TABLE ai_settings ADD COLUMN {col_name} {col_def}")

    def _ensure_default_ai_settings_locked(self) -> None:
        row = self.conn.execute("SELECT id FROM ai_settings WHERE id = 'default'").fetchone()
        if row is None:
            ts = now_iso()
            default_prompt = AI_PROMPT_PRESETS[0]["systemPrompt"]
            self.conn.execute(
                """
                INSERT INTO ai_settings (
                    id, provider, base_url, api_key, model,
                    fallback_enabled, fallback_provider, fallback_base_url, fallback_api_key, fallback_model,
                    assistant_name, preset_id, system_prompt, updated_at
                ) VALUES ('default', ?, '', '', '', 0, ?, '', '', '', ?, ?, ?, ?)
                """,
                (
                    AI_DEFAULT_PROVIDER,
                    AI_DEFAULT_FALLBACK_PROVIDER,
                    AI_DEFAULT_ASSISTANT_NAME,
                    AI_DEFAULT_PRESET_ID,
                    default_prompt,
                    ts,
                ),
            )

    def _read_meta_locked(self) -> dict[str, Any]:
        rows = self.conn.execute("SELECT key, value FROM meta").fetchall()
        meta: dict[str, Any] = {}
        for r in rows:
            raw_val = r["value"]
            try:
                meta[r["key"]] = json.loads(raw_val)
            except (ValueError, TypeError):
                meta[r["key"]] = raw_val
        return meta

    def _write_meta_entries_locked(self, meta: dict[str, Any]) -> None:
        for k, v in meta.items():
            if isinstance(k, str) and k:
                self.conn.execute(
                    """
                    INSERT INTO meta (key, value) VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value
                    """,
                    (k, json.dumps(v, ensure_ascii=False)),
                )

    def _counts_locked(self) -> dict[str, int]:
        return {
            "lists": int(self.conn.execute("SELECT COUNT(*) FROM lists").fetchone()[0]),
            "items": int(self.conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]),
            "stores": int(self.conn.execute("SELECT COUNT(*) FROM stores").fetchone()[0]),
            "catalog": int(self.conn.execute("SELECT COUNT(*) FROM catalog").fetchone()[0]),
        }

    def _valid_store_id_locked(self, store_id: Any) -> str:
        if isinstance(store_id, str) and store_id.strip():
            candidate = store_id.strip()
            row = self.conn.execute("SELECT id FROM stores WHERE id = ?", (candidate,)).fetchone()
            if row is not None:
                return row["id"]
        return ANY_STORE_ID

    def _touch_list_locked(self, list_id: str, ts: str) -> None:
        self.conn.execute("UPDATE lists SET updated_at = ? WHERE id = ?", (ts, list_id))

    def _upsert_catalog_from_item_locked(
        self,
        name: str,
        category: str,
        unit: str,
        store_id: str,
        created_at: str,
        ts: str,
    ) -> dict[str, Any] | None:
        normalized = normalize_for_search(name)
        if not normalized:
            return None
        existing = self.conn.execute(
            "SELECT * FROM catalog WHERE normalized_name = ?",
            (normalized,),
        ).fetchone()
        used_at = to_valid_iso(created_at, ts)
        if existing is not None:
            latest_used = existing["last_used_at"] if existing["last_used_at"] > used_at else used_at
            new_count = int(existing["use_count"] or 0) + 1
            self.conn.execute(
                """
                UPDATE catalog
                SET name = ?, default_category = ?, default_unit = ?, default_store_id = ?,
                    use_count = ?, last_used_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    name.strip(),
                    normalize_category(category),
                    normalize_unit(unit),
                    store_id,
                    new_count,
                    latest_used,
                    ts,
                    existing["id"],
                ),
            )
            updated = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (existing["id"],)).fetchone()
            return row_to_catalog(updated) if updated else None

        new_id = generate_id("cat")
        self.conn.execute(
            """
            INSERT INTO catalog (
                id, name, normalized_name, default_category, default_unit,
                default_store_id, use_count, last_used_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id,
                name.strip(),
                normalized,
                normalize_category(category),
                normalize_unit(unit),
                store_id,
                1,
                used_at,
                ts,
                ts,
            ),
        )
        created = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (new_id,)).fetchone()
        return row_to_catalog(created) if created else None

    # ------------------------------------------------------------------
    # Health, Snapshot, Import, State
    # ------------------------------------------------------------------

    def get_health(self) -> dict[str, Any]:
        with self.lock:
            counts = self._counts_locked()
        return {
            "ok": True,
            "db": "sqlite",
            "dbPath": str(self.db_path),
            "counts": counts,
            "version": APP_VERSION,
            "copyright": APP_COPYRIGHT,
            "mcpEnabled": is_mcp_enabled(),
            "mcpAllowPublic": is_mcp_allow_public(),
        }

    def get_revision(self) -> dict[str, Any]:
        with self.lock:
            lists_row = self.conn.execute(
                "SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), '') AS max_u, COALESCE(SUM(rowid), 0) AS sum_r, COALESCE(SUM(archived), 0) AS sum_a FROM lists"
            ).fetchone()
            items_row = self.conn.execute(
                "SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), '') AS max_u, COALESCE(SUM(rowid), 0) AS sum_r, COALESCE(SUM(purchased), 0) AS sum_p FROM items"
            ).fetchone()
            stores_row = self.conn.execute(
                "SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), '') AS max_u, COALESCE(SUM(rowid), 0) AS sum_r FROM stores"
            ).fetchone()
            catalog_row = self.conn.execute(
                "SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), '') AS max_u, COALESCE(SUM(rowid), 0) AS sum_r FROM catalog"
            ).fetchone()

        counts = {
            "lists": int(lists_row["cnt"]),
            "items": int(items_row["cnt"]),
            "stores": int(stores_row["cnt"]),
            "catalog": int(catalog_row["cnt"]),
        }
        updated_candidates = [
            str(lists_row["max_u"] or ""),
            str(items_row["max_u"] or ""),
            str(stores_row["max_u"] or ""),
            str(catalog_row["max_u"] or ""),
        ]
        latest_updated_at = max(updated_candidates) if any(updated_candidates) else ""

        fingerprint = "|".join(
            [
                f"L:{lists_row['cnt']}:{lists_row['max_u']}:{lists_row['sum_r']}:{lists_row['sum_a']}",
                f"I:{items_row['cnt']}:{items_row['max_u']}:{items_row['sum_r']}:{items_row['sum_p']}",
                f"S:{stores_row['cnt']}:{stores_row['max_u']}:{stores_row['sum_r']}",
                f"C:{catalog_row['cnt']}:{catalog_row['max_u']}:{catalog_row['sum_r']}",
            ]
        )
        revision = hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()[:16]
        return {
            "ok": True,
            "revision": revision,
            "updatedAt": latest_updated_at,
            "counts": counts,
        }

    # ------------------------------------------------------------------
    # MCP Token & Audit Log + Online Backup
    # ------------------------------------------------------------------

    @staticmethod
    def _row_to_mcp_token(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "name": row["name"],
            "tokenMasked": row["token_prefix"],
            "revoked": bool(row["revoked"]),
            "createdAt": row["created_at"],
            "lastUsedAt": row["last_used_at"],
        }

    def list_mcp_tokens(self) -> list[dict[str, Any]]:
        with self.lock:
            rows = self.conn.execute(
                """
                SELECT id, name, token_prefix, revoked, created_at, last_used_at
                FROM mcp_tokens
                ORDER BY created_at DESC
                """
            ).fetchall()
            return [self._row_to_mcp_token(r) for r in rows]

    def create_mcp_token(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kérés.")
        raw_name = payload.get("name")
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "A token neve kötelező.")
        name = raw_name.strip()

        raw_token = "bvl_" + secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        token_prefix = f"{raw_token[:8]}...{raw_token[-4:]}"
        token_id = generate_id("mcptok")
        ts = now_iso()

        with self.lock:
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO mcp_tokens (
                        id, name, token_prefix, token_hash, revoked, created_at, last_used_at
                    ) VALUES (?, ?, ?, ?, 0, ?, NULL)
                    """,
                    (token_id, name, token_prefix, token_hash, ts),
                )
            row = self.conn.execute(
                "SELECT id, name, token_prefix, revoked, created_at, last_used_at FROM mcp_tokens WHERE id = ?",
                (token_id,),
            ).fetchone()
        return {
            "ok": True,
            "token": raw_token,
            "entry": self._row_to_mcp_token(row),
        }

    def revoke_mcp_token(self, token_id: str) -> dict[str, Any]:
        tid = token_id.strip()
        if not tid:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen token azonosító.")
        with self.lock:
            existing = self.conn.execute(
                "SELECT id FROM mcp_tokens WHERE id = ?",
                (tid,),
            ).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Az MCP token nem található.")
            with self.conn:
                self.conn.execute(
                    "UPDATE mcp_tokens SET revoked = 1 WHERE id = ?",
                    (tid,),
                )
            row = self.conn.execute(
                "SELECT id, name, token_prefix, revoked, created_at, last_used_at FROM mcp_tokens WHERE id = ?",
                (tid,),
            ).fetchone()
        return {
            "ok": True,
            "entry": self._row_to_mcp_token(row),
        }

    def verify_mcp_token(self, raw_token: str) -> dict[str, Any] | None:
        if not isinstance(raw_token, str) or not raw_token:
            return None
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        ts = now_iso()
        with self.lock:
            row = self.conn.execute(
                """
                SELECT id, name, token_prefix, revoked, created_at, last_used_at
                FROM mcp_tokens
                WHERE token_hash = ?
                """,
                (token_hash,),
            ).fetchone()
            if row is None or int(row["revoked"] or 0) != 0:
                return None
            with self.conn:
                self.conn.execute(
                    "UPDATE mcp_tokens SET last_used_at = ? WHERE id = ?",
                    (ts, row["id"]),
                )
            updated = self.conn.execute(
                "SELECT id, name, token_prefix, revoked, created_at, last_used_at FROM mcp_tokens WHERE id = ?",
                (row["id"],),
            ).fetchone()
            return self._row_to_mcp_token(updated) if updated is not None else None

    def log_mcp_audit(
        self,
        client_name: str,
        tool_name: str,
        target: str,
        status: str,
        summary: str,
    ) -> None:
        ts = now_iso()
        safe_client = (client_name or "unknown").strip() or "unknown"
        safe_tool = (tool_name or "unknown").strip() or "unknown"
        safe_target = (target or "").strip()
        safe_status = (status or "ok").strip() or "ok"
        safe_summary = (summary or "").strip()
        with self.lock:
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO mcp_audit_log (created_at, client_name, tool_name, target, status, summary)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (ts, safe_client, safe_tool, safe_target, safe_status, safe_summary),
                )
                self.conn.execute(
                    """
                    DELETE FROM mcp_audit_log
                    WHERE id NOT IN (
                        SELECT id FROM mcp_audit_log ORDER BY id DESC LIMIT ?
                    )
                    """,
                    (MCP_AUDIT_LOG_MAX_ROWS,),
                )

    def get_mcp_logs(self, limit: int = 100) -> list[dict[str, Any]]:
        safe_limit = max(1, min(int(limit), MCP_AUDIT_LOG_MAX_ROWS))
        with self.lock:
            rows = self.conn.execute(
                """
                SELECT id, created_at, client_name, tool_name, target, status, summary
                FROM mcp_audit_log
                ORDER BY id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
            return [
                {
                    "id": int(r["id"]),
                    "createdAt": r["created_at"],
                    "clientName": r["client_name"],
                    "toolName": r["tool_name"],
                    "target": r["target"],
                    "status": r["status"],
                    "summary": r["summary"],
                }
                for r in rows
            ]

    def create_backup(self, backup_path: Path) -> None:
        backup_path.parent.mkdir(parents=True, exist_ok=True)
        with self.lock:
            backup_conn = sqlite3.connect(str(backup_path))
            try:
                self.conn.backup(backup_conn)
            finally:
                backup_conn.close()

    def restore_backup(self, backup_path: Path) -> None:
        if not backup_path.is_file():
            raise FileNotFoundError(f"Backup fájl nem található: {backup_path}")
        with self.lock:
            backup_conn = sqlite3.connect(str(backup_path))
            try:
                backup_conn.backup(self.conn)
            finally:
                backup_conn.close()

    def get_snapshot(self) -> dict[str, Any]:
        with self.lock:
            lists = [row_to_list(r) for r in self.conn.execute("SELECT * FROM lists ORDER BY created_at ASC").fetchall()]
            items = [row_to_item(r) for r in self.conn.execute("SELECT * FROM items ORDER BY rowid ASC").fetchall()]
            stores = [row_to_store(r) for r in self.conn.execute("SELECT * FROM stores ORDER BY rowid ASC").fetchall()]
            catalog = [
                row_to_catalog(r)
                for r in self.conn.execute(
                    "SELECT * FROM catalog ORDER BY use_count DESC, last_used_at DESC"
                ).fetchall()
            ]
            meta = self._read_meta_locked()
        return {
            "ok": True,
            "lists": lists,
            "items": items,
            "stores": stores,
            "catalog": catalog,
            "meta": meta,
        }

    def _normalize_store_payload(self, raw: Any, ts: str) -> dict[str, Any] | None:
        if not isinstance(raw, dict):
            return None
        name = raw.get("name")
        if not isinstance(name, str) or not name.strip():
            return None
        sid = raw.get("id")
        store_id = sid.strip() if isinstance(sid, str) and sid.strip() else generate_id("store")
        color = raw.get("color")
        store_color = color.strip() if isinstance(color, str) and color.strip() else DEFAULT_STORE_COLOR
        created_at = to_valid_iso(raw.get("createdAt"), ts)
        updated_at = to_valid_iso(raw.get("updatedAt"), created_at)
        is_default = bool(raw.get("isDefault")) or store_id == ANY_STORE_ID or raw.get("systemKey") == "any"
        system_key = "any" if (store_id == ANY_STORE_ID or raw.get("systemKey") == "any") else None
        return {
            "id": store_id,
            "name": name.strip(),
            "color": store_color,
            "is_default": 1 if is_default else 0,
            "system_key": system_key,
            "created_at": created_at,
            "updated_at": updated_at,
        }

    def _normalize_list_payload(self, raw: Any, ts: str) -> dict[str, Any] | None:
        if not isinstance(raw, dict):
            return None
        name = raw.get("name")
        if not isinstance(name, str) or not name.strip():
            return None
        lid = raw.get("id")
        list_id = lid.strip() if isinstance(lid, str) and lid.strip() else generate_id("list")
        created_at = to_valid_iso(raw.get("createdAt"), ts)
        updated_at = to_valid_iso(raw.get("updatedAt"), created_at)
        return {
            "id": list_id,
            "name": name.strip(),
            "archived": 1 if raw.get("archived") else 0,
            "created_at": created_at,
            "updated_at": updated_at,
        }

    def _normalize_item_payload(self, raw: Any, ts: str) -> dict[str, Any] | None:
        if not isinstance(raw, dict):
            return None
        name = raw.get("name")
        if not isinstance(name, str) or not name.strip():
            return None
        lid = raw.get("listId")
        if not isinstance(lid, str) or not lid.strip():
            return None
        iid = raw.get("id")
        item_id = iid.strip() if isinstance(iid, str) and iid.strip() else generate_id("item")
        qty = parse_number(raw.get("quantity"))
        if qty is None or qty <= 0:
            qty = 1.0
        price = parse_number(raw.get("estimatedPrice"))
        if price is None or price < 0:
            price = 0.0
        store_id = raw.get("storeId")
        resolved_store = store_id.strip() if isinstance(store_id, str) and store_id.strip() else ANY_STORE_ID
        created_at = to_valid_iso(raw.get("createdAt"), ts)
        updated_at = to_valid_iso(raw.get("updatedAt"), created_at)
        return {
            "id": item_id,
            "list_id": lid.strip(),
            "name": name.strip(),
            "quantity": float(qty),
            "unit": normalize_unit(raw.get("unit")),
            "category": normalize_category(raw.get("category")),
            "store_id": resolved_store,
            "estimated_price": float(price),
            "purchased": 1 if raw.get("purchased") else 0,
            "created_at": created_at,
            "updated_at": updated_at,
        }

    def _normalize_catalog_payload(self, raw: Any, ts: str) -> dict[str, Any] | None:
        if not isinstance(raw, dict):
            return None
        name = raw.get("name")
        if not isinstance(name, str) or not name.strip():
            return None
        trimmed_name = name.strip()
        normalized = normalize_for_search(trimmed_name)
        if not normalized:
            return None
        cid = raw.get("id")
        cat_id = cid.strip() if isinstance(cid, str) and cid.strip() else generate_id("cat")
        raw_count = parse_number(raw.get("useCount"))
        use_count = int(raw_count) if raw_count is not None and raw_count >= 0 else 0
        store_id = raw.get("defaultStoreId")
        resolved_store = store_id.strip() if isinstance(store_id, str) and store_id.strip() else ANY_STORE_ID
        created_at = to_valid_iso(raw.get("createdAt"), ts)
        updated_at = to_valid_iso(raw.get("updatedAt"), created_at)
        last_used_at = to_valid_iso(raw.get("lastUsedAt"), updated_at)
        return {
            "id": cat_id,
            "name": trimmed_name,
            "normalized_name": normalized,
            "default_category": normalize_category(raw.get("defaultCategory")),
            "default_unit": normalize_unit(raw.get("defaultUnit")),
            "default_store_id": resolved_store,
            "use_count": use_count,
            "last_used_at": last_used_at,
            "created_at": created_at,
            "updated_at": updated_at,
        }

    def import_snapshot(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen import adatstruktúra.")

        only_if_empty = bool(payload.get("onlyIfEmpty"))
        ts = now_iso()

        with self.lock:
            counts = self._counts_locked()
            if only_if_empty and (counts["lists"] > 0 or counts["items"] > 0 or counts["catalog"] > 0):
                return {
                    "ok": True,
                    "imported": False,
                    "skipped": True,
                    "counts": counts,
                }

            stores_raw = payload.get("stores") if isinstance(payload.get("stores"), list) else []
            lists_raw = payload.get("lists") if isinstance(payload.get("lists"), list) else []
            items_raw = payload.get("items") if isinstance(payload.get("items"), list) else []
            catalog_raw = payload.get("catalog") if isinstance(payload.get("catalog"), list) else []
            meta_raw = payload.get("meta") if isinstance(payload.get("meta"), dict) else None

            with self.conn:
                for raw_store in stores_raw:
                    st = self._normalize_store_payload(raw_store, ts)
                    if st:
                        self.conn.execute(
                            """
                            INSERT INTO stores (id, name, color, is_default, system_key, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT(id) DO UPDATE SET
                                name = excluded.name,
                                color = excluded.color,
                                is_default = excluded.is_default,
                                system_key = excluded.system_key,
                                updated_at = excluded.updated_at
                            """,
                            (
                                st["id"],
                                st["name"],
                                st["color"],
                                st["is_default"],
                                st["system_key"],
                                st["created_at"],
                                st["updated_at"],
                            ),
                        )
                self._ensure_default_stores_locked()

                valid_list_ids: set[str] = {
                    r["id"] for r in self.conn.execute("SELECT id FROM lists").fetchall()
                }
                for raw_list in lists_raw:
                    lst = self._normalize_list_payload(raw_list, ts)
                    if lst:
                        self.conn.execute(
                            """
                            INSERT INTO lists (id, name, archived, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?)
                            ON CONFLICT(id) DO UPDATE SET
                                name = excluded.name,
                                archived = excluded.archived,
                                updated_at = excluded.updated_at
                            """,
                            (lst["id"], lst["name"], lst["archived"], lst["created_at"], lst["updated_at"]),
                        )
                        valid_list_ids.add(lst["id"])

                valid_store_ids: set[str] = {
                    r["id"] for r in self.conn.execute("SELECT id FROM stores").fetchall()
                }
                for raw_item in items_raw:
                    it = self._normalize_item_payload(raw_item, ts)
                    if it and it["list_id"] in valid_list_ids:
                        store_id = it["store_id"] if it["store_id"] in valid_store_ids else ANY_STORE_ID
                        self.conn.execute(
                            """
                            INSERT INTO items (
                                id, list_id, name, quantity, unit, category, store_id,
                                estimated_price, purchased, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT(id) DO UPDATE SET
                                list_id = excluded.list_id,
                                name = excluded.name,
                                quantity = excluded.quantity,
                                unit = excluded.unit,
                                category = excluded.category,
                                store_id = excluded.store_id,
                                estimated_price = excluded.estimated_price,
                                purchased = excluded.purchased,
                                updated_at = excluded.updated_at
                            """,
                            (
                                it["id"],
                                it["list_id"],
                                it["name"],
                                it["quantity"],
                                it["unit"],
                                it["category"],
                                store_id,
                                it["estimated_price"],
                                it["purchased"],
                                it["created_at"],
                                it["updated_at"],
                            ),
                        )

                for raw_cat in catalog_raw:
                    cat = self._normalize_catalog_payload(raw_cat, ts)
                    if cat:
                        store_id = (
                            cat["default_store_id"] if cat["default_store_id"] in valid_store_ids else ANY_STORE_ID
                        )
                        existing_by_id = self.conn.execute(
                            "SELECT id, normalized_name FROM catalog WHERE id = ?",
                            (cat["id"],),
                        ).fetchone()
                        existing_by_name = self.conn.execute(
                            "SELECT id FROM catalog WHERE normalized_name = ?",
                            (cat["normalized_name"],),
                        ).fetchone()

                        if existing_by_id and not existing_by_name:
                            self.conn.execute(
                                """
                                UPDATE catalog SET
                                    name = ?, normalized_name = ?, default_category = ?, default_unit = ?,
                                    default_store_id = ?, use_count = MAX(use_count, ?),
                                    last_used_at = MAX(last_used_at, ?), updated_at = ?
                                WHERE id = ?
                                """,
                                (
                                    cat["name"],
                                    cat["normalized_name"],
                                    cat["default_category"],
                                    cat["default_unit"],
                                    store_id,
                                    cat["use_count"],
                                    cat["last_used_at"],
                                    cat["updated_at"],
                                    cat["id"],
                                ),
                            )
                            continue

                        insert_id = (
                            existing_by_name["id"]
                            if existing_by_name
                            else cat["id"]
                        )
                        self.conn.execute(
                            """
                            INSERT INTO catalog (
                                id, name, normalized_name, default_category, default_unit,
                                default_store_id, use_count, last_used_at, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT(normalized_name) DO UPDATE SET
                                name = excluded.name,
                                default_category = excluded.default_category,
                                default_unit = excluded.default_unit,
                                default_store_id = excluded.default_store_id,
                                use_count = MAX(catalog.use_count, excluded.use_count),
                                last_used_at = MAX(catalog.last_used_at, excluded.last_used_at),
                                updated_at = excluded.updated_at
                            """,
                            (
                                insert_id,
                                cat["name"],
                                cat["normalized_name"],
                                cat["default_category"],
                                cat["default_unit"],
                                store_id,
                                cat["use_count"],
                                cat["last_used_at"],
                                cat["created_at"],
                                cat["updated_at"],
                            ),
                        )

                if meta_raw is not None:
                    self._write_meta_entries_locked(meta_raw)

            new_counts = self._counts_locked()

        return {
            "ok": True,
            "imported": True,
            "skipped": False,
            "counts": new_counts,
        }

    def replace_state(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen állapot formátum.")

        ts = now_iso()
        stores_raw = payload.get("stores") if isinstance(payload.get("stores"), list) else []
        lists_raw = payload.get("lists") if isinstance(payload.get("lists"), list) else []
        items_raw = payload.get("items") if isinstance(payload.get("items"), list) else []
        catalog_raw = payload.get("catalog") if isinstance(payload.get("catalog"), list) else []
        meta_raw = payload.get("meta") if isinstance(payload.get("meta"), dict) else None

        with self.lock:
            with self.conn:
                self.conn.execute("DELETE FROM items")
                self.conn.execute("DELETE FROM lists")
                self.conn.execute("DELETE FROM catalog")
                self.conn.execute("DELETE FROM stores")

                seen_stores: set[str] = set()
                for raw_store in stores_raw:
                    st = self._normalize_store_payload(raw_store, ts)
                    if st and st["id"] not in seen_stores:
                        seen_stores.add(st["id"])
                        self.conn.execute(
                            """
                            INSERT INTO stores (id, name, color, is_default, system_key, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                st["id"],
                                st["name"],
                                st["color"],
                                st["is_default"],
                                st["system_key"],
                                st["created_at"],
                                st["updated_at"],
                            ),
                        )
                self._ensure_default_stores_locked()

                valid_store_ids: set[str] = {
                    r["id"] for r in self.conn.execute("SELECT id FROM stores").fetchall()
                }
                valid_list_ids: set[str] = set()
                for raw_list in lists_raw:
                    lst = self._normalize_list_payload(raw_list, ts)
                    if lst and lst["id"] not in valid_list_ids:
                        valid_list_ids.add(lst["id"])
                        self.conn.execute(
                            """
                            INSERT INTO lists (id, name, archived, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?)
                            """,
                            (lst["id"], lst["name"], lst["archived"], lst["created_at"], lst["updated_at"]),
                        )

                seen_items: set[str] = set()
                for raw_item in items_raw:
                    it = self._normalize_item_payload(raw_item, ts)
                    if it and it["id"] not in seen_items and it["list_id"] in valid_list_ids:
                        seen_items.add(it["id"])
                        store_id = it["store_id"] if it["store_id"] in valid_store_ids else ANY_STORE_ID
                        self.conn.execute(
                            """
                            INSERT INTO items (
                                id, list_id, name, quantity, unit, category, store_id,
                                estimated_price, purchased, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                it["id"],
                                it["list_id"],
                                it["name"],
                                it["quantity"],
                                it["unit"],
                                it["category"],
                                store_id,
                                it["estimated_price"],
                                it["purchased"],
                                it["created_at"],
                                it["updated_at"],
                            ),
                        )

                seen_cat_ids: set[str] = set()
                seen_cat_names: set[str] = set()
                for raw_cat in catalog_raw:
                    cat = self._normalize_catalog_payload(raw_cat, ts)
                    if (
                        cat
                        and cat["id"] not in seen_cat_ids
                        and cat["normalized_name"] not in seen_cat_names
                    ):
                        seen_cat_ids.add(cat["id"])
                        seen_cat_names.add(cat["normalized_name"])
                        store_id = (
                            cat["default_store_id"] if cat["default_store_id"] in valid_store_ids else ANY_STORE_ID
                        )
                        self.conn.execute(
                            """
                            INSERT INTO catalog (
                                id, name, normalized_name, default_category, default_unit,
                                default_store_id, use_count, last_used_at, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                cat["id"],
                                cat["name"],
                                cat["normalized_name"],
                                cat["default_category"],
                                cat["default_unit"],
                                store_id,
                                cat["use_count"],
                                cat["last_used_at"],
                                cat["created_at"],
                                cat["updated_at"],
                            ),
                        )

                if meta_raw is not None:
                    self.conn.execute("DELETE FROM meta")
                    self._write_meta_entries_locked(meta_raw)

            counts = self._counts_locked()

        return {
            "ok": True,
            "syncedAt": ts,
            "counts": counts,
        }

    # ------------------------------------------------------------------
    # Lists CRUD
    # ------------------------------------------------------------------

    def get_lists(self, include_archived: bool = True) -> list[dict[str, Any]]:
        with self.lock:
            if include_archived:
                rows = self.conn.execute("SELECT * FROM lists ORDER BY created_at ASC").fetchall()
            else:
                rows = self.conn.execute(
                    "SELECT * FROM lists WHERE archived = 0 ORDER BY created_at ASC"
                ).fetchall()
            return [row_to_list(r) for r in rows]

    def _assert_unique_list_name_locked(self, name: str, exclude_id: str | None = None) -> None:
        needle = normalize_for_search(name)
        rows = self.conn.execute("SELECT id, name FROM lists").fetchall()
        for r in rows:
            if exclude_id and r["id"] == exclude_id:
                continue
            if normalize_for_search(r["name"]) == needle:
                raise ApiError(HTTPStatus.CONFLICT, "Már létezik ilyen nevű lista.")

    def create_list(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kérés.")
        name = payload.get("name")
        if not isinstance(name, str) or not name.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "A lista neve nem lehet üres.")
        trimmed = name.strip()
        ts = now_iso()
        new_id = generate_id("list")

        with self.lock:
            self._assert_unique_list_name_locked(trimmed)
            with self.conn:
                self.conn.execute(
                    "INSERT INTO lists (id, name, archived, created_at, updated_at) VALUES (?, ?, 0, ?, ?)",
                    (new_id, trimmed, ts, ts),
                )
            row = self.conn.execute("SELECT * FROM lists WHERE id = ?", (new_id,)).fetchone()
        return row_to_list(row)

    def update_list(self, list_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kérés.")
        with self.lock:
            existing = self.conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")

            next_name = existing["name"]
            if "name" in payload:
                raw_name = payload.get("name")
                if not isinstance(raw_name, str) or not raw_name.strip():
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A lista neve nem lehet üres.")
                next_name = raw_name.strip()
                self._assert_unique_list_name_locked(next_name, exclude_id=list_id)

            next_archived = existing["archived"]
            if "archived" in payload:
                next_archived = 1 if payload.get("archived") else 0

            ts = now_iso()
            with self.conn:
                self.conn.execute(
                    "UPDATE lists SET name = ?, archived = ?, updated_at = ? WHERE id = ?",
                    (next_name, next_archived, ts, list_id),
                )
            row = self.conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
        return row_to_list(row)

    def duplicate_list(self, list_id: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        body = payload if isinstance(payload, dict) else {}
        with self.lock:
            source = self.conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
            if source is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")

            if "name" in body and body["name"] is not None:
                raw_name = body["name"]
                if not isinstance(raw_name, str) or not raw_name.strip():
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A lista neve nem lehet üres.")
                resolved_name = raw_name.strip()
            else:
                resolved_name = f"{source['name']} (másolat)"

            self._assert_unique_list_name_locked(resolved_name)

            ts = now_iso()
            dup_id = generate_id("list")
            source_items = self.conn.execute("SELECT * FROM items WHERE list_id = ?", (list_id,)).fetchall()

            with self.conn:
                self.conn.execute(
                    "INSERT INTO lists (id, name, archived, created_at, updated_at) VALUES (?, ?, 0, ?, ?)",
                    (dup_id, resolved_name, ts, ts),
                )
                for it in source_items:
                    self.conn.execute(
                        """
                        INSERT INTO items (
                            id, list_id, name, quantity, unit, category, store_id,
                            estimated_price, purchased, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                        """,
                        (
                            generate_id("item"),
                            dup_id,
                            it["name"],
                            it["quantity"],
                            it["unit"],
                            it["category"],
                            it["store_id"],
                            it["estimated_price"],
                            ts,
                            ts,
                        ),
                    )
            new_list = row_to_list(self.conn.execute("SELECT * FROM lists WHERE id = ?", (dup_id,)).fetchone())
            new_items = [
                row_to_item(r)
                for r in self.conn.execute("SELECT * FROM items WHERE list_id = ? ORDER BY rowid ASC", (dup_id,)).fetchall()
            ]
        return {"ok": True, "list": new_list, "items": new_items}

    def delete_list(self, list_id: str) -> dict[str, Any]:
        with self.lock:
            existing = self.conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")
            item_count = int(
                self.conn.execute("SELECT COUNT(*) FROM items WHERE list_id = ?", (list_id,)).fetchone()[0]
            )
            with self.conn:
                self.conn.execute("DELETE FROM lists WHERE id = ?", (list_id,))
        return {
            "ok": True,
            "deleted": row_to_list(existing),
            "removedItemCount": item_count,
        }

    # ------------------------------------------------------------------
    # Items CRUD
    # ------------------------------------------------------------------

    def get_items(self, list_id: str | None = None, require_list: bool = False) -> list[dict[str, Any]]:
        with self.lock:
            if list_id is not None:
                if require_list:
                    lst = self.conn.execute("SELECT id FROM lists WHERE id = ?", (list_id,)).fetchone()
                    if lst is None:
                        raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")
                rows = self.conn.execute(
                    "SELECT * FROM items WHERE list_id = ? ORDER BY rowid ASC",
                    (list_id,),
                ).fetchall()
            else:
                rows = self.conn.execute("SELECT * FROM items ORDER BY rowid ASC").fetchall()
            return [row_to_item(r) for r in rows]

    def create_item(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen tétel adatok.")

        list_id = payload.get("listId")
        if not isinstance(list_id, str) or not list_id.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "A lista azonosítója kötelező.")
        list_id = list_id.strip()

        raw_name = payload.get("name")
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "A tétel neve nem lehet üres.")
        name = raw_name.strip()

        if "quantity" not in payload or payload["quantity"] is None or payload["quantity"] == "":
            qty = 1.0
        else:
            parsed_qty = parse_number(payload["quantity"])
            if parsed_qty is None or parsed_qty <= 0:
                raise ApiError(HTTPStatus.BAD_REQUEST, "A mennyiségnek 0-nál nagyobb számnak kell lennie.")
            qty = parsed_qty

        raw_price = payload.get("estimatedPrice")
        if raw_price is None or (isinstance(raw_price, str) and not raw_price.strip()):
            price = 0.0
        else:
            parsed_price = parse_number(raw_price)
            if parsed_price is None or parsed_price < 0:
                raise ApiError(
                    HTTPStatus.BAD_REQUEST,
                    "A becsült árnak 0 vagy annál nagyobb érvényes számnak kell lennie.",
                )
            price = parsed_price

        unit = normalize_unit(payload.get("unit"))
        category = normalize_category(payload.get("category"))
        purchased = 1 if payload.get("purchased") else 0
        ts = now_iso()
        new_id = generate_id("item")

        with self.lock:
            lst = self.conn.execute("SELECT id FROM lists WHERE id = ?", (list_id,)).fetchone()
            if lst is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A kiválasztott lista nem található.")

            store_id = self._valid_store_id_locked(payload.get("storeId"))
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO items (
                        id, list_id, name, quantity, unit, category, store_id,
                        estimated_price, purchased, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (new_id, list_id, name, qty, unit, category, store_id, price, purchased, ts, ts),
                )
                catalog_entry = self._upsert_catalog_from_item_locked(
                    name, category, unit, store_id, ts, ts
                )
                self._touch_list_locked(list_id, ts)
            row = self.conn.execute("SELECT * FROM items WHERE id = ?", (new_id,)).fetchone()

        return {
            "ok": True,
            "item": row_to_item(row),
            "catalogEntry": catalog_entry,
        }

    def update_item(self, item_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen tétel adatok.")

        with self.lock:
            existing = self.conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A tétel nem található.")

            next_list_id = existing["list_id"]
            if "listId" in payload:
                lid = payload.get("listId")
                if not isinstance(lid, str) or not lid.strip():
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen lista azonosító.")
                lid = lid.strip()
                if self.conn.execute("SELECT id FROM lists WHERE id = ?", (lid,)).fetchone() is None:
                    raise ApiError(HTTPStatus.NOT_FOUND, "A cél lista nem található.")
                next_list_id = lid

            next_name = existing["name"]
            if "name" in payload:
                raw_name = payload.get("name")
                if not isinstance(raw_name, str) or not raw_name.strip():
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A tétel neve nem lehet üres.")
                next_name = raw_name.strip()

            next_qty = float(existing["quantity"])
            if "quantity" in payload:
                parsed_qty = parse_number(payload.get("quantity"))
                if parsed_qty is None or parsed_qty <= 0:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A mennyiségnek 0-nál nagyobb számnak kell lennie.")
                next_qty = parsed_qty

            next_unit = normalize_unit(payload.get("unit")) if "unit" in payload else existing["unit"]
            next_category = (
                normalize_category(payload.get("category")) if "category" in payload else existing["category"]
            )
            next_store_id = (
                self._valid_store_id_locked(payload.get("storeId"))
                if "storeId" in payload
                else existing["store_id"]
            )

            next_price = float(existing["estimated_price"])
            if "estimatedPrice" in payload:
                raw_price = payload.get("estimatedPrice")
                if raw_price is None or (isinstance(raw_price, str) and not raw_price.strip()):
                    next_price = 0.0
                else:
                    parsed_price = parse_number(raw_price)
                    if parsed_price is None or parsed_price < 0:
                        raise ApiError(
                            HTTPStatus.BAD_REQUEST,
                            "A becsült árnak 0 vagy annál nagyobb érvényes számnak kell lennie.",
                        )
                    next_price = parsed_price

            next_purchased = (1 if payload.get("purchased") else 0) if "purchased" in payload else existing["purchased"]
            ts = now_iso()

            with self.conn:
                self.conn.execute(
                    """
                    UPDATE items
                    SET list_id = ?, name = ?, quantity = ?, unit = ?, category = ?,
                        store_id = ?, estimated_price = ?, purchased = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        next_list_id,
                        next_name,
                        next_qty,
                        next_unit,
                        next_category,
                        next_store_id,
                        next_price,
                        next_purchased,
                        ts,
                        item_id,
                    ),
                )
                self._touch_list_locked(next_list_id, ts)
                if next_list_id != existing["list_id"]:
                    self._touch_list_locked(existing["list_id"], ts)

            row = self.conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
        return {"ok": True, "item": row_to_item(row)}

    def delete_item(self, item_id: str) -> dict[str, Any]:
        with self.lock:
            existing = self.conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A tétel nem található.")
            ts = now_iso()
            with self.conn:
                self.conn.execute("DELETE FROM items WHERE id = ?", (item_id,))
                self._touch_list_locked(existing["list_id"], ts)
        return {"ok": True, "deleted": row_to_item(existing)}

    # ------------------------------------------------------------------
    # Stores CRUD
    # ------------------------------------------------------------------

    def get_stores(self) -> list[dict[str, Any]]:
        with self.lock:
            rows = self.conn.execute("SELECT * FROM stores ORDER BY rowid ASC").fetchall()
            return [row_to_store(r) for r in rows]

    def _assert_unique_store_name_locked(self, name: str, exclude_id: str | None = None) -> None:
        needle = normalize_for_search(name)
        rows = self.conn.execute("SELECT id, name FROM stores").fetchall()
        for r in rows:
            if exclude_id and r["id"] == exclude_id:
                continue
            if normalize_for_search(r["name"]) == needle:
                raise ApiError(HTTPStatus.CONFLICT, "Már létezik ilyen nevű üzlet.")

    def create_store(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen üzlet adatok.")
        raw_name = payload.get("name")
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "Az üzlet neve nem lehet üres.")
        name = raw_name.strip()
        raw_color = payload.get("color")
        color = raw_color.strip() if isinstance(raw_color, str) and raw_color.strip() else DEFAULT_STORE_COLOR
        ts = now_iso()
        new_id = generate_id("store")

        with self.lock:
            self._assert_unique_store_name_locked(name)
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO stores (id, name, color, is_default, system_key, created_at, updated_at)
                    VALUES (?, ?, ?, 0, NULL, ?, ?)
                    """,
                    (new_id, name, color, ts, ts),
                )
            row = self.conn.execute("SELECT * FROM stores WHERE id = ?", (new_id,)).fetchone()
        return row_to_store(row)

    def update_store(self, store_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen üzlet módosítás.")

        with self.lock:
            existing = self.conn.execute("SELECT * FROM stores WHERE id = ?", (store_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Az üzlet nem található.")

            next_name = existing["name"]
            if "name" in payload:
                raw_name = payload.get("name")
                if not isinstance(raw_name, str) or not raw_name.strip():
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Az üzlet neve nem lehet üres.")
                trimmed_name = raw_name.strip()
                if (existing["id"] == ANY_STORE_ID or existing["system_key"] == "any") and trimmed_name != existing["name"]:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A „Bárhol” üzlet nem nevezhető át.")
                self._assert_unique_store_name_locked(trimmed_name, exclude_id=store_id)
                next_name = trimmed_name

            next_color = existing["color"]
            if "color" in payload and isinstance(payload.get("color"), str) and payload["color"].strip():
                next_color = payload["color"].strip()

            ts = now_iso()
            with self.conn:
                self.conn.execute(
                    "UPDATE stores SET name = ?, color = ?, updated_at = ? WHERE id = ?",
                    (next_name, next_color, ts, store_id),
                )
            row = self.conn.execute("SELECT * FROM stores WHERE id = ?", (store_id,)).fetchone()
        return row_to_store(row)

    def delete_store(self, store_id: str) -> dict[str, Any]:
        with self.lock:
            existing = self.conn.execute("SELECT * FROM stores WHERE id = ?", (store_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "Az üzlet nem található.")
            if existing["id"] == ANY_STORE_ID or existing["system_key"] == "any":
                raise ApiError(HTTPStatus.BAD_REQUEST, "A „Bárhol” üzlet nem törölhető.")

            ts = now_iso()
            with self.conn:
                cur_items = self.conn.execute(
                    "UPDATE items SET store_id = ?, updated_at = ? WHERE store_id = ?",
                    (ANY_STORE_ID, ts, store_id),
                )
                self.conn.execute(
                    "UPDATE catalog SET default_store_id = ?, updated_at = ? WHERE default_store_id = ?",
                    (ANY_STORE_ID, ts, store_id),
                )
                self.conn.execute("DELETE FROM stores WHERE id = ?", (store_id,))
                affected_items = cur_items.rowcount if cur_items.rowcount is not None else 0

        return {
            "ok": True,
            "deleted": row_to_store(existing),
            "affectedItemCount": affected_items,
        }

    # ------------------------------------------------------------------
    # Catalog CRUD + Merge
    # ------------------------------------------------------------------

    def get_catalog(self, query: str | None = None) -> list[dict[str, Any]]:
        needle = normalize_for_search(query) if query else ""
        with self.lock:
            if needle:
                rows = self.conn.execute(
                    """
                    SELECT * FROM catalog
                    WHERE normalized_name LIKE ?
                    ORDER BY use_count DESC, last_used_at DESC
                    """,
                    (f"%{needle}%",),
                ).fetchall()
            else:
                rows = self.conn.execute(
                    "SELECT * FROM catalog ORDER BY use_count DESC, last_used_at DESC"
                ).fetchall()
            return [row_to_catalog(r) for r in rows]

    def create_catalog_entry(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen tételtörzs adatok.")
        raw_name = payload.get("name")
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "A tétel neve nem lehet üres.")
        name = raw_name.strip()
        normalized = normalize_for_search(name)

        default_category = normalize_category(payload.get("defaultCategory"))
        default_unit = normalize_unit(payload.get("defaultUnit"))
        ts = now_iso()
        new_id = generate_id("cat")

        with self.lock:
            dup = self.conn.execute(
                "SELECT id FROM catalog WHERE normalized_name = ?",
                (normalized,),
            ).fetchone()
            if dup is not None:
                raise ApiError(HTTPStatus.CONFLICT, "Már létezik ilyen nevű tétel a tételtörzsben.")
            default_store_id = self._valid_store_id_locked(payload.get("defaultStoreId"))
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO catalog (
                        id, name, normalized_name, default_category, default_unit,
                        default_store_id, use_count, last_used_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                    """,
                    (
                        new_id,
                        name,
                        normalized,
                        default_category,
                        default_unit,
                        default_store_id,
                        ts,
                        ts,
                        ts,
                    ),
                )
            row = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (new_id,)).fetchone()
        return row_to_catalog(row)

    def update_catalog_entry(self, entry_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen módosítási adatok.")

        with self.lock:
            existing = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (entry_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A tételtörzs-bejegyzés nem található.")

            next_name = existing["name"]
            next_normalized = existing["normalized_name"]
            if "name" in payload:
                raw_name = payload.get("name")
                if not isinstance(raw_name, str) or not raw_name.strip():
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A tétel neve nem lehet üres.")
                next_name = raw_name.strip()
                next_normalized = normalize_for_search(next_name)
                dup = self.conn.execute(
                    "SELECT id FROM catalog WHERE normalized_name = ? AND id != ?",
                    (next_normalized, entry_id),
                ).fetchone()
                if dup is not None:
                    raise ApiError(HTTPStatus.CONFLICT, "Már létezik ilyen nevű tétel a tételtörzsben.")

            next_category = (
                normalize_category(payload.get("defaultCategory"))
                if "defaultCategory" in payload
                else existing["default_category"]
            )
            next_unit = (
                normalize_unit(payload.get("defaultUnit"))
                if "defaultUnit" in payload
                else existing["default_unit"]
            )
            next_store_id = (
                self._valid_store_id_locked(payload.get("defaultStoreId"))
                if "defaultStoreId" in payload
                else existing["default_store_id"]
            )
            ts = now_iso()

            with self.conn:
                self.conn.execute(
                    """
                    UPDATE catalog
                    SET name = ?, normalized_name = ?, default_category = ?, default_unit = ?,
                        default_store_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        next_name,
                        next_normalized,
                        next_category,
                        next_unit,
                        next_store_id,
                        ts,
                        entry_id,
                    ),
                )
            row = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (entry_id,)).fetchone()
        return row_to_catalog(row)

    def delete_catalog_entry(self, entry_id: str) -> dict[str, Any]:
        with self.lock:
            existing = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (entry_id,)).fetchone()
            if existing is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A tételtörzs-bejegyzés nem található.")
            with self.conn:
                self.conn.execute("DELETE FROM catalog WHERE id = ?", (entry_id,))
        return {"ok": True, "deleted": row_to_catalog(existing)}

    def clear_catalog(self) -> dict[str, Any]:
        with self.lock:
            with self.conn:
                row = self.conn.execute("SELECT COUNT(*) AS cnt FROM catalog").fetchone()
                removed = int(row["cnt"]) if row else 0
                self.conn.execute("DELETE FROM catalog")
        return {"ok": True, "removedCount": removed}

    def merge_catalog_entries(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen összevonási adatok.")
        source_id = payload.get("sourceId")
        target_id = payload.get("targetId")
        chosen_name = payload.get("chosenName")
        if not isinstance(source_id, str) or not source_id.strip() or not isinstance(target_id, str) or not target_id.strip():
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen tételtörzs-azonosító.")
        source_id = source_id.strip()
        target_id = target_id.strip()
        if source_id == target_id:
            raise ApiError(HTTPStatus.BAD_REQUEST, "A forrás és a cél bejegyzés nem lehet azonos.")

        with self.lock:
            source = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (source_id,)).fetchone()
            target = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (target_id,)).fetchone()
            if source is None or target is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A kiválasztott bejegyzések egyike nem található.")

            final_name = chosen_name.strip() if isinstance(chosen_name, str) and chosen_name.strip() else target["name"]
            final_normalized = normalize_for_search(final_name)

            dup = self.conn.execute(
                "SELECT id FROM catalog WHERE normalized_name = ? AND id NOT IN (?, ?)",
                (final_normalized, source_id, target_id),
            ).fetchone()
            if dup is not None:
                raise ApiError(HTTPStatus.CONFLICT, "Már létezik egy másik bejegyzés ezen a néven.")

            latest_used = (
                source["last_used_at"]
                if source["last_used_at"] > target["last_used_at"]
                else target["last_used_at"]
            )
            merged_count = int(source["use_count"] or 0) + int(target["use_count"] or 0)
            ts = now_iso()

            with self.conn:
                self.conn.execute("DELETE FROM catalog WHERE id = ?", (source_id,))
                self.conn.execute(
                    """
                    UPDATE catalog
                    SET name = ?, normalized_name = ?, use_count = ?, last_used_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (final_name, final_normalized, merged_count, latest_used, ts, target_id),
                )
            row = self.conn.execute("SELECT * FROM catalog WHERE id = ?", (target_id,)).fetchone()

        return {
            "ok": True,
            "merged": row_to_catalog(row),
            "removedId": source_id,
        }

    # ------------------------------------------------------------------
    # AI Settings & AI Helper Operations
    # ------------------------------------------------------------------

    def get_ai_settings(self, include_secret: bool = False) -> dict[str, Any]:
        with self.lock:
            self._ensure_default_ai_settings_locked()
            row = self.conn.execute("SELECT * FROM ai_settings WHERE id = 'default'").fetchone()

            env_provider = os.environ.get("AI_PROVIDER", "").strip().lower()
            env_base_url = os.environ.get("AI_BASE_URL", "").strip()
            env_api_key = os.environ.get("AI_API_KEY", "").strip()
            env_model = os.environ.get("AI_MODEL", "").strip()

            env_fb_provider = os.environ.get("AI_FALLBACK_PROVIDER", "").strip().lower()
            env_fb_base_url = os.environ.get("AI_FALLBACK_BASE_URL", "").strip()
            env_fb_api_key = os.environ.get("AI_FALLBACK_API_KEY", "").strip()
            env_fb_model = os.environ.get("AI_FALLBACK_MODEL", "").strip()

            env_name = os.environ.get("AI_ASSISTANT_NAME", "").strip()
            env_preset = os.environ.get("AI_PRESET_ID", "").strip()
            env_prompt = os.environ.get("AI_SYSTEM_PROMPT", "").strip()

            row_provider = (row["provider"] or AI_DEFAULT_PROVIDER).strip().lower()
            provider = env_provider if env_provider in AI_VALID_PROVIDERS else (
                row_provider if row_provider in AI_VALID_PROVIDERS else AI_DEFAULT_PROVIDER
            )
            base_url = normalize_base_url(env_base_url) if env_base_url else (row["base_url"] or "")
            if provider == "gemini" and not base_url:
                base_url = GEMINI_OPENAI_BASE_URL
            raw_key = env_api_key if env_api_key else (row["api_key"] or "")
            model = env_model if env_model else (row["model"] or "")

            row_fb_provider = (row["fallback_provider"] or AI_DEFAULT_FALLBACK_PROVIDER).strip().lower()
            fallback_provider = env_fb_provider if env_fb_provider in AI_VALID_PROVIDERS else (
                row_fb_provider if row_fb_provider in AI_VALID_PROVIDERS else AI_DEFAULT_FALLBACK_PROVIDER
            )
            fallback_base_url = (
                normalize_base_url(env_fb_base_url) if env_fb_base_url else (row["fallback_base_url"] or "")
            )
            if fallback_provider == "gemini" and not fallback_base_url:
                fallback_base_url = GEMINI_OPENAI_BASE_URL
            raw_fb_key = env_fb_api_key if env_fb_api_key else (row["fallback_api_key"] or "")
            fallback_model = env_fb_model if env_fb_model else (row["fallback_model"] or "")
            fallback_enabled = bool(row["fallback_enabled"])

            assistant_name = env_name if env_name else (row["assistant_name"] or AI_DEFAULT_ASSISTANT_NAME)
            preset_id = env_preset if env_preset else (row["preset_id"] or AI_DEFAULT_PRESET_ID)
            system_prompt = env_prompt if env_prompt else (row["system_prompt"] or "")

            result: dict[str, Any] = {
                "provider": provider,
                "baseUrl": base_url,
                "hasApiKey": bool(raw_key),
                "apiKeyMasked": mask_api_key(raw_key),
                "model": model,
                "fallbackEnabled": fallback_enabled,
                "fallbackProvider": fallback_provider,
                "fallbackBaseUrl": fallback_base_url,
                "hasFallbackApiKey": bool(raw_fb_key),
                "fallbackApiKeyMasked": mask_api_key(raw_fb_key),
                "fallbackModel": fallback_model,
                "assistantName": assistant_name,
                "presetId": preset_id,
                "systemPrompt": system_prompt,
                "updatedAt": row["updated_at"],
                "envOverrides": {
                    "provider": env_provider in AI_VALID_PROVIDERS,
                    "baseUrl": bool(env_base_url),
                    "apiKey": bool(env_api_key),
                    "model": bool(env_model),
                    "fallbackProvider": env_fb_provider in AI_VALID_PROVIDERS,
                    "fallbackBaseUrl": bool(env_fb_base_url),
                    "fallbackApiKey": bool(env_fb_api_key),
                    "fallbackModel": bool(env_fb_model),
                    "assistantName": bool(env_name),
                    "presetId": bool(env_preset),
                    "systemPrompt": bool(env_prompt),
                },
            }
            if include_secret:
                result["_apiKey"] = raw_key
                result["_fallbackApiKey"] = raw_fb_key
            return result

    def update_ai_settings(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen AI beállítás adatok.")

        with self.lock:
            self._ensure_default_ai_settings_locked()
            existing = self.conn.execute("SELECT * FROM ai_settings WHERE id = 'default'").fetchone()

            next_provider = (existing["provider"] or AI_DEFAULT_PROVIDER).strip().lower()
            if "provider" in payload:
                raw_provider = payload.get("provider")
                if raw_provider is not None and not isinstance(raw_provider, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A provider mezőnek szövegnek kell lennie.")
                cand = raw_provider.strip().lower() if isinstance(raw_provider, str) else ""
                if cand:
                    if cand not in AI_VALID_PROVIDERS:
                        raise ApiError(HTTPStatus.BAD_REQUEST, "A provider csak 'openai' vagy 'gemini' lehet.")
                    next_provider = cand

            next_base_url = existing["base_url"]
            if "baseUrl" in payload:
                raw_url = payload.get("baseUrl")
                if raw_url is not None and not isinstance(raw_url, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A baseUrl mezőnek szövegnek kell lennie.")
                next_base_url = normalize_base_url(raw_url)

            next_api_key = existing["api_key"]
            clear_key = payload.get("clearApiKey")
            if clear_key is not None and not isinstance(clear_key, bool):
                raise ApiError(HTTPStatus.BAD_REQUEST, "A clearApiKey mezőnek logikai értéknek kell lennie.")
            if clear_key is True:
                next_api_key = ""
            elif "apiKey" in payload:
                raw_key = payload.get("apiKey")
                if raw_key is not None and not isinstance(raw_key, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Az apiKey mezőnek szövegnek kell lennie.")
                if isinstance(raw_key, str) and raw_key.strip():
                    next_api_key = raw_key.strip()

            next_model = existing["model"]
            if "model" in payload:
                raw_model = payload.get("model")
                if raw_model is not None and not isinstance(raw_model, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A model mezőnek szövegnek kell lennie.")
                next_model = raw_model.strip() if isinstance(raw_model, str) else ""

            next_fb_enabled = int(bool(existing["fallback_enabled"]))
            if "fallbackEnabled" in payload:
                raw_fb_enabled = payload.get("fallbackEnabled")
                if not isinstance(raw_fb_enabled, bool):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A fallbackEnabled mezőnek logikai értéknek kell lennie.")
                next_fb_enabled = 1 if raw_fb_enabled else 0

            next_fb_provider = (existing["fallback_provider"] or AI_DEFAULT_FALLBACK_PROVIDER).strip().lower()
            if "fallbackProvider" in payload:
                raw_fb_provider = payload.get("fallbackProvider")
                if raw_fb_provider is not None and not isinstance(raw_fb_provider, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A fallbackProvider mezőnek szövegnek kell lennie.")
                cand_fb = raw_fb_provider.strip().lower() if isinstance(raw_fb_provider, str) else ""
                if cand_fb:
                    if cand_fb not in AI_VALID_PROVIDERS:
                        raise ApiError(
                            HTTPStatus.BAD_REQUEST, "A fallbackProvider csak 'openai' vagy 'gemini' lehet."
                        )
                    next_fb_provider = cand_fb

            next_fb_base_url = existing["fallback_base_url"]
            if "fallbackBaseUrl" in payload:
                raw_fb_url = payload.get("fallbackBaseUrl")
                if raw_fb_url is not None and not isinstance(raw_fb_url, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A fallbackBaseUrl mezőnek szövegnek kell lennie.")
                next_fb_base_url = normalize_base_url(raw_fb_url)

            next_fb_api_key = existing["fallback_api_key"]
            clear_fb_key = payload.get("clearFallbackApiKey")
            if clear_fb_key is not None and not isinstance(clear_fb_key, bool):
                raise ApiError(
                    HTTPStatus.BAD_REQUEST, "A clearFallbackApiKey mezőnek logikai értéknek kell lennie."
                )
            if clear_fb_key is True:
                next_fb_api_key = ""
            elif "fallbackApiKey" in payload:
                raw_fb_key = payload.get("fallbackApiKey")
                if raw_fb_key is not None and not isinstance(raw_fb_key, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A fallbackApiKey mezőnek szövegnek kell lennie.")
                if isinstance(raw_fb_key, str) and raw_fb_key.strip():
                    next_fb_api_key = raw_fb_key.strip()

            next_fb_model = existing["fallback_model"]
            if "fallbackModel" in payload:
                raw_fb_model = payload.get("fallbackModel")
                if raw_fb_model is not None and not isinstance(raw_fb_model, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A fallbackModel mezőnek szövegnek kell lennie.")
                next_fb_model = raw_fb_model.strip() if isinstance(raw_fb_model, str) else ""

            next_name = existing["assistant_name"]
            if "assistantName" in payload:
                raw_name = payload.get("assistantName")
                if raw_name is not None and not isinstance(raw_name, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Az assistantName mezőnek szövegnek kell lennie.")
                trimmed = raw_name.strip() if isinstance(raw_name, str) else ""
                next_name = trimmed or AI_DEFAULT_ASSISTANT_NAME

            next_preset = existing["preset_id"]
            if "presetId" in payload:
                raw_preset = payload.get("presetId")
                if raw_preset is not None and not isinstance(raw_preset, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A presetId mezőnek szövegnek kell lennie.")
                trimmed_preset = raw_preset.strip() if isinstance(raw_preset, str) else ""
                next_preset = trimmed_preset or AI_DEFAULT_PRESET_ID

            next_prompt = existing["system_prompt"]
            if "systemPrompt" in payload:
                raw_prompt = payload.get("systemPrompt")
                if raw_prompt is not None and not isinstance(raw_prompt, str):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "A systemPrompt mezőnek szövegnek kell lennie.")
                next_prompt = raw_prompt if isinstance(raw_prompt, str) else ""

            ts = now_iso()
            with self.conn:
                self.conn.execute(
                    """
                    UPDATE ai_settings
                    SET provider = ?, base_url = ?, api_key = ?, model = ?,
                        fallback_enabled = ?, fallback_provider = ?, fallback_base_url = ?,
                        fallback_api_key = ?, fallback_model = ?,
                        assistant_name = ?, preset_id = ?, system_prompt = ?, updated_at = ?
                    WHERE id = 'default'
                    """,
                    (
                        next_provider,
                        next_base_url,
                        next_api_key,
                        next_model,
                        next_fb_enabled,
                        next_fb_provider,
                        next_fb_base_url,
                        next_fb_api_key,
                        next_fb_model,
                        next_name,
                        next_preset,
                        next_prompt,
                        ts,
                    ),
                )
        return self.get_ai_settings(include_secret=False)

    def _resolve_store_id_locked(self, store_id: Any = None, store_name: Any = None) -> str:
        if isinstance(store_id, str) and store_id.strip():
            candidate = store_id.strip()
            row = self.conn.execute("SELECT id FROM stores WHERE id = ?", (candidate,)).fetchone()
            if row is not None:
                return row["id"]
        if isinstance(store_name, str) and store_name.strip():
            needle = normalize_for_search(store_name)
            rows = self.conn.execute("SELECT id, name FROM stores").fetchall()
            for r in rows:
                if normalize_for_search(r["name"]) == needle:
                    return r["id"]
        return ANY_STORE_ID

    def resolve_store_id(self, store_id: Any = None, store_name: Any = None) -> str:
        with self.lock:
            return self._resolve_store_id_locked(store_id, store_name)

    def get_lists_with_counts(self) -> list[dict[str, Any]]:
        with self.lock:
            rows = self.conn.execute(
                """
                SELECT l.*, COUNT(i.id) AS item_count
                FROM lists l
                LEFT JOIN items i ON i.list_id = l.id
                GROUP BY l.id
                ORDER BY l.created_at ASC
                """
            ).fetchall()
            result: list[dict[str, Any]] = []
            for r in rows:
                d = row_to_list(r)
                d["itemCount"] = int(r["item_count"] or 0)
                result.append(d)
            return result

    def add_items_bulk(
        self,
        list_id: str | None,
        items: list[dict[str, Any]],
        fallback_list_id: str | None = None,
    ) -> dict[str, Any]:
        if not isinstance(items, list) or not items:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Legalább egy tétel megadása kötelező.")

        ts = now_iso()
        with self.lock:
            target_list_row = None
            if isinstance(list_id, str) and list_id.strip():
                target_list_row = self.conn.execute(
                    "SELECT * FROM lists WHERE id = ?", (list_id.strip(),)
                ).fetchone()
            if target_list_row is None and isinstance(fallback_list_id, str) and fallback_list_id.strip():
                target_list_row = self.conn.execute(
                    "SELECT * FROM lists WHERE id = ?", (fallback_list_id.strip(),)
                ).fetchone()
            if target_list_row is None:
                target_list_row = self.conn.execute(
                    "SELECT * FROM lists WHERE archived = 0 ORDER BY created_at ASC LIMIT 1"
                ).fetchone()
            if target_list_row is None:
                target_list_row = self.conn.execute(
                    "SELECT * FROM lists ORDER BY created_at ASC LIMIT 1"
                ).fetchone()
            if target_list_row is None:
                raise ApiError(
                    HTTPStatus.BAD_REQUEST,
                    "Nincs elérhető bevásárlólista. Hozz létre egy listát először.",
                )

            resolved_list_id = target_list_row["id"]
            created_items: list[dict[str, Any]] = []

            with self.conn:
                for raw_it in items:
                    if not isinstance(raw_it, dict):
                        continue
                    raw_name = raw_it.get("name")
                    if not isinstance(raw_name, str) or not raw_name.strip():
                        continue
                    name = raw_name.strip()

                    raw_qty = raw_it.get("quantity")
                    if raw_qty is None or raw_qty == "":
                        qty = 1.0
                    else:
                        parsed_qty = parse_number(raw_qty)
                        qty = parsed_qty if (parsed_qty is not None and parsed_qty > 0) else 1.0

                    raw_price = raw_it.get("estimatedPrice")
                    if raw_price is None or (isinstance(raw_price, str) and not raw_price.strip()):
                        price = 0.0
                    else:
                        parsed_price = parse_number(raw_price)
                        price = parsed_price if (parsed_price is not None and parsed_price >= 0) else 0.0

                    unit = normalize_unit(raw_it.get("unit"))
                    category = normalize_category(raw_it.get("category"))
                    store_id = self._resolve_store_id_locked(
                        raw_it.get("storeId"), raw_it.get("storeName")
                    )
                    new_id = generate_id("item")

                    self.conn.execute(
                        """
                        INSERT INTO items (
                            id, list_id, name, quantity, unit, category, store_id,
                            estimated_price, purchased, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                        """,
                        (new_id, resolved_list_id, name, qty, unit, category, store_id, price, ts, ts),
                    )
                    self._upsert_catalog_from_item_locked(name, category, unit, store_id, ts, ts)
                    row = self.conn.execute("SELECT * FROM items WHERE id = ?", (new_id,)).fetchone()
                    if row is not None:
                        created_items.append(row_to_item(row))

                if not created_items:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Nem sikerült érvényes tételt feldolgozni.")
                self._touch_list_locked(resolved_list_id, ts)

        return {
            "ok": True,
            "list": row_to_list(target_list_row),
            "items": created_items,
        }

    def clear_purchased_items(self, list_id: str) -> dict[str, Any]:
        with self.lock:
            lst = self.conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
            if lst is None:
                raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")
            ts = now_iso()
            with self.conn:
                cur = self.conn.execute(
                    "DELETE FROM items WHERE list_id = ? AND purchased = 1",
                    (list_id,),
                )
                removed = cur.rowcount if cur.rowcount is not None else 0
                if removed > 0:
                    self._touch_list_locked(list_id, ts)
        return {
            "ok": True,
            "list": row_to_list(lst),
            "removedCount": removed,
        }

    @staticmethod
    def _format_money(amount: float, lang: str = "hu", currency: str | None = None) -> str:
        eff_lang = "en" if isinstance(lang, str) and lang.strip().lower() == "en" else "hu"
        curr = (currency or "HUF").strip().upper()
        if not curr or curr == "FT":
            curr = "HUF"
        is_int = abs(amount - round(amount)) < 1e-9
        if eff_lang == "en":
            num_str = f"{int(round(amount)):,}" if is_int else f"{amount:,.2f}"
            return f"{curr} {num_str}"
        num_str = (
            f"{int(round(amount)):,}".replace(",", " ")
            if is_int
            else f"{amount:,.2f}".replace(",", " ").replace(".", ",")
        )
        suffix = "Ft" if curr == "HUF" else curr
        return f"{num_str} {suffix}"

    @staticmethod
    def _format_huf(amount: float) -> str:
        return Database._format_money(amount, "hu", "HUF")

    def get_summary(
        self,
        list_id: str | None = None,
        lang: str | None = None,
        currency: str | None = None,
    ) -> dict[str, Any]:
        eff_lang = "en" if isinstance(lang, str) and lang.strip().lower() == "en" else "hu"
        eff_currency = currency.strip().upper() if isinstance(currency, str) and currency.strip() else "HUF"
        with self.lock:
            store_rows = self.conn.execute("SELECT id, name, system_key FROM stores").fetchall()
            stores_map = {
                r["id"]: {
                    "name": r["name"],
                    "isAnyStore": bool(r["id"] == ANY_STORE_ID or r["system_key"] == "any"),
                }
                for r in store_rows
            }
            if list_id:
                lst = self.conn.execute("SELECT * FROM lists WHERE id = ?", (list_id,)).fetchone()
                if lst is None:
                    raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")
                rows = self.conn.execute(
                    "SELECT * FROM items WHERE list_id = ?", (list_id,)
                ).fetchall()
                scope_name = lst["name"]
            else:
                rows = self.conn.execute(
                    """
                    SELECT i.* FROM items i
                    JOIN lists l ON l.id = i.list_id
                    WHERE l.archived = 0
                    """
                ).fetchall()
                scope_name = "All active lists" if eff_lang == "en" else "Összes aktív lista"

            total_count = len(rows)
            purchased_count = sum(1 for r in rows if r["purchased"])
            pending_count = total_count - purchased_count

            # Az estimated_price már a teljes tétel ára — SOHA nem szorozzuk quantity-vel!
            pending_total = sum(
                float(r["estimated_price"] or 0)
                for r in rows
                if not r["purchased"]
            )
            purchased_total = sum(
                float(r["estimated_price"] or 0)
                for r in rows
                if r["purchased"]
            )
            grand_total = pending_total + purchased_total
            missing_price_pending_count = sum(
                1
                for r in rows
                if not r["purchased"] and float(r["estimated_price"] or 0) <= 0
            )
            is_lower_bound = missing_price_pending_count > 0

            by_store_map: dict[str, dict[str, Any]] = {}
            by_category: dict[str, dict[str, Any]] = {}
            zero_formatted = self._format_money(0.0, eff_lang, eff_currency)
            for r in rows:
                sid = r["store_id"]
                st_meta = stores_map.get(sid, {"name": sid, "isAnyStore": sid == ANY_STORE_ID})
                is_any = bool(st_meta["isAnyStore"])
                store_display_name = ("Anywhere" if eff_lang == "en" else "Bárhol") if is_any else st_meta["name"]
                st_entry = by_store_map.setdefault(
                    sid,
                    {
                        "storeId": sid,
                        "storeName": store_display_name,
                        "isAnyStore": is_any,
                        "totalCount": 0,
                        "pendingCount": 0,
                        "purchasedCount": 0,
                        "pendingTotal": 0.0,
                        "missingPricePendingCount": 0,
                        "pendingTotalFormatted": zero_formatted,
                        "pendingItems": [],
                    },
                )
                price_val = float(r["estimated_price"] or 0)
                st_entry["totalCount"] += 1
                if r["purchased"]:
                    st_entry["purchasedCount"] += 1
                else:
                    st_entry["pendingCount"] += 1
                    st_entry["pendingTotal"] += price_val
                    if price_val <= 0:
                        st_entry["missingPricePendingCount"] += 1
                    st_entry["pendingItems"].append(
                        {
                            "name": r["name"],
                            "quantity": float(r["quantity"]),
                            "unit": r["unit"],
                            "estimatedPrice": price_val,
                        }
                    )

                cid = r["category"]
                cat_entry = by_category.setdefault(cid, {"category": cid, "count": 0, "estimatedTotal": 0.0})
                cat_entry["count"] += 1
                cat_entry["estimatedTotal"] += price_val

            for st_entry in by_store_map.values():
                st_entry["pendingTotalFormatted"] = self._format_money(
                    st_entry["pendingTotal"], eff_lang, eff_currency
                )

            by_store = sorted(
                by_store_map.values(),
                key=lambda s: (1 if s["isAnyStore"] else 0, str(s["storeName"]).lower()),
            )

            pending_total_hu = self._format_money(pending_total, "hu", eff_currency)
            pending_total_en = self._format_money(pending_total, "en", eff_currency)
            pending_total_formatted = pending_total_en if eff_lang == "en" else pending_total_hu

            closing_summary_hu = (
                f"Összesen {total_count} tétel került fel. "
                f"Becsült végösszeg: {pending_total_hu}. "
                f"Ár nélküli tételek: {missing_price_pending_count} db."
            )
            if is_lower_bound:
                closing_summary_hu += " A végösszeg alsó becslés."

            closing_summary_en = (
                f"Added {total_count} items in total. "
                f"Estimated total: {pending_total_en}. "
                f"Items without a price: {missing_price_pending_count}."
            )
            if is_lower_bound:
                closing_summary_en += " The total is a lower-bound estimate."

            closing_summary = closing_summary_en if eff_lang == "en" else closing_summary_hu

            if purchased_count > 0 and pending_count > 0:
                if eff_lang == "en":
                    pending_closing_summary = (
                        f"Remaining to buy: {pending_count} items. "
                        f"Estimated total: {pending_total_en}. "
                        f"Items without a price: {missing_price_pending_count}."
                    )
                    if is_lower_bound:
                        pending_closing_summary += " The total is a lower-bound estimate."
                    note = "pendingTotal and pendingTotalFormatted include only unpurchased items."
                else:
                    pending_closing_summary = (
                        f"Még megvásárolandó: {pending_count} tétel. "
                        f"Becsült végösszeg: {pending_total_hu}. "
                        f"Ár nélküli tételek: {missing_price_pending_count} db."
                    )
                    if is_lower_bound:
                        pending_closing_summary += " A végösszeg alsó becslés."
                    note = "A pendingTotal és pendingTotalFormatted kizárólag a még megvásárolandó tételek összegét tartalmazza."
            else:
                pending_closing_summary = closing_summary
                note = None

        result: dict[str, Any] = {
            "scope": scope_name,
            "listId": list_id,
            "lang": eff_lang,
            "currency": eff_currency,
            "totalCount": total_count,
            "pendingCount": pending_count,
            "purchasedCount": purchased_count,
            "pendingTotal": pending_total,
            "purchasedTotal": purchased_total,
            "grandTotal": grand_total,
            "missingPricePendingCount": missing_price_pending_count,
            "isLowerBound": is_lower_bound,
            "pendingTotalFormatted": pending_total_formatted,
            "closingSummary": closing_summary,
            "closingSummaryHu": closing_summary_hu,
            "closingSummaryEn": closing_summary_en,
            "pendingClosingSummary": pending_closing_summary,
            "byStore": by_store,
            "byCategory": list(by_category.values()),
        }
        if note is not None:
            result["note"] = note
        return result


# ======================================================================
# PDF Szövegkinyerő (tiszta Python stdlib)
# ======================================================================


def _decode_pdf_bytes(raw: bytes) -> str:
    if not raw:
        return ""
    if raw.startswith(b"\xfe\xff"):
        return raw[2:].decode("utf-16-be", errors="replace")
    if raw.startswith(b"\xff\xfe"):
        return raw[2:].decode("utf-16-le", errors="replace")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("cp1250", errors="replace")


def _unescape_pdf_literal(raw: bytes) -> bytes:
    out = bytearray()
    i = 0
    n = len(raw)
    escapes = {
        ord("n"): ord("\n"),
        ord("r"): ord("\r"),
        ord("t"): ord("\t"),
        ord("b"): ord("\b"),
        ord("f"): ord("\f"),
        ord("("): ord("("),
        ord(")"): ord(")"),
        ord("\\"): ord("\\"),
    }
    while i < n:
        ch = raw[i]
        if ch == 92 and i + 1 < n:  # backslash
            nxt = raw[i + 1]
            if nxt in escapes:
                out.append(escapes[nxt])
                i += 2
                continue
            if nxt in (10, 13):  # line continuation
                i += 2
                if nxt == 13 and i < n and raw[i] == 10:
                    i += 1
                continue
            if 48 <= nxt <= 55:  # octal \ddd
                oct_digits = bytes([nxt])
                j = i + 2
                while j < n and len(oct_digits) < 3 and 48 <= raw[j] <= 55:
                    oct_digits += bytes([raw[j]])
                    j += 1
                out.append(int(oct_digits, 8) & 0xFF)
                i = j
                continue
        out.append(ch)
        i += 1
    return bytes(out)


def _extract_pdf_text_from_chunk(chunk: bytes) -> list[str]:
    parts: list[str] = []
    for bt_match in re.finditer(rb"\bBT\b(.*?)\bET\b", chunk, re.DOTALL):
        block = bt_match.group(1)
        i = 0
        n = len(block)
        block_tokens: list[str] = []
        while i < n:
            ch = block[i]
            if ch == 40:  # '(' literal string
                depth = 1
                i += 1
                start = i
                while i < n and depth > 0:
                    if block[i] == 92:  # backslash escape
                        i += 2
                        continue
                    if block[i] == 40:
                        depth += 1
                    elif block[i] == 41:
                        depth -= 1
                        if depth == 0:
                            break
                    i += 1
                raw_str = _unescape_pdf_literal(block[start:i])
                text = _decode_pdf_bytes(raw_str)
                if text:
                    block_tokens.append(text)
                i += 1
                continue
            if ch == 60 and i + 1 < n and block[i + 1] != 60:  # '<' hex string (not '<<')
                end = block.find(b">", i + 1)
                if end != -1:
                    hex_clean = re.sub(rb"\s+", b"", block[i + 1 : end])
                    if len(hex_clean) % 2 == 1:
                        hex_clean += b"0"
                    try:
                        raw_hex = bytes.fromhex(hex_clean.decode("ascii"))
                        text = _decode_pdf_bytes(raw_hex)
                        if text:
                            block_tokens.append(text)
                    except ValueError:
                        pass
                    i = end + 1
                    continue
            # Line break / positioning operators
            if block[i : i + 2] in (b"T*", b"Td", b"TD", b"Tm"):
                if block_tokens and not block_tokens[-1].endswith((" ", "\n")):
                    block_tokens.append(" ")
                i += 2
                continue
            i += 1
        joined = "".join(block_tokens).strip()
        if joined:
            parts.append(joined)
    return parts


def extract_pdf_text(pdf_bytes: bytes) -> str:
    """Kinyeri a szöveget PDF streamekből tiszta Python stdlib segítségével."""
    collected: list[str] = []
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\n?endstream", pdf_bytes, re.DOTALL):
        raw_stream = m.group(1)
        decompressed: bytes | None = None
        for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS):
            try:
                decompressor = zlib.decompressobj(wbits)
                decompressed = decompressor.decompress(raw_stream, 2 * 1024 * 1024)
                break
            except zlib.error:
                continue
        candidate = decompressed if decompressed is not None else raw_stream
        if b"BT" in candidate:
            collected.extend(_extract_pdf_text_from_chunk(candidate))

    if not collected and b"BT" in pdf_bytes:
        collected.extend(_extract_pdf_text_from_chunk(pdf_bytes))

    text = "\n".join(collected)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _is_meaningful_pdf_text(text: str) -> bool:
    if not text:
        return False
    alnum_count = sum(1 for ch in text if ch.isalnum())
    return alnum_count >= 15


# ======================================================================
# Jóváhagyásra váró AI törlési műveletek (TTL-es in-memory tároló)
# ======================================================================

PENDING_AI_LOCK = threading.Lock()
PENDING_AI_ACTIONS: dict[str, dict[str, Any]] = {}


def _purge_expired_pending_locked(now_ts: float) -> None:
    expired = [k for k, v in PENDING_AI_ACTIONS.items() if v["expiresAt"] <= now_ts]
    for k in expired:
        del PENDING_AI_ACTIONS[k]


def _queue_pending_action(
    tool_name: str,
    title: str,
    description: str,
    action_type: str,
    params: dict[str, Any],
    *,
    title_en: str = "",
    description_en: str = "",
) -> dict[str, str]:
    token = str(uuid.uuid4())
    now_ts = time.time()
    eff_title_en = title_en or title
    eff_desc_en = description_en or description
    with PENDING_AI_LOCK:
        _purge_expired_pending_locked(now_ts)
        PENDING_AI_ACTIONS[token] = {
            "token": token,
            "toolName": tool_name,
            "title": title,
            "titleEn": eff_title_en,
            "description": description,
            "descriptionEn": eff_desc_en,
            "actionType": action_type,
            "params": params,
            "expiresAt": now_ts + AI_PENDING_TTL_SECONDS,
        }
    return {
        "token": token,
        "toolName": tool_name,
        "title": title,
        "titleEn": eff_title_en,
        "description": description,
        "descriptionEn": eff_desc_en,
    }


def _pop_pending_action(token: str) -> dict[str, Any] | None:
    now_ts = time.time()
    with PENDING_AI_LOCK:
        _purge_expired_pending_locked(now_ts)
        return PENDING_AI_ACTIONS.pop(token, None)


# ======================================================================
# OpenAI-kompatibilis kliens és tool calling motor
# ======================================================================


def _validate_http_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            "Érvénytelen AI végpont URL. Csak http:// vagy https:// cím használható.",
        )


def _has_version_suffix(base_url: str) -> bool:
    return bool(re.search(r"/v\d+(?:[a-z0-9._-]*)?$", base_url.lower()))


def _format_http_error_message(status: int, body_bytes: bytes) -> str:
    detail = ""
    if body_bytes:
        try:
            parsed = json.loads(body_bytes.decode("utf-8", errors="replace"))
            if isinstance(parsed, dict):
                err = parsed.get("error")
                if isinstance(err, dict) and isinstance(err.get("message"), str):
                    detail = err["message"].strip()
                elif isinstance(err, str):
                    detail = err.strip()
                elif isinstance(parsed.get("message"), str):
                    detail = parsed["message"].strip()
        except (ValueError, TypeError):
            detail = body_bytes.decode("utf-8", errors="replace").strip()[:300]
    if detail:
        return f"Az AI szolgáltató hibát adott vissza (HTTP {status}): {detail}"
    return f"Az AI szolgáltató hibát adott vissza (HTTP {status})."


def _http_json_request(
    url: str,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    payload: dict[str, Any] | None = None,
    timeout: int = 30,
) -> Any:
    req_headers = {
        "Accept": "application/json",
        "User-Agent": "Bevasarlolista-AI/1.0",
    }
    if headers:
        req_headers.update(headers)
    data: bytes | None = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req_headers["Content-Type"] = "application/json; charset=utf-8"

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        err_body = b""
        try:
            err_body = exc.read()
        except Exception:  # noqa: BLE001
            pass
        raise ApiError(
            HTTPStatus.BAD_GATEWAY if exc.code >= 500 else HTTPStatus.BAD_REQUEST,
            _format_http_error_message(exc.code, err_body),
            upstream_status=exc.code,
        ) from exc
    except (TimeoutError, socket.timeout) as exc:
        raise ApiError(
            HTTPStatus.GATEWAY_TIMEOUT,
            "Az AI szolgáltató válasza időtúllépés miatt megszakadt.",
            is_timeout=True,
        ) from exc
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, (TimeoutError, socket.timeout)):
            raise ApiError(
                HTTPStatus.GATEWAY_TIMEOUT,
                "Az AI szolgáltató válasza időtúllépés miatt megszakadt.",
                is_timeout=True,
            ) from exc
        raise ApiError(
            HTTPStatus.BAD_GATEWAY,
            f"Nem sikerült kapcsolódni az AI szolgáltatóhoz: {exc.reason}",
            is_connection_error=True,
        ) from exc

    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ApiError(
            HTTPStatus.BAD_GATEWAY,
            "Az AI szolgáltató érvénytelen JSON választ küldött.",
        ) from exc


def _call_openai_endpoint(
    base_url: str,
    suffix: str,
    method: str,
    api_key: str,
    payload: dict[str, Any] | None,
    timeout: int,
) -> tuple[Any, str]:
    normalized_base = normalize_base_url(base_url)
    _validate_http_url(normalized_base)
    headers: dict[str, str] = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    primary_url = f"{normalized_base}/{suffix.lstrip('/')}"
    try:
        data = _http_json_request(primary_url, method=method, headers=headers, payload=payload, timeout=timeout)
        return data, normalized_base
    except ApiError as first_err:
        # Ha a baseUrl nem tartalmaz verzió útvonalat (pl. /v1) és 404-et kaptunk, próbáljuk /v1-gyel
        if "HTTP 404" in first_err.message and not _has_version_suffix(normalized_base):
            v1_base = f"{normalized_base}/v1"
            v1_url = f"{v1_base}/{suffix.lstrip('/')}"
            data = _http_json_request(v1_url, method=method, headers=headers, payload=payload, timeout=timeout)
            return data, v1_base
        raise


def ai_list_models(db: Database, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kérés.")

    saved = db.get_ai_settings(include_secret=True)
    target = str(payload.get("target") or "primary").strip().lower()
    is_fallback_target = target == "fallback"

    raw_provider = payload.get("provider")
    if raw_provider is not None and not isinstance(raw_provider, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, "A provider mezőnek szövegnek kell lennie.")
    provider = (
        raw_provider.strip().lower()
        if isinstance(raw_provider, str) and raw_provider.strip()
        else (saved["fallbackProvider"] if is_fallback_target else saved["provider"])
    )
    if provider not in AI_VALID_PROVIDERS:
        raise ApiError(HTTPStatus.BAD_REQUEST, "A provider csak 'openai' vagy 'gemini' lehet.")

    raw_base = payload.get("baseUrl")
    if raw_base is not None and not isinstance(raw_base, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, "A baseUrl mezőnek szövegnek kell lennie.")
    if isinstance(raw_base, str) and raw_base.strip():
        base_url = normalize_base_url(raw_base)
    elif provider == "gemini":
        base_url = GEMINI_OPENAI_BASE_URL
    else:
        base_url = saved["fallbackBaseUrl"] if is_fallback_target else saved["baseUrl"]

    raw_key = payload.get("apiKey")
    if raw_key is not None and not isinstance(raw_key, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Az apiKey mezőnek szövegnek kell lennie.")
    if isinstance(raw_key, str) and raw_key.strip():
        api_key = raw_key.strip()
    else:
        api_key = saved["_fallbackApiKey"] if is_fallback_target else saved["_apiKey"]

    if not base_url:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Add meg az AI API alap URL-jét (baseUrl) először.")

    lang = str(payload.get("lang") or "hu").strip().lower()
    if not api_key and not _is_local_ai_url(base_url):
        err_msg = (
            "No API key configured. Please add it in AI settings or set AI_API_KEY in .env."
            if lang == "en"
            else "Nincs beállítva API kulcs. Add meg az AI beállításokban vagy a .env fájlban (AI_API_KEY)."
        )
        raise ApiError(HTTPStatus.BAD_REQUEST, err_msg)

    data, resolved_base = _call_openai_endpoint(
        base_url=base_url,
        suffix="models",
        method="GET",
        api_key=api_key,
        payload=None,
        timeout=AI_MODELS_TIMEOUT_SECONDS,
    )

    raw_models = data.get("data") if isinstance(data, dict) else None
    if raw_models is None and isinstance(data, list):
        raw_models = data
    if not isinstance(raw_models, list):
        raise ApiError(HTTPStatus.BAD_GATEWAY, "A szolgáltató válaszában nem található modell lista.")

    models: list[dict[str, str]] = []
    for m in raw_models:
        if isinstance(m, dict) and isinstance(m.get("id"), str) and m["id"].strip():
            models.append(
                {
                    "id": m["id"].strip(),
                    "ownedBy": str(m.get("owned_by") or ""),
                }
            )
    models.sort(key=lambda x: x["id"].lower())
    return {
        "ok": True,
        "models": models,
        "resolvedBaseUrl": resolved_base,
    }


AI_TOOLS: list[dict[str, Any]] = [
    # Olvasó eszközök
    {
        "type": "function",
        "function": {
            "name": "list_all_lists",
            "description": "Lekéri az összes bevásárlólistát (aktív és archivált) a tételszámokkal együtt.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_list_items",
            "description": "Lekéri egy adott bevásárlólista összes tételét.",
            "parameters": {
                "type": "object",
                "properties": {"listId": {"type": "string", "description": "A lista azonosítója."}},
                "required": ["listId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_stores",
            "description": "Lekéri az összes elérhető üzletet.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_catalog",
            "description": "Keres a tételtörzsben (korábbi tételek, alapértelmezett kategória, egység, üzlet).",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string", "description": "Keresési kifejezés."}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_summary",
            "description": "Összesítést ad egy listáról vagy az összes aktív listáról (tételek száma, becsült költség üzletenként és kategóriánként).",
            "parameters": {
                "type": "object",
                "properties": {
                    "listId": {"type": "string", "description": "Opcionális lista azonosító."},
                    "lang": {"type": "string", "description": "Opcionális nyelv ('hu' vagy 'en')."},
                    "currency": {"type": "string", "description": "Opcionális pénznem (pl. 'HUF', 'EUR')."},
                },
                "required": [],
            },
        },
    },
    # Író eszközök
    {
        "type": "function",
        "function": {
            "name": "create_list",
            "description": "Új bevásárlólistát hoz létre.",
            "parameters": {
                "type": "object",
                "properties": {"name": {"type": "string", "description": "Az új lista neve."}},
                "required": ["name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "rename_list",
            "description": "Átnevez egy meglévő bevásárlólistát.",
            "parameters": {
                "type": "object",
                "properties": {
                    "listId": {"type": "string", "description": "A lista azonosítója."},
                    "name": {"type": "string", "description": "Az új név."},
                },
                "required": ["listId", "name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "archive_list",
            "description": "Archivál egy bevásárlólistát.",
            "parameters": {
                "type": "object",
                "properties": {"listId": {"type": "string", "description": "A lista azonosítója."}},
                "required": ["listId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "unarchive_list",
            "description": "Visszaállít egy archivált bevásárlólistát.",
            "parameters": {
                "type": "object",
                "properties": {"listId": {"type": "string", "description": "A lista azonosítója."}},
                "required": ["listId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "duplicate_list",
            "description": "Lemásol egy meglévő listát a tételeivel együtt.",
            "parameters": {
                "type": "object",
                "properties": {
                    "listId": {"type": "string", "description": "A forrás lista azonosítója."},
                    "newName": {"type": "string", "description": "Opcionális új név."},
                },
                "required": ["listId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_items",
            "description": "Egyszerre egy vagy több tételt ad hozzá egy bevásárlólistához, és frissíti a tételtörzset.",
            "parameters": {
                "type": "object",
                "properties": {
                    "listId": {
                        "type": "string",
                        "description": "Opcionális cél lista azonosító; ha nincs megadva, az aktív listát használja.",
                    },
                    "items": {
                        "type": "array",
                        "description": "A felveendő tételek listája.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "quantity": {"type": "number"},
                                "unit": {"type": "string"},
                                "category": {"type": "string"},
                                "storeId": {"type": "string"},
                                "storeName": {"type": "string"},
                                "estimatedPrice": {"type": "number"},
                            },
                            "required": ["name"],
                        },
                    },
                },
                "required": ["items"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_item",
            "description": "Módosít egy meglévő tételt (név, mennyiség, egység, kategória, üzlet, becsült ár, megvásárolva állapot).",
            "parameters": {
                "type": "object",
                "properties": {
                    "itemId": {"type": "string", "description": "A tétel azonosítója."},
                    "patch": {
                        "type": "object",
                        "description": "Módosítandó mezők.",
                        "properties": {
                            "listId": {"type": "string"},
                            "name": {"type": "string"},
                            "quantity": {"type": "number"},
                            "unit": {"type": "string"},
                            "category": {"type": "string"},
                            "storeId": {"type": "string"},
                            "storeName": {"type": "string"},
                            "estimatedPrice": {"type": "number"},
                            "purchased": {"type": "boolean"},
                        },
                    },
                },
                "required": ["itemId", "patch"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "toggle_item_purchased",
            "description": "Átbillenti egy tétel megvásárolva (purchased) állapotát.",
            "parameters": {
                "type": "object",
                "properties": {"itemId": {"type": "string", "description": "A tétel azonosítója."}},
                "required": ["itemId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_store",
            "description": "Új üzletet hoz létre.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Az üzlet neve."},
                    "color": {"type": "string", "description": "Opcionális hex színkód (pl. #22c55e)."},
                },
                "required": ["name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_store",
            "description": "Módosítja egy meglévő üzlet nevét vagy színét.",
            "parameters": {
                "type": "object",
                "properties": {
                    "storeId": {"type": "string", "description": "Az üzlet azonosítója."},
                    "name": {"type": "string"},
                    "color": {"type": "string"},
                },
                "required": ["storeId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_catalog_entry",
            "description": "Új bejegyzést hoz létre a tételtörzsben.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "defaultCategory": {"type": "string"},
                    "defaultUnit": {"type": "string"},
                    "defaultStoreId": {"type": "string"},
                },
                "required": ["name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_catalog_entry",
            "description": "Módosít egy tételtörzs-bejegyzést.",
            "parameters": {
                "type": "object",
                "properties": {
                    "entryId": {"type": "string"},
                    "patch": {
                        "type": "object",
                        "properties": {
                            "name": {"type": "string"},
                            "defaultCategory": {"type": "string"},
                            "defaultUnit": {"type": "string"},
                            "defaultStoreId": {"type": "string"},
                        },
                    },
                },
                "required": ["entryId", "patch"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "merge_catalog_entries",
            "description": "Összevon két tételtörzs-bejegyzést (a forrás törlődik, a cél megmarad).",
            "parameters": {
                "type": "object",
                "properties": {
                    "sourceId": {"type": "string"},
                    "targetId": {"type": "string"},
                    "chosenName": {"type": "string"},
                },
                "required": ["sourceId", "targetId"],
            },
        },
    },
    # Destruktív eszközök (jóváhagyás-kötelesek)
    {
        "type": "function",
        "function": {
            "name": "delete_list",
            "description": "Töröl egy bevásárlólistát (felhasználói jóváhagyást igényel!).",
            "parameters": {
                "type": "object",
                "properties": {"listId": {"type": "string"}},
                "required": ["listId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_item",
            "description": "Töröl egy tételt a listáról (felhasználói jóváhagyást igényel!).",
            "parameters": {
                "type": "object",
                "properties": {"itemId": {"type": "string"}},
                "required": ["itemId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "clear_purchased_items",
            "description": "Törli a már megvásárolt tételeket egy listáról (felhasználói jóváhagyást igényel!).",
            "parameters": {
                "type": "object",
                "properties": {"listId": {"type": "string"}},
                "required": ["listId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_store",
            "description": "Töröl egy üzletet (felhasználói jóváhagyást igényel!).",
            "parameters": {
                "type": "object",
                "properties": {"storeId": {"type": "string"}},
                "required": ["storeId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_catalog_entry",
            "description": "Töröl egy tételtörzs-bejegyzést (felhasználói jóváhagyást igényel!).",
            "parameters": {
                "type": "object",
                "properties": {"entryId": {"type": "string"}},
                "required": ["entryId"],
            },
        },
    },
]


def _strip_data_url_prefix(b64: str) -> str:
    if b64.startswith("data:") and "," in b64:
        return b64.split(",", 1)[1]
    return b64


def _process_ai_attachments(
    conv_messages: list[dict[str, Any]],
    attachments: list[dict[str, Any]],
    warnings: list[str],
) -> None:
    if not attachments:
        return

    # Keressük meg az utolsó user üzenetet
    target_idx: int | None = None
    for idx in range(len(conv_messages) - 1, -1, -1):
        if conv_messages[idx].get("role") == "user":
            target_idx = idx
            break
    if target_idx is None:
        conv_messages.append({"role": "user", "content": ""})
        target_idx = len(conv_messages) - 1

    text_blocks: list[str] = []
    image_parts: list[dict[str, Any]] = []

    for att in attachments:
        if not isinstance(att, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Minden csatolmánynak objektumnak kell lennie.")
        name = att.get("name") if isinstance(att.get("name"), str) and att["name"].strip() else "csatolmany"
        mime = att.get("mimeType").strip().lower() if isinstance(att.get("mimeType"), str) else ""
        ext = Path(name).suffix.lower()
        data_b64 = att.get("dataBase64") if isinstance(att.get("dataBase64"), str) else ""
        text_content = att.get("textContent") if isinstance(att.get("textContent"), str) else None

        is_image = mime in ("image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif") or ext in (
            ".png",
            ".jpg",
            ".jpeg",
            ".webp",
            ".gif",
        )
        is_pdf = mime == "application/pdf" or ext == ".pdf"
        is_text = (
            mime.startswith("text/")
            or mime in ("application/json", "application/csv")
            or ext in (".txt", ".csv", ".md", ".json")
        )

        if is_image:
            if not data_b64:
                warnings.append(f"A(z) „{name}” kép csatolmány üres volt.")
                continue
            norm_mime = "image/jpeg" if mime == "image/jpg" or ext in (".jpg", ".jpeg") else (mime or f"image/{ext.lstrip('.')}")
            clean_b64 = _strip_data_url_prefix(data_b64).strip()
            image_parts.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{norm_mime};base64,{clean_b64}"},
                }
            )
        elif is_pdf:
            if not data_b64:
                warnings.append(f"A(z) „{name}” PDF csatolmány üres volt.")
                continue
            try:
                pdf_bytes = base64.b64decode(_strip_data_url_prefix(data_b64), validate=False)
            except Exception:  # noqa: BLE001
                warnings.append(f"A(z) „{name}” PDF base64 dekódolása sikertelen.")
                continue
            extracted = extract_pdf_text(pdf_bytes)
            if _is_meaningful_pdf_text(extracted):
                if len(extracted) > AI_MAX_TEXT_ATTACHMENT_CHARS:
                    extracted = extracted[:AI_MAX_TEXT_ATTACHMENT_CHARS] + "\n...[csonkolva]..."
                text_blocks.append(f"[PDF csatolmány: {name}]\n{extracted}")
            else:
                note = (
                    f"A(z) „{name}” PDF fájlból nem sikerült értelmes szöveget kinyerni "
                    "(valószínűleg szkennelt vagy képalapú PDF). Képként (PNG/JPG) feltöltve jobban olvasható."
                )
                warnings.append(note)
                text_blocks.append(f"[PDF csatolmány: {name}]\n{note}")
        elif is_text or text_content is not None:
            content = text_content
            if content is None and data_b64:
                try:
                    raw_bytes = base64.b64decode(_strip_data_url_prefix(data_b64), validate=False)
                    content = raw_bytes.decode("utf-8", errors="replace")
                except Exception:  # noqa: BLE001
                    content = ""
            content = content or ""
            if len(content) > AI_MAX_TEXT_ATTACHMENT_CHARS:
                content = content[:AI_MAX_TEXT_ATTACHMENT_CHARS] + "\n...[csonkolva]..."
            text_blocks.append(f"[Szöveges csatolmány: {name}]\n{content}")
        else:
            warnings.append(f"A(z) „{name}” fájltípus ({mime or ext or 'ismeretlen'}) nem támogatott.")

    existing_content = conv_messages[target_idx].get("content", "")
    extra_text = "\n\n".join(text_blocks)

    if image_parts:
        parts: list[dict[str, Any]] = []
        if isinstance(existing_content, list):
            parts.extend(existing_content)
        else:
            base_text = str(existing_content or "").strip()
            if extra_text:
                base_text = f"{base_text}\n\n{extra_text}".strip()
            if base_text:
                parts.append({"type": "text", "text": base_text})
        if isinstance(existing_content, list) and extra_text:
            parts.append({"type": "text", "text": extra_text})
        parts.extend(image_parts)
        conv_messages[target_idx]["content"] = parts
    elif extra_text:
        if isinstance(existing_content, list):
            existing_content.append({"type": "text", "text": extra_text})
        else:
            base_text = str(existing_content or "").strip()
            conv_messages[target_idx]["content"] = f"{base_text}\n\n{extra_text}".strip()


def _build_ai_system_prompt(
    db: Database,
    settings: dict[str, Any],
    active_list_id: str | None,
    lang: str | None = None,
    currency: str | None = None,
) -> str:
    eff_lang = "en" if isinstance(lang, str) and lang.strip().lower() == "en" else "hu"
    assistant_name = settings.get("assistantName") or AI_DEFAULT_ASSISTANT_NAME
    custom_prompt = (settings.get("systemPrompt") or "").strip()
    if not custom_prompt:
        preset_id = settings.get("presetId") or AI_DEFAULT_PRESET_ID
        for p in AI_PROMPT_PRESETS:
            if p["id"] == preset_id:
                custom_prompt = (p.get("systemPromptEn") or p["systemPrompt"]) if eff_lang == "en" else p["systemPrompt"]
                break
        if not custom_prompt:
            p0 = AI_PROMPT_PRESETS[0]
            custom_prompt = (p0.get("systemPromptEn") or p0["systemPrompt"]) if eff_lang == "en" else p0["systemPrompt"]

    lists_summary = db.get_lists_with_counts()
    stores = [{"id": s["id"], "name": s["name"]} for s in db.get_stores()]
    categories = [{"id": c["id"], "label": c["label"]} for c in DEFAULT_CATEGORIES]

    active_list_block = "Nincs aktív lista kiválasztva."
    if active_list_id:
        for lst in lists_summary:
            if lst["id"] == active_list_id:
                active_items = db.get_items(active_list_id)
                compact_items = [
                    {
                        "id": it["id"],
                        "name": it["name"],
                        "qty": it["quantity"],
                        "unit": it["unit"],
                        "cat": it["category"],
                        "storeId": it["storeId"],
                        "price": it["estimatedPrice"],
                        "purchased": it["purchased"],
                    }
                    for it in active_items
                ]
                active_list_block = (
                    f"Aktív lista: {lst['name']} (id={lst['id']})\n"
                    f"Tételek: {json.dumps(compact_items, ensure_ascii=False)}"
                )
                break

    return (
        f"Neved: {assistant_name}\n"
        f"{custom_prompt}\n\n"
        f"Kategóriák (használd a kategória ID-t): {json.dumps(categories, ensure_ascii=False)}\n"
        "Kategória-kiosztási útmutató:\n"
        "- alapelelmiszer: tojás, liszt, cukor, só, rizs, tészta, étolaj, fűszerek, konzerv, paradicsomszósz, hüvelyesek\n"
        "- tejtermek: tej, sajt, túró, kefir, joghurt, vaj, tejföl, tejszín\n"
        "- pekaru: kenyér, kifli, zsemle, péksütemény, kalács\n"
        "- hus: csirkemell, sertés, marha, hal, felvágott, sonka, kolbász\n"
        "- zoldseg: alma, banán, narancs, paradicsom, paprika, hagyma, burgonya/krumpli, répa, saláta\n"
        "- ital: víz, ásványvíz, üdítő, gyümölcslé, sör, bor, kávé, tea\n"
        "- haztartas: mosogatószer, mosószer, öblítő, WC-papír, papírtörlő, szivacs, tisztítószer\n"
        "- A fenti gyakori termékeket soha ne tedd `egyeb` kategóriába!\n"
        f"Gyakori mértékegységek: {', '.join(AI_COMMON_UNITS)}\n"
        f"Üzletek: {json.dumps(stores, ensure_ascii=False)}\n"
        f"Listák: {json.dumps(lists_summary, ensure_ascii=False)}\n"
        f"{active_list_block}\n\n"
        "Eszközhasználati útmutató:\n"
        "- Tételek hozzáadásához használd az `add_items` eszközt (több tételt egyetlen hívásban!).\n"
        "- Olvasó és író műveleteket közvetlenül végrehajthatsz.\n"
        "- A törlő műveletek (delete_list, delete_item, clear_purchased_items, delete_store, delete_catalog_entry) "
        "jóváhagyási várólistára kerülnek; ilyenkor jelezd a felhasználónak, hogy jóváhagyást igényelnek.\n"
        "- Az `estimatedPrice` az adatbázisban MINDIG a teljes tétel ára (soha ne szorozd meg újra a mennyiséggel!). "
        "Minden végösszegnél, részösszegnél és záró összegzésnél kötelezően a `get_summary` eszköz által visszaadott "
        "`pendingTotal`, `pendingTotalFormatted`, `missingPricePendingCount`, `byStore` és `closingSummary` értékeket használd "
        "változtatás és újraszámolás nélkül!\n"
        "- Üzlet szerinti kérdésnél (`byStore`) MINDIG említsd meg külön egy mondatban a `Bárhol` / `Anywhere` (`isAnyStore: true`) "
        "tételeket is — akkor is, ha 0 darab van, vagy ha > 0, sorold fel / jelezd a darabszámot! "
        "(For store-specific questions using `byStore`, ALWAYS mention `Anywhere` (`isAnyStore: true`) items separately in one sentence, even if there are 0, or if > 0 state the count / list them.)\n"
        "- Mindig a felhasználó üzenetének nyelvén, tömören és érthetően válaszolj, és használd a `get_summary` eredményét."
        + (f"\n- Felület nyelve: {eff_lang}." if lang else "")
        + (f"\n- Pénznem: {currency} (az összegeknél a `get_summary` eredményét használd)." if currency else "")
    )


def _execute_ai_tool(
    db: Database,
    tool_name: str,
    args: dict[str, Any],
    active_list_id: str | None,
    executed_actions: list[dict[str, str]],
    pending_actions: list[dict[str, str]],
    lang: str | None = None,
    currency: str | None = None,
) -> tuple[Any, bool]:
    """Végrehajt egy AI eszközt. Visszatérés: (tool_output, data_changed)."""
    # Olvasó eszközök
    if tool_name == "list_all_lists":
        return db.get_lists_with_counts(), False
    if tool_name == "get_list_items":
        lid = str(args.get("listId") or "").strip()
        if not lid:
            raise ApiError(HTTPStatus.BAD_REQUEST, "A listId megadása kötelező.")
        return db.get_items(lid, require_list=True), False
    if tool_name == "list_stores":
        return db.get_stores(), False
    if tool_name == "search_catalog":
        q = str(args.get("query") or "")
        return [
            {
                "id": c["id"],
                "name": c["name"],
                "defaultCategory": c["defaultCategory"],
                "defaultUnit": c["defaultUnit"],
                "defaultStoreId": c["defaultStoreId"],
                "useCount": c["useCount"],
                "lastUsedAt": c["lastUsedAt"],
            }
            for c in db.get_catalog(q)
        ], False
    if tool_name == "get_summary":
        lid = args.get("listId")
        eff_lang = args.get("lang") if isinstance(args.get("lang"), str) and args.get("lang").strip() else lang
        eff_currency = (
            args.get("currency") if isinstance(args.get("currency"), str) and args.get("currency").strip() else currency
        )
        return (
            db.get_summary(
                str(lid).strip() if isinstance(lid, str) and lid.strip() else None,
                lang=eff_lang,
                currency=eff_currency,
            ),
            False,
        )

    # Író eszközök
    if tool_name == "create_list":
        res = db.create_list({"name": args.get("name")})
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Lista létrehozva: {res['name']}",
                "summaryEn": f"List created: {res['name']}",
            }
        )
        return res, True

    if tool_name == "rename_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"name": args.get("name")})
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Lista átnevezve: {res['name']}",
                "summaryEn": f"List renamed: {res['name']}",
            }
        )
        return res, True

    if tool_name == "archive_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"archived": True})
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Lista archiválva: {res['name']}",
                "summaryEn": f"List archived: {res['name']}",
            }
        )
        return res, True

    if tool_name == "unarchive_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"archived": False})
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Lista visszaállítva: {res['name']}",
                "summaryEn": f"List restored: {res['name']}",
            }
        )
        return res, True

    if tool_name == "duplicate_list":
        lid = str(args.get("listId") or "").strip()
        new_name = args.get("newName")
        res = db.duplicate_list(lid, {"name": new_name} if new_name is not None else None)
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Lista lemásolva: {res['list']['name']}",
                "summaryEn": f"List duplicated: {res['list']['name']}",
            }
        )
        return res, True

    if tool_name == "add_items":
        lid = args.get("listId")
        items = args.get("items")
        res = db.add_items_bulk(
            str(lid).strip() if isinstance(lid, str) and lid.strip() else None,
            items if isinstance(items, list) else [],
            fallback_list_id=active_list_id,
        )
        cnt = len(res["items"])
        item_word = "item" if cnt == 1 else "items"
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"{cnt} tétel hozzáadva a(z) „{res['list']['name']}” listához.",
                "summaryEn": f"Added {cnt} {item_word} to \"{res['list']['name']}\"",
            }
        )
        return res, True

    if tool_name == "update_item":
        iid = str(args.get("itemId") or "").strip()
        patch = args.get("patch") if isinstance(args.get("patch"), dict) else {}
        if "storeName" in patch and "storeId" not in patch:
            patch = dict(patch)
            patch["storeId"] = db.resolve_store_id(None, patch.get("storeName"))
        res = db.update_item(iid, patch)
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Tétel módosítva: {res['item']['name']}",
                "summaryEn": f"Item updated: {res['item']['name']}",
            }
        )
        return res, True

    if tool_name == "toggle_item_purchased":
        iid = str(args.get("itemId") or "").strip()
        all_items = db.get_items()
        target = next((it for it in all_items if it["id"] == iid), None)
        if target is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "A tétel nem található.")
        res = db.update_item(iid, {"purchased": not target["purchased"]})
        state_lbl = "megvásárolva" if res["item"]["purchased"] else "visszavéve"
        state_lbl_en = "purchased" if res["item"]["purchased"] else "unmarked"
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Tétel {state_lbl}: {res['item']['name']}",
                "summaryEn": f"Item {state_lbl_en}: {res['item']['name']}",
            }
        )
        return res, True

    if tool_name == "create_store":
        res = db.create_store({"name": args.get("name"), "color": args.get("color")})
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Üzlet létrehozva: {res['name']}",
                "summaryEn": f"Store created: {res['name']}",
            }
        )
        return res, True

    if tool_name == "update_store":
        sid = str(args.get("storeId") or "").strip()
        patch: dict[str, Any] = {}
        if "name" in args:
            patch["name"] = args["name"]
        if "color" in args:
            patch["color"] = args["color"]
        res = db.update_store(sid, patch)
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Üzlet módosítva: {res['name']}",
                "summaryEn": f"Store updated: {res['name']}",
            }
        )
        return res, True

    if tool_name == "create_catalog_entry":
        res = db.create_catalog_entry(
            {
                "name": args.get("name"),
                "defaultCategory": args.get("defaultCategory"),
                "defaultUnit": args.get("defaultUnit"),
                "defaultStoreId": args.get("defaultStoreId"),
            }
        )
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Tételtörzs-bejegyzés létrehozva: {res['name']}",
                "summaryEn": f"Catalog entry created: {res['name']}",
            }
        )
        return res, True

    if tool_name == "update_catalog_entry":
        eid = str(args.get("entryId") or "").strip()
        patch = args.get("patch") if isinstance(args.get("patch"), dict) else {}
        res = db.update_catalog_entry(eid, patch)
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Tételtörzs módosítva: {res['name']}",
                "summaryEn": f"Catalog entry updated: {res['name']}",
            }
        )
        return res, True

    if tool_name == "merge_catalog_entries":
        res = db.merge_catalog_entries(
            {
                "sourceId": args.get("sourceId"),
                "targetId": args.get("targetId"),
                "chosenName": args.get("chosenName"),
            }
        )
        executed_actions.append(
            {
                "toolName": tool_name,
                "summary": f"Tételtörzs összevonva: {res['merged']['name']}",
                "summaryEn": f"Catalog entry merged: {res['merged']['name']}",
            }
        )
        return res, True

    # Destruktív eszközök (jóváhagyás-kötelesek)
    if tool_name == "delete_list":
        lid = str(args.get("listId") or "").strip()
        lists = db.get_lists_with_counts()
        lst = next((x for x in lists if x["id"] == lid), None)
        if lst is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")
        cnt = lst["itemCount"]
        item_word = "item" if cnt == 1 else "items"
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Lista törlése: {lst['name']}",
            title_en=f"Delete list: {lst['name']}",
            description=f"A(z) „{lst['name']}” lista és {cnt} tétele véglegesen törlődik.",
            description_en=f"The list \"{lst['name']}\" and its {cnt} {item_word} will be permanently deleted.",
            action_type="delete_list",
            params={"listId": lid},
        )
        pending_actions.append(pending)
        return {"pending_confirmation": True, "token": pending["token"], "message": pending["description"]}, False

    if tool_name == "delete_item":
        iid = str(args.get("itemId") or "").strip()
        target = next((it for it in db.get_items() if it["id"] == iid), None)
        if target is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "A tétel nem található.")
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Tétel törlése: {target['name']}",
            title_en=f"Delete item: {target['name']}",
            description=f"A(z) „{target['name']}” tétel törlése a listáról.",
            description_en=f"Delete \"{target['name']}\" from the list.",
            action_type="delete_item",
            params={"itemId": iid},
        )
        pending_actions.append(pending)
        return {"pending_confirmation": True, "token": pending["token"], "message": pending["description"]}, False

    if tool_name == "clear_purchased_items":
        lid = str(args.get("listId") or "").strip()
        items = db.get_items(lid, require_list=True)
        purchased_cnt = sum(1 for it in items if it["purchased"])
        lst = next((x for x in db.get_lists() if x["id"] == lid), None)
        list_name = lst["name"] if lst else lid
        item_word = "item" if purchased_cnt == 1 else "items"
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Megvásárolt tételek törlése ({list_name})",
            title_en=f"Clear purchased items ({list_name})",
            description=f"{purchased_cnt} megvásárolt tétel törlése a(z) „{list_name}” listáról.",
            description_en=f"Delete {purchased_cnt} purchased {item_word} from \"{list_name}\".",
            action_type="clear_purchased_items",
            params={"listId": lid},
        )
        pending_actions.append(pending)
        return {"pending_confirmation": True, "token": pending["token"], "message": pending["description"]}, False

    if tool_name == "delete_store":
        sid = str(args.get("storeId") or "").strip()
        st = next((s for s in db.get_stores() if s["id"] == sid), None)
        if st is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "Az üzlet nem található.")
        if st["id"] == ANY_STORE_ID or st.get("systemKey") == "any":
            raise ApiError(HTTPStatus.BAD_REQUEST, "A „Bárhol” üzlet nem törölhető.")
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Üzlet törlése: {st['name']}",
            title_en=f"Delete store: {st['name']}",
            description=f"A(z) „{st['name']}” üzlet törlése (a kapcsolódó tételek „Bárhol” üzletre állnak át).",
            description_en=f"Delete store \"{st['name']}\" (related items will be moved to \"Anywhere\").",
            action_type="delete_store",
            params={"storeId": sid},
        )
        pending_actions.append(pending)
        return {"pending_confirmation": True, "token": pending["token"], "message": pending["description"]}, False

    if tool_name == "delete_catalog_entry":
        eid = str(args.get("entryId") or "").strip()
        cat = next((c for c in db.get_catalog() if c["id"] == eid), None)
        if cat is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "A tételtörzs-bejegyzés nem található.")
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Tételtörzs-bejegyzés törlése: {cat['name']}",
            title_en=f"Delete catalog entry: {cat['name']}",
            description=f"A(z) „{cat['name']}” bejegyzés törlése a tételtörzsből.",
            description_en=f"Delete \"{cat['name']}\" from the catalog.",
            action_type="delete_catalog_entry",
            params={"entryId": eid},
        )
        pending_actions.append(pending)
        return {"pending_confirmation": True, "token": pending["token"], "message": pending["description"]}, False

    raise ApiError(HTTPStatus.BAD_REQUEST, f"Ismeretlen eszköz: {tool_name}")


def _is_local_ai_url(url: str) -> bool:
    parsed = urlparse(url)
    host = (parsed.hostname or "").strip().lower()
    return host in ("127.0.0.1", "localhost", "::1")


def _is_fallback_eligible_error(exc: ApiError) -> tuple[bool, str]:
    """Kizárólag technikai hibákra (HTTP 429, HTTP 5xx, timeout, kapcsolódási hiba) enged fallbacket."""
    if exc.upstream_status == 429:
        return True, "HTTP 429"
    if exc.upstream_status is not None and 500 <= exc.upstream_status <= 599:
        return True, f"HTTP {exc.upstream_status}"
    if exc.is_timeout:
        return True, "timeout"
    if exc.is_connection_error:
        return True, "connection error"
    return False, ""


def _run_ai_chat_loop(
    db: Database,
    base_url: str,
    api_key: str,
    model: str,
    initial_messages: list[dict[str, Any]],
    active_list_id: str | None,
    lang: str | None,
    currency: str | None,
    warnings: list[str],
) -> tuple[str, list[dict[str, str]], list[dict[str, str]], bool]:
    loop_messages = list(initial_messages)
    executed_actions: list[dict[str, str]] = []
    pending_actions: list[dict[str, str]] = []
    data_changed = False
    use_tools = True
    reply_text = ""

    for _ in range(6):
        req_body: dict[str, Any] = {
            "model": model,
            "messages": loop_messages,
        }
        if use_tools:
            req_body["tools"] = AI_TOOLS
            req_body["tool_choice"] = "auto"

        try:
            resp_data, _ = _call_openai_endpoint(
                base_url=base_url,
                suffix="chat/completions",
                method="POST",
                api_key=api_key,
                payload=req_body,
                timeout=AI_CHAT_TIMEOUT_SECONDS,
            )
        except ApiError as exc:
            err_lower = exc.message.lower()
            if use_tools and exc.upstream_status == 400 and ("tool" in err_lower or "function" in err_lower):
                use_tools = False
                warnings.append(
                    "The selected model does not support tool calling, so it replied in plain text mode."
                    if lang == "en"
                    else "A kiválasztott modell nem támogatja az eszközhasználatot (tool calling), ezért sima szöveges módban válaszolt."
                )
                req_body.pop("tools", None)
                req_body.pop("tool_choice", None)
                resp_data, _ = _call_openai_endpoint(
                    base_url=base_url,
                    suffix="chat/completions",
                    method="POST",
                    api_key=api_key,
                    payload=req_body,
                    timeout=AI_CHAT_TIMEOUT_SECONDS,
                )
            else:
                raise

        choices = resp_data.get("choices") if isinstance(resp_data, dict) else None
        if not isinstance(choices, list) or not choices:
            raise ApiError(HTTPStatus.BAD_GATEWAY, "Az AI szolgáltató nem küldött választ (üres choices).")

        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        if not isinstance(message, dict):
            raise ApiError(HTTPStatus.BAD_GATEWAY, "Az AI válasz formátuma érvénytelen.")

        tool_calls = message.get("tool_calls")
        if isinstance(tool_calls, list) and tool_calls and use_tools:
            loop_messages.append(message)
            for tc in tool_calls:
                if not isinstance(tc, dict):
                    continue
                tc_id = str(tc.get("id") or generate_id("tc"))
                fn = tc.get("function") if isinstance(tc.get("function"), dict) else {}
                fn_name = str(fn.get("name") or "")
                raw_args = fn.get("arguments")
                try:
                    parsed_args = json.loads(raw_args) if isinstance(raw_args, str) and raw_args.strip() else (
                        raw_args if isinstance(raw_args, dict) else {}
                    )
                except json.JSONDecodeError:
                    parsed_args = {}

                try:
                    tool_out, changed = _execute_ai_tool(
                        db=db,
                        tool_name=fn_name,
                        args=parsed_args if isinstance(parsed_args, dict) else {},
                        active_list_id=active_list_id,
                        executed_actions=executed_actions,
                        pending_actions=pending_actions,
                        lang=lang,
                        currency=currency,
                    )
                    if changed:
                        data_changed = True
                    tool_content = json.dumps({"ok": True, "result": tool_out}, ensure_ascii=False)
                except ApiError as tool_err:
                    tool_content = json.dumps({"ok": False, "error": tool_err.message}, ensure_ascii=False)

                loop_messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc_id,
                        "content": tool_content,
                    }
                )
            continue

        content = message.get("content")
        if isinstance(content, str):
            reply_text = content.strip()
        elif isinstance(content, list):
            reply_text = "\n".join(
                str(part.get("text") or "")
                for part in content
                if isinstance(part, dict) and part.get("type") == "text"
            ).strip()
        break

    if not reply_text and (executed_actions or pending_actions):
        reply_text = (
            "Processed the requested actions." if lang == "en" else "A kért műveleteket feldolgoztam."
        )
    elif not reply_text:
        msg = (
            "The assistant reached the tool-calling step limit (6 turns) without a text reply. Try rephrasing your request more specifically."
            if lang == "en"
            else "Az asszisztens elérte az eszközhasználati lépéslimitet (6 kör) szöveges válasz nélkül. Próbáld meg pontosabban megfogalmazni a kérést."
        )
        reply_text = msg
        warnings.append(msg)

    return reply_text, executed_actions, pending_actions, data_changed


def ai_chat(db: Database, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kérés.")

    raw_messages = payload.get("messages")
    if not isinstance(raw_messages, list) or not raw_messages:
        raise ApiError(HTTPStatus.BAD_REQUEST, "A messages tömb kötelező és nem lehet üres.")

    conv_messages: list[dict[str, Any]] = []
    for msg in raw_messages:
        if not isinstance(msg, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Minden üzenetnek objektumnak kell lennie.")
        role = msg.get("role")
        if role not in ("user", "assistant", "system"):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen üzenet szerepkör (role).")
        content = msg.get("content")
        if not isinstance(content, (str, list)):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Az üzenet tartalma (content) szöveg vagy lista kell legyen.")
        if role != "system":
            conv_messages.append({"role": role, "content": content})

    attachments = payload.get("attachments")
    if attachments is not None and not isinstance(attachments, list):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Az attachments mezőnek listának kell lennie.")

    active_list_id = payload.get("activeListId")
    if active_list_id is not None and not isinstance(active_list_id, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Az activeListId mezőnek szövegnek kell lennie.")
    active_list_id = active_list_id.strip() if isinstance(active_list_id, str) and active_list_id.strip() else None

    raw_lang = payload.get("lang")
    lang = raw_lang.strip().lower() if isinstance(raw_lang, str) and raw_lang.strip().lower() in ("hu", "en") else None

    raw_currency = payload.get("currency")
    currency = raw_currency.strip() if isinstance(raw_currency, str) and raw_currency.strip() else None

    settings = db.get_ai_settings(include_secret=True)
    provider = settings["provider"]
    base_url = settings["baseUrl"]
    model = settings["model"]
    api_key = settings["_apiKey"]

    if not base_url:
        msg = (
            "AI API base URL (baseUrl) is not configured."
            if lang == "en"
            else "Nincs beállítva AI API alap URL (baseUrl)."
        )
        raise ApiError(HTTPStatus.BAD_REQUEST, msg)
    if not api_key and not _is_local_ai_url(base_url):
        msg = (
            "API key is not configured. Set it in AI settings or in the .env file (AI_API_KEY)."
            if lang == "en"
            else "Nincs beállítva API kulcs. Add meg az AI beállításokban vagy a .env fájlban (AI_API_KEY)."
        )
        raise ApiError(HTTPStatus.BAD_REQUEST, msg)
    if not model:
        msg = (
            "No AI model is selected."
            if lang == "en"
            else "Nincs kiválasztva AI modell (model)."
        )
        raise ApiError(HTTPStatus.BAD_REQUEST, msg)

    warnings: list[str] = []
    if attachments:
        _process_ai_attachments(conv_messages, attachments, warnings)

    system_prompt = _build_ai_system_prompt(db, settings, active_list_id, lang=lang, currency=currency)
    initial_messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}, *conv_messages]

    fb_provider = settings["fallbackProvider"]
    fb_base_url = settings["fallbackBaseUrl"]
    fb_api_key = settings["_fallbackApiKey"]
    fb_model = settings["fallbackModel"]
    fb_has_auth = bool(fb_api_key) or (bool(fb_base_url) and _is_local_ai_url(fb_base_url))
    fb_configured = (
        bool(settings["fallbackEnabled"])
        and bool(fb_base_url)
        and bool(fb_model)
        and fb_has_auth
    )

    try:
        reply_text, executed_actions, pending_actions, data_changed = _run_ai_chat_loop(
            db=db,
            base_url=base_url,
            api_key=api_key,
            model=model,
            initial_messages=initial_messages,
            active_list_id=active_list_id,
            lang=lang,
            currency=currency,
            warnings=warnings,
        )
        return {
            "ok": True,
            "reply": reply_text,
            "model": model,
            "provider": provider,
            "usedFallback": False,
            "executedActions": executed_actions,
            "pendingActions": pending_actions,
            "dataChanged": data_changed,
            "warnings": warnings,
        }
    except ApiError as primary_err:
        eligible, reason = _is_fallback_eligible_error(primary_err)
        if not eligible or not fb_configured:
            raise

        fb_warnings: list[str] = list(warnings)
        try:
            reply_text, executed_actions, pending_actions, data_changed = _run_ai_chat_loop(
                db=db,
                base_url=fb_base_url,
                api_key=fb_api_key,
                model=fb_model,
                initial_messages=initial_messages,
                active_list_id=active_list_id,
                lang=lang,
                currency=currency,
                warnings=fb_warnings,
            )
            return {
                "ok": True,
                "reply": reply_text,
                "model": fb_model,
                "provider": fb_provider,
                "usedFallback": True,
                "fallbackReason": reason,
                "primaryModel": model,
                "executedActions": executed_actions,
                "pendingActions": pending_actions,
                "dataChanged": data_changed,
                "warnings": fb_warnings,
            }
        except ApiError as fb_err:
            err_msg = (
                f"Both the primary model ({model}) and the fallback model ({fb_model}) failed. "
                f"Primary ({reason}): {primary_err.message} | Fallback: {fb_err.message}"
                if lang == "en"
                else f"Az elsődleges ({model}) és a tartalék ({fb_model}) modell is hibázott. "
                f"Elsődleges ({reason}): {primary_err.message} | Tartalék: {fb_err.message}"
            )
            raise ApiError(fb_err.status, err_msg) from fb_err


def ai_confirm(db: Database, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kérés.")
    token = payload.get("token")
    approve = payload.get("approve")
    if not isinstance(token, str) or not token.strip():
        raise ApiError(HTTPStatus.BAD_REQUEST, "A jóváhagyási token kötelező.")
    if not isinstance(approve, bool):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Az approve mezőnek logikai értéknek (bool) kell lennie.")

    action = _pop_pending_action(token.strip())
    if action is None:
        raise ApiError(HTTPStatus.NOT_FOUND, "A jóváhagyási kérelem nem található vagy lejárt.")

    if not approve:
        return {
            "ok": True,
            "approved": False,
            "summary": "Művelet elvetve.",
            "summaryEn": "Action cancelled.",
            "dataChanged": False,
        }

    atype = action["actionType"]
    params = action["params"]

    if atype == "delete_list":
        res = db.delete_list(params["listId"])
        summary = f"Lista törölve: {res['deleted']['name']} ({res['removedItemCount']} tétel eltávolítva)."
        summary_en = f"List deleted: {res['deleted']['name']} ({res['removedItemCount']} items removed)."
    elif atype == "delete_item":
        res = db.delete_item(params["itemId"])
        summary = f"Tétel törölve: {res['deleted']['name']}."
        summary_en = f"Item deleted: {res['deleted']['name']}."
    elif atype == "clear_purchased_items":
        res = db.clear_purchased_items(params["listId"])
        summary = f"{res['removedCount']} megvásárolt tétel törölve a(z) „{res['list']['name']}” listáról."
        summary_en = f"Deleted {res['removedCount']} purchased items from \"{res['list']['name']}\"."
    elif atype == "delete_store":
        res = db.delete_store(params["storeId"])
        summary = f"Üzlet törölve: {res['deleted']['name']}."
        summary_en = f"Store deleted: {res['deleted']['name']}."
    elif atype == "delete_catalog_entry":
        res = db.delete_catalog_entry(params["entryId"])
        summary = f"Tételtörzs-bejegyzés törölve: {res['deleted']['name']}."
        summary_en = f"Catalog entry deleted: {res['deleted']['name']}."
    else:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Ismeretlen jóváhagyandó művelet.")

    return {
        "ok": True,
        "approved": True,
        "summary": summary,
        "summaryEn": summary_en,
        "dataChanged": True,
    }


# ======================================================================
# MCP Streamable HTTP Szerver (JSON-RPC 2.0)
# ======================================================================

MCP_PROTOCOL_VERSION = "2025-03-26"

MCP_TOOLS: list[dict[str, Any]] = [
    {
        "name": "list_all_lists",
        "description": "List all shopping lists (active and archived) with item counts.",
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "get_list_items",
        "description": "Get all items on a specific shopping list.",
        "inputSchema": {
            "type": "object",
            "properties": {"listId": {"type": "string", "description": "Shopping list ID."}},
            "required": ["listId"],
        },
    },
    {
        "name": "create_list",
        "description": "Create a new shopping list.",
        "inputSchema": {
            "type": "object",
            "properties": {"name": {"type": "string", "description": "Name of the new shopping list."}},
            "required": ["name"],
        },
    },
    {
        "name": "rename_list",
        "description": "Rename an existing shopping list.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "listId": {"type": "string", "description": "Shopping list ID."},
                "name": {"type": "string", "description": "New name for the list."},
            },
            "required": ["listId", "name"],
        },
    },
    {
        "name": "archive_list",
        "description": "Archive a shopping list.",
        "inputSchema": {
            "type": "object",
            "properties": {"listId": {"type": "string", "description": "Shopping list ID."}},
            "required": ["listId"],
        },
    },
    {
        "name": "unarchive_list",
        "description": "Restore an archived shopping list to active status.",
        "inputSchema": {
            "type": "object",
            "properties": {"listId": {"type": "string", "description": "Shopping list ID."}},
            "required": ["listId"],
        },
    },
    {
        "name": "duplicate_list",
        "description": "Duplicate an existing shopping list and its items (all copied items start unpurchased).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "listId": {"type": "string", "description": "Source shopping list ID."},
                "newName": {"type": "string", "description": "Optional name for the duplicated list."},
            },
            "required": ["listId"],
        },
    },
    {
        "name": "add_items",
        "description": (
            "Add one or more items to a shopping list and update the catalog. "
            "Set estimatedPrice ONLY if explicitly provided by the caller/user (never invent prices; "
            "estimatedPrice is the total line-item price, not the unit price)."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "listId": {
                    "type": "string",
                    "description": "Optional target list ID; defaults to the first active list if omitted.",
                },
                "items": {
                    "type": "array",
                    "description": "Array of items to add.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "name": {"type": "string", "description": "Item name."},
                            "quantity": {"type": "number", "description": "Quantity (default 1)."},
                            "unit": {"type": "string", "description": "Unit (e.g. db, kg, g, l, csomag)."},
                            "category": {"type": "string", "description": "Category ID."},
                            "storeId": {"type": "string", "description": "Store ID."},
                            "storeName": {"type": "string", "description": "Store name (resolved if storeId omitted)."},
                            "estimatedPrice": {
                                "type": "number",
                                "description": "Total line-item estimated price; omit if not provided by the user.",
                            },
                        },
                        "required": ["name"],
                    },
                },
            },
            "required": ["items"],
        },
    },
    {
        "name": "update_item",
        "description": "Update an existing item (name, quantity, unit, category, store, estimatedPrice, purchased).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "itemId": {"type": "string", "description": "Item ID."},
                "patch": {
                    "type": "object",
                    "description": "Fields to update.",
                    "properties": {
                        "listId": {"type": "string"},
                        "name": {"type": "string"},
                        "quantity": {"type": "number"},
                        "unit": {"type": "string"},
                        "category": {"type": "string"},
                        "storeId": {"type": "string"},
                        "storeName": {"type": "string"},
                        "estimatedPrice": {"type": "number"},
                        "purchased": {"type": "boolean"},
                    },
                },
            },
            "required": ["itemId", "patch"],
        },
    },
    {
        "name": "toggle_item_purchased",
        "description": "Toggle the purchased status of an item.",
        "inputSchema": {
            "type": "object",
            "properties": {"itemId": {"type": "string", "description": "Item ID."}},
            "required": ["itemId"],
        },
    },
    {
        "name": "list_stores",
        "description": "List all available stores, including the system Anywhere/Bárhol store.",
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "create_store",
        "description": "Create a new custom store.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Store name."},
                "color": {"type": "string", "description": "Optional hex color code (e.g. #22c55e)."},
            },
            "required": ["name"],
        },
    },
    {
        "name": "update_store",
        "description": "Update an existing store's name or color.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "storeId": {"type": "string", "description": "Store ID."},
                "name": {"type": "string", "description": "New store name."},
                "color": {"type": "string", "description": "New hex color code."},
            },
            "required": ["storeId"],
        },
    },
    {
        "name": "search_catalog",
        "description": (
            "Search the item catalog using accent- and case-insensitive partial-word matching. "
            "Catalog entries contain defaults (category, unit, store) and never store prices or quantities."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {"query": {"type": "string", "description": "Search query."}},
            "required": ["query"],
        },
    },
    {
        "name": "create_catalog_entry",
        "description": "Create a new entry in the item catalog (no price or quantity).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Catalog item name."},
                "defaultCategory": {"type": "string", "description": "Default category ID."},
                "defaultUnit": {"type": "string", "description": "Default unit."},
                "defaultStoreId": {"type": "string", "description": "Default store ID."},
            },
            "required": ["name"],
        },
    },
    {
        "name": "update_catalog_entry",
        "description": "Update an existing catalog entry.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "entryId": {"type": "string", "description": "Catalog entry ID."},
                "patch": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "defaultCategory": {"type": "string"},
                        "defaultUnit": {"type": "string"},
                        "defaultStoreId": {"type": "string"},
                    },
                },
            },
            "required": ["entryId", "patch"],
        },
    },
    {
        "name": "merge_catalog_entries",
        "description": "Merge two catalog entries (source entry is deleted into target entry).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "sourceId": {"type": "string", "description": "Source catalog entry ID (will be removed)."},
                "targetId": {"type": "string", "description": "Target catalog entry ID (will be kept)."},
                "chosenName": {"type": "string", "description": "Optional resulting entry name."},
            },
            "required": ["sourceId", "targetId"],
        },
    },
    {
        "name": "get_summary",
        "description": (
            "Get item counts and estimated totals for a specific list or all active lists, "
            "including per-store breakdown (byStore + Anywhere/Bárhol), missingPricePendingCount, "
            "pendingTotalFormatted, and closingSummary."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "listId": {"type": "string", "description": "Optional list ID (omit for all active lists)."},
                "lang": {"type": "string", "description": "Optional language ('hu' or 'en')."},
                "currency": {"type": "string", "description": "Optional currency code (e.g. 'HUF', 'EUR', 'USD')."},
            },
            "required": [],
        },
    },
    {
        "name": "delete_list",
        "description": (
            "Permanently delete a shopping list and all its items. "
            "Requires confirm=true; when confirm is omitted or false, returns confirmationRequired with exact name and item count without deleting."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "listId": {"type": "string", "description": "Shopping list ID."},
                "confirm": {
                    "type": "boolean",
                    "description": "Must be true to permanently delete the list.",
                },
            },
            "required": ["listId", "confirm"],
        },
    },
    {
        "name": "delete_item",
        "description": (
            "Permanently delete a single item from a list. "
            "Requires confirm=true; when confirm is omitted or false, returns confirmationRequired with exact item name without deleting."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "itemId": {"type": "string", "description": "Item ID."},
                "confirm": {
                    "type": "boolean",
                    "description": "Must be true to permanently delete the item.",
                },
            },
            "required": ["itemId", "confirm"],
        },
    },
    {
        "name": "clear_purchased_items",
        "description": (
            "Permanently delete all purchased items from a shopping list. "
            "Requires confirm=true; when confirm is omitted or false, returns confirmationRequired with list name and affected count without deleting."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "listId": {"type": "string", "description": "Shopping list ID."},
                "confirm": {
                    "type": "boolean",
                    "description": "Must be true to permanently clear purchased items.",
                },
            },
            "required": ["listId", "confirm"],
        },
    },
    {
        "name": "delete_store",
        "description": (
            "Permanently delete a custom store (related items move to Anywhere). "
            "Requires confirm=true; when confirm is omitted or false, returns confirmationRequired with store name without deleting."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "storeId": {"type": "string", "description": "Store ID."},
                "confirm": {
                    "type": "boolean",
                    "description": "Must be true to permanently delete the store.",
                },
            },
            "required": ["storeId", "confirm"],
        },
    },
    {
        "name": "delete_catalog_entry",
        "description": (
            "Permanently delete an entry from the item catalog. "
            "Requires confirm=true; when confirm is omitted or false, returns confirmationRequired with entry name without deleting."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "entryId": {"type": "string", "description": "Catalog entry ID."},
                "confirm": {
                    "type": "boolean",
                    "description": "Must be true to permanently delete the catalog entry.",
                },
            },
            "required": ["entryId", "confirm"],
        },
    },
]


_MCP_RATE_LOCK = threading.Lock()
_MCP_RATE_BUCKETS: dict[str, list[float]] = {}
MCP_DEFAULT_RATE_LIMIT_PER_MIN = 60


def _get_mcp_rate_limit_per_min() -> int:
    raw = os.environ.get("MCP_RATE_LIMIT_PER_MIN", "").strip()
    if not raw:
        return MCP_DEFAULT_RATE_LIMIT_PER_MIN
    try:
        return max(0, int(raw))
    except ValueError:
        return MCP_DEFAULT_RATE_LIMIT_PER_MIN


def _check_mcp_rate_limit(client_key: str) -> bool:
    limit = _get_mcp_rate_limit_per_min()
    if limit <= 0:
        return True
    now = time.monotonic()
    cutoff = now - 60.0
    with _MCP_RATE_LOCK:
        hits = [t for t in _MCP_RATE_BUCKETS.get(client_key, []) if t > cutoff]
        if len(hits) >= limit:
            _MCP_RATE_BUCKETS[client_key] = hits
            return False
        hits.append(now)
        _MCP_RATE_BUCKETS[client_key] = hits
        if len(_MCP_RATE_BUCKETS) > 1024:
            stale = [k for k, v in _MCP_RATE_BUCKETS.items() if not v or v[-1] <= cutoff]
            for k in stale:
                _MCP_RATE_BUCKETS.pop(k, None)
        return True


def _verify_env_mcp_token(bearer_token: str) -> dict[str, str] | None:
    env_token = os.environ.get("MCP_BEARER_TOKEN", "").strip()
    if not env_token or not bearer_token:
        return None
    if hmac.compare_digest(bearer_token, env_token):
        return {"id": "env", "name": "env-token"}
    return None


def _is_allowed_mcp_client_ip(addr: str) -> bool:
    try:
        ip = ipaddress.ip_address(addr)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if ip.is_loopback or ip.is_private or ip.is_link_local:
        return True
    if isinstance(ip, ipaddress.IPv4Address) and ip in TAILSCALE_CGNAT_NET:
        return True
    if isinstance(ip, ipaddress.IPv6Address) and ip in TAILSCALE_ULA_NET:
        return True
    return False


def _execute_mcp_tool(
    db: Database,
    tool_name: str,
    args: dict[str, Any],
) -> tuple[Any, str, str, str]:
    """Végrehajt egy MCP eszközt. Visszatérés: (result, target, status, summary)."""
    if tool_name == "list_all_lists":
        lists = db.get_lists_with_counts()
        return {"ok": True, "lists": lists}, "all_lists", "ok", f"Listed {len(lists)} lists"

    if tool_name == "get_list_items":
        lid = str(args.get("listId") or "").strip()
        if not lid:
            raise ApiError(HTTPStatus.BAD_REQUEST, "listId is required.")
        items = db.get_items(lid, require_list=True)
        return {"ok": True, "listId": lid, "items": items}, lid, "ok", f"Fetched {len(items)} items"

    if tool_name == "list_stores":
        stores = db.get_stores()
        return {"ok": True, "stores": stores}, "stores", "ok", f"Listed {len(stores)} stores"

    if tool_name == "search_catalog":
        q = str(args.get("query") or "")
        matches = [
            {
                "id": c["id"],
                "name": c["name"],
                "defaultCategory": c["defaultCategory"],
                "defaultUnit": c["defaultUnit"],
                "defaultStoreId": c["defaultStoreId"],
                "useCount": c["useCount"],
                "lastUsedAt": c["lastUsedAt"],
            }
            for c in db.get_catalog(q)
        ]
        return {"ok": True, "query": q, "entries": matches}, q, "ok", f"Catalog search returned {len(matches)} entries"

    if tool_name == "get_summary":
        lid = args.get("listId")
        eff_lid = str(lid).strip() if isinstance(lid, str) and lid.strip() else None
        eff_lang = str(args.get("lang")).strip() if isinstance(args.get("lang"), str) and args.get("lang").strip() else "en"
        eff_currency = (
            str(args.get("currency")).strip()
            if isinstance(args.get("currency"), str) and args.get("currency").strip()
            else "HUF"
        )
        summary = db.get_summary(eff_lid, lang=eff_lang, currency=eff_currency)
        return summary, eff_lid or "active_lists", "ok", f"Summary generated ({summary['totalCount']} items)"

    if tool_name == "create_list":
        res = db.create_list({"name": args.get("name")})
        return {"ok": True, "list": res}, res["name"], "ok", f"Created list: {res['name']}"

    if tool_name == "rename_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"name": args.get("name")})
        return {"ok": True, "list": res}, res["name"], "ok", f"Renamed list to: {res['name']}"

    if tool_name == "archive_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"archived": True})
        return {"ok": True, "list": res}, res["name"], "ok", f"Archived list: {res['name']}"

    if tool_name == "unarchive_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"archived": False})
        return {"ok": True, "list": res}, res["name"], "ok", f"Restored list: {res['name']}"

    if tool_name == "duplicate_list":
        lid = str(args.get("listId") or "").strip()
        new_name = args.get("newName")
        res = db.duplicate_list(lid, {"name": new_name} if new_name is not None else None)
        return res, res["list"]["name"], "ok", f"Duplicated list: {res['list']['name']}"

    if tool_name == "add_items":
        lid = args.get("listId")
        items = args.get("items")
        res = db.add_items_bulk(
            str(lid).strip() if isinstance(lid, str) and lid.strip() else None,
            items if isinstance(items, list) else [],
        )
        cnt = len(res["items"])
        return res, res["list"]["name"], "ok", f"Added {cnt} item(s) to {res['list']['name']}"

    if tool_name == "update_item":
        iid = str(args.get("itemId") or "").strip()
        patch = args.get("patch") if isinstance(args.get("patch"), dict) else {}
        if "storeName" in patch and "storeId" not in patch:
            patch = dict(patch)
            patch["storeId"] = db.resolve_store_id(None, patch.get("storeName"))
        res = db.update_item(iid, patch)
        return res, res["item"]["name"], "ok", f"Updated item: {res['item']['name']}"

    if tool_name == "toggle_item_purchased":
        iid = str(args.get("itemId") or "").strip()
        target_item = next((it for it in db.get_items() if it["id"] == iid), None)
        if target_item is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "Item not found.")
        res = db.update_item(iid, {"purchased": not target_item["purchased"]})
        state_lbl = "purchased" if res["item"]["purchased"] else "unpurchased"
        return res, res["item"]["name"], "ok", f"Marked item {state_lbl}: {res['item']['name']}"

    if tool_name == "create_store":
        res = db.create_store({"name": args.get("name"), "color": args.get("color")})
        return {"ok": True, "store": res}, res["name"], "ok", f"Created store: {res['name']}"

    if tool_name == "update_store":
        sid = str(args.get("storeId") or "").strip()
        patch: dict[str, Any] = {}
        if "name" in args:
            patch["name"] = args["name"]
        if "color" in args:
            patch["color"] = args["color"]
        res = db.update_store(sid, patch)
        return {"ok": True, "store": res}, res["name"], "ok", f"Updated store: {res['name']}"

    if tool_name == "create_catalog_entry":
        res = db.create_catalog_entry(
            {
                "name": args.get("name"),
                "defaultCategory": args.get("defaultCategory"),
                "defaultUnit": args.get("defaultUnit"),
                "defaultStoreId": args.get("defaultStoreId"),
            }
        )
        return {"ok": True, "entry": res}, res["name"], "ok", f"Created catalog entry: {res['name']}"

    if tool_name == "update_catalog_entry":
        eid = str(args.get("entryId") or "").strip()
        patch = args.get("patch") if isinstance(args.get("patch"), dict) else {}
        res = db.update_catalog_entry(eid, patch)
        return {"ok": True, "entry": res}, res["name"], "ok", f"Updated catalog entry: {res['name']}"

    if tool_name == "merge_catalog_entries":
        res = db.merge_catalog_entries(
            {
                "sourceId": args.get("sourceId"),
                "targetId": args.get("targetId"),
                "chosenName": args.get("chosenName"),
            }
        )
        return res, res["merged"]["name"], "ok", f"Merged catalog entry: {res['merged']['name']}"

    # Destruktív eszközök (kötelező confirm=true)
    confirmed = args.get("confirm") is True

    if tool_name == "delete_list":
        lid = str(args.get("listId") or "").strip()
        lst = next((x for x in db.get_lists_with_counts() if x["id"] == lid), None)
        if lst is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "List not found.")
        cnt = int(lst["itemCount"])
        if not confirmed:
            return (
                {
                    "ok": False,
                    "confirmationRequired": True,
                    "action": "delete_list",
                    "listId": lid,
                    "name": lst["name"],
                    "affectedItemCount": cnt,
                    "message": (
                        f"Confirmation required: call delete_list with confirm=true to permanently delete "
                        f'list "{lst["name"]}" and its {cnt} item(s).'
                    ),
                },
                lst["name"],
                "confirmation_required",
                f"Confirmation required to delete list {lst['name']} ({cnt} items)",
            )
        res = db.delete_list(lid)
        msg = f'Deleted list "{res["deleted"]["name"]}" and removed {res["removedItemCount"]} item(s).'
        res["message"] = msg
        return res, res["deleted"]["name"], "ok", msg

    if tool_name == "delete_item":
        iid = str(args.get("itemId") or "").strip()
        target_item = next((it for it in db.get_items() if it["id"] == iid), None)
        if target_item is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "Item not found.")
        if not confirmed:
            return (
                {
                    "ok": False,
                    "confirmationRequired": True,
                    "action": "delete_item",
                    "itemId": iid,
                    "name": target_item["name"],
                    "affectedItemCount": 1,
                    "message": (
                        f'Confirmation required: call delete_item with confirm=true to permanently delete item "{target_item["name"]}".'
                    ),
                },
                target_item["name"],
                "confirmation_required",
                f"Confirmation required to delete item {target_item['name']}",
            )
        res = db.delete_item(iid)
        msg = f'Deleted item "{res["deleted"]["name"]}".'
        res["message"] = msg
        return res, res["deleted"]["name"], "ok", msg

    if tool_name == "clear_purchased_items":
        lid = str(args.get("listId") or "").strip()
        items = db.get_items(lid, require_list=True)
        purchased_cnt = sum(1 for it in items if it["purchased"])
        lst = next((x for x in db.get_lists() if x["id"] == lid), None)
        list_name = lst["name"] if lst else lid
        if not confirmed:
            return (
                {
                    "ok": False,
                    "confirmationRequired": True,
                    "action": "clear_purchased_items",
                    "listId": lid,
                    "name": list_name,
                    "affectedItemCount": purchased_cnt,
                    "message": (
                        f"Confirmation required: call clear_purchased_items with confirm=true to permanently delete "
                        f'{purchased_cnt} purchased item(s) from "{list_name}".'
                    ),
                },
                list_name,
                "confirmation_required",
                f"Confirmation required to clear {purchased_cnt} purchased items from {list_name}",
            )
        res = db.clear_purchased_items(lid)
        msg = f'Deleted {res["removedCount"]} purchased item(s) from "{res["list"]["name"]}".'
        res["message"] = msg
        return res, res["list"]["name"], "ok", msg

    if tool_name == "delete_store":
        sid = str(args.get("storeId") or "").strip()
        st = next((s for s in db.get_stores() if s["id"] == sid), None)
        if st is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "Store not found.")
        if st["id"] == ANY_STORE_ID or st.get("systemKey") == "any":
            raise ApiError(HTTPStatus.BAD_REQUEST, 'The "Anywhere" store cannot be deleted.')
        if not confirmed:
            return (
                {
                    "ok": False,
                    "confirmationRequired": True,
                    "action": "delete_store",
                    "storeId": sid,
                    "name": st["name"],
                    "message": (
                        f'Confirmation required: call delete_store with confirm=true to permanently delete store "{st["name"]}".'
                    ),
                },
                st["name"],
                "confirmation_required",
                f"Confirmation required to delete store {st['name']}",
            )
        res = db.delete_store(sid)
        msg = f'Deleted store "{res["deleted"]["name"]}".'
        res["message"] = msg
        return res, res["deleted"]["name"], "ok", msg

    if tool_name == "delete_catalog_entry":
        eid = str(args.get("entryId") or "").strip()
        cat = next((c for c in db.get_catalog() if c["id"] == eid), None)
        if cat is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "Catalog entry not found.")
        if not confirmed:
            return (
                {
                    "ok": False,
                    "confirmationRequired": True,
                    "action": "delete_catalog_entry",
                    "entryId": eid,
                    "name": cat["name"],
                    "message": (
                        f'Confirmation required: call delete_catalog_entry with confirm=true to permanently delete '
                        f'catalog entry "{cat["name"]}".'
                    ),
                },
                cat["name"],
                "confirmation_required",
                f"Confirmation required to delete catalog entry {cat['name']}",
            )
        res = db.delete_catalog_entry(eid)
        msg = f'Deleted catalog entry "{res["deleted"]["name"]}".'
        res["message"] = msg
        return res, res["deleted"]["name"], "ok", msg

    raise ApiError(HTTPStatus.BAD_REQUEST, f"Unknown tool: {tool_name}")


# ======================================================================
# Verziófigyelő és biztonságos frissítés (GitHub Releases + Rollback)
# ======================================================================


def _is_docker() -> bool:
    return (
        os.environ.get("RUNNING_IN_DOCKER", "").strip().lower() in ("1", "true", "yes")
        or Path("/.dockerenv").exists()
    )


def _has_git() -> bool:
    return (BASE_DIR / ".git").exists() and shutil.which("git") is not None


def _run_git(args: list[str], timeout: int = 30) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(BASE_DIR),
        capture_output=True,
        text=True,
        timeout=timeout,
    )


def _is_git_dirty() -> bool:
    if not _has_git():
        return False
    try:
        proc = _run_git(["status", "--porcelain"], timeout=5)
        return proc.returncode == 0 and bool(proc.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        return False


def _parse_semver(version_str: str) -> tuple[int, ...] | None:
    cleaned = version_str.strip().lstrip("vV")
    if not cleaned:
        return None
    core = cleaned.split("-", 1)[0].split("+", 1)[0]
    parts = core.split(".")
    if not parts or not all(p.isdigit() for p in parts):
        return None
    while len(parts) < 3:
        parts.append("0")
    return tuple(int(p) for p in parts[:3])


def _fetch_latest_github_release(repo: str) -> dict[str, Any] | None:
    """Kizárólag a GitHub Releases /releases/latest végpontot kérdezi le."""
    url = f"https://api.github.com/repos/{repo}/releases/latest"
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"bevasarlolista-app/{APP_VERSION}",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            if isinstance(data, dict):
                return data
            raise ApiError(HTTPStatus.BAD_GATEWAY, "Érvénytelen válasz a GitHub API-tól.")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise ApiError(HTTPStatus.BAD_GATEWAY, f"GitHub API hiba (HTTP {exc.code}).") from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise ApiError(HTTPStatus.BAD_GATEWAY, f"Nem sikerült elérni a GitHub Releases API-t: {exc}") from exc


def get_version_info() -> dict[str, Any]:
    return {
        "ok": True,
        "version": APP_VERSION,
        "copyright": APP_COPYRIGHT,
        "repo": get_github_repo(),
        "isDocker": _is_docker(),
        "hasGit": _has_git(),
        "dirty": _is_git_dirty(),
    }


def check_for_updates() -> dict[str, Any]:
    repo = get_github_repo()
    is_docker = _is_docker()
    has_git = _has_git()
    dirty = _is_git_dirty()
    release = _fetch_latest_github_release(repo)
    if release is None:
        return {
            "ok": True,
            "currentVersion": APP_VERSION,
            "latestVersion": None,
            "updateAvailable": False,
            "repo": repo,
            "isDocker": is_docker,
            "hasGit": has_git,
            "dirty": dirty,
            "message": "No published release yet.",
        }

    tag_name = str(release.get("tag_name") or "").strip()
    latest_ver = tag_name.lstrip("vV") or None
    parsed_latest = _parse_semver(tag_name) if tag_name else None
    parsed_current = _parse_semver(APP_VERSION)
    update_available = bool(
        parsed_latest is not None and parsed_current is not None and parsed_latest > parsed_current
    )
    return {
        "ok": True,
        "currentVersion": APP_VERSION,
        "latestVersion": latest_ver,
        "tagName": tag_name,
        "updateAvailable": update_available,
        "releaseName": str(release.get("name") or tag_name),
        "releaseNotes": str(release.get("body") or ""),
        "releaseUrl": str(release.get("html_url") or ""),
        "publishedAt": str(release.get("published_at") or ""),
        "repo": repo,
        "isDocker": is_docker,
        "hasGit": has_git,
        "dirty": dirty,
    }


def perform_self_update(db: Database, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict) or payload.get("confirm") is not True:
        raise ApiError(HTTPStatus.BAD_REQUEST, "A frissítéshez kötelező a confirm=true megerősítés.")
    if _is_docker():
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            "Docker környezetben az automatikus frissítés nem támogatott. Futtasd a hoston: git pull && docker compose up -d --build",
        )
    if not _has_git():
        raise ApiError(HTTPStatus.BAD_REQUEST, "A Git munkakönyvtár vagy a git parancs nem elérhető.")
    if _is_git_dirty():
        raise ApiError(
            HTTPStatus.CONFLICT,
            "Helyi módosítások találhatók a kódban (git status nem tiszta). A frissítés leállt, hogy ne írja felül a változtatásokat.",
        )

    repo = get_github_repo()
    release = _fetch_latest_github_release(repo)
    if release is None or not str(release.get("tag_name") or "").strip():
        raise ApiError(HTTPStatus.BAD_REQUEST, "Még nincs kiadott Release a GitHub repóban.")

    latest_tag = str(release["tag_name"]).strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]+", latest_tag):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen kiadási tag formátum.")
    latest_ver = latest_tag.lstrip("vV")

    ts_file = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    backup_path = BASE_DIR / "data" / "backups" / f"bevasarlolista-pre-{APP_VERSION}-{ts_file}.db"
    db.create_backup(backup_path)

    prev_proc = _run_git(["rev-parse", "HEAD"], timeout=10)
    if prev_proc.returncode != 0 or not prev_proc.stdout.strip():
        raise ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "Nem sikerült lekérdezni az aktuális Git commitot.")
    prev_commit = prev_proc.stdout.strip()

    checked_out = False
    try:
        fetch_proc = _run_git(["fetch", "--tags", "origin"], timeout=60)
        if fetch_proc.returncode != 0:
            raise RuntimeError(fetch_proc.stderr.strip() or fetch_proc.stdout.strip() or "git fetch sikertelen")

        checkout_proc = _run_git(["checkout", "--detach", latest_tag], timeout=30)
        if checkout_proc.returncode != 0:
            raise RuntimeError(checkout_proc.stderr.strip() or checkout_proc.stdout.strip() or "git checkout sikertelen")
        checked_out = True

        compile_proc = subprocess.run(
            [sys.executable, "-m", "py_compile", str(BASE_DIR / "server.py")],
            cwd=str(BASE_DIR),
            capture_output=True,
            text=True,
            timeout=30,
        )
        if compile_proc.returncode != 0:
            raise RuntimeError(compile_proc.stderr.strip() or compile_proc.stdout.strip() or "py_compile sikertelen")
    except Exception as exc:  # noqa: BLE001
        if checked_out:
            _run_git(["checkout", prev_commit], timeout=30)
        try:
            db.restore_backup(backup_path)
        except Exception:  # noqa: BLE001
            pass
        raise ApiError(
            HTTPStatus.INTERNAL_SERVER_ERROR,
            f"A frissítés sikertelen volt, visszaállítva az előző állapotra: {exc}",
        ) from exc

    def _delayed_restart() -> None:
        time.sleep(1.0)
        import subprocess as _sp  # local import

        if os.name == "nt":
            _sp.Popen(
                [sys.executable, "-c", f"import time, subprocess, sys; time.sleep(0.8); subprocess.Popen([sys.executable, {str(BASE_DIR / 'server.py')!r}])"],
                close_fds=True,
            )
            os._exit(0)
        os.execv(sys.executable, [sys.executable, str(BASE_DIR / "server.py")])

    threading.Thread(target=_delayed_restart, daemon=True).start()
    return {
        "ok": True,
        "updatedTo": latest_ver,
        "tagName": latest_tag,
        "backupFile": backup_path.relative_to(BASE_DIR).as_posix(),
        "restartScheduled": True,
    }


class BevasarlolistaHandler(BaseHTTPRequestHandler):
    """HTTP kéréskezelő a REST API-hoz és a statikus fájlokhoz."""

    server_version = "BevasarlolistaHTTP/1.0"

    @property
    def db(self) -> Database:
        return self.server.db  # type: ignore[attr-defined]

    def log_message(self, format: str, *args: Any) -> None:
        # Tömör naplózás stderr-re
        super().log_message(format, *args)

    def _send_json(self, status: int, data: Any, extra_headers: dict[str, str] | None = None) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_mcp_error(
        self,
        status: int,
        code: int,
        message: str,
        req_id: Any = None,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self._send_json(
            status,
            {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": code, "message": message},
            },
            extra_headers=extra_headers,
        )

    def _handle_mcp_options(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _handle_mcp_method_not_allowed(self) -> None:
        self._send_mcp_error(
            HTTPStatus.METHOD_NOT_ALLOWED,
            -32600,
            "Method not allowed. Use POST /mcp.",
            extra_headers={"Allow": "POST, OPTIONS"},
        )

    def _handle_mcp_post(self) -> None:
        if not is_mcp_enabled():
            self._send_mcp_error(
                HTTPStatus.SERVICE_UNAVAILABLE,
                -32000,
                "MCP server is disabled.",
            )
            return

        client_ip = self.client_address[0] if self.client_address else "unknown"
        if not is_mcp_allow_public():
            if not _is_allowed_mcp_client_ip(client_ip):
                self._send_mcp_error(
                    HTTPStatus.FORBIDDEN,
                    -32000,
                    "Forbidden: MCP access is restricted to local/private/Tailscale networks.",
                )
                return

        if not _check_mcp_rate_limit(client_ip):
            self._send_mcp_error(
                HTTPStatus.TOO_MANY_REQUESTS,
                -32000,
                "Too Many Requests: MCP rate limit exceeded.",
                extra_headers={"Retry-After": "60"},
            )
            return

        auth_header = self.headers.get("Authorization", "")
        bearer_token = ""
        if auth_header.lower().startswith("bearer "):
            bearer_token = auth_header[7:].strip()
        token_entry = (
            _verify_env_mcp_token(bearer_token)
            or self.db.verify_mcp_token(bearer_token)
            if bearer_token
            else None
        )
        if token_entry is None:
            self._send_mcp_error(
                HTTPStatus.UNAUTHORIZED,
                -32001,
                "Unauthorized: valid Bearer token required.",
                extra_headers={"WWW-Authenticate": "Bearer"},
            )
            return

        client_name = str(token_entry.get("name") or "unknown")
        try:
            body = self._read_json_body()
        except ApiError as exc:
            self._send_mcp_error(exc.status, -32700, exc.message)
            return

        if not isinstance(body, dict) or body.get("jsonrpc") != "2.0":
            self._send_mcp_error(
                HTTPStatus.BAD_REQUEST,
                -32600,
                "Invalid Request: expected JSON-RPC 2.0 object.",
            )
            return

        req_id = body.get("id")
        method = body.get("method")
        if not isinstance(method, str) or not method.strip():
            self._send_mcp_error(
                HTTPStatus.BAD_REQUEST,
                -32600,
                "Invalid Request: method must be a non-empty string.",
                req_id=req_id,
            )
            return
        method = method.strip()
        params = body.get("params")
        if params is not None and not isinstance(params, dict):
            self._send_mcp_error(
                HTTPStatus.BAD_REQUEST,
                -32602,
                "Invalid params: expected object.",
                req_id=req_id,
            )
            return
        params = params or {}

        if method == "initialize":
            self._send_json(
                HTTPStatus.OK,
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "protocolVersion": MCP_PROTOCOL_VERSION,
                        "capabilities": {"tools": {}},
                        "serverInfo": {
                            "name": "bevasarlolista-mcp",
                            "version": APP_VERSION,
                        },
                    },
                },
            )
            return

        if method == "notifications/initialized":
            self.send_response(HTTPStatus.ACCEPTED)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        if method == "ping":
            self._send_json(
                HTTPStatus.OK,
                {"jsonrpc": "2.0", "id": req_id, "result": {}},
            )
            return

        if method == "tools/list":
            self._send_json(
                HTTPStatus.OK,
                {"jsonrpc": "2.0", "id": req_id, "result": {"tools": MCP_TOOLS}},
            )
            return

        if method == "tools/call":
            tool_name = params.get("name")
            if not isinstance(tool_name, str) or not tool_name.strip():
                self._send_mcp_error(
                    HTTPStatus.BAD_REQUEST,
                    -32602,
                    "Invalid params: tool name is required.",
                    req_id=req_id,
                )
                return
            tool_name = tool_name.strip()
            raw_args = params.get("arguments")
            if raw_args is not None and not isinstance(raw_args, dict):
                self._send_mcp_error(
                    HTTPStatus.BAD_REQUEST,
                    -32602,
                    "Invalid params: arguments must be an object.",
                    req_id=req_id,
                )
                return
            tool_args = raw_args or {}

            try:
                result, target, status, summary = _execute_mcp_tool(self.db, tool_name, tool_args)
                is_error = status != "ok"
            except ApiError as exc:
                result = {"ok": False, "error": exc.message}
                target = str(
                    tool_args.get("listId")
                    or tool_args.get("itemId")
                    or tool_args.get("storeId")
                    or tool_args.get("entryId")
                    or tool_args.get("name")
                    or ""
                )
                status = "error"
                summary = exc.message
                is_error = True
            except Exception as exc:  # noqa: BLE001
                result = {"ok": False, "error": f"Internal error: {exc}"}
                target = ""
                status = "error"
                summary = f"Internal error: {exc}"
                is_error = True

            self.db.log_mcp_audit(
                client_name=client_name,
                tool_name=tool_name,
                target=target,
                status=status,
                summary=summary,
            )

            self._send_json(
                HTTPStatus.OK,
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [
                            {
                                "type": "text",
                                "text": json.dumps(result, ensure_ascii=False),
                            }
                        ],
                        "structuredContent": result,
                        "isError": is_error,
                    },
                },
            )
            return

        self._send_mcp_error(
            HTTPStatus.OK,
            -32601,
            f"Method not found: {method}",
            req_id=req_id,
        )

    def _read_json_body(self) -> Any:
        length_header = self.headers.get("Content-Length")
        if not length_header:
            return {}
        try:
            content_length = int(length_header)
        except ValueError:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen Content-Length fejléc.")
        if content_length <= 0:
            return {}
        if content_length > MAX_JSON_BODY_BYTES:
            raise ApiError(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "A kérés törzse túl nagy.")
        raw = self.rfile.read(content_length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen JSON törzs.")

    def _parse_url(self) -> tuple[str, dict[str, list[str]]]:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parse_qs(parsed.query)
        return path, query

    def _handle_api(self, method: str, path: str, query: dict[str, list[str]]) -> None:
        try:
            if method == "GET" and path == "/api/health":
                self._send_json(HTTPStatus.OK, self.db.get_health())
                return

            if method == "GET" and path == "/api/revision":
                self._send_json(HTTPStatus.OK, self.db.get_revision())
                return

            if method == "GET" and path == "/api/version":
                self._send_json(HTTPStatus.OK, get_version_info())
                return

            if method == "GET" and path == "/api/version/check":
                self._send_json(HTTPStatus.OK, check_for_updates())
                return

            if method == "POST" and path == "/api/update":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, perform_self_update(self.db, body))
                return

            # MCP Admin végpontok
            if path == "/api/mcp/tokens":
                if method == "GET":
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "ok": True,
                            "mcpEnabled": is_mcp_enabled(),
                            "mcpAllowPublic": is_mcp_allow_public(),
                            "mcpEndpoint": "/mcp",
                            "tokens": self.db.list_mcp_tokens(),
                        },
                    )
                    return
                if method == "POST":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.CREATED, self.db.create_mcp_token(body))
                    return

            m_mcp_tok = re.fullmatch(r"/api/mcp/tokens/([^/]+)", path)
            if m_mcp_tok and method == "DELETE":
                self._send_json(HTTPStatus.OK, self.db.revoke_mcp_token(m_mcp_tok.group(1)))
                return

            if path == "/api/mcp/logs" and method == "GET":
                raw_limit = query.get("limit", ["100"])[0]
                try:
                    limit = int(raw_limit)
                except ValueError:
                    limit = 100
                self._send_json(HTTPStatus.OK, {"ok": True, "logs": self.db.get_mcp_logs(limit)})
                return

            if method == "GET" and path == "/api/snapshot":
                self._send_json(HTTPStatus.OK, self.db.get_snapshot())
                return

            if method == "POST" and path == "/api/import":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, self.db.import_snapshot(body))
                return

            if method == "PUT" and path == "/api/state":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, self.db.replace_state(body))
                return

            # AI Asszisztens végpontok
            if path == "/api/ai/settings":
                if method == "GET":
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "ok": True,
                            "settings": self.db.get_ai_settings(include_secret=False),
                            "presets": AI_PROMPT_PRESETS,
                        },
                    )
                    return
                if method == "PUT":
                    body = self._read_json_body()
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "ok": True,
                            "settings": self.db.update_ai_settings(body),
                        },
                    )
                    return

            if path == "/api/ai/models" and method == "POST":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, ai_list_models(self.db, body))
                return

            if path == "/api/ai/chat" and method == "POST":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, ai_chat(self.db, body))
                return

            if path == "/api/ai/confirm" and method == "POST":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, ai_confirm(self.db, body))
                return

            # Lists
            if path == "/api/lists":
                if method == "GET":
                    inc = query.get("includeArchived", ["true"])[0].lower() != "false"
                    self._send_json(HTTPStatus.OK, {"ok": True, "lists": self.db.get_lists(inc)})
                    return
                if method == "POST":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.CREATED, {"ok": True, "list": self.db.create_list(body)})
                    return

            m_list_dup = re.fullmatch(r"/api/lists/([^/]+)/duplicate", path)
            if m_list_dup and method == "POST":
                body = self._read_json_body()
                self._send_json(HTTPStatus.CREATED, self.db.duplicate_list(m_list_dup.group(1), body))
                return

            m_list_items = re.fullmatch(r"/api/lists/([^/]+)/items", path)
            if m_list_items and method == "GET":
                items = self.db.get_items(m_list_items.group(1), require_list=True)
                self._send_json(HTTPStatus.OK, {"ok": True, "items": items})
                return

            m_list = re.fullmatch(r"/api/lists/([^/]+)", path)
            if m_list:
                lid = m_list.group(1)
                if method == "PATCH":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.OK, {"ok": True, "list": self.db.update_list(lid, body)})
                    return
                if method == "DELETE":
                    self._send_json(HTTPStatus.OK, self.db.delete_list(lid))
                    return

            # Items
            if path == "/api/items":
                if method == "GET":
                    lid = query.get("listId", [None])[0]
                    self._send_json(HTTPStatus.OK, {"ok": True, "items": self.db.get_items(lid)})
                    return
                if method == "POST":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.CREATED, self.db.create_item(body))
                    return

            m_item = re.fullmatch(r"/api/items/([^/]+)", path)
            if m_item:
                iid = m_item.group(1)
                if method == "PATCH":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.OK, self.db.update_item(iid, body))
                    return
                if method == "DELETE":
                    self._send_json(HTTPStatus.OK, self.db.delete_item(iid))
                    return

            # Stores
            if path == "/api/stores":
                if method == "GET":
                    self._send_json(HTTPStatus.OK, {"ok": True, "stores": self.db.get_stores()})
                    return
                if method == "POST":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.CREATED, {"ok": True, "store": self.db.create_store(body)})
                    return

            m_store = re.fullmatch(r"/api/stores/([^/]+)", path)
            if m_store:
                sid = m_store.group(1)
                if method == "PATCH":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.OK, {"ok": True, "store": self.db.update_store(sid, body)})
                    return
                if method == "DELETE":
                    self._send_json(HTTPStatus.OK, self.db.delete_store(sid))
                    return

            # Catalog
            if path == "/api/catalog":
                if method == "GET":
                    q = query.get("query", [None])[0]
                    self._send_json(HTTPStatus.OK, {"ok": True, "catalog": self.db.get_catalog(q)})
                    return
                if method == "POST":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.CREATED, {"ok": True, "entry": self.db.create_catalog_entry(body)})
                    return
                if method == "DELETE":
                    self._send_json(HTTPStatus.OK, self.db.clear_catalog())
                    return

            if path == "/api/catalog/merge" and method == "POST":
                body = self._read_json_body()
                self._send_json(HTTPStatus.OK, self.db.merge_catalog_entries(body))
                return

            m_cat = re.fullmatch(r"/api/catalog/([^/]+)", path)
            if m_cat:
                cid = m_cat.group(1)
                if method == "PATCH":
                    body = self._read_json_body()
                    self._send_json(HTTPStatus.OK, {"ok": True, "entry": self.db.update_catalog_entry(cid, body)})
                    return
                if method == "DELETE":
                    self._send_json(HTTPStatus.OK, self.db.delete_catalog_entry(cid))
                    return

            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Ismeretlen API végpont."})
        except ApiError as exc:
            self._send_json(exc.status, {"ok": False, "error": exc.message})
        except Exception as exc:  # noqa: BLE001
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": f"Szerverhiba: {exc}"})

    def _serve_static(self, path: str, head_only: bool = False) -> None:
        rel_raw = path.lstrip("/")
        if not rel_raw:
            rel_raw = "index.html"

        if "\\" in rel_raw or "\x00" in rel_raw:
            self.send_error(HTTPStatus.FORBIDDEN, "Hozzáférés megtagadva")
            return

        parts = [p for p in rel_raw.split("/") if p]
        if not parts:
            parts = ["index.html"]

        # Biztonsági szűrés: path traversal, rejtett fájlok, data/ mappa, server.py
        for part in parts:
            if part in (".", "..") or part.startswith(".") or part == "__pycache__":
                self.send_error(HTTPStatus.FORBIDDEN, "Hozzáférés megtagadva")
                return

        if parts[0].lower() == "data":
            self.send_error(HTTPStatus.FORBIDDEN, "Hozzáférés megtagadva")
            return

        if len(parts) == 1 and parts[0].lower() == "server.py":
            self.send_error(HTTPStatus.FORBIDDEN, "Hozzáférés megtagadva")
            return

        try:
            target = (BASE_DIR / Path(*parts)).resolve()
            resolved_rel = target.relative_to(BASE_DIR)
        except (ValueError, OSError):
            self.send_error(HTTPStatus.FORBIDDEN, "Hozzáférés megtagadva")
            return

        rel_parts = resolved_rel.parts
        if (
            not rel_parts
            or any(p.startswith(".") or p == "__pycache__" for p in rel_parts)
            or rel_parts[0].lower() == "data"
            or (len(rel_parts) == 1 and rel_parts[0].lower() == "server.py")
        ):
            self.send_error(HTTPStatus.FORBIDDEN, "Hozzáférés megtagadva")
            return

        if target.is_dir():
            target = target / "index.html"

        if not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "A fájl nem található")
            return

        ext = target.suffix.lower()
        content_type = EXTRA_MIME_TYPES.get(ext)
        if not content_type:
            guessed, _ = mimetypes.guess_type(str(target))
            content_type = guessed or "application/octet-stream"

        try:
            data = target.read_bytes()
        except OSError:
            self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR, "Fájl olvasási hiba")
            return

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        if target.name == "sw.js":
            self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if not head_only:
            self.wfile.write(data)

    def do_GET(self) -> None:
        path, query = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_method_not_allowed()
        elif path.startswith("/api/"):
            self._handle_api("GET", path, query)
        else:
            self._serve_static(path, head_only=False)

    def do_HEAD(self) -> None:
        path, _ = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_method_not_allowed()
        elif path.startswith("/api/"):
            self.send_response(HTTPStatus.METHOD_NOT_ALLOWED)
            self.end_headers()
        else:
            self._serve_static(path, head_only=True)

    def do_OPTIONS(self) -> None:
        path, _ = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_options()
        else:
            self.send_response(HTTPStatus.NO_CONTENT)
            self.send_header("Content-Length", "0")
            self.end_headers()

    def do_POST(self) -> None:
        path, query = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_post()
        elif path.startswith("/api/"):
            self._handle_api("POST", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})

    def do_PUT(self) -> None:
        path, query = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_method_not_allowed()
        elif path.startswith("/api/"):
            self._handle_api("PUT", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})

    def do_PATCH(self) -> None:
        path, query = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_method_not_allowed()
        elif path.startswith("/api/"):
            self._handle_api("PATCH", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})

    def do_DELETE(self) -> None:
        path, query = self._parse_url()
        if path == "/mcp":
            self._handle_mcp_method_not_allowed()
        elif path.startswith("/api/"):
            self._handle_api("DELETE", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})


class BevasarlolistaServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, server_address: tuple[str, int], db: Database) -> None:
        self.db = db
        super().__init__(server_address, BevasarlolistaHandler)


def main() -> None:
    host = os.environ.get("HOST", DEFAULT_HOST).strip() or DEFAULT_HOST
    port_raw = os.environ.get("PORT", str(DEFAULT_PORT)).strip()
    try:
        port = int(port_raw) if port_raw else DEFAULT_PORT
    except ValueError:
        port = DEFAULT_PORT
    db_env = os.environ.get("DB_PATH", "").strip()
    db_path = Path(db_env) if db_env else DEFAULT_DB_PATH

    db = Database(db_path)
    httpd = BevasarlolistaServer((host, port), db)
    print(f"Bevásárlólista szerver fut: http://{host}:{port} (DB: {db_path})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nSzerver leállítása...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
