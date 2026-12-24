(function (global) {
  'use strict';

  /**
   * ============================================================================
   * TÁROLÁSI RÉTEG (storageAdapter)
   * ============================================================================
   * Megjegyzés a későbbi továbbfejlesztéshez:
   * A jelenlegi localStorage-alapú `storageAdapter` absztrakció (`getRaw`,
   * `setRaw`, `getJson`, `setJson`) választja le az üzleti logikát a fizikai
   * tárolásról. Későbbi backend / SQLite / REST API integráció esetén EZT a
   * `storageAdapter` réteget kell API- vagy SQLite-hívásokra cserélni (vagy
   * aszinkron adapterré alakítani), a fölötte lévő adatmodell és API megtartásával.
   */

  var STORAGE_KEYS = Object.freeze({
    legacyItems: 'bevasarlolista_items_v1',
    lists: 'bevasarlolista_lists_v2',
    items: 'bevasarlolista_items_v2',
    stores: 'bevasarlolista_stores_v2',
    catalog: 'bevasarlolista_catalog_v2',
    meta: 'bevasarlolista_meta_v2'
  });

  var ANY_STORE_ID = 'barhol';
  var DEFAULT_LIST_NAME = 'Bevásárlólista';

  var DEFAULT_CATEGORIES = Object.freeze([
    Object.freeze({ id: 'zoldseg', label: 'Zöldség–gyümölcs', color: '#22c55e' }),
    Object.freeze({ id: 'tejtermek', label: 'Tejtermék', color: '#38bdf8' }),
    Object.freeze({ id: 'pekaru', label: 'Pékáru', color: '#f59e0b' }),
    Object.freeze({ id: 'hus', label: 'Hús–hal', color: '#f43f5e' }),
    Object.freeze({ id: 'alapelelmiszer', label: 'Alapélelmiszer', color: '#a78bfa' }),
    Object.freeze({ id: 'ital', label: 'Ital', color: '#2dd4bf' }),
    Object.freeze({ id: 'haztartas', label: 'Háztartás', color: '#60a5fa' }),
    Object.freeze({ id: 'egyeb', label: 'Egyéb', color: '#94a3b8' })
  ]);

  var STORE_CATEGORY_ORDER = Object.freeze([
    'zoldseg',
    'hus',
    'tejtermek',
    'pekaru',
    'alapelelmiszer',
    'ital',
    'haztartas',
    'egyeb'
  ]);

  var DEFAULT_UNITS = Object.freeze([
    'db',
    'csomag',
    'kg',
    'dkg',
    'g',
    'l',
    'dl',
    'ml',
    'pohár',
    'üveg',
    'flakon',
    'doboz',
    'pár'
  ]);

  var DEFAULT_STORES = Object.freeze([
    Object.freeze({ id: 'barhol', name: 'Bárhol', color: '#64748b', isDefault: true, systemKey: 'any' }),
    Object.freeze({ id: 'tesco', name: 'Tesco', color: '#3b82f6', isDefault: true }),
    Object.freeze({ id: 'lidl', name: 'Lidl', color: '#eab308', isDefault: true }),
    Object.freeze({ id: 'aldi', name: 'Aldi', color: '#06b6d4', isDefault: true }),
    Object.freeze({ id: 'spar', name: 'Spar', color: '#22c55e', isDefault: true }),
    Object.freeze({ id: 'penny', name: 'Penny', color: '#f97316', isDefault: true }),
    Object.freeze({ id: 'auchan', name: 'Auchan', color: '#ef4444', isDefault: true }),
    Object.freeze({ id: 'cba', name: 'CBA', color: '#f43f5e', isDefault: true }),
    Object.freeze({ id: 'coop', name: 'Coop', color: '#14b8a6', isDefault: true }),
    Object.freeze({ id: 'dm', name: 'DM', color: '#a78bfa', isDefault: true }),
    Object.freeze({ id: 'rossmann', name: 'Rossmann', color: '#ec4899', isDefault: true })
  ]);

  var FALLBACK_CATEGORY_ID = 'egyeb';
  var DEFAULT_UNIT = 'db';
  var DEFAULT_STORE_COLOR = '#64748b';

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function toValidIso(value, fallbackIso) {
    if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
      return new Date(value).toISOString();
    }
    return fallbackIso || nowIso();
  }

  function normalizeForSearch(text) {
    var str = typeof text === 'string' ? text : String(text == null ? '' : text);
    str = str.trim().toLowerCase();
    if (typeof str.normalize === 'function') {
      str = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return str;
  }

  function generateId(prefix) {
    var p = typeof prefix === 'string' && prefix ? prefix : 'id';
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    var timestamp = Date.now().toString(16);
    var randA = Math.floor(Math.random() * 0xffffffff).toString(16);
    var randB = Math.floor(Math.random() * 0xffffffff).toString(16);
    while (randA.length < 8) {
      randA = '0' + randA;
    }
    while (randB.length < 8) {
      randB = '0' + randB;
    }
    return p + '-' + timestamp + '-' + randA + randB;
  }

  function parseLocaleNumber(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : NaN;
    }
    if (typeof value === 'string') {
      var trimmed = value.trim();
      if (trimmed === '') {
        return null;
      }
      var compact = trimmed.replace(/[\s\u00a0]/g, '').replace(/,/g, '.');
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(compact)) {
        return NaN;
      }
      var parsed = Number(compact);
      return Number.isFinite(parsed) ? parsed : NaN;
    }
    return NaN;
  }

  function normalizeUnit(unit) {
    if (typeof unit === 'string') {
      var trimmed = unit.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
    return DEFAULT_UNIT;
  }

  function normalizeCategory(category) {
    if (typeof category !== 'string') {
      return FALLBACK_CATEGORY_ID;
    }
    var trimmed = category.trim();
    if (!trimmed) {
      return FALLBACK_CATEGORY_ID;
    }
    var needle = normalizeForSearch(trimmed);
    for (var i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      var cat = DEFAULT_CATEGORIES[i];
      if (
        cat.id === trimmed ||
        normalizeForSearch(cat.id) === needle ||
        normalizeForSearch(cat.label) === needle
      ) {
        return cat.id;
      }
    }
    return FALLBACK_CATEGORY_ID;
  }

  // ============================================================================
  // storageAdapter (localStorage implementáció - később API/SQLite-ra cserélendő)
  // ============================================================================

  function getLocalStorage() {
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage !== null) {
        return global.localStorage;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  var storageAdapter = {
    getRaw: function (key) {
      var storage = getLocalStorage();
      if (!storage) {
        return null;
      }
      try {
        return storage.getItem(key);
      } catch (err) {
        return null;
      }
    },

    setRaw: function (key, value) {
      var storage = getLocalStorage();
      if (!storage) {
        return {
          ok: false,
          error: 'A helyi tároló (localStorage) nem érhető el.'
        };
      }
      try {
        storage.setItem(key, String(value));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: 'Nem sikerült menteni az adatokat a helyi tárolóba.'
        };
      }
    },

    getJson: function (key, fallback) {
      var raw = this.getRaw(key);
      if (raw === null || raw === '') {
        return fallback;
      }
      try {
        var parsed = JSON.parse(raw);
        return parsed === undefined ? fallback : parsed;
      } catch (err) {
        return fallback;
      }
    },

    setJson: function (key, value) {
      try {
        var serialized = JSON.stringify(value);
        return this.setRaw(key, serialized);
      } catch (err) {
        return {
          ok: false,
          error: 'Nem sikerült sorosítani a mentendő adatokat.'
        };
      }
    }
  };

  // ============================================================================
  // Klónozó és normalizáló segédfüggvények
  // ============================================================================

  function cloneList(list) {
    return {
      id: list.id,
      name: list.name,
      archived: Boolean(list.archived),
      createdAt: list.createdAt,
      updatedAt: list.updatedAt
    };
  }

  function cloneLists(lists) {
    var result = [];
    for (var i = 0; i < lists.length; i++) {
      result.push(cloneList(lists[i]));
    }
    return result;
  }

  function cloneStore(store) {
    var copy = {
      id: store.id,
      name: store.name,
      color: store.color,
      isDefault: Boolean(store.isDefault),
      createdAt: store.createdAt,
      updatedAt: store.updatedAt
    };
    if (store.systemKey) {
      copy.systemKey = store.systemKey;
    }
    return copy;
  }

  function cloneStores(stores) {
    var result = [];
    for (var i = 0; i < stores.length; i++) {
      result.push(cloneStore(stores[i]));
    }
    return result;
  }

  function cloneItem(item) {
    return {
      id: item.id,
      listId: item.listId,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      category: item.category,
      storeId: item.storeId,
      estimatedPrice: item.estimatedPrice,
      purchased: Boolean(item.purchased),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    };
  }

  function cloneItems(items) {
    var result = [];
    for (var i = 0; i < items.length; i++) {
      result.push(cloneItem(items[i]));
    }
    return result;
  }

  function cloneCatalogEntry(entry) {
    return {
      id: entry.id,
      name: entry.name,
      normalizedName: entry.normalizedName,
      defaultCategory: entry.defaultCategory,
      defaultUnit: entry.defaultUnit,
      defaultStoreId: entry.defaultStoreId,
      useCount: entry.useCount,
      lastUsedAt: entry.lastUsedAt,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt
    };
  }

  function cloneCatalogEntries(entries) {
    var result = [];
    for (var i = 0; i < entries.length; i++) {
      result.push(cloneCatalogEntry(entries[i]));
    }
    return result;
  }

  function normalizeStoredList(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      return null;
    }
    var createdAt = toValidIso(raw.createdAt, nowIso());
    var updatedAt = toValidIso(raw.updatedAt, createdAt);
    var id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('list');
    return {
      id: id,
      name: raw.name.trim(),
      archived: Boolean(raw.archived),
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  function normalizeStoredStore(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      return null;
    }
    var id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('store');
    var color = typeof raw.color === 'string' && raw.color.trim() ? raw.color.trim() : DEFAULT_STORE_COLOR;
    var createdAt = toValidIso(raw.createdAt, nowIso());
    var updatedAt = toValidIso(raw.updatedAt, createdAt);
    var store = {
      id: id,
      name: raw.name.trim(),
      color: color,
      isDefault: Boolean(raw.isDefault),
      createdAt: createdAt,
      updatedAt: updatedAt
    };
    if (id === ANY_STORE_ID || raw.systemKey === 'any') {
      store.systemKey = 'any';
      store.isDefault = true;
    }
    return store;
  }

  function buildDefaultStoreRecord(def, timestamp) {
    var ts = timestamp || nowIso();
    var rec = {
      id: def.id,
      name: def.name,
      color: def.color,
      isDefault: Boolean(def.isDefault),
      createdAt: ts,
      updatedAt: ts
    };
    if (def.systemKey) {
      rec.systemKey = def.systemKey;
    }
    return rec;
  }

  function normalizeStoredItem(raw, fallbackListId) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    if (typeof raw.name !== 'string') {
      return null;
    }
    var trimmedName = raw.name.trim();
    if (!trimmedName) {
      return null;
    }

    var qty = parseLocaleNumber(raw.quantity);
    if (qty === null || !Number.isFinite(qty) || qty <= 0) {
      qty = 1;
    }

    var price = 0;
    if (raw.estimatedPrice !== undefined && raw.estimatedPrice !== null && raw.estimatedPrice !== '') {
      var parsedPrice = parseLocaleNumber(raw.estimatedPrice);
      if (parsedPrice !== null && Number.isFinite(parsedPrice) && parsedPrice >= 0) {
        price = parsedPrice;
      }
    }

    var id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('item');
    var listId = typeof raw.listId === 'string' && raw.listId.trim()
      ? raw.listId.trim()
      : (typeof fallbackListId === 'string' && fallbackListId.trim() ? fallbackListId.trim() : '');
    var storeId = typeof raw.storeId === 'string' && raw.storeId.trim() ? raw.storeId.trim() : ANY_STORE_ID;
    var createdAt = toValidIso(raw.createdAt, nowIso());
    var updatedAt = toValidIso(raw.updatedAt, createdAt);

    return {
      id: id,
      listId: listId,
      name: trimmedName,
      quantity: qty,
      unit: normalizeUnit(raw.unit),
      category: normalizeCategory(raw.category),
      storeId: storeId,
      estimatedPrice: price,
      purchased: Boolean(raw.purchased),
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  function normalizeStoredCatalogEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      return null;
    }
    var trimmedName = raw.name.trim();
    var useCount = 0;
    if (typeof raw.useCount === 'number' && Number.isFinite(raw.useCount) && raw.useCount >= 0) {
      useCount = Math.floor(raw.useCount);
    }
    var createdAt = toValidIso(raw.createdAt, nowIso());
    var updatedAt = toValidIso(raw.updatedAt, createdAt);
    var lastUsedAt = toValidIso(raw.lastUsedAt, updatedAt);
    var storeId = typeof raw.defaultStoreId === 'string' && raw.defaultStoreId.trim()
      ? raw.defaultStoreId.trim()
      : ANY_STORE_ID;

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('cat'),
      name: trimmedName,
      normalizedName: normalizeForSearch(trimmedName),
      defaultCategory: normalizeCategory(raw.defaultCategory),
      defaultUnit: normalizeUnit(raw.defaultUnit),
      defaultStoreId: storeId,
      useCount: useCount,
      lastUsedAt: lastUsedAt,
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  // ============================================================================
  // Belső olvasó / író segédek (in-memory + localStorage tükör)
  // ============================================================================

  var memoryCache = {
    meta: null,
    lists: null,
    items: null,
    stores: null,
    catalog: null
  };

  function cloneMeta(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
      return {};
    }
    var copy = {};
    var keys = Object.keys(meta);
    for (var i = 0; i < keys.length; i++) {
      copy[keys[i]] = meta[keys[i]];
    }
    return copy;
  }

  function readMetaRaw() {
    if (memoryCache.meta !== null) {
      return cloneMeta(memoryCache.meta);
    }
    var parsed = storageAdapter.getJson(STORAGE_KEYS.meta, null);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      memoryCache.meta = {};
      return {};
    }
    memoryCache.meta = cloneMeta(parsed);
    return cloneMeta(memoryCache.meta);
  }

  function writeMetaRaw(meta) {
    memoryCache.meta = cloneMeta(meta);
    return storageAdapter.setJson(STORAGE_KEYS.meta, memoryCache.meta);
  }

  function readListsRaw() {
    if (memoryCache.lists !== null) {
      return cloneLists(memoryCache.lists);
    }
    var parsed = storageAdapter.getJson(STORAGE_KEYS.lists, []);
    if (!Array.isArray(parsed)) {
      memoryCache.lists = [];
      return [];
    }
    var result = [];
    for (var i = 0; i < parsed.length; i++) {
      var norm = normalizeStoredList(parsed[i]);
      if (norm) {
        result.push(norm);
      }
    }
    memoryCache.lists = cloneLists(result);
    return result;
  }

  function writeListsRaw(lists) {
    memoryCache.lists = cloneLists(lists);
    return storageAdapter.setJson(STORAGE_KEYS.lists, memoryCache.lists);
  }

  function readItemsRaw() {
    if (memoryCache.items !== null) {
      return cloneItems(memoryCache.items);
    }
    var parsed = storageAdapter.getJson(STORAGE_KEYS.items, []);
    if (!Array.isArray(parsed)) {
      memoryCache.items = [];
      return [];
    }
    var result = [];
    for (var i = 0; i < parsed.length; i++) {
      var norm = normalizeStoredItem(parsed[i]);
      if (norm) {
        result.push(norm);
      }
    }
    memoryCache.items = cloneItems(result);
    return result;
  }

  function writeItemsRaw(items) {
    memoryCache.items = cloneItems(items);
    return storageAdapter.setJson(STORAGE_KEYS.items, memoryCache.items);
  }

  function readStoresRaw() {
    if (memoryCache.stores !== null) {
      return cloneStores(memoryCache.stores);
    }
    var parsed = storageAdapter.getJson(STORAGE_KEYS.stores, []);
    if (!Array.isArray(parsed)) {
      parsed = [];
    }
    var result = [];
    var hasAny = false;
    for (var i = 0; i < parsed.length; i++) {
      var norm = normalizeStoredStore(parsed[i]);
      if (norm) {
        if (norm.id === ANY_STORE_ID) {
          hasAny = true;
        }
        result.push(norm);
      }
    }
    if (!hasAny) {
      result.unshift(buildDefaultStoreRecord(DEFAULT_STORES[0], nowIso()));
    }
    memoryCache.stores = cloneStores(result);
    return result;
  }

  function writeStoresRaw(stores) {
    memoryCache.stores = cloneStores(stores);
    return storageAdapter.setJson(STORAGE_KEYS.stores, memoryCache.stores);
  }

  function readCatalogRaw() {
    if (memoryCache.catalog !== null) {
      return cloneCatalogEntries(memoryCache.catalog);
    }
    var parsed = storageAdapter.getJson(STORAGE_KEYS.catalog, []);
    if (!Array.isArray(parsed)) {
      memoryCache.catalog = [];
      return [];
    }
    var result = [];
    for (var i = 0; i < parsed.length; i++) {
      var norm = normalizeStoredCatalogEntry(parsed[i]);
      if (norm) {
        result.push(norm);
      }
    }
    memoryCache.catalog = cloneCatalogEntries(result);
    return result;
  }

  function writeCatalogRaw(catalog) {
    memoryCache.catalog = cloneCatalogEntries(catalog);
    return storageAdapter.setJson(STORAGE_KEYS.catalog, memoryCache.catalog);
  }

  function resolveValidStoreId(storeId, stores) {
    if (typeof storeId !== 'string' || !storeId.trim()) {
      return ANY_STORE_ID;
    }
    var trimmed = storeId.trim();
    var list = Array.isArray(stores) ? stores : readStoresRaw();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === trimmed) {
        return list[i].id;
      }
    }
    return ANY_STORE_ID;
  }

  function upsertCatalogEntryInArray(catalog, itemData, timestamp) {
    var ts = timestamp || nowIso();
    var normalized = normalizeForSearch(itemData.name);
    if (!normalized) {
      return null;
    }

    var targetIndex = -1;
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].normalizedName === normalized) {
        targetIndex = i;
        break;
      }
    }

    var usedAt = toValidIso(itemData.createdAt, ts);

    if (targetIndex !== -1) {
      var existing = catalog[targetIndex];
      var latestUsed = existing.lastUsedAt > usedAt ? existing.lastUsedAt : usedAt;
      var updated = {
        id: existing.id,
        name: itemData.name.trim(),
        normalizedName: normalized,
        defaultCategory: normalizeCategory(itemData.category),
        defaultUnit: normalizeUnit(itemData.unit),
        defaultStoreId: typeof itemData.storeId === 'string' && itemData.storeId.trim()
          ? itemData.storeId.trim()
          : ANY_STORE_ID,
        useCount: (existing.useCount || 0) + 1,
        lastUsedAt: latestUsed,
        createdAt: existing.createdAt,
        updatedAt: ts
      };
      catalog[targetIndex] = updated;
      return updated;
    }

    var created = {
      id: generateId('cat'),
      name: itemData.name.trim(),
      normalizedName: normalized,
      defaultCategory: normalizeCategory(itemData.category),
      defaultUnit: normalizeUnit(itemData.unit),
      defaultStoreId: typeof itemData.storeId === 'string' && itemData.storeId.trim()
        ? itemData.storeId.trim()
        : ANY_STORE_ID,
      useCount: 1,
      lastUsedAt: usedAt,
      createdAt: ts,
      updatedAt: ts
    };
    catalog.push(created);
    return created;
  }

  function touchListUpdatedAt(listId, timestamp) {
    if (typeof listId !== 'string' || !listId.trim()) {
      return;
    }
    var lists = readListsRaw();
    var ts = timestamp || nowIso();
    var changed = false;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === listId) {
        lists[i].updatedAt = ts;
        changed = true;
        break;
      }
    }
    if (changed) {
      writeListsRaw(lists);
    }
  }

  // ============================================================================
  // Egyszeri átköltöztetés és inicializálás (ensureMigrated)
  // ============================================================================

  function ensureMigrated() {
    var meta = readMetaRaw();
    var metaChanged = false;
    var ts = nowIso();

    // 1. Üzletek egyszeri feltöltése, ha a stores kulcs még nem létezik
    if (storageAdapter.getRaw(STORAGE_KEYS.stores) === null) {
      var initialStores = [];
      for (var s = 0; s < DEFAULT_STORES.length; s++) {
        initialStores.push(buildDefaultStoreRecord(DEFAULT_STORES[s], ts));
      }
      writeStoresRaw(initialStores);
      meta.storesInitialized = true;
      metaChanged = true;
    } else if (meta.storesInitialized !== true) {
      meta.storesInitialized = true;
      metaChanged = true;
    }

    // 2. Egyszeri v1 -> v2 migráció (a v1 kulcs érintetlen marad)
    if (meta.migratedFromV1 !== true) {
      var legacyRaw = storageAdapter.getJson(STORAGE_KEYS.legacyItems, null);
      if (Array.isArray(legacyRaw) && legacyRaw.length > 0) {
        var validLegacyItems = [];
        for (var i = 0; i < legacyRaw.length; i++) {
          var normalizedLegacy = normalizeStoredItem(legacyRaw[i], 'pending-list');
          if (normalizedLegacy) {
            validLegacyItems.push(normalizedLegacy);
          }
        }

        if (validLegacyItems.length > 0) {
          var migratedList = {
            id: generateId('list'),
            name: DEFAULT_LIST_NAME,
            archived: false,
            createdAt: ts,
            updatedAt: ts
          };

          var currentLists = readListsRaw();
          currentLists.push(migratedList);
          writeListsRaw(currentLists);

          var currentItems = readItemsRaw();
          var currentCatalog = readCatalogRaw();
          var migratedItems = [];

          for (var j = 0; j < validLegacyItems.length; j++) {
            var item = validLegacyItems[j];
            var migratedItem = {
              id: item.id,
              listId: migratedList.id,
              name: item.name,
              quantity: item.quantity,
              unit: item.unit,
              category: item.category,
              storeId: ANY_STORE_ID,
              estimatedPrice: item.estimatedPrice,
              purchased: Boolean(item.purchased),
              createdAt: item.createdAt,
              updatedAt: toValidIso(item.updatedAt, item.createdAt || ts)
            };
            migratedItems.push(migratedItem);
            upsertCatalogEntryInArray(currentCatalog, migratedItem, ts);
          }

          writeItemsRaw(migratedItems.concat(currentItems));
          writeCatalogRaw(currentCatalog);
        }
      }

      meta.migratedFromV1 = true;
      meta.migratedAt = ts;
      metaChanged = true;
    }

    if (metaChanged) {
      writeMetaRaw(meta);
    }

    return {
      migratedFromV1: Boolean(meta.migratedFromV1),
      migratedAt: meta.migratedAt || null,
      storesInitialized: Boolean(meta.storesInitialized)
    };
  }

  // ============================================================================
  // 1. LISTÁK API
  // ============================================================================

  function getLists(options) {
    ensureMigrated();
    var opts = options && typeof options === 'object' ? options : {};
    var includeArchived = Boolean(opts.includeArchived);
    var lists = readListsRaw();
    if (includeArchived) {
      return cloneLists(lists);
    }
    var active = [];
    for (var i = 0; i < lists.length; i++) {
      if (!lists[i].archived) {
        active.push(cloneList(lists[i]));
      }
    }
    return active;
  }

  function getAllLists() {
    return getLists({ includeArchived: true });
  }

  function getListById(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return null;
    }
    var lists = readListsRaw();
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === id) {
        return cloneList(lists[i]);
      }
    }
    return null;
  }

  function getListSummaries(options) {
    ensureMigrated();
    var opts = options && typeof options === 'object' ? options : {};
    var includeArchived = hasOwn(opts, 'includeArchived') ? Boolean(opts.includeArchived) : true;
    var lists = getLists({ includeArchived: includeArchived });
    var allItems = readItemsRaw();

    var itemsByList = {};
    for (var i = 0; i < allItems.length; i++) {
      var item = allItems[i];
      if (!hasOwn(itemsByList, item.listId)) {
        itemsByList[item.listId] = [];
      }
      itemsByList[item.listId].push(item);
    }

    var summaries = [];
    for (var j = 0; j < lists.length; j++) {
      var list = lists[j];
      var listItems = itemsByList[list.id] || [];
      var totalCount = listItems.length;
      var pendingCount = 0;
      var purchasedCount = 0;
      var pendingTotal = 0;
      var purchasedTotal = 0;

      for (var k = 0; k < listItems.length; k++) {
        var it = listItems[k];
        var price = safePrice(it);
        if (it.purchased) {
          purchasedCount += 1;
          purchasedTotal += price;
        } else {
          pendingCount += 1;
          pendingTotal += price;
        }
      }

      summaries.push({
        id: list.id,
        name: list.name,
        archived: list.archived,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
        totalCount: totalCount,
        pendingCount: pendingCount,
        purchasedCount: purchasedCount,
        pendingTotal: pendingTotal,
        purchasedTotal: purchasedTotal,
        grandTotal: pendingTotal + purchasedTotal
      });
    }

    return summaries;
  }

  function createList(name) {
    ensureMigrated();
    if (typeof name !== 'string' || !name.trim()) {
      return {
        ok: false,
        error: 'A lista neve nem lehet üres.'
      };
    }
    var ts = nowIso();
    var newList = {
      id: generateId('list'),
      name: name.trim(),
      archived: false,
      createdAt: ts,
      updatedAt: ts
    };

    var lists = readListsRaw();
    lists.push(newList);
    var saveRes = writeListsRaw(lists);
    if (!saveRes.ok) {
      return {
        ok: false,
        error: saveRes.error || 'Nem sikerült létrehozni a listát.'
      };
    }

    scheduleServerSync();
    return {
      ok: true,
      list: cloneList(newList)
    };
  }

  function renameList(id, name) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A lista nem található.' };
    }
    if (typeof name !== 'string' || !name.trim()) {
      return { ok: false, error: 'A lista neve nem lehet üres.' };
    }

    var lists = readListsRaw();
    var targetIndex = -1;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, error: 'A lista nem található.' };
    }

    lists[targetIndex].name = name.trim();
    lists[targetIndex].updatedAt = nowIso();

    var saveRes = writeListsRaw(lists);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült átnevezni a listát.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      list: cloneList(lists[targetIndex])
    };
  }

  function setListArchived(id, archived) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A lista nem található.' };
    }
    var lists = readListsRaw();
    var targetIndex = -1;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, error: 'A lista nem található.' };
    }

    lists[targetIndex].archived = Boolean(archived);
    lists[targetIndex].updatedAt = nowIso();

    var saveRes = writeListsRaw(lists);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült frissíteni a lista állapotát.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      list: cloneList(lists[targetIndex])
    };
  }

  function archiveList(id) {
    return setListArchived(id, true);
  }

  function unarchiveList(id) {
    return setListArchived(id, false);
  }

  function duplicateList(id, newName) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A lista nem található.' };
    }
    var lists = readListsRaw();
    var source = null;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === id) {
        source = lists[i];
        break;
      }
    }
    if (!source) {
      return { ok: false, error: 'A lista nem található.' };
    }

    var resolvedName;
    if (newName !== undefined && newName !== null) {
      if (typeof newName !== 'string' || !newName.trim()) {
        return { ok: false, error: 'A lista neve nem lehet üres.' };
      }
      resolvedName = newName.trim();
    } else {
      resolvedName = source.name + ' (másolat)';
    }

    var ts = nowIso();
    var duplicatedList = {
      id: generateId('list'),
      name: resolvedName,
      archived: false,
      createdAt: ts,
      updatedAt: ts
    };

    var allItems = readItemsRaw();
    var duplicatedItems = [];
    for (var j = 0; j < allItems.length; j++) {
      var item = allItems[j];
      if (item.listId === source.id) {
        duplicatedItems.push({
          id: generateId('item'),
          listId: duplicatedList.id,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          storeId: item.storeId,
          estimatedPrice: item.estimatedPrice,
          purchased: false,
          createdAt: ts,
          updatedAt: ts
        });
      }
    }

    lists.push(duplicatedList);
    var saveListRes = writeListsRaw(lists);
    if (!saveListRes.ok) {
      return { ok: false, error: saveListRes.error || 'Nem sikerült duplikálni a listát.' };
    }

    if (duplicatedItems.length > 0) {
      var saveItemsRes = writeItemsRaw(duplicatedItems.concat(allItems));
      if (!saveItemsRes.ok) {
        return { ok: false, error: saveItemsRes.error || 'Nem sikerült menteni a duplikált tételeket.' };
      }
    }

    scheduleServerSync();
    return {
      ok: true,
      list: cloneList(duplicatedList),
      items: cloneItems(duplicatedItems)
    };
  }

  function deleteList(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, removedItemCount: 0, error: 'A lista nem található.' };
    }

    var lists = readListsRaw();
    var targetIndex = -1;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, removedItemCount: 0, error: 'A lista nem található.' };
    }

    var deletedList = lists[targetIndex];
    var nextLists = [];
    for (var j = 0; j < lists.length; j++) {
      if (j !== targetIndex) {
        nextLists.push(lists[j]);
      }
    }

    var allItems = readItemsRaw();
    var nextItems = [];
    var removedCount = 0;
    for (var k = 0; k < allItems.length; k++) {
      if (allItems[k].listId === id) {
        removedCount += 1;
      } else {
        nextItems.push(allItems[k]);
      }
    }

    var saveListRes = writeListsRaw(nextLists);
    if (!saveListRes.ok) {
      return {
        ok: false,
        removedItemCount: 0,
        error: saveListRes.error || 'Nem sikerült törölni a listát.'
      };
    }

    if (removedCount > 0) {
      var saveItemsRes = writeItemsRaw(nextItems);
      if (!saveItemsRes.ok) {
        return {
          ok: false,
          removedItemCount: 0,
          error: saveItemsRes.error || 'Nem sikerült törölni a lista tételeit.'
        };
      }
    }

    scheduleServerSync();
    return {
      ok: true,
      deleted: cloneList(deletedList),
      removedItemCount: removedCount
    };
  }

  // ============================================================================
  // 2. ÜZLETEK API
  // ============================================================================

  function getStores() {
    ensureMigrated();
    return cloneStores(readStoresRaw());
  }

  function getStoreById(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return null;
    }
    var stores = readStoresRaw();
    for (var i = 0; i < stores.length; i++) {
      if (stores[i].id === id) {
        return cloneStore(stores[i]);
      }
    }
    return null;
  }

  function getStoreMeta(storeId) {
    ensureMigrated();
    var stores = readStoresRaw();
    var fallback = null;
    for (var i = 0; i < stores.length; i++) {
      if (stores[i].id === ANY_STORE_ID) {
        fallback = stores[i];
      }
      if (typeof storeId === 'string' && stores[i].id === storeId) {
        return cloneStore(stores[i]);
      }
    }
    if (fallback) {
      return cloneStore(fallback);
    }
    return buildDefaultStoreRecord(DEFAULT_STORES[0], nowIso());
  }

  function getStoreUsageCount(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return 0;
    }
    var allItems = readItemsRaw();
    var count = 0;
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].storeId === id) {
        count += 1;
      }
    }
    return count;
  }

  function createStore(input) {
    ensureMigrated();
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, error: 'Érvénytelen üzlet adatok.' };
    }
    if (typeof input.name !== 'string' || !input.name.trim()) {
      return { ok: false, error: 'Az üzlet neve nem lehet üres.' };
    }

    var trimmedName = input.name.trim();
    var normalizedName = normalizeForSearch(trimmedName);
    var stores = readStoresRaw();

    for (var i = 0; i < stores.length; i++) {
      if (normalizeForSearch(stores[i].name) === normalizedName) {
        return { ok: false, error: 'Már létezik ilyen nevű üzlet.' };
      }
    }

    var color = typeof input.color === 'string' && input.color.trim()
      ? input.color.trim()
      : DEFAULT_STORE_COLOR;
    var ts = nowIso();
    var newStore = {
      id: generateId('store'),
      name: trimmedName,
      color: color,
      isDefault: false,
      createdAt: ts,
      updatedAt: ts
    };

    stores.push(newStore);
    var saveRes = writeStoresRaw(stores);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült menteni az üzletet.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      store: cloneStore(newStore)
    };
  }

  function updateStore(id, patch) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'Az üzlet nem található.' };
    }
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return { ok: false, error: 'Érvénytelen üzlet módosítás.' };
    }

    var stores = readStoresRaw();
    var targetIndex = -1;
    for (var i = 0; i < stores.length; i++) {
      if (stores[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, error: 'Az üzlet nem található.' };
    }

    var existing = stores[targetIndex];
    var nextName = existing.name;
    var nextColor = existing.color;

    if (hasOwn(patch, 'name')) {
      if (typeof patch.name !== 'string' || !patch.name.trim()) {
        return { ok: false, error: 'Az üzlet neve nem lehet üres.' };
      }
      var trimmedName = patch.name.trim();
      if ((existing.id === ANY_STORE_ID || existing.systemKey === 'any') && trimmedName !== existing.name) {
        return { ok: false, error: 'A „Bárhol” üzlet nem nevezhető át.' };
      }
      var normalizedName = normalizeForSearch(trimmedName);
      for (var j = 0; j < stores.length; j++) {
        if (j !== targetIndex && normalizeForSearch(stores[j].name) === normalizedName) {
          return { ok: false, error: 'Már létezik ilyen nevű üzlet.' };
        }
      }
      nextName = trimmedName;
    }

    if (hasOwn(patch, 'color') && typeof patch.color === 'string' && patch.color.trim()) {
      nextColor = patch.color.trim();
    }

    var updated = {
      id: existing.id,
      name: nextName,
      color: nextColor,
      isDefault: existing.isDefault,
      createdAt: existing.createdAt,
      updatedAt: nowIso()
    };
    if (existing.systemKey) {
      updated.systemKey = existing.systemKey;
    }

    stores[targetIndex] = updated;
    var saveRes = writeStoresRaw(stores);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült frissíteni az üzletet.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      store: cloneStore(updated)
    };
  }

  function deleteStore(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, affectedItemCount: 0, error: 'Az üzlet nem található.' };
    }

    var stores = readStoresRaw();
    var targetIndex = -1;
    for (var i = 0; i < stores.length; i++) {
      if (stores[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, affectedItemCount: 0, error: 'Az üzlet nem található.' };
    }

    var targetStore = stores[targetIndex];
    if (targetStore.id === ANY_STORE_ID || targetStore.systemKey === 'any') {
      return {
        ok: false,
        affectedItemCount: 0,
        error: 'A „Bárhol” üzlet nem törölhető.'
      };
    }

    var nextStores = [];
    for (var j = 0; j < stores.length; j++) {
      if (j !== targetIndex) {
        nextStores.push(stores[j]);
      }
    }

    var ts = nowIso();
    var allItems = readItemsRaw();
    var affectedItemCount = 0;
    for (var k = 0; k < allItems.length; k++) {
      if (allItems[k].storeId === id) {
        allItems[k].storeId = ANY_STORE_ID;
        allItems[k].updatedAt = ts;
        affectedItemCount += 1;
      }
    }

    var catalog = readCatalogRaw();
    var catalogChanged = false;
    for (var m = 0; m < catalog.length; m++) {
      if (catalog[m].defaultStoreId === id) {
        catalog[m].defaultStoreId = ANY_STORE_ID;
        catalog[m].updatedAt = ts;
        catalogChanged = true;
      }
    }

    var saveStoresRes = writeStoresRaw(nextStores);
    if (!saveStoresRes.ok) {
      return {
        ok: false,
        affectedItemCount: 0,
        error: saveStoresRes.error || 'Nem sikerült törölni az üzletet.'
      };
    }

    if (affectedItemCount > 0) {
      writeItemsRaw(allItems);
    }
    if (catalogChanged) {
      writeCatalogRaw(catalog);
    }

    scheduleServerSync();
    return {
      ok: true,
      deleted: cloneStore(targetStore),
      affectedItemCount: affectedItemCount
    };
  }

  // ============================================================================
  // 3. TÉTELEK API
  // ============================================================================

  function validateItemInput(input, isPartial) {
    var partial = Boolean(isPartial);
    var errors = {};
    var data = {};

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      var invalidMsg = 'Érvénytelen tétel adatok.';
      return {
        valid: false,
        error: invalidMsg,
        errors: { _form: invalidMsg },
        data: null
      };
    }

    if (hasOwn(input, 'listId')) {
      if (typeof input.listId === 'string' && input.listId.trim()) {
        data.listId = input.listId.trim();
      } else if (input.listId !== undefined && input.listId !== null) {
        errors.listId = 'Érvénytelen lista azonosító.';
      }
    }

    if (!partial || hasOwn(input, 'name')) {
      if (typeof input.name !== 'string') {
        errors.name = 'A tétel neve kötelező.';
      } else {
        var trimmedName = input.name.trim();
        if (!trimmedName) {
          errors.name = 'A tétel neve nem lehet üres.';
        } else {
          data.name = trimmedName;
        }
      }
    }

    if (!partial || hasOwn(input, 'quantity')) {
      if (input.quantity === undefined && !partial) {
        data.quantity = 1;
      } else {
        var parsedQty = parseLocaleNumber(input.quantity);
        if (parsedQty === null || !Number.isFinite(parsedQty) || parsedQty <= 0) {
          errors.quantity = 'A mennyiségnek 0-nál nagyobb számnak kell lennie.';
        } else {
          data.quantity = parsedQty;
        }
      }
    }

    if (!partial || hasOwn(input, 'unit')) {
      data.unit = normalizeUnit(input.unit);
    }

    if (!partial || hasOwn(input, 'category')) {
      data.category = normalizeCategory(input.category);
    }

    if (!partial || hasOwn(input, 'storeId')) {
      if (typeof input.storeId === 'string' && input.storeId.trim()) {
        data.storeId = input.storeId.trim();
      } else {
        data.storeId = ANY_STORE_ID;
      }
    }

    if (!partial || hasOwn(input, 'estimatedPrice')) {
      var rawPrice = input.estimatedPrice;
      if (rawPrice === undefined || rawPrice === null || (typeof rawPrice === 'string' && rawPrice.trim() === '')) {
        data.estimatedPrice = 0;
      } else {
        var parsedPrice = parseLocaleNumber(rawPrice);
        if (parsedPrice === null || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
          errors.estimatedPrice = 'A becsült árnak 0 vagy annál nagyobb érvényes számnak kell lennie.';
        } else {
          data.estimatedPrice = parsedPrice;
        }
      }
    }

    if (!partial || hasOwn(input, 'purchased')) {
      data.purchased = Boolean(input.purchased);
    }

    var errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      return {
        valid: false,
        error: errors[errorKeys[0]],
        errors: errors,
        data: null
      };
    }

    return {
      valid: true,
      error: undefined,
      errors: {},
      data: data
    };
  }

  function filterByListId(allItems, listId) {
    if (typeof listId !== 'string' || !listId.trim()) {
      return cloneItems(allItems);
    }
    var trimmed = listId.trim();
    var filtered = [];
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].listId === trimmed) {
        filtered.push(cloneItem(allItems[i]));
      }
    }
    return filtered;
  }

  function getItems(listId) {
    ensureMigrated();
    var allItems = readItemsRaw();
    return filterByListId(allItems, listId);
  }

  function loadItems(listId) {
    return getItems(listId);
  }

  function saveItems(items) {
    ensureMigrated();
    if (!Array.isArray(items)) {
      return {
        ok: false,
        error: 'A mentendő lista érvénytelen formátumú.'
      };
    }

    var sanitized = [];
    for (var i = 0; i < items.length; i++) {
      var normalized = normalizeStoredItem(items[i]);
      if (normalized) {
        sanitized.push(normalized);
      }
    }

    var writeRes = writeItemsRaw(sanitized);
    if (writeRes.ok) {
      scheduleServerSync();
    }
    return writeRes;
  }

  function addItem(input) {
    ensureMigrated();
    var validation = validateItemInput(input, false);
    if (!validation.valid) {
      return {
        ok: false,
        error: validation.error,
        item: null
      };
    }

    var listId = validation.data.listId;
    if (!listId) {
      return {
        ok: false,
        error: 'A lista azonosítója kötelező.',
        item: null
      };
    }

    var targetList = getListById(listId);
    if (!targetList) {
      return {
        ok: false,
        error: 'A kiválasztott lista nem található.',
        item: null
      };
    }

    var stores = readStoresRaw();
    var resolvedStoreId = resolveValidStoreId(validation.data.storeId, stores);
    var ts = nowIso();

    var newItem = {
      id: generateId('item'),
      listId: listId,
      name: validation.data.name,
      quantity: validation.data.quantity,
      unit: validation.data.unit,
      category: validation.data.category,
      storeId: resolvedStoreId,
      estimatedPrice: validation.data.estimatedPrice,
      purchased: validation.data.purchased,
      createdAt: ts,
      updatedAt: ts
    };

    var allItems = readItemsRaw();
    var nextAllItems = [newItem].concat(allItems);
    var saveRes = writeItemsRaw(nextAllItems);
    if (!saveRes.ok) {
      return {
        ok: false,
        error: saveRes.error || 'Nem sikerült elmenteni az új tételt.',
        item: null
      };
    }

    var catalog = readCatalogRaw();
    var catalogEntry = upsertCatalogEntryInArray(catalog, newItem, ts);
    writeCatalogRaw(catalog);
    touchListUpdatedAt(listId, ts);

    scheduleServerSync();
    return {
      ok: true,
      item: cloneItem(newItem),
      items: filterByListId(nextAllItems, listId),
      catalogEntry: catalogEntry ? cloneCatalogEntry(catalogEntry) : null
    };
  }

  function updateItem(id, patch) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A tétel nem található.' };
    }

    var allItems = readItemsRaw();
    var targetIndex = -1;
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, error: 'A tétel nem található.' };
    }

    var validation = validateItemInput(patch, true);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }

    var existing = allItems[targetIndex];
    var stores = readStoresRaw();
    var nextStoreId = hasOwn(validation.data, 'storeId')
      ? resolveValidStoreId(validation.data.storeId, stores)
      : existing.storeId;

    var nextListId = existing.listId;
    if (hasOwn(validation.data, 'listId') && validation.data.listId !== existing.listId) {
      if (!getListById(validation.data.listId)) {
        return { ok: false, error: 'A cél lista nem található.' };
      }
      nextListId = validation.data.listId;
    }

    var ts = nowIso();
    var updated = {
      id: existing.id,
      listId: nextListId,
      name: hasOwn(validation.data, 'name') ? validation.data.name : existing.name,
      quantity: hasOwn(validation.data, 'quantity') ? validation.data.quantity : existing.quantity,
      unit: hasOwn(validation.data, 'unit') ? validation.data.unit : existing.unit,
      category: hasOwn(validation.data, 'category') ? validation.data.category : existing.category,
      storeId: nextStoreId,
      estimatedPrice: hasOwn(validation.data, 'estimatedPrice') ? validation.data.estimatedPrice : existing.estimatedPrice,
      purchased: hasOwn(validation.data, 'purchased') ? validation.data.purchased : existing.purchased,
      createdAt: existing.createdAt,
      updatedAt: ts
    };

    var nextAllItems = allItems.slice();
    nextAllItems[targetIndex] = updated;

    var saveRes = writeItemsRaw(nextAllItems);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült menteni a módosítást.' };
    }

    touchListUpdatedAt(updated.listId, ts);
    if (existing.listId !== updated.listId) {
      touchListUpdatedAt(existing.listId, ts);
    }

    scheduleServerSync();
    return {
      ok: true,
      item: cloneItem(updated),
      items: filterByListId(nextAllItems, updated.listId)
    };
  }

  function togglePurchased(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A tétel nem található.' };
    }

    var allItems = readItemsRaw();
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].id === id) {
        return updateItem(id, { purchased: !allItems[i].purchased });
      }
    }

    return { ok: false, error: 'A tétel nem található.' };
  }

  function deleteItem(id) {
    ensureMigrated();
    var allItems = readItemsRaw();
    if (typeof id !== 'string' || !id.trim()) {
      return {
        ok: false,
        error: 'A tétel nem található.',
        items: cloneItems(allItems)
      };
    }

    var targetIndex = -1;
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].id === id) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex === -1) {
      return {
        ok: false,
        error: 'A tétel nem található.',
        items: cloneItems(allItems)
      };
    }

    var deletedItem = allItems[targetIndex];
    var nextAllItems = [];
    for (var j = 0; j < allItems.length; j++) {
      if (j !== targetIndex) {
        nextAllItems.push(allItems[j]);
      }
    }

    var saveRes = writeItemsRaw(nextAllItems);
    if (!saveRes.ok) {
      return {
        ok: false,
        error: saveRes.error || 'Nem sikerült törölni a tételt.',
        items: filterByListId(allItems, deletedItem.listId)
      };
    }

    touchListUpdatedAt(deletedItem.listId, nowIso());

    scheduleServerSync();
    return {
      ok: true,
      deleted: cloneItem(deletedItem),
      items: filterByListId(nextAllItems, deletedItem.listId)
    };
  }

  function restoreItem(item) {
    ensureMigrated();
    var normalized = normalizeStoredItem(item);
    if (!normalized || !normalized.listId) {
      return {
        ok: false,
        error: 'Érvénytelen visszaállítandó tétel.',
        items: []
      };
    }

    if (!getListById(normalized.listId)) {
      return {
        ok: false,
        error: 'A cél lista nem található.',
        items: []
      };
    }

    var stores = readStoresRaw();
    normalized.storeId = resolveValidStoreId(normalized.storeId, stores);
    normalized.updatedAt = nowIso();

    var allItems = readItemsRaw();
    var exists = false;
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].id === normalized.id) {
        allItems[i] = normalized;
        exists = true;
        break;
      }
    }

    var nextAllItems = exists ? allItems : [normalized].concat(allItems);
    var saveRes = writeItemsRaw(nextAllItems);
    if (!saveRes.ok) {
      return {
        ok: false,
        error: saveRes.error || 'Nem sikerült visszaállítani a tételt.',
        items: filterByListId(allItems, normalized.listId)
      };
    }

    touchListUpdatedAt(normalized.listId, normalized.updatedAt);

    scheduleServerSync();
    return {
      ok: true,
      item: cloneItem(normalized),
      items: filterByListId(nextAllItems, normalized.listId)
    };
  }

  function clearPurchased(listId) {
    ensureMigrated();
    var hasListFilter = typeof listId === 'string' && listId.trim().length > 0;
    var targetListId = hasListFilter ? listId.trim() : null;

    var allItems = readItemsRaw();
    var nextAllItems = [];
    var removedItems = [];
    var affectedLists = {};

    for (var i = 0; i < allItems.length; i++) {
      var item = allItems[i];
      var matchesList = !targetListId || item.listId === targetListId;
      if (matchesList && item.purchased) {
        removedItems.push(item);
        if (item.listId) {
          affectedLists[item.listId] = true;
        }
      } else {
        nextAllItems.push(item);
      }
    }

    if (removedItems.length === 0) {
      return {
        ok: true,
        removedCount: 0,
        removedItems: [],
        items: targetListId ? filterByListId(allItems, targetListId) : cloneItems(allItems)
      };
    }

    var saveRes = writeItemsRaw(nextAllItems);
    if (!saveRes.ok) {
      return {
        ok: false,
        removedCount: 0,
        removedItems: [],
        items: targetListId ? filterByListId(allItems, targetListId) : cloneItems(allItems),
        error: saveRes.error || 'Nem sikerült törölni a megvásárolt tételeket.'
      };
    }

    var ts = nowIso();
    var affectedIds = Object.keys(affectedLists);
    for (var j = 0; j < affectedIds.length; j++) {
      touchListUpdatedAt(affectedIds[j], ts);
    }

    scheduleServerSync();
    return {
      ok: true,
      removedCount: removedItems.length,
      removedItems: cloneItems(removedItems),
      items: targetListId ? filterByListId(nextAllItems, targetListId) : cloneItems(nextAllItems)
    };
  }

  function restoreItems(itemsArray) {
    ensureMigrated();
    if (!Array.isArray(itemsArray)) {
      return {
        ok: false,
        restoredCount: 0,
        items: [],
        error: 'Érvénytelen visszaállítandó tétellista.'
      };
    }

    if (itemsArray.length === 0) {
      return {
        ok: true,
        restoredCount: 0,
        items: []
      };
    }

    var stores = readStoresRaw();
    var allItems = readItemsRaw();
    var existingById = {};
    for (var i = 0; i < allItems.length; i++) {
      existingById[allItems[i].id] = i;
    }

    var ts = nowIso();
    var restoredCount = 0;
    var toPrepend = [];
    var affectedLists = {};
    var firstListId = null;

    for (var j = 0; j < itemsArray.length; j++) {
      var norm = normalizeStoredItem(itemsArray[j]);
      if (!norm || !norm.listId || !getListById(norm.listId)) {
        continue;
      }
      norm.storeId = resolveValidStoreId(norm.storeId, stores);
      norm.updatedAt = ts;

      if (firstListId === null) {
        firstListId = norm.listId;
      }
      affectedLists[norm.listId] = true;

      if (hasOwn(existingById, norm.id)) {
        allItems[existingById[norm.id]] = norm;
      } else {
        toPrepend.push(norm);
      }
      restoredCount += 1;
    }

    var nextAllItems = toPrepend.concat(allItems);
    var saveRes = writeItemsRaw(nextAllItems);
    if (!saveRes.ok) {
      return {
        ok: false,
        restoredCount: 0,
        items: firstListId ? filterByListId(allItems, firstListId) : [],
        error: saveRes.error || 'Nem sikerült visszaállítani a tételeket.'
      };
    }

    var listIds = Object.keys(affectedLists);
    for (var k = 0; k < listIds.length; k++) {
      touchListUpdatedAt(listIds[k], ts);
    }

    var resultItems = listIds.length === 1
      ? filterByListId(nextAllItems, listIds[0])
      : cloneItems(nextAllItems);

    scheduleServerSync();
    return {
      ok: true,
      restoredCount: restoredCount,
      items: resultItems
    };
  }

  function resolveItemsArg(items) {
    if (Array.isArray(items)) {
      return items;
    }
    if (items === undefined || items === null) {
      return getItems();
    }
    return [];
  }

  function safePrice(item) {
    if (!item || typeof item !== 'object') {
      return 0;
    }
    var num = parseLocaleNumber(item.estimatedPrice);
    if (num === null || !Number.isFinite(num) || num < 0) {
      return 0;
    }
    return num;
  }

  function calculatePendingTotal(items) {
    var list = resolveItemsArg(items);
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item && !item.purchased) {
        total += safePrice(item);
      }
    }
    return total;
  }

  function calculateTotal(items) {
    var list = resolveItemsArg(items);
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      total += safePrice(list[i]);
    }
    return total;
  }

  function getSummary(items) {
    ensureMigrated();
    var list = resolveItemsArg(items);
    var stores = readStoresRaw();
    var byCategory = {};
    var byStore = {};

    for (var c = 0; c < DEFAULT_CATEGORIES.length; c++) {
      byCategory[DEFAULT_CATEGORIES[c].id] = {
        count: 0,
        pendingCount: 0,
        purchasedCount: 0,
        pendingTotal: 0
      };
    }

    for (var s = 0; s < stores.length; s++) {
      byStore[stores[s].id] = {
        count: 0,
        pendingCount: 0,
        purchasedCount: 0,
        pendingTotal: 0,
        purchasedTotal: 0
      };
    }

    var totalCount = 0;
    var pendingCount = 0;
    var purchasedCount = 0;
    var pendingTotal = 0;
    var purchasedTotal = 0;

    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') {
        continue;
      }

      var price = safePrice(item);
      var catId = normalizeCategory(item.category);
      var catStats = byCategory[catId];
      var storeId = resolveValidStoreId(item.storeId, stores);
      if (!hasOwn(byStore, storeId)) {
        byStore[storeId] = {
          count: 0,
          pendingCount: 0,
          purchasedCount: 0,
          pendingTotal: 0,
          purchasedTotal: 0
        };
      }
      var storeStats = byStore[storeId];
      var isPurchased = Boolean(item.purchased);

      totalCount += 1;
      catStats.count += 1;
      storeStats.count += 1;

      if (isPurchased) {
        purchasedCount += 1;
        purchasedTotal += price;
        catStats.purchasedCount += 1;
        storeStats.purchasedCount += 1;
        storeStats.purchasedTotal += price;
      } else {
        pendingCount += 1;
        pendingTotal += price;
        catStats.pendingCount += 1;
        catStats.pendingTotal += price;
        storeStats.pendingCount += 1;
        storeStats.pendingTotal += price;
      }
    }

    return {
      totalCount: totalCount,
      pendingCount: pendingCount,
      purchasedCount: purchasedCount,
      pendingTotal: pendingTotal,
      purchasedTotal: purchasedTotal,
      grandTotal: pendingTotal + purchasedTotal,
      byCategory: byCategory,
      byStore: byStore
    };
  }

  function filterItems(items, options) {
    ensureMigrated();
    var list = resolveItemsArg(items);
    var opts = options && typeof options === 'object' ? options : {};
    var status = opts.status === 'pending' || opts.status === 'purchased' ? opts.status : 'all';
    var category = typeof opts.category === 'string' && opts.category.trim() && opts.category !== 'all'
      ? normalizeCategory(opts.category)
      : 'all';
    var storeId = typeof opts.storeId === 'string' && opts.storeId.trim() && opts.storeId !== 'all'
      ? opts.storeId.trim()
      : 'all';
    var query = typeof opts.query === 'string' ? normalizeForSearch(opts.query) : '';

    var result = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') {
        continue;
      }

      if (status === 'pending' && item.purchased) {
        continue;
      }
      if (status === 'purchased' && !item.purchased) {
        continue;
      }
      if (category !== 'all' && normalizeCategory(item.category) !== category) {
        continue;
      }
      if (storeId !== 'all' && (item.storeId || ANY_STORE_ID) !== storeId) {
        continue;
      }
      if (query) {
        var normalizedName = normalizeForSearch(item.name);
        if (normalizedName.indexOf(query) === -1) {
          continue;
        }
      }

      result.push(cloneItem(item));
    }
    return result;
  }

  function getCategoryMeta(categoryId) {
    var resolvedId = normalizeCategory(categoryId);
    for (var i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      if (DEFAULT_CATEGORIES[i].id === resolvedId) {
        return {
          id: DEFAULT_CATEGORIES[i].id,
          label: DEFAULT_CATEGORIES[i].label,
          color: DEFAULT_CATEGORIES[i].color
        };
      }
    }
    var fallback = DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
    return {
      id: fallback.id,
      label: fallback.label,
      color: fallback.color
    };
  }

  function getStoreCategoryOrderIndex(categoryId) {
    var norm = normalizeCategory(categoryId);
    var idx = STORE_CATEGORY_ORDER.indexOf(norm);
    return idx === -1 ? STORE_CATEGORY_ORDER.length : idx;
  }

  function compareCreatedAtAsc(a, b) {
    var ta = a && a.createdAt ? String(a.createdAt) : '';
    var tb = b && b.createdAt ? String(b.createdAt) : '';
    if (ta < tb) {
      return -1;
    }
    if (ta > tb) {
      return 1;
    }
    return 0;
  }

  function sortItemsByStoreCategoryOrder(arr) {
    return arr.sort(function (a, b) {
      var catDiff = getStoreCategoryOrderIndex(a && a.category) - getStoreCategoryOrderIndex(b && b.category);
      if (catDiff !== 0) {
        return catDiff;
      }
      return compareCreatedAtAsc(a, b);
    });
  }

  function groupItems(items, mode) {
    ensureMigrated();
    var list = resolveItemsArg(items);
    var groupMode = 'category';
    if (mode === 'store' || mode === 'store_category' || mode === 'created') {
      groupMode = mode;
    }
    var groupsMap = {};
    var order = [];

    if (groupMode === 'created') {
      var allGroup = {
        key: 'all',
        label: 'Összes tétel',
        color: '#94a3b8',
        isAnyStore: false,
        totalCount: 0,
        pendingCount: 0,
        purchasedCount: 0,
        pendingTotal: 0,
        items: []
      };
      for (var ci = 0; ci < list.length; ci++) {
        var cItem = list[ci];
        if (!cItem || typeof cItem !== 'object') {
          continue;
        }
        var cPrice = safePrice(cItem);
        allGroup.totalCount += 1;
        if (cItem.purchased) {
          allGroup.purchasedCount += 1;
        } else {
          allGroup.pendingCount += 1;
          allGroup.pendingTotal += cPrice;
        }
        allGroup.items.push(cloneItem(cItem));
      }
      if (allGroup.totalCount === 0) {
        return [];
      }
      allGroup.items.sort(function (a, b) {
        return compareCreatedAtAsc(b, a);
      });
      return [allGroup];
    }

    if (groupMode === 'category') {
      var catMetaById = {};
      for (var c = 0; c < DEFAULT_CATEGORIES.length; c++) {
        catMetaById[DEFAULT_CATEGORIES[c].id] = DEFAULT_CATEGORIES[c];
      }
      for (var co = 0; co < STORE_CATEGORY_ORDER.length; co++) {
        var catKey = STORE_CATEGORY_ORDER[co];
        var cat = catMetaById[catKey] || DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
        groupsMap[cat.id] = {
          key: cat.id,
          label: cat.label,
          color: cat.color,
          isAnyStore: false,
          totalCount: 0,
          pendingCount: 0,
          purchasedCount: 0,
          pendingTotal: 0,
          items: []
        };
        order.push(cat.id);
      }

      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!item || typeof item !== 'object') {
          continue;
        }
        var catId = normalizeCategory(item.category);
        var catGroup = groupsMap[catId];
        var catPrice = safePrice(item);

        catGroup.totalCount += 1;
        if (item.purchased) {
          catGroup.purchasedCount += 1;
        } else {
          catGroup.pendingCount += 1;
          catGroup.pendingTotal += catPrice;
        }
        catGroup.items.push(cloneItem(item));
      }

      var catResult = [];
      for (var r = 0; r < order.length; r++) {
        if (groupsMap[order[r]].totalCount > 0) {
          catResult.push(groupsMap[order[r]]);
        }
      }
      return catResult;
    }

    // groupMode === 'store' || groupMode === 'store_category'
    var stores = readStoresRaw();
    for (var s = 0; s < stores.length; s++) {
      var st = stores[s];
      groupsMap[st.id] = {
        key: st.id,
        label: st.name,
        color: st.color,
        isAnyStore: st.id === ANY_STORE_ID || st.systemKey === 'any',
        totalCount: 0,
        pendingCount: 0,
        purchasedCount: 0,
        pendingTotal: 0,
        items: []
      };
      if (st.id !== ANY_STORE_ID && st.systemKey !== 'any') {
        order.push(st.id);
      }
    }
    // A 'barhol' szakasz mindig külön, az üzletek között a végén szerepeljen
    order.push(ANY_STORE_ID);

    for (var k = 0; k < list.length; k++) {
      var it = list[k];
      if (!it || typeof it !== 'object') {
        continue;
      }
      var resolvedStoreId = resolveValidStoreId(it.storeId, stores);
      var storeGroup = groupsMap[resolvedStoreId];
      var price = safePrice(it);

      storeGroup.totalCount += 1;
      if (it.purchased) {
        storeGroup.purchasedCount += 1;
      } else {
        storeGroup.pendingCount += 1;
        storeGroup.pendingTotal += price;
      }
      storeGroup.items.push(cloneItem(it));
    }

    var storeResult = [];
    for (var m = 0; m < order.length; m++) {
      var group = groupsMap[order[m]];
      if (group && group.totalCount > 0) {
        sortItemsByStoreCategoryOrder(group.items);
        storeResult.push(group);
      }
    }
    return storeResult;
  }

  // ============================================================================
  // 4. TÉTÉLTÖRZS (CATALOG) API
  // ============================================================================

  function sortCatalogEntries(entries) {
    return entries.slice().sort(function (a, b) {
      var countDiff = (b.useCount || 0) - (a.useCount || 0);
      if (countDiff !== 0) {
        return countDiff;
      }
      var timeA = Date.parse(a.lastUsedAt || '') || 0;
      var timeB = Date.parse(b.lastUsedAt || '') || 0;
      return timeB - timeA;
    });
  }

  function getCatalog(options) {
    ensureMigrated();
    var opts = options && typeof options === 'object' ? options : {};
    var query = typeof opts.query === 'string' ? normalizeForSearch(opts.query) : '';
    var catalog = readCatalogRaw();

    var filtered = [];
    for (var i = 0; i < catalog.length; i++) {
      var entry = catalog[i];
      if (!query || entry.normalizedName.indexOf(query) !== -1) {
        filtered.push(cloneCatalogEntry(entry));
      }
    }

    return sortCatalogEntries(filtered);
  }

  function searchCatalogSuggestions(query, limit) {
    var matches = getCatalog({ query: typeof query === 'string' ? query : '' });
    if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
      return matches.slice(0, Math.floor(limit));
    }
    return matches;
  }

  function createCatalogEntry(input) {
    ensureMigrated();
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, error: 'Érvénytelen tételtörzs adatok.' };
    }
    if (typeof input.name !== 'string' || !input.name.trim()) {
      return { ok: false, error: 'A tétel neve nem lehet üres.' };
    }

    var trimmedName = input.name.trim();
    var normalizedName = normalizeForSearch(trimmedName);
    var catalog = readCatalogRaw();

    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].normalizedName === normalizedName) {
        return { ok: false, error: 'Már létezik ilyen nevű tétel a tételtörzsben.' };
      }
    }

    var stores = readStoresRaw();
    var ts = nowIso();
    var entry = {
      id: generateId('cat'),
      name: trimmedName,
      normalizedName: normalizedName,
      defaultCategory: normalizeCategory(input.defaultCategory),
      defaultUnit: normalizeUnit(input.defaultUnit),
      defaultStoreId: resolveValidStoreId(input.defaultStoreId, stores),
      useCount: 0,
      lastUsedAt: ts,
      createdAt: ts,
      updatedAt: ts
    };

    catalog.push(entry);
    var saveRes = writeCatalogRaw(catalog);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült menteni a tételtörzs-bejegyzést.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      entry: cloneCatalogEntry(entry)
    };
  }

  function updateCatalogEntry(id, patch) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A tételtörzs-bejegyzés nem található.' };
    }
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return { ok: false, error: 'Érvénytelen módosítási adatok.' };
    }

    var catalog = readCatalogRaw();
    var targetIndex = -1;
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, error: 'A tételtörzs-bejegyzés nem található.' };
    }

    var existing = catalog[targetIndex];
    var nextName = existing.name;
    var nextNormalized = existing.normalizedName;

    if (hasOwn(patch, 'name')) {
      if (typeof patch.name !== 'string' || !patch.name.trim()) {
        return { ok: false, error: 'A tétel neve nem lehet üres.' };
      }
      nextName = patch.name.trim();
      nextNormalized = normalizeForSearch(nextName);
      for (var j = 0; j < catalog.length; j++) {
        if (j !== targetIndex && catalog[j].normalizedName === nextNormalized) {
          return { ok: false, error: 'Már létezik ilyen nevű tétel a tételtörzsben.' };
        }
      }
    }

    var stores = readStoresRaw();
    var updated = {
      id: existing.id,
      name: nextName,
      normalizedName: nextNormalized,
      defaultCategory: hasOwn(patch, 'defaultCategory') ? normalizeCategory(patch.defaultCategory) : existing.defaultCategory,
      defaultUnit: hasOwn(patch, 'defaultUnit') ? normalizeUnit(patch.defaultUnit) : existing.defaultUnit,
      defaultStoreId: hasOwn(patch, 'defaultStoreId') ? resolveValidStoreId(patch.defaultStoreId, stores) : existing.defaultStoreId,
      useCount: existing.useCount,
      lastUsedAt: existing.lastUsedAt,
      createdAt: existing.createdAt,
      updatedAt: nowIso()
    };

    catalog[targetIndex] = updated;
    var saveRes = writeCatalogRaw(catalog);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült frissíteni a tételtörzs-bejegyzést.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      entry: cloneCatalogEntry(updated)
    };
  }

  function deleteCatalogEntry(id) {
    ensureMigrated();
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'A tételtörzs-bejegyzés nem található.' };
    }

    var catalog = readCatalogRaw();
    var targetIndex = -1;
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].id === id) {
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1) {
      return { ok: false, error: 'A tételtörzs-bejegyzés nem található.' };
    }

    var deleted = catalog[targetIndex];
    var nextCatalog = [];
    for (var j = 0; j < catalog.length; j++) {
      if (j !== targetIndex) {
        nextCatalog.push(catalog[j]);
      }
    }

    var saveRes = writeCatalogRaw(nextCatalog);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült törölni a tételtörzs-bejegyzést.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      deleted: cloneCatalogEntry(deleted)
    };
  }

  function clearCatalog() {
    ensureMigrated();
    var catalog = readCatalogRaw();
    var removedCount = catalog.length;
    var saveRes = writeCatalogRaw([]);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült üríteni a tételtörzset.' };
    }
    scheduleServerSync();
    return {
      ok: true,
      removedCount: removedCount
    };
  }

  function mergeCatalogEntries(sourceId, targetId, chosenName) {
    ensureMigrated();
    if (typeof sourceId !== 'string' || !sourceId.trim() || typeof targetId !== 'string' || !targetId.trim()) {
      return { ok: false, error: 'Érvénytelen tételtörzs-azonosító.' };
    }
    if (sourceId === targetId) {
      return { ok: false, error: 'A forrás és a cél bejegyzés nem lehet azonos.' };
    }

    var catalog = readCatalogRaw();
    var sourceIndex = -1;
    var targetIndex = -1;
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].id === sourceId) {
        sourceIndex = i;
      } else if (catalog[i].id === targetId) {
        targetIndex = i;
      }
    }

    if (sourceIndex === -1 || targetIndex === -1) {
      return { ok: false, error: 'A kiválasztott bejegyzések egyike nem található.' };
    }

    var source = catalog[sourceIndex];
    var target = catalog[targetIndex];
    var finalName = typeof chosenName === 'string' && chosenName.trim()
      ? chosenName.trim()
      : target.name;
    var finalNormalized = normalizeForSearch(finalName);

    for (var j = 0; j < catalog.length; j++) {
      if (j !== sourceIndex && j !== targetIndex && catalog[j].normalizedName === finalNormalized) {
        return { ok: false, error: 'Már létezik egy másik bejegyzés ezen a néven.' };
      }
    }

    var sourceTime = Date.parse(source.lastUsedAt || '') || 0;
    var targetTime = Date.parse(target.lastUsedAt || '') || 0;
    var latestUsedAt = sourceTime > targetTime ? source.lastUsedAt : target.lastUsedAt;

    var merged = {
      id: target.id,
      name: finalName,
      normalizedName: finalNormalized,
      defaultCategory: target.defaultCategory,
      defaultUnit: target.defaultUnit,
      defaultStoreId: target.defaultStoreId,
      useCount: (source.useCount || 0) + (target.useCount || 0),
      lastUsedAt: latestUsedAt,
      createdAt: target.createdAt,
      updatedAt: nowIso()
    };

    var nextCatalog = [];
    for (var k = 0; k < catalog.length; k++) {
      if (k === targetIndex) {
        nextCatalog.push(merged);
      } else if (k !== sourceIndex) {
        nextCatalog.push(catalog[k]);
      }
    }

    var saveRes = writeCatalogRaw(nextCatalog);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Nem sikerült összevonni a bejegyzéseket.' };
    }

    scheduleServerSync();
    return {
      ok: true,
      merged: cloneCatalogEntry(merged),
      removedId: sourceId
    };
  }

  // ============================================================================
  // 5. FORMÁZÓ SEGÉDFÜGGVÉNYEK
  // ============================================================================

  function formatNumberFallback(num, maxDecimals) {
    var factor = Math.pow(10, maxDecimals);
    var rounded = Math.round(num * factor) / factor;
    var parts = String(rounded).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return parts.join(',');
  }

  function formatPrice(value) {
    var num = parseLocaleNumber(value);
    if (num === null || !Number.isFinite(num)) {
      num = 0;
    }

    if (global.BevasarlolistaI18N && typeof global.BevasarlolistaI18N.formatPrice === 'function') {
      return global.BevasarlolistaI18N.formatPrice(num);
    }

    if (typeof global.Intl !== 'undefined' && typeof global.Intl.NumberFormat === 'function') {
      try {
        var formatted = new global.Intl.NumberFormat('hu-HU', {
          maximumFractionDigits: 2
        }).format(num);
        return formatted + ' Ft';
      } catch (err) {
        // Fallback below
      }
    }

    return formatNumberFallback(num, 2) + ' Ft';
  }

  function formatQuantity(value) {
    var num = parseLocaleNumber(value);
    if (num === null || !Number.isFinite(num)) {
      num = 0;
    }

    if (global.BevasarlolistaI18N && typeof global.BevasarlolistaI18N.formatQuantity === 'function') {
      return global.BevasarlolistaI18N.formatQuantity(num);
    }

    if (typeof global.Intl !== 'undefined' && typeof global.Intl.NumberFormat === 'function') {
      try {
        return new global.Intl.NumberFormat('hu-HU', {
          maximumFractionDigits: 3
        }).format(num);
      } catch (err) {
        // Fallback below
      }
    }

    return String(Math.round(num * 1000) / 1000).replace('.', ',');
  }

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function formatDate(isoString) {
    if (typeof isoString !== 'string' || !isoString.trim()) {
      return '';
    }
    var ms = Date.parse(isoString);
    if (Number.isNaN(ms)) {
      return '';
    }
    if (global.BevasarlolistaI18N && typeof global.BevasarlolistaI18N.formatDate === 'function') {
      return global.BevasarlolistaI18N.formatDate(isoString);
    }
    var d = new Date(ms);
    return (
      d.getFullYear() + '. ' +
      pad2(d.getMonth() + 1) + '. ' +
      pad2(d.getDate()) + '. ' +
      pad2(d.getHours()) + ':' +
      pad2(d.getMinutes())
    );
  }

  // ============================================================================
  // 6. SQLITE REST API SZINKRONIZÁCIÓ
  // ============================================================================

  var API_BASE = './api';
  var SYNC_DEBOUNCE_MS = 150;

  var syncState = {
    state: 'idle',
    lastSyncedAt: null,
    error: null,
    backend: 'local'
  };

  var syncStatusListeners = [];
  var dataChangeListeners = [];
  var syncTimer = null;
  var syncDirty = false;
  var syncInFlightPromise = null;
  var suppressSyncScheduling = false;
  var lastKnownRevision = null;

  function getSyncStatus() {
    return {
      state: syncState.state,
      lastSyncedAt: syncState.lastSyncedAt,
      error: syncState.error,
      backend: syncState.backend
    };
  }

  function setSyncStatus(patch) {
    if (patch && typeof patch === 'object') {
      if (hasOwn(patch, 'state')) {
        syncState.state = patch.state;
      }
      if (hasOwn(patch, 'lastSyncedAt')) {
        syncState.lastSyncedAt = patch.lastSyncedAt;
      }
      if (hasOwn(patch, 'error')) {
        syncState.error = patch.error;
      }
      if (hasOwn(patch, 'backend')) {
        syncState.backend = patch.backend;
      }
    }
    var snapshot = getSyncStatus();
    for (var i = 0; i < syncStatusListeners.length; i++) {
      try {
        syncStatusListeners[i](snapshot);
      } catch (err) {
        // A feliratkozó hibája nem törheti el a szinkronizálást
      }
    }
  }

  function onSyncStatusChange(callback) {
    if (typeof callback !== 'function') {
      return function () {};
    }
    syncStatusListeners.push(callback);
    return function unsubscribe() {
      var idx = syncStatusListeners.indexOf(callback);
      if (idx !== -1) {
        syncStatusListeners.splice(idx, 1);
      }
    };
  }

  function onDataChange(callback) {
    if (typeof callback !== 'function') {
      return function () {};
    }
    dataChangeListeners.push(callback);
    return function unsubscribe() {
      var idx = dataChangeListeners.indexOf(callback);
      if (idx !== -1) {
        dataChangeListeners.splice(idx, 1);
      }
    };
  }

  function notifyDataChange(detail) {
    for (var i = 0; i < dataChangeListeners.length; i++) {
      try {
        dataChangeListeners[i](detail);
      } catch (err) {
        // A feliratkozó hibája nem törheti el a szinkronizálást
      }
    }
  }

  function buildLocalSnapshotPayload() {
    return {
      lists: readListsRaw(),
      items: readItemsRaw(),
      stores: readStoresRaw(),
      catalog: readCatalogRaw(),
      meta: readMetaRaw()
    };
  }

  function applyServerSnapshot(data) {
    suppressSyncScheduling = true;
    try {
      if (Array.isArray(data.stores)) {
        var normStores = [];
        var hasAny = false;
        for (var s = 0; s < data.stores.length; s++) {
          var st = normalizeStoredStore(data.stores[s]);
          if (st) {
            if (st.id === ANY_STORE_ID) {
              hasAny = true;
            }
            normStores.push(st);
          }
        }
        if (!hasAny) {
          normStores.unshift(buildDefaultStoreRecord(DEFAULT_STORES[0], nowIso()));
        }
        writeStoresRaw(normStores);
      }

      if (Array.isArray(data.lists)) {
        var normLists = [];
        for (var l = 0; l < data.lists.length; l++) {
          var lst = normalizeStoredList(data.lists[l]);
          if (lst) {
            normLists.push(lst);
          }
        }
        writeListsRaw(normLists);
      }

      if (Array.isArray(data.items)) {
        var normItems = [];
        for (var i = 0; i < data.items.length; i++) {
          var it = normalizeStoredItem(data.items[i]);
          if (it) {
            normItems.push(it);
          }
        }
        writeItemsRaw(normItems);
      }

      if (Array.isArray(data.catalog)) {
        var normCatalog = [];
        for (var c = 0; c < data.catalog.length; c++) {
          var cat = normalizeStoredCatalogEntry(data.catalog[c]);
          if (cat) {
            normCatalog.push(cat);
          }
        }
        writeCatalogRaw(normCatalog);
      }

      var currentMeta = readMetaRaw();
      if (data.meta && typeof data.meta === 'object' && !Array.isArray(data.meta)) {
        var metaKeys = Object.keys(data.meta);
        for (var m = 0; m < metaKeys.length; m++) {
          currentMeta[metaKeys[m]] = data.meta[metaKeys[m]];
        }
      }
      currentMeta.storesInitialized = true;
      currentMeta.migratedFromV1 = true;
      writeMetaRaw(currentMeta);
    } finally {
      suppressSyncScheduling = false;
    }
  }

  async function requestJson(path, options) {
    if (typeof global.fetch !== 'function') {
      var noFetchErr = new Error('A fetch API nem érhető el.');
      noFetchErr.isOffline = true;
      throw noFetchErr;
    }

    var opts = options ? Object.assign({}, options) : {};
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});

    var response;
    try {
      response = await global.fetch(API_BASE + path, opts);
    } catch (networkErr) {
      var offErr = new Error('A szerver nem érhető el.');
      offErr.isOffline = true;
      offErr.cause = networkErr;
      throw offErr;
    }

    var parsed = null;
    try {
      parsed = await response.json();
    } catch (parseErr) {
      if (!response.ok) {
        var statusErr = new Error('HTTP ' + response.status);
        statusErr.status = response.status;
        if (response.status === 404 || response.status === 405 || response.status === 501) {
          statusErr.isOffline = true;
        }
        throw statusErr;
      }
      var invalidJsonErr = new Error('Érvénytelen szerver válasz.');
      invalidJsonErr.isOffline = true;
      throw invalidJsonErr;
    }

    if (!response.ok || !parsed || parsed.ok === false) {
      var apiErr = new Error((parsed && parsed.error) || ('HTTP ' + response.status));
      apiErr.status = response.status;
      throw apiErr;
    }

    return parsed;
  }

  async function flushServerSync() {
    if (syncInFlightPromise) {
      return syncInFlightPromise;
    }

    syncInFlightPromise = (async function () {
      while (syncDirty) {
        syncDirty = false;
        setSyncStatus({ state: 'syncing', error: null });
        try {
          var payload = buildLocalSnapshotPayload();
          var res = await requestJson('/state', {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          hasCompletedInitialSync = true;
          await fetchRemoteRevisionQuietly();
          setSyncStatus({
            state: 'synced',
            lastSyncedAt: (res && res.syncedAt) || nowIso(),
            error: null,
            backend: 'sqlite'
          });
        } catch (err) {
          syncDirty = true;
          if (err && err.isOffline) {
            setSyncStatus({
              state: 'offline',
              error: err.message || 'A szerver nem érhető el.',
              backend: 'local'
            });
          } else {
            setSyncStatus({
              state: 'error',
              error: (err && err.message) || 'Szinkronizálási hiba.'
            });
          }
          break;
        }
      }
      return getSyncStatus();
    })();

    try {
      return await syncInFlightPromise;
    } finally {
      syncInFlightPromise = null;
    }
  }

  function scheduleServerSync() {
    if (suppressSyncScheduling) {
      return;
    }
    syncDirty = true;
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
    }
    syncTimer = setTimeout(function () {
      syncTimer = null;
      flushServerSync();
    }, SYNC_DEBOUNCE_MS);
  }

  async function initServerSync() {
    setSyncStatus({ state: 'syncing', error: null });
    try {
      var snapshot = await requestJson('/snapshot', {
        method: 'GET',
        cache: 'no-store'
      });

      ensureMigrated();
      var localPayload = buildLocalSnapshotPayload();
      var serverEmpty =
        (!Array.isArray(snapshot.lists) || snapshot.lists.length === 0) &&
        (!Array.isArray(snapshot.items) || snapshot.items.length === 0) &&
        (!Array.isArray(snapshot.catalog) || snapshot.catalog.length === 0);
      var localHasData =
        localPayload.lists.length > 0 ||
        localPayload.items.length > 0 ||
        localPayload.catalog.length > 0;

      if (serverEmpty && localHasData) {
        var importRes = await requestJson('/import', {
          method: 'POST',
          body: JSON.stringify({
            lists: localPayload.lists,
            items: localPayload.items,
            stores: localPayload.stores,
            catalog: localPayload.catalog,
            meta: localPayload.meta,
            onlyIfEmpty: true
          })
        });
        if (importRes && importRes.skipped) {
          var freshSnapshot = await requestJson('/snapshot', {
            method: 'GET',
            cache: 'no-store'
          });
          applyServerSnapshot(freshSnapshot);
          notifyDataChange({
            source: 'server',
            lists: readListsRaw(),
            items: readItemsRaw(),
            stores: readStoresRaw(),
            catalog: readCatalogRaw()
          });
          hasCompletedInitialSync = true;
          syncDirty = false;
          await fetchRemoteRevisionQuietly();
          setSyncStatus({
            state: 'synced',
            lastSyncedAt: nowIso(),
            error: null,
            backend: 'sqlite'
          });
          return {
            ok: true,
            migratedToServer: false,
            status: getSyncStatus()
          };
        }
        hasCompletedInitialSync = true;
        syncDirty = false;
        await fetchRemoteRevisionQuietly();
        setSyncStatus({
          state: 'synced',
          lastSyncedAt: nowIso(),
          error: null,
          backend: 'sqlite'
        });
        return {
          ok: true,
          migratedToServer: true,
          status: getSyncStatus()
        };
      }

      if (!serverEmpty || (Array.isArray(snapshot.stores) && snapshot.stores.length > 0)) {
        applyServerSnapshot(snapshot);
        notifyDataChange({
          source: 'server',
          lists: readListsRaw(),
          items: readItemsRaw(),
          stores: readStoresRaw(),
          catalog: readCatalogRaw()
        });
      }

      hasCompletedInitialSync = true;
      syncDirty = false;
      await fetchRemoteRevisionQuietly();
      setSyncStatus({
        state: 'synced',
        lastSyncedAt: nowIso(),
        error: null,
        backend: 'sqlite'
      });
      return {
        ok: true,
        migratedToServer: false,
        status: getSyncStatus()
      };
    } catch (err) {
      if (err && err.isOffline) {
        setSyncStatus({
          state: 'offline',
          error: err.message || 'A szerver nem érhető el.',
          backend: 'local'
        });
        return {
          ok: false,
          offline: true,
          status: getSyncStatus()
        };
      }
      setSyncStatus({
        state: 'error',
        error: (err && err.message) || 'Nem sikerült csatlakozni a szerverhez.'
      });
      return {
        ok: false,
        offline: false,
        error: (err && err.message) || 'Szinkronizálási hiba.',
        status: getSyncStatus()
      };
    }
  }

  var hasCompletedInitialSync = false;

  async function fetchRemoteRevisionQuietly() {
    try {
      var revRes = await requestJson('/revision', {
        method: 'GET',
        cache: 'no-store'
      });
      if (revRes && typeof revRes.revision === 'string') {
        lastKnownRevision = revRes.revision;
      }
    } catch (err) {
      // Nem kritikus, a következő poll újra megpróbálja
    }
  }

  function hasPendingLocalSync() {
    return Boolean(syncDirty || syncInFlightPromise !== null || syncTimer !== null);
  }

  function collectAddedIds(prevRecords, nextRecords) {
    var existing = {};
    for (var i = 0; i < prevRecords.length; i++) {
      var rec = prevRecords[i];
      if (rec && typeof rec.id === 'string') {
        existing[rec.id] = true;
      }
    }
    var added = [];
    if (Array.isArray(nextRecords)) {
      for (var j = 0; j < nextRecords.length; j++) {
        var nextRec = nextRecords[j];
        if (nextRec && typeof nextRec.id === 'string' && !hasOwn(existing, nextRec.id)) {
          added.push(nextRec.id);
        }
      }
    }
    return added;
  }

  async function checkRemoteRevision(options) {
    var skipNotify = Boolean(options && options.skipNotify === true);

    if (hasPendingLocalSync()) {
      return { ok: true, changed: false, skipped: true };
    }

    var revRes;
    try {
      revRes = await requestJson('/revision', {
        method: 'GET',
        cache: 'no-store'
      });
    } catch (err) {
      if (err && err.isOffline) {
        setSyncStatus({
          state: 'offline',
          error: err.message || 'A szerver nem érhető el.',
          backend: 'local'
        });
        return { ok: false, offline: true, changed: false };
      }
      return {
        ok: false,
        offline: false,
        changed: false,
        error: (err && err.message) || 'Nem sikerült ellenőrizni a szerver verzióját.'
      };
    }

    if (hasPendingLocalSync()) {
      return { ok: true, changed: false, skipped: true };
    }

    var remoteRevision = revRes && typeof revRes.revision === 'string' ? revRes.revision : null;
    if (lastKnownRevision !== null && remoteRevision !== null && remoteRevision === lastKnownRevision) {
      return { ok: true, changed: false, revision: remoteRevision };
    }

    var snapshot;
    try {
      snapshot = await requestJson('/snapshot', {
        method: 'GET',
        cache: 'no-store'
      });
    } catch (snapErr) {
      if (snapErr && snapErr.isOffline) {
        setSyncStatus({
          state: 'offline',
          error: snapErr.message || 'A szerver nem érhető el.',
          backend: 'local'
        });
        return { ok: false, offline: true, changed: false };
      }
      return {
        ok: false,
        offline: false,
        changed: false,
        error: (snapErr && snapErr.message) || 'Nem sikerült lekérni a szerver állapotát.'
      };
    }

    if (hasPendingLocalSync()) {
      return { ok: true, changed: false, skipped: true };
    }

    var addedListIds = collectAddedIds(readListsRaw(), snapshot.lists);
    var addedItemIds = collectAddedIds(readItemsRaw(), snapshot.items);

    applyServerSnapshot(snapshot);
    if (remoteRevision !== null) {
      lastKnownRevision = remoteRevision;
    }
    hasCompletedInitialSync = true;
    syncDirty = false;
    setSyncStatus({
      state: 'synced',
      lastSyncedAt: nowIso(),
      error: null,
      backend: 'sqlite'
    });

    if (!skipNotify) {
      notifyDataChange({
        source: 'poll',
        addedListIds: addedListIds,
        addedItemIds: addedItemIds,
        lists: readListsRaw(),
        items: readItemsRaw(),
        stores: readStoresRaw(),
        catalog: readCatalogRaw()
      });
    }

    return {
      ok: true,
      changed: true,
      revision: remoteRevision,
      addedListIds: addedListIds,
      addedItemIds: addedItemIds,
      snapshot: snapshot
    };
  }

  async function syncNow() {
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    if (!hasCompletedInitialSync || !syncDirty) {
      return initServerSync();
    }
    return flushServerSync();
  }

  // ============================================================================
  // PUBLIKUS API
  // ============================================================================

  global.BevasarlolistaData = Object.freeze({
    STORAGE_KEY: STORAGE_KEYS.legacyItems,
    STORAGE_KEYS: STORAGE_KEYS,
    ANY_STORE_ID: ANY_STORE_ID,
    DEFAULT_LIST_NAME: DEFAULT_LIST_NAME,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    STORE_CATEGORY_ORDER: STORE_CATEGORY_ORDER,
    DEFAULT_UNITS: DEFAULT_UNITS,
    DEFAULT_STORES: DEFAULT_STORES,

    ensureMigrated: ensureMigrated,

    // Szinkronizáció
    initServerSync: initServerSync,
    checkRemoteRevision: checkRemoteRevision,
    syncNow: syncNow,
    getSyncStatus: getSyncStatus,
    onSyncStatusChange: onSyncStatusChange,
    onDataChange: onDataChange,

    // Listák
    getLists: getLists,
    getAllLists: getAllLists,
    getListById: getListById,
    getListSummaries: getListSummaries,
    createList: createList,
    renameList: renameList,
    archiveList: archiveList,
    unarchiveList: unarchiveList,
    duplicateList: duplicateList,
    deleteList: deleteList,

    // Üzletek
    getStores: getStores,
    getStoreById: getStoreById,
    getStoreMeta: getStoreMeta,
    getStoreUsageCount: getStoreUsageCount,
    createStore: createStore,
    updateStore: updateStore,
    deleteStore: deleteStore,

    // Tételek
    getItems: getItems,
    loadItems: loadItems,
    saveItems: saveItems,
    addItem: addItem,
    updateItem: updateItem,
    togglePurchased: togglePurchased,
    deleteItem: deleteItem,
    restoreItem: restoreItem,
    clearPurchased: clearPurchased,
    restoreItems: restoreItems,
    filterItems: filterItems,
    calculatePendingTotal: calculatePendingTotal,
    calculateTotal: calculateTotal,
    getSummary: getSummary,
    groupItems: groupItems,

    // Tételtörzs
    getCatalog: getCatalog,
    searchCatalogSuggestions: searchCatalogSuggestions,
    createCatalogEntry: createCatalogEntry,
    updateCatalogEntry: updateCatalogEntry,
    deleteCatalogEntry: deleteCatalogEntry,
    clearCatalog: clearCatalog,
    mergeCatalogEntries: mergeCatalogEntries,

    // Segédfüggvények
    normalizeForSearch: normalizeForSearch,
    validateItemInput: validateItemInput,
    getCategoryMeta: getCategoryMeta,
    formatPrice: formatPrice,
    formatQuantity: formatQuantity,
    formatDate: formatDate
  });
})(typeof window !== 'undefined' ? window : globalThis);
