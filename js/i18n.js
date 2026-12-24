(function (global) {
  'use strict';

  var LANG_KEY = 'bevasarlolista_lang_v1';
  var CURRENCY_KEY = 'bevasarlolista_currency_v1';

  var SUPPORTED_LANGS = Object.freeze(['hu', 'en']);
  var SUPPORTED_CURRENCIES = Object.freeze(['HUF', 'EUR', 'USD', 'GBP']);

  var DEFAULT_LANG = 'hu';
  var DEFAULT_CURRENCY = 'HUF';

  var DICT = Object.freeze({
    hu: {
      // Meta / App
      'app.title': 'Bevásárlólista',
      'app.brandSubtitleLocal': 'Helyi tárhely • Offline PWA',
      'app.brandSubtitleSqlite': 'SQLite • Offline PWA',

      // Sidebar & Navigation
      'sidebar.ariaLabel': 'Navigáció és szűrők',
      'sidebar.mainNavAriaLabel': 'Fő navigáció',
      'sidebar.views': 'Nézetek',
      'sidebar.mainViewsAriaLabel': 'Fő nézetek',
      'nav.lists': 'Listák',
      'nav.maintenance': 'Karbantartás',
      'nav.help': 'Súgó',

      // Sync status
      'sync.localMode': 'Helyi mód',
      'sync.sqliteReady': 'SQLite • Kész',
      'sync.syncing': 'Szinkronizálás...',
      'sync.synced': 'Szinkronizálva',
      'sync.sqliteSynced': 'SQLite • Szinkronizálva',
      'sync.offline': 'Offline • Helyi mód',
      'sync.error': 'Szinkron hiba',
      'sync.titleIdle': 'Kattints az azonnali szinkronizáláshoz',
      'sync.titleSyncing': 'Szinkronizálás a szerverrel folyamatban...',
      'sync.titleSyncedAt': 'Utoljára szinkronizálva: {time} — kattints a frissítéshez',
      'sync.titleOffline': 'Nincs kapcsolat a szerverrel. Kattints az újrapróbálkozáshoz',
      'sync.titleError': 'Szinkron hiba: {error} — kattints az újrapróbálkozáshoz',
      'sync.titleErrorGeneric': 'Hiba történt a szinkronizálás során. Kattints az újrapróbálkozáshoz',
      'sync.feedbackError': 'Szinkronizálási hiba: {error}',
      'sync.unknownError': 'ismeretlen hiba',
      'sync.remoteUpdated': 'A lista frissült a szerverről.',
      'sync.remoteAddedItems': '{count} új tétel érkezett a listára.',
      'sync.remoteAddedLists': '{count} új lista érkezett.',
      'sync.remoteAddedBoth': '{lists} új lista és {items} új tétel érkezett.',

      // Mobile bottom nav & settings sheet
      'mobileNav.ariaLabel': 'Mobil navigáció',
      'mobileNav.lists': 'Listák',
      'mobileNav.catalog': 'Tételtörzs',
      'mobileNav.stores': 'Üzletek',
      'mobileNav.settings': 'Beállítások',
      'mobileSettings.title': 'Beállítások',
      'mobileSettings.subtitle': 'Nyelv, szinkron, telepítés és eszközök',
      'mobileSettings.closeAria': 'Beállítások bezárása',
      'mobileSettings.syncHeading': 'Szinkronizálás',
      'mobileSettings.mcpBtn': 'MCP elérés',
      'mobileSettings.mcpDesc': 'Tokenek és külső asszisztens napló',
      'mobileSettings.helpBtn': 'Súgó és útmutató',
      'mobileSettings.versionHeading': 'Verzió',
      'item.moreActionsAria': 'Tétel műveletei',
      'list.moreActionsAria': 'Lista műveletei',

      // Locale / Currency box
      'locale.heading': 'Nyelv és pénznem',
      'locale.langLabel': 'Nyelv',
      'locale.currencyLabel': 'Pénznem',
      'locale.langAriaLabel': 'Felület nyelve',
      'locale.currencyAriaLabel': 'Pénznem kiválasztása',

      // Sidebar Filters & Summary
      'filter.statusHeading': 'Állapot',
      'filter.statusAriaLabel': 'Állapot szűrők',
      'filter.all': 'Összes',
      'filter.pending': 'Megvásárolandó',
      'filter.purchased': 'Megvásárolt',
      'filter.categoriesHeading': 'Kategóriák',
      'filter.categoriesAriaLabel': 'Kategória szűrők',
      'filter.allCategories': 'Összes kategória',
      'filter.storesHeading': 'Üzletek',
      'filter.storesAriaLabel': 'Üzlet szűrők',
      'filter.allStores': 'Összes üzlet',
      'filter.summaryHeading': 'Összesítő',
      'filter.summaryAriaLabel': 'Rövid összesítés',
      'filter.remaining': 'Hátralévő',
      'filter.inCart': 'Kosárban',
      'filter.estimatedSum': 'Becsült összeg',
      'filter.itemCount': '{count} tétel',

      // Default system categories
      'cat.zoldseg': 'Zöldség–gyümölcs',
      'cat.tejtermek': 'Tejtermék',
      'cat.pekaru': 'Pékáru',
      'cat.hus': 'Hús–hal',
      'cat.alapelelmiszer': 'Alapélelmiszer',
      'cat.ital': 'Ital',
      'cat.haztartas': 'Háztartás',
      'cat.egyeb': 'Egyéb',

      // System store
      'store.any': 'Bárhol',

      // PWA box & update banner
      'pwa.heading': 'Alkalmazás',
      'pwa.badgeWeb': 'Web',
      'pwa.badgeInstalled': 'Telepítve',
      'pwa.badgeInstallable': 'Telepíthető',
      'pwa.note': 'Telepíthető a telefonodra vagy számítógépedre offline eléréshez.',
      'pwa.noteInstalled': 'Az alkalmazás telepített, önálló módban fut és offline is elérhető.',
      'pwa.noteInstallable': 'Telepítsd egy koppintással a gyorsabb és offline eléréshez.',
      'pwa.noteJustInstalled': 'Sikeresen telepítve! Most már a kezdőképernyőről is megnyithatod.',
      'pwa.hintIOS': 'iOS Safari: koppints a Megosztás ikonra, majd válaszd a „Főképernyőhöz adás” opciót.',
      'pwa.hintFirefox': 'Firefox: a böngésző menüjéből add hozzá a kezdőképernyőhöz vagy a könyvjelzőkhöz.',
      'pwa.hintDesktop': 'Chrome / Edge: kattints a címsor jobb oldalán lévő telepítés ikonra, vagy a böngésző menüjében válaszd a „Telepítés” opciót.',
      'pwa.hintGeneric': 'A böngésző menüjében válaszd a „Telepítés” vagy „Hozzáadás a kezdőképernyőhöz” lehetőséget.',
      'pwa.installBtn': 'Alkalmazás telepítése',
      'update.available': 'Új verzió érhető el az alkalmazáshoz.',
      'update.btn': 'Frissítés',
      'update.updating': 'Frissítés...',

      // Topbar
      'topbar.backToLists': '← Vissza a listákhoz',
      'topbar.listsTitle': 'Bevásárlólisták',
      'topbar.listsSubtitleActive': 'Válassz egy listát, vagy hozz létre újat',
      'topbar.listsSubtitleArchived': 'Archivált listák áttekintése és visszaállítása',
      'topbar.maintenanceTitle': 'Karbantartás',
      'topbar.maintenanceSubtitle': 'Listák, üzletek és a tételtörzs kezelése',
      'topbar.searchPlaceholder': 'Keresés a tételek között...',
      'topbar.searchAriaLabel': 'Keresés a tételek között',
      'topbar.clearSearchAriaLabel': 'Keresés törlése',
      'topbar.searchSuffix': '{view} • keresés: „{query}”',
      'topbar.newList': 'Új lista',
      'topbar.newItem': 'Új tétel',

      // Feedback / Undo
      'feedback.undo': 'Visszavonás',
      'feedback.closeAriaLabel': 'Üzenet bezárása',
      'feedback.dataModuleMissing': 'Hiba: az adatmodul (js/data.js) nem töltődött be.',
      'feedback.listNotFound': 'A kiválasztott lista nem található.',
      'feedback.itemUpdated': 'Tétel frissítve.',
      'feedback.itemAdded': 'Új tétel hozzáadva.',
      'feedback.itemDeleted': '„{name}” törölve.',
      'feedback.itemRestored': 'Tétel visszaállítva.',
      'feedback.itemsRestored': '{count} tétel visszaállítva.',
      'feedback.purchasedCleared': '{count} megvásárolt tétel törölve.',
      'feedback.listCreated': '„{name}” lista létrehozva.',
      'feedback.listRenamed': 'Lista átnevezve.',
      'feedback.listDuplicated': 'Lista lemásolva.',
      'feedback.listArchived': '„{name}” archiválva.',
      'feedback.listUnarchived': '„{name}” visszaállítva.',
      'feedback.listDeleted': '„{name}” törölve.',
      'feedback.storeUpdated': 'Üzlet frissítve.',
      'feedback.storeAdded': 'Új üzlet hozzáadva.',
      'feedback.storeDeleted': '„{name}” törölve.',
      'feedback.catalogUpdated': 'Bejegyzés frissítve.',
      'feedback.catalogAdded': 'Bejegyzés hozzáadva a tételtörzshöz.',
      'feedback.catalogDeleted': 'Bejegyzés törölve a tételtörzsből.',
      'feedback.catalogCleared': 'Tételtörzs kiürítve ({count} bejegyzés).',
      'feedback.catalogMerged': 'Tételtörzs bejegyzések összevonva.',
      'feedback.catalogMergeMin': 'Összevonáshoz legalább 2 tételtörzs-bejegyzés szükséges.',
      'feedback.catalogClearUnavailable': 'A tételtörzs ürítése jelenleg nem érhető el.',

      // Overview
      'overview.heading': 'Bevásárlólisták áttekintése',
      'overview.tabsAriaLabel': 'Listák állapota',
      'overview.tabActive': 'Aktív listák',
      'overview.tabArchived': 'Archiváltak',
      'overview.emptyActiveTitle': 'Még nincs aktív bevásárlólistád',
      'overview.emptyActiveDesc': 'Kattints az „+ Új lista” kártyára vagy a fejlécben lévő gombra az első listád létrehozásához.',
      'overview.emptyArchivedTitle': 'Nincs archivált lista',
      'overview.emptyArchivedDesc': 'Az archivált listák itt jelennek meg, és bármikor visszaállíthatók.',
      'overview.openAriaLabel': '{name} lista megnyitása',
      'overview.archivedBadge': 'Archivált',
      'overview.statTotal': 'Összes',
      'overview.statRemaining': 'Hátralévő',
      'overview.statPurchased': 'Megvásárolt',
      'overview.estimatedTotal': 'Becsült végösszeg',
      'overview.createdAt': 'Létrehozva: {date}',
      'overview.updatedAt': 'Módosítva: {date}',
      'overview.newListCardTitle': '+ Új lista',
      'overview.newListCardDesc': 'Hozz létre egy új bevásárlólistát',

      // Common actions
      'action.open': 'Megnyitás',
      'action.rename': 'Átnevezés',
      'action.duplicate': 'Másolás',
      'action.archive': 'Archiválás',
      'action.unarchive': 'Visszaállítás',
      'action.delete': 'Törlés',
      'action.edit': 'Szerkesztés',
      'action.save': 'Mentés',
      'action.add': 'Hozzáadás',
      'action.create': 'Létrehozás',
      'action.cancel': 'Mégse',
      'action.ok': 'Rendben',
      'action.closeWindow': 'Ablak bezárása',
      'action.markPurchased': 'Megvásárolva',
      'action.restorePending': 'Visszaállít',

      // List view
      'list.statsAriaLabel': 'Összesítők',
      'list.statPendingLabel': 'Megvásárolandó',
      'list.statPendingHintDefault': 'Nyitott tétel a listán',
      'list.statPendingHintAllDone': 'Minden tétel a kosárban',
      'list.statPendingHintOfTotal': 'Összesen {total} tételből',
      'list.statPurchasedLabel': 'Megvásárolt',
      'list.statPurchasedHintDefault': 'Bepipált tétel',
      'list.statPurchasedHintNone': 'Még nincs bepipált tétel',
      'list.statPurchasedHintValue': '{total} értékben',
      'list.statTotalLabel': 'Becsült végösszeg',
      'list.statTotalHintOnlyPending': 'Csak a megvásárolandó tételekre',
      'list.statTotalHintGrand': 'Teljes lista: {total}',
      'list.headingDefault': 'Tételek',
      'list.viewAll': 'Összes tétel',
      'list.viewPending': 'Megvásárolandó tételek',
      'list.viewPurchased': 'Megvásárolt tételek',
      'list.resultCount': '{count} találat',
      'list.groupAriaLabel': 'Csoportosítás',
      'list.groupStoreCategory': 'Üzlet + kategória',
      'list.groupCategory': 'Csak kategória',
      'list.groupCreated': 'Felvétel sorrendje',
      'list.groupStore': 'Üzlet',
      'list.sortLabel': 'Rendezés',
      'list.clearPurchased': 'Megvásároltak törlése',
      'list.groupRemaining': 'Hátralévő: {count} tétel',
      'list.noPrice': 'Nincs ár megadva',
      'list.statusPurchased': 'Megvásárolva',
      'list.statusPending': 'Várakozik',
      'list.toggleToPendingAria': 'Visszaállítás megvásárolandónak',
      'list.toggleToPurchasedAria': 'Megjelölés megvásároltként',
      'list.emptyTitle': 'Ez a bevásárlólista még üres',
      'list.emptyDesc': 'Vedd fel az első tételt, és máris követheted a kategóriákat, üzleteket és a becsült végösszeget.',
      'list.emptyAddBtn': '+ Új tétel felvétele',
      'list.emptyFilteredTitle': 'Nincs a szűrésnek megfelelő tétel',
      'list.emptyFilteredDesc': 'Próbálj más keresőkifejezést, vagy állítsd vissza az aktív szűrőket.',
      'list.emptyResetBtn': 'Szűrők törlése',

      // Maintenance
      'maint.heading': 'Karbantartás',
      'maint.tabsAriaLabel': 'Karbantartási szekciók',
      'maint.tabLists': 'Listák',
      'maint.tabStores': 'Üzletek',
      'maint.tabCatalog': 'Tételtörzs',
      'maint.tabMcp': 'MCP',
      'maint.listsTitle': 'Minden bevásárlólista',
      'maint.listsSubtitle': 'Aktív és archivált listák átnevezése, másolása, archiválása vagy törlése.',
      'maint.newListBtn': '+ Új lista',
      'maint.listsEmpty': 'Még nincs létrehozott lista.',
      'maint.listsRowRemaining': 'Hátralévő: {count}',
      'maint.listsRowEstimated': 'Becsült: {total}',
      'maint.listsRowUpdated': 'Módosítva: {date}',
      'maint.storesTitle': 'Üzletek kezelése',
      'maint.storesSubtitle': 'Adj hozzá új boltokat színjelöléssel, vagy szerkeszd a meglévőket.',
      'maint.newStoreBtn': '+ Új üzlet',
      'maint.systemBadge': 'Rendszerérték',
      'maint.storeUsage': 'Használatban: {count} tételen',
      'maint.catalogTitle': 'Tételtörzs (Sablonok)',
      'maint.catalogSubtitle': 'Ismétlődő tételek alapértelmezett kategóriával, mértékegységgel és üzlettel (ár és mennyiség nélkül).',
      'maint.clearCatalogBtn': 'Tételtörzs ürítése',
      'maint.mergeCatalogBtn': 'Összevonás',
      'maint.newCatalogBtn': '+ Új bejegyzés',
      'maint.catalogSearchPlaceholder': 'Keresés a tételtörzsben...',
      'maint.catalogSearchAriaLabel': 'Keresés a tételtörzsben',
      'maint.catalogEmpty': 'Még nincs bejegyzés a tételtörzsben.',
      'maint.catalogNoMatch': 'Nincs találat.',
      'maint.catalogDefaultUnit': 'Alap egység: {unit}',
      'maint.catalogUsedCount': 'Használva: {count}×',
      'maint.suggestionUsedCount': '{count}× használva',

      // Item modal
      'itemModal.newTitle': 'Új tétel felvétele',
      'itemModal.editTitle': 'Tétel szerkesztése',
      'itemModal.subtitle': 'Add meg a termék adatait és opcionálisan a becsült árat.',
      'itemModal.nameLabel': 'Termék neve *',
      'itemModal.namePlaceholder': 'pl. Teljes kiőrlésű kenyér',
      'itemModal.suggestionsAriaLabel': 'Tételtörzs javaslatok',
      'itemModal.quantityLabel': 'Mennyiség',
      'itemModal.unitLabel': 'Mértékegység',
      'itemModal.categoryLabel': 'Kategória',
      'itemModal.storeLabel': 'Üzlet',
      'itemModal.priceLabel': 'Tétel becsült ára összesen ({currency})',
      'itemModal.priceHint': 'A teljes tétel ára, nem egységár. A 0 azt jelenti: nincs ár megadva.',
      'itemModal.errBadQuantity': 'A mennyiséghez érvényes számot adj meg.',
      'itemModal.errBadPrice': 'A becsült árhoz érvényes számot adj meg.',
      'itemModal.errValidation': 'Kérlek, ellenőrizd a megadott adatokat.',
      'itemModal.errSave': 'Nem sikerült elmenteni a tételt.',

      // Confirm / Prompt modal
      'confirmModal.title': 'Megerősítés',
      'confirmModal.nameTitle': 'Név megadása',
      'confirmModal.nameLabel': 'Név',
      'confirmModal.errEmptyName': 'A név nem lehet üres.',
      'confirmModal.newListTitle': 'Új bevásárlólista',
      'confirmModal.newListLabel': 'Lista neve',
      'confirmModal.newListPlaceholder': 'pl. Heti nagybevásárlás',
      'confirmModal.renameListTitle': 'Lista átnevezése',
      'confirmModal.renameListLabel': 'Új név',
      'confirmModal.deleteListTitle': 'Lista törlése',
      'confirmModal.deleteListMsg': 'Biztosan törlöd a(z) „{name}” listát? A lista {count} tételt tartalmaz. Ez a művelet nem vonható vissza.',
      'confirmModal.deleteListBtn': 'Lista törlése',
      'confirmModal.deleteStoreTitle': 'Üzlet törlése',
      'confirmModal.deleteStoreMsg': 'Biztosan törlöd a(z) „{name}” üzletet? Jelenleg {count} tételt érint — ezek a tételek „Bárhol” értéket kapnak.',
      'confirmModal.deleteStoreBtn': 'Üzlet törlése',
      'confirmModal.deleteCatalogTitle': 'Tételtörzs-bejegyzés törlése',
      'confirmModal.deleteCatalogMsg': 'Biztosan törlöd a(z) „{name}” bejegyzést a tételtörzsből? A meglévő bevásárlólistákon szereplő tételek NEM törlődnek.',
      'confirmModal.deleteCatalogBtn': 'Bejegyzés törlése',
      'confirmModal.clearCatalogTitle': 'Tételtörzs ürítése',
      'confirmModal.clearCatalogMsg': 'Biztosan törlöd a tételtörzs mind a(z) {count} bejegyzését? Ez csak a tételtörzset üríti, a listák és a listákon lévő tételek nem törlődnek.',
      'confirmModal.clearCatalogBtn': 'Tételtörzs ürítése',

      // Store modal
      'storeModal.newTitle': 'Új üzlet felvétele',
      'storeModal.editTitle': 'Üzlet szerkesztése',
      'storeModal.nameLabel': 'Üzlet neve *',
      'storeModal.namePlaceholder': 'pl. Lidl, Aldi, Spar',
      'storeModal.colorLabel': 'Színjelölés',
      'storeModal.swatchesAriaLabel': 'Gyors színek',
      'storeModal.swatchAriaLabel': 'Szín kiválasztása: {color}',
      'storeModal.errEmptyName': 'Az üzlet neve nem lehet üres.',
      'storeModal.errSave': 'Nem sikerült menteni az üzletet.',

      // Catalog modal
      'catalogModal.newTitle': 'Új tételtörzs bejegyzés',
      'catalogModal.editTitle': 'Tételtörzs szerkesztése',
      'catalogModal.nameLabel': 'Termék neve *',
      'catalogModal.categoryLabel': 'Alapértelmezett kategória',
      'catalogModal.unitLabel': 'Alapértelmezett mértékegység',
      'catalogModal.storeLabel': 'Alapértelmezett üzlet',
      'catalogModal.errEmptyName': 'A termék neve nem lehet üres.',
      'catalogModal.errSave': 'Nem sikerült menteni a bejegyzést.',

      // Merge modal
      'mergeModal.title': 'Tételtörzs összevonása',
      'mergeModal.subtitle': 'A forrás bejegyzés beleolvad a cél bejegyzésbe (használati számai összeadódnak).',
      'mergeModal.sourceLabel': 'Forrás bejegyzés (törlődik)',
      'mergeModal.targetLabel': 'Cél bejegyzés (megmarad)',
      'mergeModal.nameLabel': 'Megmaradó név',
      'mergeModal.submitBtn': 'Összevonás',
      'mergeModal.errDifferent': 'Válassz két különböző bejegyzést az összevonáshoz.',
      'mergeModal.errEmptyName': 'A megmaradó név nem lehet üres.',
      'mergeModal.errMerge': 'Nem sikerült összevonni a bejegyzéseket.',

      // Generic errors
      'err.createList': 'Nem sikerült létrehozni a listát.',
      'err.renameList': 'Nem sikerült átnevezni a listát.',
      'err.duplicateList': 'Nem sikerült lemásolni a listát.',
      'err.archiveList': 'Nem sikerült archiválni a listát.',
      'err.unarchiveList': 'Nem sikerült visszaállítani a listát.',
      'err.deleteList': 'Nem sikerült törölni a listát.',
      'err.deleteStore': 'Nem sikerült törölni az üzletet.',
      'err.deleteCatalog': 'Nem sikerült törölni a bejegyzést.',
      'err.clearCatalog': 'Nem sikerült kiüríteni a tételtörzset.',
      'err.clearPurchased': 'Nem sikerült törölni a megvásárolt tételeket.',
      'err.toggleStatus': 'Nem sikerült módosítani az állapotot.',
      'err.deleteItem': 'Nem sikerült törölni a tételt.',

      // AI Assistant
      'ai.fabAriaLabel': 'AI asszisztens megnyitása',
      'ai.fabTitle': 'AI asszisztens (húzható)',
      'ai.panelAriaLabel': 'AI asszisztens',
      'ai.defaultName': 'Bevásárló Asszisztens',
      'ai.noModel': 'Nincs modell',
      'ai.noModelTitle': 'Állítsd be a modellt a fogaskerék ikonnal',
      'ai.activeModelTitle': 'Aktív modell: {model}',
      'ai.statusBusy': 'Az asszisztens gondolkodik...',
      'ai.statusReady': 'AI asszisztens kész',
      'ai.statusWarn': 'AI asszisztens beállításra vár',
      'ai.btnSettingsTitle': 'Beállítások',
      'ai.btnSettingsAria': 'AI beállítások',
      'ai.btnNewChatTitle': 'Új beszélgetés',
      'ai.btnNewChatAria': 'Új beszélgetés indítása',
      'ai.btnCloseTitle': 'Bezárás',
      'ai.btnCloseAria': 'AI ablak bezárása',
      'ai.welcomeTitle': 'Szia! Én vagyok a {name}',
      'ai.welcomeConfigured': 'Kérdezz bármit a listáidról, diktálj tételeket, vagy csatolj képet, szöveget vagy PDF-et.',
      'ai.welcomeUnconfigured': 'Kezdéshez kattints a fejlécben a fogaskerékre, és állítsd be az AI végpontot és modellt.',
      'ai.quickPrompt1': 'Milyen tételek vannak a listán?',
      'ai.quickPrompt2': 'Hozz létre egy hétvégi listát',
      'ai.quickPrompt3': 'Adj hozzá tejet, kenyeret és tojást',
      'ai.actionDoneFallback': 'Művelet végrehajtva',
      'ai.confirmTitleFallback': 'Jóváhagyás szükséges',
      'ai.btnApprove': 'Jóváhagyás',
      'ai.btnReject': 'Elvetés',
      'ai.pendingLoading': 'Feldolgozás...',
      'ai.pendingApproved': '✓ Jóváhagyva',
      'ai.pendingRejected': 'Elvetve',
      'ai.pendingError': 'Hiba: {msg}',
      'ai.pendingErrorFallback': 'Sikertelen művelet',
      'ai.typingAria': 'Válasz készül',
      'ai.attachedFilePlaceholder': '(Csatolt fájl)',
      'ai.replyDoneFallback': 'Kész.',
      'ai.errReach': 'Nem sikerült elérni az AI asszisztenst.',
      'ai.errServer': 'Szerverhiba (HTTP {status}).',
      'ai.errConfirm': 'A megerősítés sikertelen.',
      'ai.attachTitle': 'Fájl csatolása (szöveg, kép, PDF)',
      'ai.attachAria': 'Fájl csatolása',
      'ai.removeAttachmentAria': 'Csatolmány eltávolítása',
      'ai.fileTooLarge': 'A fájl túl nagy (max. 15 MB): {name}',
      'ai.fileUnsupported': 'Nem támogatott fájltípus: {name}',
      'ai.fileReadError': 'Nem sikerült beolvasni a fájlt: {name}',
      'ai.fileProcessError': 'Fájlfeldolgozási hiba.',
      'ai.imgResizeError': 'A kép átméretezése nem sikerült.',
      'ai.imgLoadError': 'Nem sikerült betölteni a képet: {name}',
      'ai.micTitle': 'Diktálás (magyar)',
      'ai.micAria': 'Diktálás indítása',
      'ai.micUnsupported': 'A böngésző nem támogatja a hangalapú diktálást',
      'ai.micUnsupportedNotice': 'Ez a böngésző nem támogatja a hangalapú diktálást (Web Speech API).',
      'ai.micRecordingTitle': 'Diktálás folyamatban... kattints a leállításhoz',
      'ai.micDenied': 'Nincs engedélyezve a mikrofon hozzáférés.',
      'ai.micError': 'Diktálási hiba: {code}',
      'ai.micStartError': 'Nem sikerült elindítani a diktálást.',
      'ai.inputPlaceholder': 'Írj üzenetet... (Enter küld, Shift+Enter új sor)',
      'ai.inputAria': 'Üzenet az AI asszisztensnek',
      'ai.sendTitle': 'Küldés',
      'ai.sendAria': 'Üzenet küldése',
      'ai.settingsPrimaryHeading': 'Elsődleges modell',
      'ai.settingsFallbackHeading': 'Tartalék (Fallback) modell',
      'ai.settingsFallbackEnabledLabel': 'Tartalék modell engedélyezése',
      'ai.settingsFallbackHint': 'Ha az elsődleges modell hibát ad vagy nem elérhető, a rendszer erre vált, és ezt a válasz alatt jelzi.',
      'ai.settingsProviderLabel': 'Szolgáltató',
      'ai.settingsProviderOpenAI': 'OpenAI-kompatibilis',
      'ai.settingsProviderGemini': 'Google Gemini (AI Studio)',
      'ai.settingsGeminiHint': 'Google Gemini választásakor a végpont URL automatikusan kitöltődik.',
      'ai.fallbackBadge': 'Tartalék modell válaszolt: {model} ({reason})',
      'ai.fallbackBadgeNoReason': 'Tartalék modell válaszolt: {model}',
      'ai.settingsBaseUrlLabel': 'Végpont URL',
      'ai.settingsBaseUrlPlaceholder': 'https://api.openai.com/v1 vagy http://127.0.0.1:11434/v1',
      'ai.settingsApiKeyLabel': 'API kulcs',
      'ai.settingsApiKeyPlaceholder': 'Hagyd üresen a jelenlegi megtartásához',
      'ai.settingsClearKey': 'Kulcs törlése',
      'ai.settingsKeyWillClear': 'Az API kulcs mentéskor törlésre kerül.',
      'ai.settingsKeySaved': 'Mentve: {masked}',
      'ai.settingsModelLabel': 'Modell',
      'ai.settingsFetchModels': 'Modellek lekérdezése',
      'ai.settingsFetchingModels': 'Lekérdezés...',
      'ai.settingsModelSelectPlaceholder': 'Válassz a lekérdezett modellek közül...',
      'ai.settingsModelCurrentSuffix': ' (jelenlegi)',
      'ai.settingsModelManualPlaceholder': 'Vagy írd be kézzel a modell ID-t (pl. gpt-4o-mini)',
      'ai.settingsModelsFound': '{count} modell található.',
      'ai.settingsModelsError': 'Nem sikerült lekérdezni a modelleket.',
      'ai.settingsNameLabel': 'Asszisztens neve',
      'ai.settingsPresetLabel': 'Rendszerprompt sablon',
      'ai.settingsPresetCustom': 'Egyedi',
      'ai.presetConfirmText': 'Az egyedi rendszerprompt felülírásra kerül. Biztosan lecseréled?',
      'ai.presetConfirmBtn': 'Lecserélés',
      'ai.settingsPromptLabel': 'Rendszerszintű utasítás (System prompt)',
      'ai.settingsPromptPlaceholder': 'Pl. Válaszolj tömören magyarul és segíts a bevásárlólisták kezelésében.',
      'ai.settingsBackToChat': 'Vissza a chatbe',
      'ai.settingsSave': 'Mentés',
      'ai.settingsSaved': 'Beállítások elmentve.',
      'ai.settingsSaveError': 'Nem sikerült elmenteni a beállításokat.',
      'ai.settingsLoadError': 'Nem sikerült betölteni az AI beállításokat.',

      // Help Modal
      'help.title': 'Súgó és útmutató',
      'help.subtitle': 'Minden funkció, tipp, billentyűparancs és beállítás egy helyen.',
      'help.closeAria': 'Súgó bezárása',
      'help.searchPlaceholder': 'Keresés a súgóban (pl. AI, túró, archiválás, HTTPS)...',
      'help.searchAria': 'Keresés a súgóban',
      'help.chipsAria': 'Ugrás témakörhöz',
      'help.chipLists': 'Listák',
      'help.chipItems': 'Tételek & törzs',
      'help.chipStores': 'Üzletek',
      'help.chipMaint': 'Karbantartás',
      'help.chipAi': 'AI asszisztens',
      'help.chipMcp': 'MCP-szerver',
      'help.chipStorage': 'SQLite & szinkron',
      'help.chipPwa': 'Telepítés',
      'help.chipKeys': 'Billentyűk',
      'help.empty': 'Nincs a keresésnek megfelelő súgóbejegyzés.',
      'help.closeBtn': 'Rendben, bezárás',
      'help.sec1':
        '<h3>Gyors kezdés és felépítés</h3>' +
        '<p>Az alkalmazás három fő nézetből áll: a <strong>Listák</strong> áttekintőből, a megnyitott <strong>Lista nézetből</strong> és a <strong>Karbantartás</strong> felületből. Mobilon a bal oldali sáv felső, vízszintesen görgethető szűrősávvá alakul.</p>' +
        '<ul>' +
        '<li><strong>Felső szinkronjelző:</strong> az oldalsávban látod, hogy <em>SQLite • Szinkronizálva</em> vagy <em>Offline • Helyi mód</em> aktív-e; kattintással bármikor indítható kézi szinkron.</li>' +
        '<li><strong>Nyelv és pénznem:</strong> az oldalsávban bármikor válthatsz magyar/angol felületre és HUF/EUR/USD/GBP pénznemre. A felhasználói adatok (listanevek, tételek, saját üzletek) változatlanok maradnak.</li>' +
        '<li><strong>Biztonság:</strong> a lista-, üzlet- és tételtörzs-törlés mindig megerősítést kér, a tételtörlés pedig 10 másodpercig visszavonható.</li>' +
        '</ul>',
      'help.sec2':
        '<h3>Listák kezelése</h3>' +
        '<ul>' +
        '<li><strong>Új lista:</strong> használd a rácsban lévő <em>+ Új lista</em> kártyát vagy a fejlécgombot. Üres név nem engedélyezett.</li>' +
        '<li><strong>Műveletek kártyán:</strong> <em>Átnevezés</em>, <em>Másolás</em> (új lista ugyanazokkal a tételekkel, mindegyik megvásárolandó állapotban), <em>Archiválás / Visszaállítás</em>, valamint <em>Törlés</em> (megerősítő ablakban a lista nevével és tételszámával).</li>' +
        '<li><strong>Archivált listák:</strong> külön fülön érhetők el, így a fő áttekintőt tisztán tartják.</li>' +
        '</ul>',
      'help.sec3':
        '<h3>Tételek és automatikus tételtörzs</h3>' +
        '<ul>' +
        '<li><strong>Becsült ár:</strong> az űrlapon a <em>Tétel becsült ára összesen</em> mező a <strong>teljes tételre</strong> vonatkozik, nem egységárra. A tizedes árak pontosan tárolódnak (nincs csendes kerekítés), a <code>0</code> pedig azt jelenti: „Nincs ár megadva”.</li>' +
        '<li><strong>Becsült végösszeg:</strong> a fő összesítő kártya csak a még <strong>megvásárolandó</strong> tételek árát adja össze.</li>' +
        '<li><strong>Automatikus javaslatok gépelés közben:</strong> minden olyan tételtörzs-bejegyzés megjelenik, amelynek nevében a beírt részszó bárhol szerepel — ékezet- és kis-/nagybetű-függetlenül (pl. <code>turo</code> → „Félzsíros túró”, „Zsírszegény túró”, „Túrórudi”).</li>' +
        '<li><strong>Tételtörzs (ár és mennyiség nélkül):</strong> a tételtörzs <strong>nem tárol árat és mennyiséget</strong>, kizárólag nevet, kategóriát, alapértelmezett mértékegységet és alapértelmezett üzletet. Az árat és a mennyiséget mindig magán a bevásárlólistán adjuk meg.</li>' +
        '<li><strong>Gyors felvétel:</strong> javaslat kiválasztásakor kitöltődik a név, kategória, alapértelmezett mértékegység és alapértelmezett üzlet, az ár mező üresen marad, a kurzor pedig rögtön a <strong>Mennyiség</strong> mezőre ugrik.</li>' +
        '<li><strong>Visszavonás (Undo):</strong> tétel törlésekor és a „Megvásároltak törlése” gombnál 10 másodpercig megjelenik a <em>Visszavonás</em> gomb.</li>' +
        '</ul>',
      'help.sec4':
        '<h3>Üzletek és csoportosítás</h3>' +
        '<ul>' +
        '<li><strong>Alapértelmezett üzletek:</strong> Tesco, Lidl, Aldi, Spar, Penny, Auchan, CBA, Coop, DM, Rossmann, valamint a rendszerértékű <strong>Bárhol</strong> (amely nem törölhető és nem nevezhető át).</li>' +
        '<li><strong>Kategória / Üzlet csoportosítás:</strong> a lista nézetben lévő kapcsolóval válthatsz. A másik szempont szerinti oldalsávi szűrés közben megmarad.</li>' +
        '<li><strong>Szakaszfejlécek:</strong> üzletenkénti nézetben minden szakasz mutatja a hátralévő tételek számát és a hátralévő becsült részösszeget. A <em>Bárhol</em> tételek külön szakaszban jelennek meg.</li>' +
        '</ul>',
      'help.sec5':
        '<h3>Karbantartás (Listák, Üzletek, Tételtörzs)</h3>' +
        '<ul>' +
        '<li><strong>Listák fül:</strong> minden aktív és archivált lista kezelése egy helyen.</li>' +
        '<li><strong>Üzletek fül:</strong> új üzlet felvétele színválasztóval, átnevezés, szín módosítása és törlés. Duplikált név ékezet- és kis-/nagybetű-függetlenül tiltott. Törléskor kiírja az érintett tételek számát; azok <strong>nem törlődnek</strong>, hanem <em>Bárhol</em> értéket kapnak.</li>' +
        '<li><strong>Tételtörzs fül:</strong> keresés, kézi felvétel, szerkesztés, törlés (<strong>nem törli</strong> a listákon lévő tételeket!), valamint <strong>Összevonás</strong>, amivel két azonos termék bejegyzése egyesíthető (a használati számlálók összeadódnak, a megmaradó név választható).</li>' +
        '</ul>',
      'help.sec6':
        '<h3>AI asszisztens (OpenAI-kompatibilis)</h3>' +
        '<p>A jobb alsó <strong>lebegő ikon</strong> egérrel és érintéssel is bárhová áthúzható (pozícióját megjegyzi), kattintásra pedig megnyitja a chatablakot.</p>' +
        '<ul>' +
        '<li><strong>Beállítások (fogaskerék ikon):</strong> adj meg egy OpenAI-kompatibilis végpontot (pl. <code>https://api.openai.com/v1</code> vagy helyi <code>http://127.0.0.1:11434/v1</code>), API kulcsot, majd kattints a <em>Modellek lekérdezése</em> gombra. Adhatsz neki saját nevet is.</li>' +
        '<li><strong>Rendszerprompt sablonok:</strong> <em>Általános asszisztens</em>, <em>Diktálásból gyors lista</em>, <em>Receptből bevásárlólista</em> és <em>Takarékos tervező</em> — kiválasztás után szabadon szerkeszthetők.</li>' +
        '<li><strong>Eszközkészlet (tool calling):</strong> közvetlenül tud listát létrehozni, átnevezni, archiválni, másolni, több tételt egyszerre felvenni, pipálni, üzleteket és tételtörzset kezelni.</li>' +
        '<li><strong>Biztonsági fék törléshez:</strong> minden törlő művelet előtt a chatben megjelenik egy <em>Jóváhagyás / Elvetés</em> kártya, amíg nem hagyod jóvá, semmi nem törlődik.</li>' +
        '<li><strong>Diktálás és csatolmányok:</strong> a mikrofon gomb hangbevitelt indít az aktív nyelven (támogatott böngészőkben, pl. Chrome/Edge), a gemkapocs ikonnal pedig szöveges fájl (<code>.txt</code>, <code>.csv</code>, <code>.md</code>, <code>.json</code>), kép (átméretezve) vagy PDF csatolható (max. 15 MB).</li>' +
        '<li><strong>API kulcs biztonsága:</strong> a kulcs csak a szerveren tárolódik, a böngésző csak maszkolva látja.</li>' +
        '</ul>',
      'help.sec7':
        '<h3>Adattárolás, SQLite és környezeti változók</h3>' +
        '<ul>' +
        '<li><strong>SQLite adatbázis:</strong> a <code>python server.py</code> automatikusan létrehozza a <code>data/bevasarlolista.db</code> fájlt, így több eszközről ugyanazon a szerveren szinkronban maradnak a listáid.</li>' +
        '<li><strong>Offline tükör:</strong> a böngésző <code>localStorage</code>-ban tart egy gyors másolatot, így átmeneti hálózatkiesésnél is használható marad az app.</li>' +
        '<li><strong>Környezeti változók (<code>.env</code>):</strong> a <code>HOST</code>, <code>PORT</code>, <code>DB_PATH</code> és az <code>AI_*</code> (<code>AI_BASE_URL</code>, <code>AI_API_KEY</code>, <code>AI_MODEL</code> stb.) beállítások <code>.env</code> fájlból is betölthetők (minta: <code>.env.example</code>), és felülírják a DB-ben tárolt AI értékeket.</li>' +
        '<li><strong>Git védelem:</strong> a <code>.gitignore</code> kizárja a <code>data/*.db*</code> és <code>.env</code> fájlokat, így személyes adatok és kulcsok nem kerülnek fel GitHubra.</li>' +
        '</ul>',
      'help.sec8':
        '<h3>Telepítés telefonra, asztali gépre és offline használat (PWA)</h3>' +
        '<ul>' +
        '<li><strong>Asztali gép (Chrome / Edge):</strong> kattints a címsor jobb oldalán lévő <em>telepítés ikonra</em> (monitor/plusz ikon), vagy nyisd meg a böngésző menüjét (<code>⋮</code> / <code>⋯</code>) → <em>Bevásárlólista telepítése</em> / <em>Alkalmazások → Oldal telepítése alkalmazásként</em>.</li>' +
        '<li><strong>Android (Chrome / Edge):</strong> nyisd meg az alkalmazás <strong>HTTPS</strong> címét, majd használd az <em>Alkalmazás telepítése</em> gombot (oldalsáv / mobilon Beállítások) vagy a böngésző menüjének telepítés opcióját.</li>' +
        '<li><strong>iPhone / iPad (Safari):</strong> nyisd meg a HTTPS címet Safariban → <em>Megosztás</em> ikon → <em>Főképernyőhöz adás</em>.</li>' +
        '<li><strong>HTTPS követelmény:</strong> a Service Worker, az offline indítás és a telepíthetőség szerveren <strong>HTTPS</strong> kapcsolatot igényel (<code>localhost</code> / <code>127.0.0.1</code> kivételével).</li>' +
        '<li><strong>Frissítések:</strong> új verzió esetén megjelenik a felső kék–cián sáv <em>Frissítés</em> gombbal.</li>' +
        '</ul>',
      'help.sec9':
        '<h3>Billentyűparancsok és tippek</h3>' +
        '<ul class="help-kbd-list">' +
        '<li><kbd>↑</kbd> / <kbd>↓</kbd> — navigálás a tételtörzs javaslatlistában</li>' +
        '<li><kbd>Enter</kbd> — javaslat kiválasztása / üzenet küldése az AI chatben</li>' +
        '<li><kbd>Shift</kbd> + <kbd>Enter</kbd> — új sor az AI üzenetmezőben</li>' +
        '<li><kbd>Esc</kbd> — javaslatlista vagy aktív ablak (modál, súgó) bezárása</li>' +
        '<li><kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> — lépegetés a modálon belüli elemek között</li>' +
        '</ul>',

      'help.secMcp':
        '<h3>MCP-szerver és külső asszisztensek</h3>' +
        '<p>Az alkalmazás beépített <strong>MCP (Model Context Protocol)</strong> végpontot (<code>/mcp</code>) biztosít, amellyel külső asszisztensek — például a <strong>Muse</strong> — biztonságosan kezelhetik a bevásárlólistáidat.</p>' +
        '<ul>' +
        '<li><strong>Token létrehozása:</strong> lépj a <em>Karbantartás → MCP</em> fülre, adj egy beszédes nevet (pl. <em>Muse (Tailscale)</em>), majd kattints a <em>Token létrehozása</em> gombra. A nyers token <strong>csak egyszer</strong> jelenik meg — azonnal másold ki!</li>' +
        '<li><strong>Csatlakozás Tailscale-en:</strong> add meg a külső asszisztensnek az oldalon látható teljes URL-t (pl. <code>https://szerver.tailnet.ts.net/mcp</code>) és a tokent <code>Authorization: Bearer &lt;token&gt;</code> fejlécként. Alapértelmezésben csak helyi hálózatról és Tailscale-ről érhető el.</li>' +
        '<li><strong>Visszavonás és napló:</strong> minden token külön-külön visszavonható, az utolsó 100 eszköz-hívás pedig a <em>Karbantartás → MCP → MCP-napló</em> részben ellenőrizhető (tokenek soha nem kerülnek naplózásra).</li>' +
        '<li><strong>Megjegyzés:</strong> a webes felületnek nincs beépített bejelentkezése, ezért csak saját hálózaton, VPN / Tailscale mögött vagy külső hitelesítést adó proxyval ajánlott futtatni.</li>' +
        '</ul>',

      // Version & Updates
      'version.footerAriaLabel': 'Verzió és frissítés',
      'version.checkBtn': 'Frissítés ellenőrzése',
      'version.checking': 'Ellenőrzés...',
      'version.upToDate': 'Naprakész — nincs újabb kiadás.',
      'version.checkError': 'Nem sikerült ellenőrizni a frissítéseket.',
      'version.modalTitle': 'Új verzió érhető el',
      'version.publishedAt': 'Kiadva: {date}',
      'version.openRelease': 'GitHub kiadás ↗',
      'version.notesLabel': 'Változáslista',
      'version.noNotes': 'Nincs megadott változáslista ehhez a kiadáshoz.',
      'version.dockerInfo': 'Docker alatt az alkalmazás nem tudja magát újraépíteni. Futtasd ezt a parancsot a szerveren:',
      'version.dockerCmdAriaLabel': 'Docker frissítési parancs',
      'version.dirtyWarning': 'Helyi módosítás található a kódban. A biztonságos frissítés előtt mentsd vagy vond vissza a helyi változtatásokat.',
      'version.backupInfo': 'A frissítés előtt automatikus biztonsági mentés készül a data/backups/ mappába.',
      'version.updateNowBtn': 'Frissítés most',
      'version.updating': 'Frissítés...',
      'version.updateSuccess': 'Sikeresen frissítve erre a verzióra: {version}.',
      'version.updateSuccessRestart': 'Sikeresen frissítve ({version}). A szerver újraindítása ütemezve lett.',
      'version.updateError': 'Nem sikerült végrehajtani a frissítést.',

      // MCP tab
      'mcp.title': 'MCP-szerver, tokenek és napló',
      'mcp.subtitle': 'Külső asszisztensek (pl. Muse) biztonságos csatlakoztatása Tailscale vagy helyi hálózaton.',
      'mcp.refreshBtn': 'Frissítés',
      'mcp.endpointHeading': 'MCP végpont állapota',
      'mcp.endpointUrlAriaLabel': 'MCP csatlakozási URL',
      'mcp.copyBtn': 'Másolás',
      'mcp.copied': 'Másolva a vágólapra.',
      'mcp.copyFailed': 'A másolás nem sikerült.',
      'mcp.enabledBadge': 'Engedélyezve',
      'mcp.disabledBadge': 'Letiltva',
      'mcp.accessTailnetBadge': 'Csak helyi / Tailscale',
      'mcp.accessPublicBadge': 'Nyilvános hozzáférés engedélyezett',
      'mcp.hintEnabledTailnet': 'A végpont aktív, és csak privát hálózatról vagy Tailscale-ről fogad kéréseket.',
      'mcp.hintEnabledPublic': 'A végpont aktív, és nyilvános elérés is engedélyezett (token továbbra is kötelező).',
      'mcp.hintDisabled': 'Az MCP-szerver jelenleg le van tiltva a szerver beállításaiban (MCP_ENABLED=false).',
      'mcp.tokensHeading': 'Hozzáférési tokenek',
      'mcp.tokensSubtitle': 'Adj minden külső asszisztensnek külön tokent, így bármikor külön-külön visszavonhatod.',
      'mcp.tokenNamePlaceholder': 'pl. Muse (Tailscale)',
      'mcp.tokenNameAriaLabel': 'Token neve',
      'mcp.createTokenBtn': 'Token létrehozása',
      'mcp.tokenNameRequired': 'Adj meg egy nevet a tokennek.',
      'mcp.tokenCreated': 'Új MCP token létrehozva. Másold ki most!',
      'mcp.tokenCreateError': 'Nem sikerült létrehozni a tokent.',
      'mcp.newTokenTitle': 'Új MCP token létrehozva',
      'mcp.newTokenOneTimeBadge': 'Egyszeri megjelenítés',
      'mcp.newTokenWarning': 'Másold ki most, később nem lesz újra látható!',
      'mcp.newTokenAriaLabel': 'Létrehozott MCP token',
      'mcp.dismissBtn': 'Bezárás',
      'mcp.tokensEmpty': 'Még nincs létrehozott MCP token.',
      'mcp.tokensLoadError': 'Nem sikerült betölteni az MCP tokeneket.',
      'mcp.statusActive': 'Aktív',
      'mcp.statusRevoked': 'Visszavonva',
      'mcp.createdAtLabel': 'Létrehozva: {date}',
      'mcp.lastUsedLabel': 'Utolsó használat: {date}',
      'mcp.neverUsed': 'még nem volt használva',
      'mcp.revokeBtn': 'Visszavonás',
      'mcp.revokeConfirmText': 'Biztosan visszavonod a tokent?',
      'mcp.revokeConfirmBtn': 'Igen, visszavonás',
      'mcp.tokenRevoked': 'Token visszavonva.',
      'mcp.tokenRevokeError': 'Nem sikerült visszavonni a tokent.',
      'mcp.logsHeading': 'MCP-napló',
      'mcp.logsSubtitle': 'Az utolsó 100 külső eszköz-hívás (tokenek soha nem kerülnek naplózásra).',
      'mcp.logsEmpty': 'Még nincs naplózott MCP művelet.',
      'mcp.logsLoadError': 'Nem sikerült betölteni az MCP-naplót.',
      'mcp.logColTime': 'Időpont',
      'mcp.logColClient': 'Kliens',
      'mcp.logColTool': 'Eszköz',
      'mcp.logColTarget': 'Érintett elem',
      'mcp.logColStatus': 'Állapot',
      'mcp.logColSummary': 'Összefoglaló',
      'mcp.logStatusOk': 'OK',
      'mcp.logStatusError': 'Hiba',
      'mcp.logStatusConfirm': 'Jóváhagyás kell'
    },

    en: {
      // Meta / App
      'app.title': 'Shopping List',
      'app.brandSubtitleLocal': 'Local storage • Offline PWA',
      'app.brandSubtitleSqlite': 'SQLite • Offline PWA',

      // Sidebar & Navigation
      'sidebar.ariaLabel': 'Navigation and filters',
      'sidebar.mainNavAriaLabel': 'Main navigation',
      'sidebar.views': 'Views',
      'sidebar.mainViewsAriaLabel': 'Main views',
      'nav.lists': 'Lists',
      'nav.maintenance': 'Maintenance',
      'nav.help': 'Help',

      // Sync status
      'sync.localMode': 'Local mode',
      'sync.sqliteReady': 'SQLite • Ready',
      'sync.syncing': 'Syncing...',
      'sync.synced': 'Synced',
      'sync.sqliteSynced': 'SQLite • Synced',
      'sync.offline': 'Offline • Local mode',
      'sync.error': 'Sync error',
      'sync.titleIdle': 'Click to sync now',
      'sync.titleSyncing': 'Syncing with server...',
      'sync.titleSyncedAt': 'Last synced: {time} — click to refresh',
      'sync.titleOffline': 'No server connection. Click to retry',
      'sync.titleError': 'Sync error: {error} — click to retry',
      'sync.titleErrorGeneric': 'An error occurred while syncing. Click to retry',
      'sync.feedbackError': 'Sync error: {error}',
      'sync.unknownError': 'unknown error',
      'sync.remoteUpdated': 'List updated from server.',
      'sync.remoteAddedItems': '{count} new item(s) added to the list.',
      'sync.remoteAddedLists': '{count} new list(s) added.',
      'sync.remoteAddedBoth': '{lists} new list(s) and {items} new item(s) added.',

      // Mobile bottom nav & settings sheet
      'mobileNav.ariaLabel': 'Mobile navigation',
      'mobileNav.lists': 'Lists',
      'mobileNav.catalog': 'Catalog',
      'mobileNav.stores': 'Stores',
      'mobileNav.settings': 'Settings',
      'mobileSettings.title': 'Settings',
      'mobileSettings.subtitle': 'Language, sync, install, and tools',
      'mobileSettings.closeAria': 'Close settings',
      'mobileSettings.syncHeading': 'Synchronization',
      'mobileSettings.mcpBtn': 'MCP access',
      'mobileSettings.mcpDesc': 'Tokens and external assistant log',
      'mobileSettings.helpBtn': 'Help & Guide',
      'mobileSettings.versionHeading': 'Version',
      'item.moreActionsAria': 'Item actions',
      'list.moreActionsAria': 'List actions',

      // Locale / Currency box
      'locale.heading': 'Language & currency',
      'locale.langLabel': 'Language',
      'locale.currencyLabel': 'Currency',
      'locale.langAriaLabel': 'Interface language',
      'locale.currencyAriaLabel': 'Select currency',

      // Sidebar Filters & Summary
      'filter.statusHeading': 'Status',
      'filter.statusAriaLabel': 'Status filters',
      'filter.all': 'All',
      'filter.pending': 'To buy',
      'filter.purchased': 'Purchased',
      'filter.categoriesHeading': 'Categories',
      'filter.categoriesAriaLabel': 'Category filters',
      'filter.allCategories': 'All categories',
      'filter.storesHeading': 'Stores',
      'filter.storesAriaLabel': 'Store filters',
      'filter.allStores': 'All stores',
      'filter.summaryHeading': 'Summary',
      'filter.summaryAriaLabel': 'Quick summary',
      'filter.remaining': 'Remaining',
      'filter.inCart': 'In cart',
      'filter.estimatedSum': 'Estimated total',
      'filter.itemCount': '{count} items',

      // Default system categories
      'cat.zoldseg': 'Produce',
      'cat.tejtermek': 'Dairy',
      'cat.pekaru': 'Bakery',
      'cat.hus': 'Meat & fish',
      'cat.alapelelmiszer': 'Pantry',
      'cat.ital': 'Drinks',
      'cat.haztartas': 'Household',
      'cat.egyeb': 'Other',

      // System store
      'store.any': 'Anywhere',

      // PWA box & update banner
      'pwa.heading': 'App',
      'pwa.badgeWeb': 'Web',
      'pwa.badgeInstalled': 'Installed',
      'pwa.badgeInstallable': 'Installable',
      'pwa.note': 'Installable on your phone or computer for offline access.',
      'pwa.noteInstalled': 'The app is installed, runs in standalone mode, and works offline.',
      'pwa.noteInstallable': 'Install with one tap for faster access and offline use.',
      'pwa.noteJustInstalled': 'Successfully installed! You can now open it from your home screen.',
      'pwa.hintIOS': 'iOS Safari: tap the Share icon, then choose "Add to Home Screen".',
      'pwa.hintFirefox': 'Firefox: add this app to your home screen or bookmarks from the browser menu.',
      'pwa.hintDesktop': 'Chrome / Edge: click the install icon on the right side of the address bar, or open the browser menu and choose "Install".',
      'pwa.hintGeneric': 'In your browser menu, choose "Install" or "Add to Home Screen".',
      'pwa.installBtn': 'Install app',
      'update.available': 'A new version of the app is available.',
      'update.btn': 'Update',
      'update.updating': 'Updating...',

      // Topbar
      'topbar.backToLists': '← Back to lists',
      'topbar.listsTitle': 'Shopping Lists',
      'topbar.listsSubtitleActive': 'Select a list or create a new one',
      'topbar.listsSubtitleArchived': 'Browse and restore archived lists',
      'topbar.maintenanceTitle': 'Maintenance',
      'topbar.maintenanceSubtitle': 'Manage lists, stores, and the item catalog',
      'topbar.searchPlaceholder': 'Search items...',
      'topbar.searchAriaLabel': 'Search items',
      'topbar.clearSearchAriaLabel': 'Clear search',
      'topbar.searchSuffix': '{view} • search: "{query}"',
      'topbar.newList': 'New list',
      'topbar.newItem': 'New item',

      // Feedback / Undo
      'feedback.undo': 'Undo',
      'feedback.closeAriaLabel': 'Close message',
      'feedback.dataModuleMissing': 'Error: data module (js/data.js) failed to load.',
      'feedback.listNotFound': 'The selected list could not be found.',
      'feedback.itemUpdated': 'Item updated.',
      'feedback.itemAdded': 'New item added.',
      'feedback.itemDeleted': '"{name}" deleted.',
      'feedback.itemRestored': 'Item restored.',
      'feedback.itemsRestored': '{count} items restored.',
      'feedback.purchasedCleared': '{count} purchased items removed.',
      'feedback.listCreated': 'List "{name}" created.',
      'feedback.listRenamed': 'List renamed.',
      'feedback.listDuplicated': 'List duplicated.',
      'feedback.listArchived': '"{name}" archived.',
      'feedback.listUnarchived': '"{name}" restored.',
      'feedback.listDeleted': '"{name}" deleted.',
      'feedback.storeUpdated': 'Store updated.',
      'feedback.storeAdded': 'New store added.',
      'feedback.storeDeleted': '"{name}" deleted.',
      'feedback.catalogUpdated': 'Catalog entry updated.',
      'feedback.catalogAdded': 'Entry added to catalog.',
      'feedback.catalogDeleted': 'Entry removed from catalog.',
      'feedback.catalogCleared': 'Catalog cleared ({count} entries).',
      'feedback.catalogMerged': 'Catalog entries merged.',
      'feedback.catalogMergeMin': 'At least 2 catalog entries are required to merge.',
      'feedback.catalogClearUnavailable': 'Clearing the catalog is currently unavailable.',

      // Overview
      'overview.heading': 'Shopping lists overview',
      'overview.tabsAriaLabel': 'List status',
      'overview.tabActive': 'Active lists',
      'overview.tabArchived': 'Archived',
      'overview.emptyActiveTitle': 'No active shopping lists yet',
      'overview.emptyActiveDesc': 'Click the "+ New list" card or the button in the header to create your first list.',
      'overview.emptyArchivedTitle': 'No archived lists',
      'overview.emptyArchivedDesc': 'Archived lists appear here and can be restored anytime.',
      'overview.openAriaLabel': 'Open list {name}',
      'overview.archivedBadge': 'Archived',
      'overview.statTotal': 'Total',
      'overview.statRemaining': 'Remaining',
      'overview.statPurchased': 'Purchased',
      'overview.estimatedTotal': 'Estimated total',
      'overview.createdAt': 'Created: {date}',
      'overview.updatedAt': 'Updated: {date}',
      'overview.newListCardTitle': '+ New list',
      'overview.newListCardDesc': 'Create a new shopping list',

      // Common actions
      'action.open': 'Open',
      'action.rename': 'Rename',
      'action.duplicate': 'Duplicate',
      'action.archive': 'Archive',
      'action.unarchive': 'Restore',
      'action.delete': 'Delete',
      'action.edit': 'Edit',
      'action.save': 'Save',
      'action.add': 'Add',
      'action.create': 'Create',
      'action.cancel': 'Cancel',
      'action.ok': 'OK',
      'action.closeWindow': 'Close window',
      'action.markPurchased': 'Purchased',
      'action.restorePending': 'Restore',

      // List view
      'list.statsAriaLabel': 'Totals',
      'list.statPendingLabel': 'To buy',
      'list.statPendingHintDefault': 'Open items on the list',
      'list.statPendingHintAllDone': 'All items are in the cart',
      'list.statPendingHintOfTotal': 'Out of {total} total items',
      'list.statPurchasedLabel': 'Purchased',
      'list.statPurchasedHintDefault': 'Checked items',
      'list.statPurchasedHintNone': 'No checked items yet',
      'list.statPurchasedHintValue': 'Worth {total}',
      'list.statTotalLabel': 'Estimated total',
      'list.statTotalHintOnlyPending': 'Only for items to buy',
      'list.statTotalHintGrand': 'Full list: {total}',
      'list.headingDefault': 'Items',
      'list.viewAll': 'All items',
      'list.viewPending': 'Items to buy',
      'list.viewPurchased': 'Purchased items',
      'list.resultCount': '{count} results',
      'list.groupAriaLabel': 'Group by',
      'list.groupStoreCategory': 'Store + category',
      'list.groupCategory': 'Category only',
      'list.groupCreated': 'Order added',
      'list.groupStore': 'Store',
      'list.sortLabel': 'Sort',
      'list.clearPurchased': 'Clear purchased',
      'list.groupRemaining': 'Remaining: {count} items',
      'list.noPrice': 'No price set',
      'list.statusPurchased': 'Purchased',
      'list.statusPending': 'Pending',
      'list.toggleToPendingAria': 'Mark as to buy',
      'list.toggleToPurchasedAria': 'Mark as purchased',
      'list.emptyTitle': 'This shopping list is empty',
      'list.emptyDesc': 'Add your first item to track categories, stores, and the estimated total.',
      'list.emptyAddBtn': '+ Add new item',
      'list.emptyFilteredTitle': 'No items match your filters',
      'list.emptyFilteredDesc': 'Try a different search term or reset the active filters.',
      'list.emptyResetBtn': 'Reset filters',

      // Maintenance
      'maint.heading': 'Maintenance',
      'maint.tabsAriaLabel': 'Maintenance sections',
      'maint.tabLists': 'Lists',
      'maint.tabStores': 'Stores',
      'maint.tabCatalog': 'Catalog',
      'maint.tabMcp': 'MCP',
      'maint.listsTitle': 'All shopping lists',
      'maint.listsSubtitle': 'Rename, duplicate, archive, or delete active and archived lists.',
      'maint.newListBtn': '+ New list',
      'maint.listsEmpty': 'No lists created yet.',
      'maint.listsRowRemaining': 'Remaining: {count}',
      'maint.listsRowEstimated': 'Est.: {total}',
      'maint.listsRowUpdated': 'Updated: {date}',
      'maint.storesTitle': 'Manage stores',
      'maint.storesSubtitle': 'Add new stores with color tags or edit existing ones.',
      'maint.newStoreBtn': '+ New store',
      'maint.systemBadge': 'System',
      'maint.storeUsage': 'Used on: {count} items',
      'maint.catalogTitle': 'Item catalog (Templates)',
      'maint.catalogSubtitle': 'Recurring items with default category, unit, and store (no price or quantity).',
      'maint.clearCatalogBtn': 'Clear catalog',
      'maint.mergeCatalogBtn': 'Merge',
      'maint.newCatalogBtn': '+ New entry',
      'maint.catalogSearchPlaceholder': 'Search catalog...',
      'maint.catalogSearchAriaLabel': 'Search catalog',
      'maint.catalogEmpty': 'No entries in the catalog yet.',
      'maint.catalogNoMatch': 'No matching entries.',
      'maint.catalogDefaultUnit': 'Default unit: {unit}',
      'maint.catalogUsedCount': 'Used: {count}×',
      'maint.suggestionUsedCount': 'used {count}×',

      // Item modal
      'itemModal.newTitle': 'Add new item',
      'itemModal.editTitle': 'Edit item',
      'itemModal.subtitle': 'Enter the item details and optionally an estimated price.',
      'itemModal.nameLabel': 'Product name *',
      'itemModal.namePlaceholder': 'e.g. Whole wheat bread',
      'itemModal.suggestionsAriaLabel': 'Catalog suggestions',
      'itemModal.quantityLabel': 'Quantity',
      'itemModal.unitLabel': 'Unit',
      'itemModal.categoryLabel': 'Category',
      'itemModal.storeLabel': 'Store',
      'itemModal.priceLabel': 'Total estimated item price ({currency})',
      'itemModal.priceHint': 'Total price for the item, not unit price. 0 means no price set.',
      'itemModal.errBadQuantity': 'Please enter a valid number for quantity.',
      'itemModal.errBadPrice': 'Please enter a valid number for estimated price.',
      'itemModal.errValidation': 'Please check the entered details.',
      'itemModal.errSave': 'Could not save the item.',

      // Confirm / Prompt modal
      'confirmModal.title': 'Confirm',
      'confirmModal.nameTitle': 'Enter name',
      'confirmModal.nameLabel': 'Name',
      'confirmModal.errEmptyName': 'Name cannot be empty.',
      'confirmModal.newListTitle': 'New shopping list',
      'confirmModal.newListLabel': 'List name',
      'confirmModal.newListPlaceholder': 'e.g. Weekly groceries',
      'confirmModal.renameListTitle': 'Rename list',
      'confirmModal.renameListLabel': 'New name',
      'confirmModal.deleteListTitle': 'Delete list',
      'confirmModal.deleteListMsg': 'Are you sure you want to delete "{name}"? It contains {count} items. This action cannot be undone.',
      'confirmModal.deleteListBtn': 'Delete list',
      'confirmModal.deleteStoreTitle': 'Delete store',
      'confirmModal.deleteStoreMsg': 'Are you sure you want to delete "{name}"? Currently used on {count} items — they will be reassigned to "Anywhere".',
      'confirmModal.deleteStoreBtn': 'Delete store',
      'confirmModal.deleteCatalogTitle': 'Delete catalog entry',
      'confirmModal.deleteCatalogMsg': 'Are you sure you want to delete "{name}" from the catalog? Items on your shopping lists will NOT be deleted.',
      'confirmModal.deleteCatalogBtn': 'Delete entry',
      'confirmModal.clearCatalogTitle': 'Clear catalog',
      'confirmModal.clearCatalogMsg': 'Are you sure you want to delete all {count} catalog entries? Only the catalog will be cleared; your lists and items remain untouched.',
      'confirmModal.clearCatalogBtn': 'Clear catalog',

      // Store modal
      'storeModal.newTitle': 'Add new store',
      'storeModal.editTitle': 'Edit store',
      'storeModal.nameLabel': 'Store name *',
      'storeModal.namePlaceholder': 'e.g. Lidl, Aldi, Spar',
      'storeModal.colorLabel': 'Color tag',
      'storeModal.swatchesAriaLabel': 'Quick colors',
      'storeModal.swatchAriaLabel': 'Select color: {color}',
      'storeModal.errEmptyName': 'Store name cannot be empty.',
      'storeModal.errSave': 'Could not save the store.',

      // Catalog modal
      'catalogModal.newTitle': 'New catalog entry',
      'catalogModal.editTitle': 'Edit catalog entry',
      'catalogModal.nameLabel': 'Product name *',
      'catalogModal.categoryLabel': 'Default category',
      'catalogModal.unitLabel': 'Default unit',
      'catalogModal.storeLabel': 'Default store',
      'catalogModal.errEmptyName': 'Product name cannot be empty.',
      'catalogModal.errSave': 'Could not save the entry.',

      // Merge modal
      'mergeModal.title': 'Merge catalog entries',
      'mergeModal.subtitle': 'The source entry is merged into the target entry (usage counts are summed).',
      'mergeModal.sourceLabel': 'Source entry (will be removed)',
      'mergeModal.targetLabel': 'Target entry (will be kept)',
      'mergeModal.nameLabel': 'Final name',
      'mergeModal.submitBtn': 'Merge',
      'mergeModal.errDifferent': 'Please choose two different entries to merge.',
      'mergeModal.errEmptyName': 'Final name cannot be empty.',
      'mergeModal.errMerge': 'Could not merge the entries.',

      // Generic errors
      'err.createList': 'Could not create the list.',
      'err.renameList': 'Could not rename the list.',
      'err.duplicateList': 'Could not duplicate the list.',
      'err.archiveList': 'Could not archive the list.',
      'err.unarchiveList': 'Could not restore the list.',
      'err.deleteList': 'Could not delete the list.',
      'err.deleteStore': 'Could not delete the store.',
      'err.deleteCatalog': 'Could not delete the entry.',
      'err.clearCatalog': 'Could not clear the catalog.',
      'err.clearPurchased': 'Could not clear purchased items.',
      'err.toggleStatus': 'Could not update item status.',
      'err.deleteItem': 'Could not delete the item.',

      // AI Assistant
      'ai.fabAriaLabel': 'Open AI assistant',
      'ai.fabTitle': 'AI assistant (draggable)',
      'ai.panelAriaLabel': 'AI assistant',
      'ai.defaultName': 'Shopping Assistant',
      'ai.noModel': 'No model',
      'ai.noModelTitle': 'Configure the model via the settings icon',
      'ai.activeModelTitle': 'Active model: {model}',
      'ai.statusBusy': 'Assistant is thinking...',
      'ai.statusReady': 'AI assistant ready',
      'ai.statusWarn': 'AI assistant needs setup',
      'ai.btnSettingsTitle': 'Settings',
      'ai.btnSettingsAria': 'AI settings',
      'ai.btnNewChatTitle': 'New chat',
      'ai.btnNewChatAria': 'Start a new chat',
      'ai.btnCloseTitle': 'Close',
      'ai.btnCloseAria': 'Close AI window',
      'ai.welcomeTitle': 'Hi! I am {name}',
      'ai.welcomeConfigured': 'Ask anything about your lists, dictate items, or attach text, images, or PDFs.',
      'ai.welcomeUnconfigured': 'To get started, click the gear icon in the header and configure your AI endpoint and model.',
      'ai.quickPrompt1': 'What items are on my list?',
      'ai.quickPrompt2': 'Create a weekend shopping list',
      'ai.quickPrompt3': 'Add milk, bread, and eggs',
      'ai.actionDoneFallback': 'Action completed',
      'ai.confirmTitleFallback': 'Approval required',
      'ai.btnApprove': 'Approve',
      'ai.btnReject': 'Reject',
      'ai.pendingLoading': 'Processing...',
      'ai.pendingApproved': '✓ Approved',
      'ai.pendingRejected': 'Rejected',
      'ai.pendingError': 'Error: {msg}',
      'ai.pendingErrorFallback': 'Action failed',
      'ai.typingAria': 'Generating reply',
      'ai.attachedFilePlaceholder': '(Attached file)',
      'ai.replyDoneFallback': 'Done.',
      'ai.errReach': 'Could not reach the AI assistant.',
      'ai.errServer': 'Server error (HTTP {status}).',
      'ai.errConfirm': 'Confirmation failed.',
      'ai.attachTitle': 'Attach file (text, image, PDF)',
      'ai.attachAria': 'Attach file',
      'ai.removeAttachmentAria': 'Remove attachment',
      'ai.fileTooLarge': 'File is too large (max 15 MB): {name}',
      'ai.fileUnsupported': 'Unsupported file type: {name}',
      'ai.fileReadError': 'Could not read file: {name}',
      'ai.fileProcessError': 'File processing error.',
      'ai.imgResizeError': 'Could not resize image.',
      'ai.imgLoadError': 'Could not load image: {name}',
      'ai.micTitle': 'Dictation (English)',
      'ai.micAria': 'Start dictation',
      'ai.micUnsupported': 'Your browser does not support voice dictation',
      'ai.micUnsupportedNotice': 'This browser does not support voice dictation (Web Speech API).',
      'ai.micRecordingTitle': 'Listening... click to stop',
      'ai.micDenied': 'Microphone permission was denied.',
      'ai.micError': 'Dictation error: {code}',
      'ai.micStartError': 'Could not start dictation.',
      'ai.inputPlaceholder': 'Write a message... (Enter sends, Shift+Enter new line)',
      'ai.inputAria': 'Message to AI assistant',
      'ai.sendTitle': 'Send',
      'ai.sendAria': 'Send message',
      'ai.settingsPrimaryHeading': 'Primary model',
      'ai.settingsFallbackHeading': 'Fallback model',
      'ai.settingsFallbackEnabledLabel': 'Enable fallback model',
      'ai.settingsFallbackHint': 'If the primary model fails or is unavailable, the assistant switches to this model and clearly marks the reply.',
      'ai.settingsProviderLabel': 'Provider',
      'ai.settingsProviderOpenAI': 'OpenAI-compatible',
      'ai.settingsProviderGemini': 'Google Gemini (AI Studio)',
      'ai.settingsGeminiHint': 'When Google Gemini is selected, the endpoint URL is filled automatically.',
      'ai.fallbackBadge': 'Fallback model used: {model} ({reason})',
      'ai.fallbackBadgeNoReason': 'Fallback model used: {model}',
      'ai.settingsBaseUrlLabel': 'Endpoint URL',
      'ai.settingsBaseUrlPlaceholder': 'https://api.openai.com/v1 or http://127.0.0.1:11434/v1',
      'ai.settingsApiKeyLabel': 'API key',
      'ai.settingsApiKeyPlaceholder': 'Leave empty to keep the current key',
      'ai.settingsClearKey': 'Clear key',
      'ai.settingsKeyWillClear': 'The API key will be deleted when saved.',
      'ai.settingsKeySaved': 'Saved: {masked}',
      'ai.settingsModelLabel': 'Model',
      'ai.settingsFetchModels': 'Fetch models',
      'ai.settingsFetchingModels': 'Fetching...',
      'ai.settingsModelSelectPlaceholder': 'Choose from fetched models...',
      'ai.settingsModelCurrentSuffix': ' (current)',
      'ai.settingsModelManualPlaceholder': 'Or type the model ID manually (e.g. gpt-4o-mini)',
      'ai.settingsModelsFound': '{count} models found.',
      'ai.settingsModelsError': 'Could not fetch models.',
      'ai.settingsNameLabel': 'Assistant name',
      'ai.settingsPresetLabel': 'System prompt preset',
      'ai.settingsPresetCustom': 'Custom',
      'ai.presetConfirmText': 'Your custom system prompt will be overwritten. Replace it?',
      'ai.presetConfirmBtn': 'Replace',
      'ai.settingsPromptLabel': 'System prompt',
      'ai.settingsPromptPlaceholder': 'E.g. Reply concisely in English and help manage shopping lists.',
      'ai.settingsBackToChat': 'Back to chat',
      'ai.settingsSave': 'Save',
      'ai.settingsSaved': 'Settings saved.',
      'ai.settingsSaveError': 'Could not save settings.',
      'ai.settingsLoadError': 'Could not load AI settings.',

      // Help Modal
      'help.title': 'Help & Guide',
      'help.subtitle': 'Every feature, tip, shortcut, and setting in one place.',
      'help.closeAria': 'Close help',
      'help.searchPlaceholder': 'Search help (e.g. AI, archive, HTTPS, catalog)...',
      'help.searchAria': 'Search help',
      'help.chipsAria': 'Jump to topic',
      'help.chipLists': 'Lists',
      'help.chipItems': 'Items & catalog',
      'help.chipStores': 'Stores',
      'help.chipMaint': 'Maintenance',
      'help.chipAi': 'AI assistant',
      'help.chipMcp': 'MCP server',
      'help.chipStorage': 'SQLite & sync',
      'help.chipPwa': 'Install',
      'help.chipKeys': 'Shortcuts',
      'help.empty': 'No help entries match your search.',
      'help.closeBtn': 'Got it, close',
      'help.sec1':
        '<h3>Quick start & layout</h3>' +
        '<p>The app has three main views: the <strong>Lists</strong> overview, the opened <strong>List view</strong>, and the <strong>Maintenance</strong> area. On mobile, the sidebar turns into a compact, horizontally scrollable bar at the top.</p>' +
        '<ul>' +
        '<li><strong>Top sync indicator:</strong> shows whether <em>SQLite • Synced</em> or <em>Offline • Local mode</em> is active; click it anytime to trigger a manual sync.</li>' +
        '<li><strong>Language & currency:</strong> switch between Hungarian/English and HUF/EUR/USD/GBP anytime from the sidebar. Your own data (list names, items, custom stores) is never translated.</li>' +
        '<li><strong>Safety:</strong> deleting lists, stores, or catalog entries always asks for confirmation, and deleting items can be undone for 10 seconds.</li>' +
        '</ul>',
      'help.sec2':
        '<h3>Managing lists</h3>' +
        '<ul>' +
        '<li><strong>New list:</strong> use the <em>+ New list</em> card in the grid or the header button. Empty names are not allowed.</li>' +
        '<li><strong>Card actions:</strong> <em>Rename</em>, <em>Duplicate</em> (creates a copy with all items marked as to buy), <em>Archive / Restore</em>, and <em>Delete</em> (confirmation dialog showing the list name and item count).</li>' +
        '<li><strong>Archived lists:</strong> kept on a separate tab to keep the main overview tidy.</li>' +
        '</ul>',
      'help.sec3':
        '<h3>Items & automatic catalog</h3>' +
        '<ul>' +
        '<li><strong>Estimated price:</strong> the <em>Total estimated item price</em> field applies to the <strong>whole item</strong>, not unit price. Decimal prices are stored accurately (no silent rounding), and <code>0</code> means "No price set".</li>' +
        '<li><strong>Estimated total:</strong> the main summary card only sums prices of items still <strong>to buy</strong>.</li>' +
        '<li><strong>Live autocomplete suggestions:</strong> any catalog entry whose name contains your typed text anywhere will appear — accent- and case-insensitively.</li>' +
        '<li><strong>Catalog (no price or quantity):</strong> the catalog does <strong>not</strong> store prices or quantities — only name, category, default unit, and default store. Price and quantity are always set on the shopping list itself.</li>' +
        '<li><strong>Fast entry:</strong> picking a suggestion fills the name, category, default unit, and default store, leaves price empty, and jumps the cursor straight to <strong>Quantity</strong>.</li>' +
        '<li><strong>Undo:</strong> after deleting an item or clicking "Clear purchased", the <em>Undo</em> button stays available for 10 seconds.</li>' +
        '</ul>',
      'help.sec4':
        '<h3>Stores & grouping</h3>' +
        '<ul>' +
        '<li><strong>Default stores:</strong> Tesco, Lidl, Aldi, Spar, Penny, Auchan, CBA, Coop, DM, Rossmann, plus the system value <strong>Anywhere</strong> (cannot be deleted or renamed).</li>' +
        '<li><strong>Category / Store grouping:</strong> switch using the toggle inside the list view. Sidebar filtering by the other dimension stays active.</li>' +
        '<li><strong>Section headers:</strong> in store view, each section shows remaining item count and remaining estimated subtotal. <em>Anywhere</em> items appear in their own section.</li>' +
        '</ul>',
      'help.sec5':
        '<h3>Maintenance (Lists, Stores, Catalog)</h3>' +
        '<ul>' +
        '<li><strong>Lists tab:</strong> manage all active and archived lists in one place.</li>' +
        '<li><strong>Stores tab:</strong> add new stores with a color picker, rename, change color, or delete. Duplicate names are blocked accent- and case-insensitively. When deleting, affected item count is shown; those items are <strong>not deleted</strong>, just moved to <em>Anywhere</em>.</li>' +
        '<li><strong>Catalog tab:</strong> search, add manually, edit, delete (does <strong>not</strong> delete items from lists!), and <strong>Merge</strong> two entries into one (usage counts are summed and you can choose the kept name).</li>' +
        '</ul>',
      'help.sec6':
        '<h3>AI Assistant (OpenAI-compatible)</h3>' +
        '<p>The bottom-right <strong>floating icon</strong> can be dragged anywhere by mouse or touch (its position is remembered); tap/click to open the chat panel.</p>' +
        '<ul>' +
        '<li><strong>Settings (gear icon):</strong> enter an OpenAI-compatible endpoint (e.g. <code>https://api.openai.com/v1</code> or local <code>http://127.0.0.1:11434/v1</code>), an API key, then click <em>Fetch models</em>. You can also give it a custom name.</li>' +
        '<li><strong>System prompt presets:</strong> choose from built-in templates and customize them freely after selecting.</li>' +
        '<li><strong>Tool calling:</strong> directly create, rename, archive, duplicate lists, add multiple items at once, check them off, and manage stores and catalog entries.</li>' +
        '<li><strong>Safety guard for deletes:</strong> before any destructive action, an <em>Approve / Reject</em> card appears in chat; nothing is deleted until you approve it.</li>' +
        '<li><strong>Dictation & attachments:</strong> the microphone button starts voice input in the active language (supported browsers such as Chrome/Edge), and the paperclip lets you attach text files (<code>.txt</code>, <code>.csv</code>, <code>.md</code>, <code>.json</code>), resized images, or PDFs (max 15 MB).</li>' +
        '<li><strong>API key security:</strong> keys are stored only on the server and shown masked in the browser.</li>' +
        '</ul>',
      'help.sec7':
        '<h3>Storage, SQLite & environment variables</h3>' +
        '<ul>' +
        '<li><strong>SQLite database:</strong> <code>python server.py</code> automatically creates <code>data/bevasarlolista.db</code>, keeping your lists synced across devices on the same server.</li>' +
        '<li><strong>Offline mirror:</strong> the browser keeps a fast mirror in <code>localStorage</code> so the app remains usable during temporary outages.</li>' +
        '<li><strong>Environment variables (<code>.env</code>):</strong> <code>HOST</code>, <code>PORT</code>, <code>DB_PATH</code>, and <code>AI_*</code> (<code>AI_BASE_URL</code>, <code>AI_API_KEY</code>, <code>AI_MODEL</code>, etc.) can be loaded from a <code>.env</code> file (see <code>.env.example</code>) and override DB-stored AI values.</li>' +
        '<li><strong>Git protection:</strong> <code>.gitignore</code> excludes <code>data/*.db*</code> and <code>.env</code> so personal data and keys never get pushed to GitHub.</li>' +
        '</ul>',
      'help.sec8':
        '<h3>Mobile & desktop install, offline use (PWA)</h3>' +
        '<ul>' +
        '<li><strong>Desktop (Chrome / Edge):</strong> click the <em>install icon</em> on the right side of the address bar, or open the browser menu (<code>⋮</code> / <code>⋯</code>) → <em>Install Shopping List</em> / <em>Apps → Install this site as an app</em>.</li>' +
        '<li><strong>Android (Chrome / Edge):</strong> open the app over <strong>HTTPS</strong>, then use the <em>Install app</em> button (sidebar / Settings on mobile) or your browser menu.</li>' +
        '<li><strong>iPhone / iPad (Safari):</strong> open the HTTPS URL in Safari → <em>Share</em> icon → <em>Add to Home Screen</em>.</li>' +
        '<li><strong>HTTPS requirement:</strong> Service Worker, offline startup, and installation require <strong>HTTPS</strong> (except <code>localhost</code> / <code>127.0.0.1</code>).</li>' +
        '<li><strong>Updates:</strong> when a new version is available, a blue–cyan banner appears at the top with an <em>Update</em> button.</li>' +
        '</ul>',
      'help.sec9':
        '<h3>Keyboard shortcuts & tips</h3>' +
        '<ul class="help-kbd-list">' +
        '<li><kbd>↑</kbd> / <kbd>↓</kbd> — navigate catalog suggestions</li>' +
        '<li><kbd>Enter</kbd> — pick suggestion / send message in AI chat</li>' +
        '<li><kbd>Shift</kbd> + <kbd>Enter</kbd> — new line in AI message box</li>' +
        '<li><kbd>Esc</kbd> — close suggestions or active dialog (modal, help)</li>' +
        '<li><kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> — cycle focus inside a modal</li>' +
        '</ul>',

      'help.secMcp':
        '<h3>MCP server & external assistants</h3>' +
        '<p>The app exposes a built-in <strong>MCP (Model Context Protocol)</strong> endpoint (<code>/mcp</code>) so external assistants — such as <strong>Muse</strong> — can securely manage your shopping lists.</p>' +
        '<ul>' +
        '<li><strong>Create a token:</strong> go to <em>Maintenance → MCP</em>, enter a clear name (e.g. <em>Muse (Tailscale)</em>), and click <em>Create token</em>. The raw token is shown <strong>only once</strong> — copy it immediately!</li>' +
        '<li><strong>Connect over Tailscale:</strong> give your external assistant the full endpoint URL shown on the page (e.g. <code>https://server.tailnet.ts.net/mcp</code>) and pass the token as an <code>Authorization: Bearer &lt;token&gt;</code> header. By default, access is restricted to local network and Tailscale.</li>' +
        '<li><strong>Revoke & audit log:</strong> each token can be revoked individually, and the last 100 tool calls are visible under <em>Maintenance → MCP → MCP log</em> (tokens are never logged).</li>' +
        '<li><strong>Note:</strong> the web UI has no built-in login, so it is intended for private networks, VPN / Tailscale, or behind an authenticating reverse proxy.</li>' +
        '</ul>',

      // Version & Updates
      'version.footerAriaLabel': 'Version and updates',
      'version.checkBtn': 'Check for updates',
      'version.checking': 'Checking...',
      'version.upToDate': 'Up to date — no newer release available.',
      'version.checkError': 'Could not check for updates.',
      'version.modalTitle': 'New version available',
      'version.publishedAt': 'Published: {date}',
      'version.openRelease': 'GitHub release ↗',
      'version.notesLabel': 'Release notes',
      'version.noNotes': 'No release notes provided for this release.',
      'version.dockerInfo': 'Running under Docker: the app cannot rebuild itself. Run this command on your server:',
      'version.dockerCmdAriaLabel': 'Docker update command',
      'version.dirtyWarning': 'Local code modifications detected. Save or discard local changes before updating safely.',
      'version.backupInfo': 'An automatic backup will be created in data/backups/ before updating.',
      'version.updateNowBtn': 'Update now',
      'version.updating': 'Updating...',
      'version.updateSuccess': 'Successfully updated to {version}.',
      'version.updateSuccessRestart': 'Updated to {version}. Server restart has been scheduled.',
      'version.updateError': 'Could not complete the update.',

      // MCP tab
      'mcp.title': 'MCP server, tokens & log',
      'mcp.subtitle': 'Securely connect external assistants (e.g. Muse) over Tailscale or your local network.',
      'mcp.refreshBtn': 'Refresh',
      'mcp.endpointHeading': 'MCP endpoint status',
      'mcp.endpointUrlAriaLabel': 'MCP connection URL',
      'mcp.copyBtn': 'Copy',
      'mcp.copied': 'Copied to clipboard.',
      'mcp.copyFailed': 'Copy failed.',
      'mcp.enabledBadge': 'Enabled',
      'mcp.disabledBadge': 'Disabled',
      'mcp.accessTailnetBadge': 'Local / Tailscale only',
      'mcp.accessPublicBadge': 'Public access enabled',
      'mcp.hintEnabledTailnet': 'The endpoint is active and accepts requests only from private networks or Tailscale.',
      'mcp.hintEnabledPublic': 'The endpoint is active and public access is enabled (a valid token is still required).',
      'mcp.hintDisabled': 'The MCP server is currently disabled in server settings (MCP_ENABLED=false).',
      'mcp.tokensHeading': 'Access tokens',
      'mcp.tokensSubtitle': 'Issue a separate token for each external assistant so you can revoke them individually.',
      'mcp.tokenNamePlaceholder': 'e.g. Muse (Tailscale)',
      'mcp.tokenNameAriaLabel': 'Token name',
      'mcp.createTokenBtn': 'Create token',
      'mcp.tokenNameRequired': 'Please enter a name for the token.',
      'mcp.tokenCreated': 'New MCP token created. Copy it now!',
      'mcp.tokenCreateError': 'Could not create token.',
      'mcp.newTokenTitle': 'New MCP token created',
      'mcp.newTokenOneTimeBadge': 'Shown once',
      'mcp.newTokenWarning': 'Copy it now — it will not be shown again!',
      'mcp.newTokenAriaLabel': 'Created MCP token',
      'mcp.dismissBtn': 'Dismiss',
      'mcp.tokensEmpty': 'No MCP tokens created yet.',
      'mcp.tokensLoadError': 'Could not load MCP tokens.',
      'mcp.statusActive': 'Active',
      'mcp.statusRevoked': 'Revoked',
      'mcp.createdAtLabel': 'Created: {date}',
      'mcp.lastUsedLabel': 'Last used: {date}',
      'mcp.neverUsed': 'never used',
      'mcp.revokeBtn': 'Revoke',
      'mcp.revokeConfirmText': 'Revoke this token?',
      'mcp.revokeConfirmBtn': 'Yes, revoke',
      'mcp.tokenRevoked': 'Token revoked.',
      'mcp.tokenRevokeError': 'Could not revoke token.',
      'mcp.logsHeading': 'MCP log',
      'mcp.logsSubtitle': 'Last 100 external tool calls (tokens are never logged).',
      'mcp.logsEmpty': 'No MCP actions logged yet.',
      'mcp.logsLoadError': 'Could not load MCP log.',
      'mcp.logColTime': 'Time',
      'mcp.logColClient': 'Client',
      'mcp.logColTool': 'Tool',
      'mcp.logColTarget': 'Target',
      'mcp.logColStatus': 'Status',
      'mcp.logColSummary': 'Summary',
      'mcp.logStatusOk': 'OK',
      'mcp.logStatusError': 'Error',
      'mcp.logStatusConfirm': 'Needs approval'
    }
  });

  var listeners = [];

  function readStorage(key) {
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage !== null) {
        return global.localStorage.getItem(key);
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  function writeStorage(key, value) {
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage !== null) {
        global.localStorage.setItem(key, value);
      }
    } catch (err) {
      // ignore storage errors
    }
  }

  function normalizeLang(lang) {
    var val = typeof lang === 'string' ? lang.trim().toLowerCase() : '';
    return SUPPORTED_LANGS.indexOf(val) !== -1 ? val : DEFAULT_LANG;
  }

  function normalizeCurrency(currency) {
    var val = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
    return SUPPORTED_CURRENCIES.indexOf(val) !== -1 ? val : DEFAULT_CURRENCY;
  }

  var currentLang = normalizeLang(readStorage(LANG_KEY) || DEFAULT_LANG);
  var currentCurrency = normalizeCurrency(readStorage(CURRENCY_KEY) || DEFAULT_CURRENCY);

  function notifyChange() {
    var snapshot = listeners.slice();
    for (var i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i]({ lang: currentLang, currency: currentCurrency });
      } catch (err) {
        // do not break other listeners
      }
    }
  }

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    var next = normalizeLang(lang);
    var changed = next !== currentLang;
    currentLang = next;
    writeStorage(LANG_KEY, next);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = next;
    }
    if (changed) {
      notifyChange();
    }
    return currentLang;
  }

  function getCurrency() {
    return currentCurrency;
  }

  function setCurrency(currency) {
    var next = normalizeCurrency(currency);
    var changed = next !== currentCurrency;
    currentCurrency = next;
    writeStorage(CURRENCY_KEY, next);
    if (changed) {
      notifyChange();
    }
    return currentCurrency;
  }

  function t(key, params) {
    var langDict = DICT[currentLang] || DICT[DEFAULT_LANG];
    var fallbackDict = DICT[DEFAULT_LANG];
    var template =
      Object.prototype.hasOwnProperty.call(langDict, key)
        ? langDict[key]
        : Object.prototype.hasOwnProperty.call(fallbackDict, key)
          ? fallbackDict[key]
          : key;

    if (!params || typeof params !== 'object') {
      return template;
    }

    return String(template).replace(/\{(\w+)\}/g, function (match, name) {
      return Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match;
    });
  }

  function toFiniteNumber(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }
    if (typeof value === 'string') {
      var compact = value.trim().replace(/[\s\u00a0]/g, '').replace(/,/g, '.');
      if (!compact) return 0;
      var parsed = Number(compact);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
  }

  function formatNumberSimple(num, maxDecimals, lang) {
    var factor = Math.pow(10, maxDecimals);
    var rounded = Math.round(num * factor) / factor;
    var parts = String(rounded).split('.');
    var sep = lang === 'en' ? ',' : ' ';
    var dec = lang === 'en' ? '.' : ',';
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    return parts.join(dec);
  }

  function formatPrice(value, langOverride, currencyOverride) {
    var lang = langOverride ? normalizeLang(langOverride) : currentLang;
    var currency = currencyOverride ? normalizeCurrency(currencyOverride) : currentCurrency;
    var num = toFiniteNumber(value);
    var locale = lang === 'en' ? 'en-US' : 'hu-HU';
    var formatted;

    if (typeof global.Intl !== 'undefined' && typeof global.Intl.NumberFormat === 'function') {
      try {
        formatted = new global.Intl.NumberFormat(locale, {
          maximumFractionDigits: 2,
          useGrouping: 'always'
        }).format(num);
      } catch (err) {
        formatted = formatNumberSimple(num, 2, lang);
      }
    } else {
      formatted = formatNumberSimple(num, 2, lang);
    }

    if (lang === 'en') {
      return currency + ' ' + formatted;
    }
    return formatted + ' ' + (currency === 'HUF' ? 'Ft' : currency);
  }

  function formatQuantity(value, langOverride) {
    var lang = langOverride ? normalizeLang(langOverride) : currentLang;
    var num = toFiniteNumber(value);
    var locale = lang === 'en' ? 'en-US' : 'hu-HU';

    if (typeof global.Intl !== 'undefined' && typeof global.Intl.NumberFormat === 'function') {
      try {
        return new global.Intl.NumberFormat(locale, {
          maximumFractionDigits: 3
        }).format(num);
      } catch (err) {
        return formatNumberSimple(num, 3, lang);
      }
    }

    return formatNumberSimple(num, 3, lang);
  }

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function formatDate(isoString, langOverride) {
    if (typeof isoString !== 'string' || !isoString.trim()) {
      return '';
    }
    var ms = Date.parse(isoString);
    if (Number.isNaN(ms)) {
      return '';
    }
    var lang = langOverride ? normalizeLang(langOverride) : currentLang;
    var d = new Date(ms);

    if (lang === 'en') {
      if (typeof global.Intl !== 'undefined' && typeof global.Intl.DateTimeFormat === 'function') {
        try {
          return new global.Intl.DateTimeFormat('en-GB', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
          }).format(d);
        } catch (err) {
          // fallback below
        }
      }
      return (
        pad2(d.getDate()) + '/' +
        pad2(d.getMonth() + 1) + '/' +
        d.getFullYear() + ', ' +
        pad2(d.getHours()) + ':' +
        pad2(d.getMinutes())
      );
    }

    return (
      d.getFullYear() + '. ' +
      pad2(d.getMonth() + 1) + '. ' +
      pad2(d.getDate()) + '. ' +
      pad2(d.getHours()) + ':' +
      pad2(d.getMinutes())
    );
  }

  function formatTime(dateOrIso, langOverride) {
    var d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
    if (Number.isNaN(d.getTime())) {
      return String(dateOrIso || '');
    }
    var lang = langOverride ? normalizeLang(langOverride) : currentLang;
    var locale = lang === 'en' ? 'en-GB' : 'hu-HU';
    try {
      return d.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      });
    } catch (err) {
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    }
  }

  function getCategoryLabel(categoryId, fallbackLabel) {
    var key = 'cat.' + String(categoryId || '').trim();
    var langDict = DICT[currentLang] || DICT[DEFAULT_LANG];
    if (Object.prototype.hasOwnProperty.call(langDict, key)) {
      return langDict[key];
    }
    return fallbackLabel != null ? String(fallbackLabel) : String(categoryId || '');
  }

  function getStoreDisplayName(store) {
    if (!store) {
      return t('store.any');
    }
    if (store.systemKey === 'any' || store.id === 'barhol' || store.isAnyStore) {
      return t('store.any');
    }
    return store.name || store.label || t('store.any');
  }

  function applyTranslations(root) {
    if (typeof document === 'undefined') {
      return;
    }
    var scope = root || document;

    if (document.documentElement) {
      document.documentElement.lang = currentLang;
    }
    if (!root || root === document) {
      document.title = t('app.title');
    }

    var textNodes = scope.querySelectorAll('[data-i18n]');
    for (var i = 0; i < textNodes.length; i++) {
      var el = textNodes[i];
      var key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(key);
      }
    }

    var placeholderNodes = scope.querySelectorAll('[data-i18n-placeholder]');
    for (var p = 0; p < placeholderNodes.length; p++) {
      var pel = placeholderNodes[p];
      var pkey = pel.getAttribute('data-i18n-placeholder');
      if (pkey) {
        pel.setAttribute('placeholder', t(pkey));
      }
    }

    var titleNodes = scope.querySelectorAll('[data-i18n-title]');
    for (var ti = 0; ti < titleNodes.length; ti++) {
      var tel = titleNodes[ti];
      var tkey = tel.getAttribute('data-i18n-title');
      if (tkey) {
        tel.setAttribute('title', t(tkey));
      }
    }

    var ariaNodes = scope.querySelectorAll('[data-i18n-aria-label]');
    for (var a = 0; a < ariaNodes.length; a++) {
      var ael = ariaNodes[a];
      var akey = ael.getAttribute('data-i18n-aria-label');
      if (akey) {
        ael.setAttribute('aria-label', t(akey));
      }
    }

    var htmlNodes = scope.querySelectorAll('[data-i18n-html]');
    for (var h = 0; h < htmlNodes.length; h++) {
      var hel = htmlNodes[h];
      var hkey = hel.getAttribute('data-i18n-html');
      if (hkey) {
        hel.innerHTML = t(hkey);
      }
    }
  }

  function onChange(callback) {
    if (typeof callback !== 'function') {
      return function () {};
    }
    listeners.push(callback);
    return function unsubscribe() {
      var idx = listeners.indexOf(callback);
      if (idx !== -1) {
        listeners.splice(idx, 1);
      }
    };
  }

  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = currentLang;
  }

  global.BevasarlolistaI18N = Object.freeze({
    LANG_KEY: LANG_KEY,
    CURRENCY_KEY: CURRENCY_KEY,
    SUPPORTED_LANGS: SUPPORTED_LANGS,
    SUPPORTED_CURRENCIES: SUPPORTED_CURRENCIES,

    getLang: getLang,
    setLang: setLang,
    getCurrency: getCurrency,
    setCurrency: setCurrency,
    t: t,
    formatPrice: formatPrice,
    formatQuantity: formatQuantity,
    formatDate: formatDate,
    formatTime: formatTime,
    getCategoryLabel: getCategoryLabel,
    getStoreDisplayName: getStoreDisplayName,
    applyTranslations: applyTranslations,
    onChange: onChange
  });
})(typeof window !== 'undefined' ? window : globalThis);
