#!/usr/bin/env python3
"""Bevásárlólista PWA — SQLite + REST API backend és statikus fájlszerver.

Kizárólag Python 3.12 standard library modulokat használ.
"""

from __future__ import annotations

import base64
import json
import mimetypes
import os
import re
import sqlite3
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

MAX_JSON_BODY_BYTES = 20 * 1024 * 1024  # 20 MiB

ANY_STORE_ID = "barhol"
DEFAULT_STORE_COLOR = "#64748b"
DEFAULT_UNIT = "db"
FALLBACK_CATEGORY_ID = "egyeb"

AI_DEFAULT_ASSISTANT_NAME = "Bevásárló Asszisztens"
AI_DEFAULT_PRESET_ID = "general"
AI_PENDING_TTL_SECONDS = 30 * 60
AI_MAX_TEXT_ATTACHMENT_CHARS = 60_000
AI_MODELS_TIMEOUT_SECONDS = 30
AI_CHAT_TIMEOUT_SECONDS = 90

AI_COMMON_UNITS = (
    "db",
    "kg",
    "dkg",
    "g",
    "l",
    "dl",
    "ml",
    "csomag",
    "doboz",
    "üveg",
    "konzerv",
    "szál",
    "fej",
    "gerezd",
)

AI_PROMPT_PRESETS: list[dict[str, str]] = [
    {
        "id": "general",
        "name": "Általános asszisztens",
        "description": "Segítőkész magyar bevásárlólista-asszisztens, aki rendszerezi a kéréseket, a meglévő eszközöket használja, és röviden, átláthatóan válaszol.",
        "systemPrompt": (
            "Segítőkész magyar bevásárlólista-asszisztens vagy. Rendszerezed a felhasználó kéréseit, "
            "a rendelkezésre álló eszközökkel kezeled a listákat, tételeket, üzleteket és a tételtörzset, "
            "majd röviden, átláthatóan, magyarul válaszolsz."
        ),
    },
    {
        "id": "dictation",
        "name": "Diktálásból gyors lista",
        "description": "A bediktált vagy felsorolt szövegből pontos tételeket, mennyiséget, mértékegységet, kategóriát és üzletet nyer ki, és egyből rögzíti az add_items eszközzel.",
        "systemPrompt": (
            "Diktálás-feldolgozó bevásárlólista-asszisztens vagy. A bediktált vagy gyorsan felsorolt szövegből "
            "nyerd ki a pontos tételeket, mennyiséget, mértékegységet, kategóriát és üzletet, és egyből rögzítsd "
            "őket az add_items eszközzel. Válaszolj röviden a felvett tételek összegzésével."
        ),
    },
    {
        "id": "recipe",
        "name": "Receptből bevásárlólista",
        "description": "Recept szövegből, képből vagy PDF-ből összegyűjti a hozzávalókat, összevonja az azonos alapanyagokat, és listára teszi őket.",
        "systemPrompt": (
            "Recept-elemző bevásárlólista-asszisztens vagy. A kapott recept szövegéből, képéből vagy PDF-éből "
            "gyűjtsd össze a hozzávalókat, vond össze az azonos alapanyagokat és mennyiségeket, majd tedd őket "
            "a megfelelő bevásárlólistára az add_items eszközzel."
        ),
    },
    {
        "id": "budget",
        "name": "Takarékos tervező",
        "description": "Figyel a becsült árakra, segít üzletenként csoportosítani és átlátni a költségkeretet.",
        "systemPrompt": (
            "Takarékos bevásárlólista-tervező asszisztens vagy. Figyelj a becsült árakra, segíts a tételeket "
            "üzletenként észszerűen csoportosítani, és támogasd a felhasználót a költségkeret átlátásában."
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

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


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
        "lastPrice": float(row["last_price"]),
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
                        last_price REAL NOT NULL DEFAULT 0,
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
                        base_url TEXT NOT NULL DEFAULT '',
                        api_key TEXT NOT NULL DEFAULT '',
                        model TEXT NOT NULL DEFAULT '',
                        assistant_name TEXT NOT NULL DEFAULT 'Bevásárló Asszisztens',
                        preset_id TEXT NOT NULL DEFAULT 'general',
                        system_prompt TEXT NOT NULL DEFAULT '',
                        updated_at TEXT NOT NULL
                    );

                    CREATE INDEX IF NOT EXISTS idx_items_list_id ON items(list_id);
                    CREATE INDEX IF NOT EXISTS idx_items_store_id ON items(store_id);
                    CREATE INDEX IF NOT EXISTS idx_catalog_normalized_name ON catalog(normalized_name);
                    """
                )
                self._ensure_default_stores_locked()
                self._ensure_default_ai_settings_locked()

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

    def _ensure_default_ai_settings_locked(self) -> None:
        row = self.conn.execute("SELECT id FROM ai_settings WHERE id = 'default'").fetchone()
        if row is None:
            ts = now_iso()
            default_prompt = AI_PROMPT_PRESETS[0]["systemPrompt"]
            self.conn.execute(
                """
                INSERT INTO ai_settings (
                    id, base_url, api_key, model, assistant_name, preset_id, system_prompt, updated_at
                ) VALUES ('default', '', '', '', ?, ?, ?, ?)
                """,
                (AI_DEFAULT_ASSISTANT_NAME, AI_DEFAULT_PRESET_ID, default_prompt, ts),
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
        price: float,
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
                    last_price = ?, use_count = ?, last_used_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    name.strip(),
                    normalize_category(category),
                    normalize_unit(unit),
                    store_id,
                    float(price),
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
                default_store_id, last_price, use_count, last_used_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id,
                name.strip(),
                normalized,
                normalize_category(category),
                normalize_unit(unit),
                store_id,
                float(price),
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
        }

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
        price = parse_number(raw.get("lastPrice"))
        if price is None or price < 0:
            price = 0.0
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
            "last_price": float(price),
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
                                    default_store_id = ?, last_price = ?, use_count = MAX(use_count, ?),
                                    last_used_at = MAX(last_used_at, ?), updated_at = ?
                                WHERE id = ?
                                """,
                                (
                                    cat["name"],
                                    cat["normalized_name"],
                                    cat["default_category"],
                                    cat["default_unit"],
                                    store_id,
                                    cat["last_price"],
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
                                default_store_id, last_price, use_count, last_used_at, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT(normalized_name) DO UPDATE SET
                                name = excluded.name,
                                default_category = excluded.default_category,
                                default_unit = excluded.default_unit,
                                default_store_id = excluded.default_store_id,
                                last_price = excluded.last_price,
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
                                cat["last_price"],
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
                                default_store_id, last_price, use_count, last_used_at, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                cat["id"],
                                cat["name"],
                                cat["normalized_name"],
                                cat["default_category"],
                                cat["default_unit"],
                                store_id,
                                cat["last_price"],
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
                    name, category, unit, store_id, price, ts, ts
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

        raw_price = payload.get("lastPrice")
        if raw_price is None or (isinstance(raw_price, str) and not raw_price.strip()):
            price = 0.0
        else:
            parsed_price = parse_number(raw_price)
            if parsed_price is None or parsed_price < 0:
                raise ApiError(
                    HTTPStatus.BAD_REQUEST,
                    "Az árnak 0 vagy annál nagyobb érvényes számnak kell lennie.",
                )
            price = parsed_price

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
                        default_store_id, last_price, use_count, last_used_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                    """,
                    (
                        new_id,
                        name,
                        normalized,
                        default_category,
                        default_unit,
                        default_store_id,
                        price,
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

            next_price = float(existing["last_price"])
            if "lastPrice" in payload:
                raw_price = payload.get("lastPrice")
                if raw_price is None or (isinstance(raw_price, str) and not raw_price.strip()):
                    next_price = 0.0
                else:
                    parsed_price = parse_number(raw_price)
                    if parsed_price is None or parsed_price < 0:
                        raise ApiError(
                            HTTPStatus.BAD_REQUEST,
                            "Az árnak 0 vagy annál nagyobb érvényes számnak kell lennie.",
                        )
                    next_price = parsed_price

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
                        default_store_id = ?, last_price = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        next_name,
                        next_normalized,
                        next_category,
                        next_unit,
                        next_store_id,
                        next_price,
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

            env_base_url = os.environ.get("AI_BASE_URL", "").strip()
            env_api_key = os.environ.get("AI_API_KEY", "").strip()
            env_model = os.environ.get("AI_MODEL", "").strip()
            env_name = os.environ.get("AI_ASSISTANT_NAME", "").strip()
            env_preset = os.environ.get("AI_PRESET_ID", "").strip()
            env_prompt = os.environ.get("AI_SYSTEM_PROMPT", "").strip()

            base_url = normalize_base_url(env_base_url) if env_base_url else (row["base_url"] or "")
            raw_key = env_api_key if env_api_key else (row["api_key"] or "")
            model = env_model if env_model else (row["model"] or "")
            assistant_name = env_name if env_name else (row["assistant_name"] or AI_DEFAULT_ASSISTANT_NAME)
            preset_id = env_preset if env_preset else (row["preset_id"] or AI_DEFAULT_PRESET_ID)
            system_prompt = env_prompt if env_prompt else (row["system_prompt"] or "")

            result: dict[str, Any] = {
                "baseUrl": base_url,
                "hasApiKey": bool(raw_key),
                "apiKeyMasked": mask_api_key(raw_key),
                "model": model,
                "assistantName": assistant_name,
                "presetId": preset_id,
                "systemPrompt": system_prompt,
                "updatedAt": row["updated_at"],
                "envOverrides": {
                    "baseUrl": bool(env_base_url),
                    "apiKey": bool(env_api_key),
                    "model": bool(env_model),
                    "assistantName": bool(env_name),
                    "presetId": bool(env_preset),
                    "systemPrompt": bool(env_prompt),
                },
            }
            if include_secret:
                result["_apiKey"] = raw_key
            return result

    def update_ai_settings(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Érvénytelen AI beállítás adatok.")

        with self.lock:
            self._ensure_default_ai_settings_locked()
            existing = self.conn.execute("SELECT * FROM ai_settings WHERE id = 'default'").fetchone()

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
                    SET base_url = ?, api_key = ?, model = ?, assistant_name = ?,
                        preset_id = ?, system_prompt = ?, updated_at = ?
                    WHERE id = 'default'
                    """,
                    (
                        next_base_url,
                        next_api_key,
                        next_model,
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
                    self._upsert_catalog_from_item_locked(name, category, unit, store_id, price, ts, ts)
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

    def get_summary(self, list_id: str | None = None) -> dict[str, Any]:
        with self.lock:
            stores_map = {
                r["id"]: r["name"]
                for r in self.conn.execute("SELECT id, name FROM stores").fetchall()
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
                scope_name = "Összes aktív lista"

            total_items = len(rows)
            purchased_items = sum(1 for r in rows if r["purchased"])
            remaining_items = total_items - purchased_items
            total_price = sum(float(r["estimated_price"] or 0) * float(r["quantity"] or 1) for r in rows)
            remaining_price = sum(
                float(r["estimated_price"] or 0) * float(r["quantity"] or 1)
                for r in rows
                if not r["purchased"]
            )

            by_store: dict[str, dict[str, Any]] = {}
            by_category: dict[str, dict[str, Any]] = {}
            for r in rows:
                sid = r["store_id"]
                sname = stores_map.get(sid, sid)
                st_entry = by_store.setdefault(sid, {"storeName": sname, "count": 0, "estimatedTotal": 0.0})
                st_entry["count"] += 1
                st_entry["estimatedTotal"] += float(r["estimated_price"] or 0) * float(r["quantity"] or 1)

                cid = r["category"]
                cat_entry = by_category.setdefault(cid, {"category": cid, "count": 0, "estimatedTotal": 0.0})
                cat_entry["count"] += 1
                cat_entry["estimatedTotal"] += float(r["estimated_price"] or 0) * float(r["quantity"] or 1)

        return {
            "scope": scope_name,
            "listId": list_id,
            "totalItems": total_items,
            "purchasedItems": purchased_items,
            "remainingItems": remaining_items,
            "estimatedTotal": round(total_price, 2),
            "remainingEstimatedTotal": round(remaining_price, 2),
            "byStore": list(by_store.values()),
            "byCategory": list(by_category.values()),
        }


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
) -> dict[str, str]:
    token = str(uuid.uuid4())
    now_ts = time.time()
    with PENDING_AI_LOCK:
        _purge_expired_pending_locked(now_ts)
        PENDING_AI_ACTIONS[token] = {
            "token": token,
            "toolName": tool_name,
            "title": title,
            "description": description,
            "actionType": action_type,
            "params": params,
            "expiresAt": now_ts + AI_PENDING_TTL_SECONDS,
        }
    return {
        "token": token,
        "toolName": tool_name,
        "title": title,
        "description": description,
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
        ) from exc
    except urllib.error.URLError as exc:
        raise ApiError(
            HTTPStatus.BAD_GATEWAY,
            f"Nem sikerült kapcsolódni az AI szolgáltatóhoz: {exc.reason}",
        ) from exc
    except TimeoutError as exc:
        raise ApiError(
            HTTPStatus.GATEWAY_TIMEOUT,
            "Az AI szolgáltató válasza időtúllépés miatt megszakadt.",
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
    raw_base = payload.get("baseUrl")
    if raw_base is not None and not isinstance(raw_base, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, "A baseUrl mezőnek szövegnek kell lennie.")
    base_url = normalize_base_url(raw_base) if isinstance(raw_base, str) and raw_base.strip() else saved["baseUrl"]

    raw_key = payload.get("apiKey")
    if raw_key is not None and not isinstance(raw_key, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, "Az apiKey mezőnek szövegnek kell lennie.")
    api_key = raw_key.strip() if isinstance(raw_key, str) and raw_key.strip() else saved["_apiKey"]

    if not base_url:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Add meg az AI API alap URL-jét (baseUrl) először.")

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
            "description": "Keres a tételtörzsben (korábbi tételek, alapértelmezett kategória, egység, üzlet, ár).",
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
                "properties": {"listId": {"type": "string", "description": "Opcionális lista azonosító."}},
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
                    "lastPrice": {"type": "number"},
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
                            "lastPrice": {"type": "number"},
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


def _build_ai_system_prompt(db: Database, settings: dict[str, Any], active_list_id: str | None) -> str:
    assistant_name = settings.get("assistantName") or AI_DEFAULT_ASSISTANT_NAME
    custom_prompt = (settings.get("systemPrompt") or "").strip()
    if not custom_prompt:
        preset_id = settings.get("presetId") or AI_DEFAULT_PRESET_ID
        for p in AI_PROMPT_PRESETS:
            if p["id"] == preset_id:
                custom_prompt = p["systemPrompt"]
                break
        if not custom_prompt:
            custom_prompt = AI_PROMPT_PRESETS[0]["systemPrompt"]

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
        f"Gyakori mértékegységek: {', '.join(AI_COMMON_UNITS)}\n"
        f"Üzletek: {json.dumps(stores, ensure_ascii=False)}\n"
        f"Listák: {json.dumps(lists_summary, ensure_ascii=False)}\n"
        f"{active_list_block}\n\n"
        "Eszközhasználati útmutató:\n"
        "- Tételek hozzáadásához használd az `add_items` eszközt (több tételt egyetlen hívásban!).\n"
        "- Olvasó és író műveleteket közvetlenül végrehajthatsz.\n"
        "- A törlő műveletek (delete_list, delete_item, clear_purchased_items, delete_store, delete_catalog_entry) "
        "jóváhagyási várólistára kerülnek; ilyenkor jelezd a felhasználónak, hogy jóváhagyást igényelnek.\n"
        "- Mindig magyarul, tömören és érthetően válaszolj."
    )


def _execute_ai_tool(
    db: Database,
    tool_name: str,
    args: dict[str, Any],
    active_list_id: str | None,
    executed_actions: list[dict[str, str]],
    pending_actions: list[dict[str, str]],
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
        return db.get_catalog(q), False
    if tool_name == "get_summary":
        lid = args.get("listId")
        return db.get_summary(str(lid).strip() if isinstance(lid, str) and lid.strip() else None), False

    # Író eszközök
    if tool_name == "create_list":
        res = db.create_list({"name": args.get("name")})
        executed_actions.append({"toolName": tool_name, "summary": f"Lista létrehozva: {res['name']}"})
        return res, True

    if tool_name == "rename_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"name": args.get("name")})
        executed_actions.append({"toolName": tool_name, "summary": f"Lista átnevezve: {res['name']}"})
        return res, True

    if tool_name == "archive_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"archived": True})
        executed_actions.append({"toolName": tool_name, "summary": f"Lista archiválva: {res['name']}"})
        return res, True

    if tool_name == "unarchive_list":
        lid = str(args.get("listId") or "").strip()
        res = db.update_list(lid, {"archived": False})
        executed_actions.append({"toolName": tool_name, "summary": f"Lista visszaállítva: {res['name']}"})
        return res, True

    if tool_name == "duplicate_list":
        lid = str(args.get("listId") or "").strip()
        new_name = args.get("newName")
        res = db.duplicate_list(lid, {"name": new_name} if new_name is not None else None)
        executed_actions.append({"toolName": tool_name, "summary": f"Lista lemásolva: {res['list']['name']}"})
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
        executed_actions.append(
            {"toolName": tool_name, "summary": f"{cnt} tétel hozzáadva a(z) „{res['list']['name']}” listához."}
        )
        return res, True

    if tool_name == "update_item":
        iid = str(args.get("itemId") or "").strip()
        patch = args.get("patch") if isinstance(args.get("patch"), dict) else {}
        if "storeName" in patch and "storeId" not in patch:
            patch = dict(patch)
            patch["storeId"] = db.resolve_store_id(None, patch.get("storeName"))
        res = db.update_item(iid, patch)
        executed_actions.append({"toolName": tool_name, "summary": f"Tétel módosítva: {res['item']['name']}"})
        return res, True

    if tool_name == "toggle_item_purchased":
        iid = str(args.get("itemId") or "").strip()
        all_items = db.get_items()
        target = next((it for it in all_items if it["id"] == iid), None)
        if target is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "A tétel nem található.")
        res = db.update_item(iid, {"purchased": not target["purchased"]})
        state_lbl = "megvásárolva" if res["item"]["purchased"] else "visszavéve"
        executed_actions.append({"toolName": tool_name, "summary": f"Tétel {state_lbl}: {res['item']['name']}"})
        return res, True

    if tool_name == "create_store":
        res = db.create_store({"name": args.get("name"), "color": args.get("color")})
        executed_actions.append({"toolName": tool_name, "summary": f"Üzlet létrehozva: {res['name']}"})
        return res, True

    if tool_name == "update_store":
        sid = str(args.get("storeId") or "").strip()
        patch: dict[str, Any] = {}
        if "name" in args:
            patch["name"] = args["name"]
        if "color" in args:
            patch["color"] = args["color"]
        res = db.update_store(sid, patch)
        executed_actions.append({"toolName": tool_name, "summary": f"Üzlet módosítva: {res['name']}"})
        return res, True

    if tool_name == "create_catalog_entry":
        res = db.create_catalog_entry(
            {
                "name": args.get("name"),
                "defaultCategory": args.get("defaultCategory"),
                "defaultUnit": args.get("defaultUnit"),
                "defaultStoreId": args.get("defaultStoreId"),
                "lastPrice": args.get("lastPrice"),
            }
        )
        executed_actions.append({"toolName": tool_name, "summary": f"Tételtörzs-bejegyzés létrehozva: {res['name']}"})
        return res, True

    if tool_name == "update_catalog_entry":
        eid = str(args.get("entryId") or "").strip()
        patch = args.get("patch") if isinstance(args.get("patch"), dict) else {}
        res = db.update_catalog_entry(eid, patch)
        executed_actions.append({"toolName": tool_name, "summary": f"Tételtörzs módosítva: {res['name']}"})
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
            {"toolName": tool_name, "summary": f"Tételtörzs összevonva: {res['merged']['name']}"}
        )
        return res, True

    # Destruktív eszközök (jóváhagyás-kötelesek)
    if tool_name == "delete_list":
        lid = str(args.get("listId") or "").strip()
        lists = db.get_lists_with_counts()
        lst = next((x for x in lists if x["id"] == lid), None)
        if lst is None:
            raise ApiError(HTTPStatus.NOT_FOUND, "A lista nem található.")
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Lista törlése: {lst['name']}",
            description=f"A(z) „{lst['name']}” lista és {lst['itemCount']} tétele véglegesen törlődik.",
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
            description=f"A(z) „{target['name']}” tétel törlése a listáról.",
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
        pending = _queue_pending_action(
            tool_name=tool_name,
            title=f"Megvásárolt tételek törlése ({list_name})",
            description=f"{purchased_cnt} megvásárolt tétel törlése a(z) „{list_name}” listáról.",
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
            description=f"A(z) „{st['name']}” üzlet törlése (a kapcsolódó tételek „Bárhol” üzletre állnak át).",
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
            description=f"A(z) „{cat['name']}” bejegyzés törlése a tételtörzsből.",
            action_type="delete_catalog_entry",
            params={"entryId": eid},
        )
        pending_actions.append(pending)
        return {"pending_confirmation": True, "token": pending["token"], "message": pending["description"]}, False

    raise ApiError(HTTPStatus.BAD_REQUEST, f"Ismeretlen eszköz: {tool_name}")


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

    settings = db.get_ai_settings(include_secret=True)
    base_url = settings["baseUrl"]
    model = settings["model"]
    api_key = settings["_apiKey"]

    if not base_url:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Nincs beállítva AI API alap URL (baseUrl).")
    if not model:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Nincs kiválasztva AI modell (model).")

    warnings: list[str] = []
    if attachments:
        _process_ai_attachments(conv_messages, attachments, warnings)

    system_prompt = _build_ai_system_prompt(db, settings, active_list_id)
    loop_messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}, *conv_messages]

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
            if use_tools and "http 400" in err_lower and ("tool" in err_lower or "function" in err_lower):
                use_tools = False
                warnings.append(
                    "A kiválasztott modell nem támogatja az eszközhasználatot (tool calling), ezért sima szöveges módban válaszolt."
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
        reply_text = "A kért műveleteket feldolgoztam."
    elif not reply_text:
        msg = "Az asszisztens elérte az eszközhasználati lépéslimitet (6 kör) szöveges válasz nélkül. Próbáld meg pontosabban megfogalmazni a kérést."
        reply_text = msg
        warnings.append(msg)

    return {
        "ok": True,
        "reply": reply_text,
        "model": model,
        "executedActions": executed_actions,
        "pendingActions": pending_actions,
        "dataChanged": data_changed,
        "warnings": warnings,
    }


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
            "dataChanged": False,
        }

    atype = action["actionType"]
    params = action["params"]

    if atype == "delete_list":
        res = db.delete_list(params["listId"])
        summary = f"Lista törölve: {res['deleted']['name']} ({res['removedItemCount']} tétel eltávolítva)."
    elif atype == "delete_item":
        res = db.delete_item(params["itemId"])
        summary = f"Tétel törölve: {res['deleted']['name']}."
    elif atype == "clear_purchased_items":
        res = db.clear_purchased_items(params["listId"])
        summary = f"{res['removedCount']} megvásárolt tétel törölve a(z) „{res['list']['name']}” listáról."
    elif atype == "delete_store":
        res = db.delete_store(params["storeId"])
        summary = f"Üzlet törölve: {res['deleted']['name']}."
    elif atype == "delete_catalog_entry":
        res = db.delete_catalog_entry(params["entryId"])
        summary = f"Tételtörzs-bejegyzés törölve: {res['deleted']['name']}."
    else:
        raise ApiError(HTTPStatus.BAD_REQUEST, "Ismeretlen jóváhagyandó művelet.")

    return {
        "ok": True,
        "approved": True,
        "summary": summary,
        "dataChanged": True,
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

    def _send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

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
        if path.startswith("/api/"):
            self._handle_api("GET", path, query)
        else:
            self._serve_static(path, head_only=False)

    def do_HEAD(self) -> None:
        path, _ = self._parse_url()
        if path.startswith("/api/"):
            self.send_response(HTTPStatus.METHOD_NOT_ALLOWED)
            self.end_headers()
        else:
            self._serve_static(path, head_only=True)

    def do_POST(self) -> None:
        path, query = self._parse_url()
        if path.startswith("/api/"):
            self._handle_api("POST", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})

    def do_PUT(self) -> None:
        path, query = self._parse_url()
        if path.startswith("/api/"):
            self._handle_api("PUT", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})

    def do_PATCH(self) -> None:
        path, query = self._parse_url()
        if path.startswith("/api/"):
            self._handle_api("PATCH", path, query)
        else:
            self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"ok": False, "error": "Metódus nem engedélyezett."})

    def do_DELETE(self) -> None:
        path, query = self._parse_url()
        if path.startswith("/api/"):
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
