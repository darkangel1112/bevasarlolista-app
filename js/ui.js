(() => {
  'use strict';

  const Data = window.BevasarlolistaData;

  const STORE_SWATCHES = [
    '#38bdf8',
    '#22c55e',
    '#f59e0b',
    '#f43f5e',
    '#a78bfa',
    '#2dd4bf',
    '#fb923c',
    '#e879f9',
    '#60a5fa',
    '#94a3b8'
  ];

  const UNDO_TIMEOUT_MS = 9000;

  const state = {
    view: 'overview', // 'overview' | 'list' | 'maintenance'
    overviewFilter: 'active', // 'active' | 'archived'
    maintTab: 'lists', // 'lists' | 'stores' | 'catalog'
    activeListId: null,
    items: [],
    status: 'all',
    category: 'all',
    storeId: 'all',
    query: '',
    groupMode: 'category', // 'category' | 'store'
    catalogQuery: '',
    editingItemId: null,
    editingStoreId: null,
    editingCatalogId: null,
    feedbackTimer: null,
    undoAction: null,
    confirmCallback: null,
    confirmMode: 'confirm', // 'confirm' | 'prompt'
    confirmAllowEmpty: false,
    lastFocusedElement: null,
    suggestions: [],
    activeSuggestionIndex: -1
  };

  const els = {
    // Sidebar / nav
    brandSubtitle: document.getElementById('brand-subtitle'),
    syncStatusBadge: document.getElementById('sync-status-badge'),
    syncStatusText: document.getElementById('sync-status-text'),
    navOverview: document.getElementById('nav-overview'),
    navMaintenance: document.getElementById('nav-maintenance'),
    navListsCount: document.getElementById('nav-lists-count'),
    sidebarListFilters: document.getElementById('sidebar-list-filters'),
    statusFilters: document.getElementById('status-filters'),
    categoryFilters: document.getElementById('category-filters'),
    storeFilters: document.getElementById('store-filters'),
    countStatusAll: document.getElementById('count-status-all'),
    countStatusPending: document.getElementById('count-status-pending'),
    countStatusPurchased: document.getElementById('count-status-purchased'),
    sidebarPendingCount: document.getElementById('sidebar-pending-count'),
    sidebarPurchasedCount: document.getElementById('sidebar-purchased-count'),
    sidebarPendingTotal: document.getElementById('sidebar-pending-total'),

    // Topbar
    btnBackToLists: document.getElementById('btn-back-to-lists'),
    topbarTitle: document.getElementById('topbar-title'),
    topbarSubtitle: document.getElementById('topbar-subtitle'),
    topbarSearchWrap: document.getElementById('topbar-search-wrap'),
    searchInput: document.getElementById('search-input'),
    btnClearSearch: document.getElementById('btn-clear-search'),
    btnOpenMaintenanceTop: document.getElementById('btn-open-maintenance-top'),
    btnNewListTop: document.getElementById('btn-new-list-top'),
    btnOpenNew: document.getElementById('btn-open-new'),

    // Feedback / Undo
    feedback: document.getElementById('app-feedback'),
    feedbackText: document.getElementById('app-feedback-text'),
    btnFeedbackUndo: document.getElementById('btn-feedback-undo'),
    btnFeedbackClose: document.getElementById('btn-feedback-close'),

    // Views
    viewOverview: document.getElementById('view-overview'),
    viewList: document.getElementById('view-list'),
    viewMaintenance: document.getElementById('view-maintenance'),

    // Overview
    overviewTabActive: document.getElementById('overview-tab-active'),
    overviewTabArchived: document.getElementById('overview-tab-archived'),
    overviewCountActive: document.getElementById('overview-count-active'),
    overviewCountArchived: document.getElementById('overview-count-archived'),
    listsGrid: document.getElementById('lists-grid'),
    overviewEmpty: document.getElementById('overview-empty'),
    overviewEmptyTitle: document.getElementById('overview-empty-title'),
    overviewEmptyDesc: document.getElementById('overview-empty-desc'),

    // List view
    statPendingCount: document.getElementById('stat-pending-count'),
    statPendingHint: document.getElementById('stat-pending-hint'),
    statPurchasedCount: document.getElementById('stat-purchased-count'),
    statPurchasedHint: document.getElementById('stat-purchased-hint'),
    statPendingTotal: document.getElementById('stat-pending-total'),
    statTotalHint: document.getElementById('stat-total-hint'),
    listHeading: document.getElementById('list-heading'),
    listCount: document.getElementById('list-count'),
    groupByCategory: document.getElementById('group-by-category'),
    groupByStore: document.getElementById('group-by-store'),
    btnClearPurchased: document.getElementById('btn-clear-purchased'),
    itemsContainer: document.getElementById('items-container'),
    emptyState: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDescription: document.getElementById('empty-description'),
    btnEmptyAction: document.getElementById('btn-empty-action'),

    // Maintenance
    maintTabs: document.querySelectorAll('[data-maint-tab]'),
    maintPanelLists: document.getElementById('maint-panel-lists'),
    maintPanelStores: document.getElementById('maint-panel-stores'),
    maintPanelCatalog: document.getElementById('maint-panel-catalog'),
    btnMaintNewList: document.getElementById('btn-maint-new-list'),
    btnMaintNewStore: document.getElementById('btn-maint-new-store'),
    btnMaintNewCatalog: document.getElementById('btn-maint-new-catalog'),
    btnMaintMergeCatalog: document.getElementById('btn-maint-merge-catalog'),
    catalogSearchInput: document.getElementById('catalog-search-input'),
    maintListsContainer: document.getElementById('maint-lists-container'),
    maintStoresContainer: document.getElementById('maint-stores-container'),
    maintCatalogContainer: document.getElementById('maint-catalog-container'),

    // Item Modal
    itemModal: document.getElementById('item-modal'),
    modalTitle: document.getElementById('modal-title'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    btnCancelModal: document.getElementById('btn-cancel-modal'),
    itemForm: document.getElementById('item-form'),
    inputId: document.getElementById('item-id'),
    inputName: document.getElementById('item-name'),
    suggestionsList: document.getElementById('catalog-suggestions'),
    inputQuantity: document.getElementById('item-quantity'),
    inputUnit: document.getElementById('item-unit'),
    inputCategory: document.getElementById('item-category'),
    inputStore: document.getElementById('item-store'),
    inputPrice: document.getElementById('item-price'),
    formError: document.getElementById('form-error'),
    btnSaveItem: document.getElementById('btn-save-item'),

    // Confirm / Prompt Modal
    confirmModal: document.getElementById('confirm-modal'),
    confirmModalTitle: document.getElementById('confirm-modal-title'),
    confirmModalMessage: document.getElementById('confirm-modal-message'),
    confirmInputWrap: document.getElementById('confirm-input-wrap'),
    confirmInputLabel: document.getElementById('confirm-modal-input-label'),
    confirmInput: document.getElementById('confirm-modal-input'),
    confirmError: document.getElementById('confirm-modal-error'),
    btnCloseConfirmModal: document.getElementById('btn-close-confirm-modal'),
    btnCancelConfirm: document.getElementById('btn-cancel-confirm'),
    btnSubmitConfirm: document.getElementById('btn-submit-confirm'),
    confirmForm: document.getElementById('confirm-form'),

    // Store Modal
    storeModal: document.getElementById('store-modal'),
    storeModalTitle: document.getElementById('store-modal-title'),
    storeForm: document.getElementById('store-form'),
    storeIdInput: document.getElementById('store-id'),
    storeNameInput: document.getElementById('store-name'),
    storeColorInput: document.getElementById('store-color'),
    storeColorSwatches: document.getElementById('store-color-swatches'),
    storeFormError: document.getElementById('store-form-error'),
    btnCloseStoreModal: document.getElementById('btn-close-store-modal'),
    btnCancelStore: document.getElementById('btn-cancel-store'),

    // Catalog Modal
    catalogModal: document.getElementById('catalog-modal'),
    catalogModalTitle: document.getElementById('catalog-modal-title'),
    catalogForm: document.getElementById('catalog-form'),
    catalogIdInput: document.getElementById('catalog-id'),
    catalogNameInput: document.getElementById('catalog-name'),
    catalogCategoryInput: document.getElementById('catalog-category'),
    catalogUnitInput: document.getElementById('catalog-unit'),
    catalogStoreInput: document.getElementById('catalog-store'),
    catalogPriceInput: document.getElementById('catalog-price'),
    catalogFormError: document.getElementById('catalog-form-error'),
    btnCloseCatalogModal: document.getElementById('btn-close-catalog-modal'),
    btnCancelCatalog: document.getElementById('btn-cancel-catalog'),

    // Merge Modal
    mergeModal: document.getElementById('merge-modal'),
    mergeForm: document.getElementById('merge-form'),
    mergeSource: document.getElementById('merge-source'),
    mergeTarget: document.getElementById('merge-target'),
    mergeName: document.getElementById('merge-name'),
    mergeFormError: document.getElementById('merge-form-error'),
    btnCloseMergeModal: document.getElementById('btn-close-merge-modal'),
    btnCancelMerge: document.getElementById('btn-cancel-merge')
  };

  const ANY_STORE_ID = (Data && Data.ANY_STORE_ID) || 'barhol';

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeFormatDate(value) {
    if (!value) return '—';
    if (Data && typeof Data.formatDate === 'function') {
      return Data.formatDate(value);
    }
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('hu-HU');
  }

  function getStoreMetaSafe(storeId) {
    const id = storeId || ANY_STORE_ID;
    if (Data && typeof Data.getStoreMeta === 'function') {
      return Data.getStoreMeta(id);
    }
    return {
      id,
      name: id === ANY_STORE_ID ? 'Bárhol' : id,
      label: id === ANY_STORE_ID ? 'Bárhol' : id,
      color: '#64748b',
      isAnyStore: id === ANY_STORE_ID
    };
  }

  function getStoreLabel(meta) {
    return meta ? meta.name || meta.label || 'Bárhol' : 'Bárhol';
  }

  function isAnyStore(store) {
    if (!store) return true;
    return Boolean(store.isSystem || store.isAnyStore || store.id === ANY_STORE_ID);
  }

  function hideFeedback() {
    if (state.feedbackTimer) {
      clearTimeout(state.feedbackTimer);
      state.feedbackTimer = null;
    }
    state.undoAction = null;
    els.btnFeedbackUndo.hidden = true;
    els.feedback.hidden = true;
  }

  function showFeedback(message, options = {}) {
    const { isError = false, undo = null, durationMs = null } =
      typeof options === 'boolean' ? { isError: options } : options;

    if (state.feedbackTimer) {
      clearTimeout(state.feedbackTimer);
      state.feedbackTimer = null;
    }

    state.undoAction = typeof undo === 'function' ? undo : null;
    els.feedbackText.textContent = message;
    els.feedback.classList.toggle('is-error', isError);
    els.btnFeedbackUndo.hidden = !state.undoAction;
    els.feedback.hidden = false;

    if (!isError) {
      const timeout = durationMs != null ? durationMs : state.undoAction ? UNDO_TIMEOUT_MS : 3200;
      state.feedbackTimer = setTimeout(() => {
        hideFeedback();
      }, timeout);
    }
  }

  function updateModalBodyLock() {
    const anyOpen = [
      els.itemModal,
      els.confirmModal,
      els.storeModal,
      els.catalogModal,
      els.mergeModal
    ].some((m) => m && !m.hidden);
    document.body.classList.toggle('modal-open', anyOpen);
  }

  function getOpenModalElement() {
    const order = [
      els.confirmModal,
      els.mergeModal,
      els.catalogModal,
      els.storeModal,
      els.itemModal
    ];
    return order.find((m) => m && !m.hidden) || null;
  }

  function openDialog(modalEl, focusEl) {
    if (!getOpenModalElement()) {
      state.lastFocusedElement = document.activeElement;
    }
    modalEl.hidden = false;
    updateModalBodyLock();
    if (focusEl && typeof focusEl.focus === 'function') {
      requestAnimationFrame(() => focusEl.focus());
    }
  }

  function closeDialog(modalEl) {
    if (!modalEl || modalEl.hidden) return;
    modalEl.hidden = true;
    updateModalBodyLock();
    if (
      !getOpenModalElement() &&
      state.lastFocusedElement &&
      typeof state.lastFocusedElement.focus === 'function'
    ) {
      state.lastFocusedElement.focus();
      state.lastFocusedElement = null;
    }
  }

  function openConfirmDialog({
    title = 'Megerősítés',
    message = '',
    confirmText = 'Törlés',
    danger = true,
    onConfirm
  }) {
    state.confirmMode = 'confirm';
    state.confirmAllowEmpty = false;
    state.confirmCallback = onConfirm;
    els.confirmModalTitle.textContent = title;
    els.confirmModalMessage.textContent = message;
    els.confirmModalMessage.hidden = !message;
    els.confirmInputWrap.hidden = true;
    els.confirmError.hidden = true;
    els.confirmError.textContent = '';
    els.btnSubmitConfirm.textContent = confirmText;
    els.btnSubmitConfirm.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    openDialog(els.confirmModal, els.btnCancelConfirm);
  }

  function openPromptDialog({
    title = 'Név megadása',
    message = '',
    label = 'Név',
    initialValue = '',
    placeholder = '',
    confirmText = 'Mentés',
    onSubmit
  }) {
    state.confirmMode = 'prompt';
    state.confirmAllowEmpty = false;
    state.confirmCallback = onSubmit;
    els.confirmModalTitle.textContent = title;
    els.confirmModalMessage.textContent = message;
    els.confirmModalMessage.hidden = !message;
    els.confirmInputWrap.hidden = false;
    els.confirmInputLabel.textContent = label;
    els.confirmInput.value = initialValue;
    els.confirmInput.placeholder = placeholder;
    els.confirmError.hidden = true;
    els.confirmError.textContent = '';
    els.btnSubmitConfirm.textContent = confirmText;
    els.btnSubmitConfirm.className = 'btn btn-primary';
    openDialog(els.confirmModal, els.confirmInput);
    requestAnimationFrame(() => els.confirmInput.select());
  }

  function populateSelects() {
    const units = Array.isArray(Data.DEFAULT_UNITS) ? Data.DEFAULT_UNITS : ['db'];
    const unitOptions = units
      .map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`)
      .join('');
    els.inputUnit.innerHTML = unitOptions;
    els.catalogUnitInput.innerHTML = unitOptions;

    const categories = Array.isArray(Data.DEFAULT_CATEGORIES) ? Data.DEFAULT_CATEGORIES : [];
    const catOptions = categories
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`)
      .join('');
    els.inputCategory.innerHTML = catOptions;
    els.catalogCategoryInput.innerHTML = catOptions;

    populateStoreSelects();
  }

  function populateStoreSelects() {
    const stores = typeof Data.getStores === 'function' ? Data.getStores() : [];
    const options = stores
      .map((store) => {
        const label = getStoreLabel(store);
        return `<option value="${escapeHtml(store.id)}">${escapeHtml(label)}</option>`;
      })
      .join('');

    const fallbackOption = `<option value="${escapeHtml(ANY_STORE_ID)}">Bárhol</option>`;
    const prevItemStore = els.inputStore.value;
    const prevCatalogStore = els.catalogStoreInput.value;

    els.inputStore.innerHTML = options || fallbackOption;
    els.catalogStoreInput.innerHTML = options || fallbackOption;

    if (prevItemStore && els.inputStore.querySelector(`option[value="${CSS.escape(prevItemStore)}"]`)) {
      els.inputStore.value = prevItemStore;
    } else {
      els.inputStore.value = ANY_STORE_ID;
    }

    if (
      prevCatalogStore &&
      els.catalogStoreInput.querySelector(`option[value="${CSS.escape(prevCatalogStore)}"]`)
    ) {
      els.catalogStoreInput.value = prevCatalogStore;
    } else {
      els.catalogStoreInput.value = ANY_STORE_ID;
    }
  }

  function renderStoreSwatches(selectedColor) {
    const normalized = String(selectedColor || '').toLowerCase();
    els.storeColorSwatches.innerHTML = STORE_SWATCHES.map((color) => {
      const selected = color.toLowerCase() === normalized;
      return `<button
        type="button"
        class="color-swatch${selected ? ' is-selected' : ''}"
        data-swatch-color="${color}"
        style="background: ${color};"
        aria-label="Szín kiválasztása: ${color}"
      ></button>`;
    }).join('');
  }

  // ---------- View Navigation ----------

  function switchView(view, listId = null) {
    if (view === 'list' && listId) {
      const list = Data.getListById(listId);
      if (!list) {
        showFeedback('A kiválasztott lista nem található.', { isError: true });
        state.view = 'overview';
        state.activeListId = null;
      } else {
        state.view = 'list';
        state.activeListId = list.id;
        state.items = Data.getItems(list.id);
        state.status = 'all';
        state.category = 'all';
        state.storeId = 'all';
        state.query = '';
        els.searchInput.value = '';
      }
    } else if (view === 'maintenance') {
      state.view = 'maintenance';
    } else {
      state.view = 'overview';
    }
    render();
  }

  function updateChrome() {
    const allLists = Data.getListSummaries({ includeArchived: true }) || [];
    const activeCount = allLists.filter((l) => !l.archived).length;
    els.navListsCount.textContent = String(activeCount);

    els.navOverview.classList.toggle('is-active', state.view === 'overview' || state.view === 'list');
    els.navMaintenance.classList.toggle('is-active', state.view === 'maintenance');
    els.navOverview.setAttribute('aria-current', state.view === 'overview' ? 'page' : 'false');
    els.navMaintenance.setAttribute('aria-current', state.view === 'maintenance' ? 'page' : 'false');

    els.viewOverview.hidden = state.view !== 'overview';
    els.viewList.hidden = state.view !== 'list';
    els.viewMaintenance.hidden = state.view !== 'maintenance';
    els.sidebarListFilters.hidden = state.view !== 'list';

    if (state.view === 'overview') {
      els.btnBackToLists.hidden = true;
      els.topbarSearchWrap.hidden = true;
      els.btnOpenNew.hidden = true;
      els.btnNewListTop.hidden = false;
      els.btnOpenMaintenanceTop.hidden = false;
      els.topbarTitle.textContent = 'Bevásárlólisták';
      els.topbarSubtitle.textContent =
        state.overviewFilter === 'archived'
          ? 'Archivált listák áttekintése és visszaállítása'
          : 'Válassz egy listát, vagy hozz létre újat';
    } else if (state.view === 'list') {
      const list = Data.getListById(state.activeListId);
      els.btnBackToLists.hidden = false;
      els.topbarSearchWrap.hidden = false;
      els.btnOpenNew.hidden = false;
      els.btnNewListTop.hidden = true;
      els.btnOpenMaintenanceTop.hidden = false;
      els.topbarTitle.textContent = list ? list.name : 'Bevásárlólista';
      const viewLabel = getActiveViewLabel();
      els.topbarSubtitle.textContent = state.query.trim()
        ? `${viewLabel} • keresés: „${state.query.trim()}”`
        : viewLabel;
    } else {
      els.btnBackToLists.hidden = false;
      els.topbarSearchWrap.hidden = true;
      els.btnOpenNew.hidden = true;
      els.btnNewListTop.hidden = true;
      els.btnOpenMaintenanceTop.hidden = true;
      els.topbarTitle.textContent = 'Karbantartás';
      els.topbarSubtitle.textContent = 'Listák, üzletek és a tételtörzs kezelése';
    }
  }

  // ---------- Overview Rendering ----------

  function renderOverview() {
    const allSummaries = Data.getListSummaries({ includeArchived: true }) || [];
    const activeLists = allSummaries.filter((l) => !l.archived);
    const archivedLists = allSummaries.filter((l) => Boolean(l.archived));

    els.overviewCountActive.textContent = String(activeLists.length);
    els.overviewCountArchived.textContent = String(archivedLists.length);

    els.overviewTabActive.classList.toggle('is-active', state.overviewFilter === 'active');
    els.overviewTabActive.setAttribute('aria-selected', String(state.overviewFilter === 'active'));
    els.overviewTabArchived.classList.toggle('is-active', state.overviewFilter === 'archived');
    els.overviewTabArchived.setAttribute('aria-selected', String(state.overviewFilter === 'archived'));

    const shownLists = state.overviewFilter === 'archived' ? archivedLists : activeLists;
    const cards = shownLists.map((list) => {
      const totalCount = list.totalCount ?? 0;
      const pendingCount = list.pendingCount ?? 0;
      const purchasedCount = list.purchasedCount ?? 0;
      const pendingTotal = list.pendingTotal ?? 0;
      const isArchived = Boolean(list.archived);

      return `
        <article
          class="list-card${isArchived ? ' is-archived' : ''}"
          data-list-open="${escapeHtml(list.id)}"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(list.name)} lista megnyitása"
        >
          <div class="list-card-header">
            <h3 class="list-card-title">${escapeHtml(list.name)}</h3>
            ${isArchived ? '<span class="archived-badge">Archivált</span>' : ''}
          </div>

          <div class="list-card-stats">
            <div class="list-card-stat">
              <span>Összes</span>
              <strong>${totalCount}</strong>
            </div>
            <div class="list-card-stat">
              <span>Hátralévő</span>
              <strong>${pendingCount}</strong>
            </div>
            <div class="list-card-stat">
              <span>Megvásárolt</span>
              <strong>${purchasedCount}</strong>
            </div>
          </div>

          <div class="list-card-total-row">
            <span class="list-card-total-label">Becsült végösszeg</span>
            <span class="list-card-total-value">${escapeHtml(Data.formatPrice(pendingTotal))}</span>
          </div>

          <div class="list-card-dates">
            <span>Létrehozva: ${escapeHtml(safeFormatDate(list.createdAt))}</span>
            <span>Módosítva: ${escapeHtml(safeFormatDate(list.updatedAt || list.createdAt))}</span>
          </div>

          <div class="list-card-actions">
            <button type="button" class="card-btn" data-list-action="rename" data-id="${escapeHtml(list.id)}">
              Átnevezés
            </button>
            <button type="button" class="card-btn" data-list-action="duplicate" data-id="${escapeHtml(list.id)}">
              Másolás
            </button>
            <button
              type="button"
              class="card-btn"
              data-list-action="${isArchived ? 'unarchive' : 'archive'}"
              data-id="${escapeHtml(list.id)}"
            >
              ${isArchived ? 'Visszaállítás' : 'Archiválás'}
            </button>
            <button type="button" class="card-btn card-btn--danger" data-list-action="delete" data-id="${escapeHtml(list.id)}">
              Törlés
            </button>
          </div>
        </article>
      `;
    });

    if (state.overviewFilter === 'active') {
      cards.push(`
        <button type="button" class="list-card list-card--new" data-action="create-list">
          <span class="list-card-new-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </span>
          <span class="list-card-new-title">+ Új lista</span>
          <span class="list-card-new-desc">Hozz létre egy új bevásárlólistát</span>
        </button>
      `);
      els.overviewEmpty.hidden = true;
    } else {
      els.overviewEmpty.hidden = shownLists.length > 0;
      els.overviewEmptyTitle.textContent = 'Nincs archivált lista';
      els.overviewEmptyDesc.textContent =
        'Az archivált listák itt jelennek meg, és bármikor visszaállíthatók.';
    }

    els.listsGrid.innerHTML = cards.join('');
    els.listsGrid.hidden = state.overviewFilter === 'archived' && shownLists.length === 0;
  }

  // ---------- List View Rendering ----------

  function getCategoryCounts(items) {
    const counts = {};
    for (const item of items) {
      const key = item && item.category ? item.category : 'egyeb';
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }

  function getStoreCounts(items) {
    const counts = {};
    for (const item of items) {
      const key = item && item.storeId ? item.storeId : ANY_STORE_ID;
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }

  function renderCategoryFilters(items) {
    const categories = Array.isArray(Data.DEFAULT_CATEGORIES) ? Data.DEFAULT_CATEGORIES : [];
    const counts = getCategoryCounts(items);
    const allActive = state.category === 'all';
    const buttons = [
      `<button type="button" class="filter-btn${allActive ? ' is-active' : ''}" data-category="all" aria-pressed="${allActive}">
        <span class="filter-btn-label">
          <span class="cat-dot" style="background: #a78bfa;" aria-hidden="true"></span>
          Összes kategória
        </span>
        <span class="filter-count">${items.length}</span>
      </button>`
    ];

    for (const cat of categories) {
      const isActive = state.category === cat.id;
      const count = counts[cat.id] || 0;
      buttons.push(
        `<button type="button" class="filter-btn${isActive ? ' is-active' : ''}" data-category="${escapeHtml(cat.id)}" aria-pressed="${isActive}">
          <span class="filter-btn-label">
            <span class="cat-dot" style="background: ${escapeHtml(cat.color || '#64748b')};" aria-hidden="true"></span>
            ${escapeHtml(cat.label)}
          </span>
          <span class="filter-count">${count}</span>
        </button>`
      );
    }

    els.categoryFilters.innerHTML = buttons.join('');
  }

  function renderStoreFilters(items) {
    const stores = typeof Data.getStores === 'function' ? Data.getStores() : [];
    const counts = getStoreCounts(items);
    const allActive = state.storeId === 'all';
    const buttons = [
      `<button type="button" class="filter-btn${allActive ? ' is-active' : ''}" data-store-filter="all" aria-pressed="${allActive}">
        <span class="filter-btn-label">
          <span class="store-dot" style="background: #22d3ee;" aria-hidden="true"></span>
          Összes üzlet
        </span>
        <span class="filter-count">${items.length}</span>
      </button>`
    ];

    for (const store of stores) {
      const isActive = state.storeId === store.id;
      const count = counts[store.id] || 0;
      const label = getStoreLabel(store);
      buttons.push(
        `<button type="button" class="filter-btn${isActive ? ' is-active' : ''}" data-store-filter="${escapeHtml(store.id)}" aria-pressed="${isActive}">
          <span class="filter-btn-label">
            <span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>
            ${escapeHtml(label)}
          </span>
          <span class="filter-count">${count}</span>
        </button>`
      );
    }

    els.storeFilters.innerHTML = buttons.join('');
  }

  function updateStatusFilterButtons(summary) {
    els.countStatusAll.textContent = String(summary.totalCount);
    els.countStatusPending.textContent = String(summary.pendingCount);
    els.countStatusPurchased.textContent = String(summary.purchasedCount);

    els.statusFilters.querySelectorAll('.filter-btn').forEach((btn) => {
      const active = btn.dataset.status === state.status;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function updateSummary(summary) {
    const pendingFormatted = Data.formatPrice(summary.pendingTotal);
    const grandFormatted = Data.formatPrice(summary.grandTotal);

    els.statPendingCount.textContent = String(summary.pendingCount);
    els.statPurchasedCount.textContent = String(summary.purchasedCount);
    els.statPendingTotal.textContent = pendingFormatted;

    els.statPendingHint.textContent =
      summary.pendingCount === 0
        ? 'Minden tétel a kosárban'
        : `Összesen ${summary.totalCount} tételből`;

    els.statPurchasedHint.textContent =
      summary.purchasedCount === 0
        ? 'Még nincs bepipált tétel'
        : `${Data.formatPrice(summary.purchasedTotal)} értékben`;

    els.statTotalHint.textContent =
      summary.purchasedCount > 0
        ? `Teljes lista: ${grandFormatted}`
        : 'Csak a megvásárolandó tételekre';

    els.sidebarPendingCount.textContent = `${summary.pendingCount} tétel`;
    els.sidebarPurchasedCount.textContent = `${summary.purchasedCount} tétel`;
    els.sidebarPendingTotal.textContent = pendingFormatted;
    els.btnClearPurchased.hidden = summary.purchasedCount === 0;
  }

  function getActiveViewLabel() {
    const statusMap = {
      all: 'Összes tétel',
      pending: 'Megvásárolandó tételek',
      purchased: 'Megvásárolt tételek'
    };
    const parts = [statusMap[state.status] || 'Tételek'];
    if (state.category !== 'all') {
      const cat = Data.getCategoryMeta(state.category);
      parts.push(cat.label);
    }
    if (state.storeId !== 'all') {
      const store = getStoreMetaSafe(state.storeId);
      parts.push(getStoreLabel(store));
    }
    return parts.join(' • ');
  }

  function renderItemCard(item) {
    const cat = Data.getCategoryMeta(item.category);
    const store = getStoreMetaSafe(item.storeId || ANY_STORE_ID);
    const storeLabel = getStoreLabel(store);
    const qty = Data.formatQuantity(item.quantity);
    const unit = item.unit || 'db';
    const priceValue = Number(item.estimatedPrice) || 0;
    const priceText = priceValue > 0 ? Data.formatPrice(priceValue) : 'Nincs ár megadva';
    const isPurchased = Boolean(item.purchased);
    const anyStoreFlag = isAnyStore(store);

    return `
      <article class="item-card${isPurchased ? ' is-purchased' : ''}" data-id="${escapeHtml(item.id)}">
        <div class="item-card-header">
          <button
            type="button"
            class="item-toggle"
            data-action="toggle"
            data-id="${escapeHtml(item.id)}"
            aria-pressed="${isPurchased}"
            aria-label="${isPurchased ? 'Visszaállítás megvásárolandónak' : 'Megjelölés megvásároltként'}"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m5 12 5 5L20 7" />
            </svg>
          </button>

          <div class="item-main">
            <h3 class="item-name">${escapeHtml(item.name)}</h3>
            <div class="item-badges">
              <span class="category-badge">
                <span class="cat-dot" style="background: ${escapeHtml(cat.color || '#64748b')};" aria-hidden="true"></span>
                ${escapeHtml(cat.label)}
              </span>
              <span class="store-badge${anyStoreFlag ? ' is-any' : ''}">
                <span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>
                ${escapeHtml(storeLabel)}
              </span>
              <span class="status-badge ${isPurchased ? 'status-badge--purchased' : 'status-badge--pending'}">
                ${isPurchased ? 'Megvásárolva' : 'Várakozik'}
              </span>
            </div>
          </div>
        </div>

        <div class="item-meta">
          <span class="item-quantity">${escapeHtml(qty)} ${escapeHtml(unit)}</span>
          <span class="item-price${priceValue > 0 ? '' : ' item-price--zero'}">${escapeHtml(priceText)}</span>
        </div>

        <div class="item-actions">
          <button
            type="button"
            class="card-btn card-btn--toggle"
            data-action="toggle"
            data-id="${escapeHtml(item.id)}"
          >
            ${isPurchased ? 'Visszaállít' : 'Megvásárolva'}
          </button>

          <div class="item-action-group">
            <button type="button" class="card-btn" data-action="edit" data-id="${escapeHtml(item.id)}">
              Szerkesztés
            </button>
            <button type="button" class="card-btn card-btn--danger" data-action="delete" data-id="${escapeHtml(item.id)}">
              Törlés
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderEmptyState(filteredCount) {
    if (filteredCount > 0) {
      els.emptyState.hidden = true;
      return;
    }

    const hasItems = state.items.length > 0;
    const hasFilters =
      state.status !== 'all' ||
      state.category !== 'all' ||
      state.storeId !== 'all' ||
      state.query.trim() !== '';

    els.emptyState.hidden = false;

    if (!hasItems) {
      els.emptyTitle.textContent = 'Ez a bevásárlólista még üres';
      els.emptyDescription.textContent =
        'Vedd fel az első tételt, és máris követheted a kategóriákat, üzleteket és a becsült végösszeget.';
      els.btnEmptyAction.textContent = '+ Új tétel felvétele';
      els.btnEmptyAction.dataset.emptyAction = 'add';
    } else if (hasFilters) {
      els.emptyTitle.textContent = 'Nincs a szűrésnek megfelelő tétel';
      els.emptyDescription.textContent =
        'Próbálj más keresőkifejezést, vagy állítsd vissza az aktív szűrőket.';
      els.btnEmptyAction.textContent = 'Szűrők törlése';
      els.btnEmptyAction.dataset.emptyAction = 'reset';
    }
  }

  function renderListView() {
    state.items = state.activeListId ? Data.getItems(state.activeListId) : [];
    const summary = Data.getSummary(state.items);
    const filtered = Data.filterItems(state.items, {
      status: state.status,
      category: state.category,
      storeId: state.storeId,
      query: state.query
    });

    updateStatusFilterButtons(summary);
    renderCategoryFilters(state.items);
    renderStoreFilters(state.items);
    updateSummary(summary);

    const viewLabel = getActiveViewLabel();
    els.listHeading.textContent = viewLabel;
    els.listCount.textContent = `${filtered.length} találat`;
    els.btnClearSearch.hidden = state.query.length === 0;

    const isCategoryMode = state.groupMode !== 'store';
    els.groupByCategory.classList.toggle('is-active', isCategoryMode);
    els.groupByCategory.setAttribute('aria-pressed', String(isCategoryMode));
    els.groupByStore.classList.toggle('is-active', !isCategoryMode);
    els.groupByStore.setAttribute('aria-pressed', String(!isCategoryMode));

    if (filtered.length > 0) {
      const groups = Data.groupItems(filtered, state.groupMode) || [];
      els.itemsContainer.hidden = false;
      els.itemsContainer.innerHTML = groups
        .map((group) => {
          const isAny = Boolean(group.isAnyStore || group.key === ANY_STORE_ID);
          return `
            <section class="group-section">
              <header class="group-header${isAny && !isCategoryMode ? ' is-any-store' : ''}">
                <div class="group-header-title">
                  <span class="${isCategoryMode ? 'cat-dot' : 'store-dot'}" style="background: ${escapeHtml(group.color || '#64748b')};" aria-hidden="true"></span>
                  <span>${escapeHtml(group.label)}</span>
                </div>
                <div class="group-header-meta">
                  <span>Hátralévő: ${group.pendingCount} tétel</span>
                  <span class="group-header-total">${escapeHtml(Data.formatPrice(group.pendingTotal))}</span>
                </div>
              </header>
              <div class="items-grid">
                ${(group.items || []).map(renderItemCard).join('')}
              </div>
            </section>
          `;
        })
        .join('');
    } else {
      els.itemsContainer.hidden = true;
      els.itemsContainer.innerHTML = '';
    }

    renderEmptyState(filtered.length);
  }

  // ---------- Maintenance Rendering ----------

  function renderMaintenance() {
    els.maintTabs.forEach((tab) => {
      const active = tab.dataset.maintTab === state.maintTab;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    els.maintPanelLists.hidden = state.maintTab !== 'lists';
    els.maintPanelStores.hidden = state.maintTab !== 'stores';
    els.maintPanelCatalog.hidden = state.maintTab !== 'catalog';

    if (state.maintTab === 'lists') {
      const lists = Data.getListSummaries({ includeArchived: true }) || [];
      if (lists.length === 0) {
        els.maintListsContainer.innerHTML =
          '<div class="empty-state"><p class="empty-description">Még nincs létrehozott lista.</p></div>';
        return;
      }
      els.maintListsContainer.innerHTML = lists
        .map((list) => {
          const isArchived = Boolean(list.archived);
          return `
            <div class="maint-row">
              <div class="maint-row-main">
                <div class="maint-row-title">
                  <span>${escapeHtml(list.name)}</span>
                  ${isArchived ? '<span class="archived-badge">Archivált</span>' : ''}
                </div>
                <div class="maint-row-meta">
                  <span>${list.totalCount ?? 0} tétel</span>
                  <span>Hátralévő: ${list.pendingCount ?? 0}</span>
                  <span>Becsült: ${escapeHtml(Data.formatPrice(list.pendingTotal ?? 0))}</span>
                  <span>Módosítva: ${escapeHtml(safeFormatDate(list.updatedAt || list.createdAt))}</span>
                </div>
              </div>
              <div class="maint-row-actions">
                <button type="button" class="card-btn" data-maint-list-action="open" data-id="${escapeHtml(list.id)}">Megnyitás</button>
                <button type="button" class="card-btn" data-maint-list-action="rename" data-id="${escapeHtml(list.id)}">Átnevezés</button>
                <button type="button" class="card-btn" data-maint-list-action="duplicate" data-id="${escapeHtml(list.id)}">Másolás</button>
                <button type="button" class="card-btn" data-maint-list-action="${isArchived ? 'unarchive' : 'archive'}" data-id="${escapeHtml(list.id)}">
                  ${isArchived ? 'Visszaállítás' : 'Archiválás'}
                </button>
                <button type="button" class="card-btn card-btn--danger" data-maint-list-action="delete" data-id="${escapeHtml(list.id)}">Törlés</button>
              </div>
            </div>
          `;
        })
        .join('');
    } else if (state.maintTab === 'stores') {
      const stores = Data.getStores() || [];
      els.maintStoresContainer.innerHTML = stores
        .map((store) => {
          const sys = isAnyStore(store);
          const usage = typeof Data.getStoreUsageCount === 'function' ? Data.getStoreUsageCount(store.id) : 0;
          return `
            <div class="maint-row">
              <div class="maint-row-main">
                <div class="maint-row-title">
                  <span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>
                  <span>${escapeHtml(getStoreLabel(store))}</span>
                  ${sys ? '<span class="system-badge">Rendszerérték</span>' : ''}
                </div>
                <div class="maint-row-meta">
                  <span>Használatban: ${usage} tételen</span>
                </div>
              </div>
              <div class="maint-row-actions">
                ${
                  sys
                    ? ''
                    : `
                  <button type="button" class="card-btn" data-store-action="edit" data-id="${escapeHtml(store.id)}">Szerkesztés</button>
                  <button type="button" class="card-btn card-btn--danger" data-store-action="delete" data-id="${escapeHtml(store.id)}">Törlés</button>
                `
                }
              </div>
            </div>
          `;
        })
        .join('');
    } else if (state.maintTab === 'catalog') {
      const entries = Data.getCatalog({ query: state.catalogQuery }) || [];
      els.btnMaintMergeCatalog.disabled = (Data.getCatalog({}) || []).length < 2;

      if (entries.length === 0) {
        els.maintCatalogContainer.innerHTML =
          '<div class="empty-state"><p class="empty-description">Nincs találat a tételtörzsben.</p></div>';
        return;
      }

      els.maintCatalogContainer.innerHTML = entries
        .map((entry) => {
          const cat = Data.getCategoryMeta(entry.defaultCategory);
          const store = getStoreMetaSafe(entry.defaultStoreId || ANY_STORE_ID);
          const price = Number(entry.lastPrice) || 0;
          const usage = entry.usageCount ?? entry.useCount ?? 0;
          return `
            <div class="maint-row">
              <div class="maint-row-main">
                <div class="maint-row-title">
                  <span>${escapeHtml(entry.name)}</span>
                </div>
                <div class="maint-row-meta">
                  <span class="category-badge">
                    <span class="cat-dot" style="background: ${escapeHtml(cat.color || '#64748b')};" aria-hidden="true"></span>
                    ${escapeHtml(cat.label)}
                  </span>
                  <span class="store-badge${isAnyStore(store) ? ' is-any' : ''}">
                    <span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>
                    ${escapeHtml(getStoreLabel(store))}
                  </span>
                  <span>Alap egység: ${escapeHtml(entry.defaultUnit || 'db')}</span>
                  <span>Utolsó ár: ${price > 0 ? escapeHtml(Data.formatPrice(price)) : '—'}</span>
                  <span>Használva: ${usage}×</span>
                </div>
              </div>
              <div class="maint-row-actions">
                <button type="button" class="card-btn" data-catalog-action="edit" data-id="${escapeHtml(entry.id)}">Szerkesztés</button>
                <button type="button" class="card-btn card-btn--danger" data-catalog-action="delete" data-id="${escapeHtml(entry.id)}">Törlés</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  function render() {
    updateChrome();
    if (state.view === 'overview') {
      renderOverview();
    } else if (state.view === 'list') {
      renderListView();
    } else {
      renderMaintenance();
    }
  }

  // ---------- Autocomplete ----------

  function closeSuggestions() {
    state.suggestions = [];
    state.activeSuggestionIndex = -1;
    els.suggestionsList.hidden = true;
    els.suggestionsList.innerHTML = '';
    els.inputName.setAttribute('aria-expanded', 'false');
    els.inputName.removeAttribute('aria-activedescendant');
  }

  function renderSuggestions() {
    if (!state.suggestions.length) {
      closeSuggestions();
      return;
    }

    els.suggestionsList.innerHTML = state.suggestions
      .map((entry, idx) => {
        const cat = Data.getCategoryMeta(entry.defaultCategory);
        const store = getStoreMetaSafe(entry.defaultStoreId || ANY_STORE_ID);
        const price = Number(entry.lastPrice) || 0;
        const usage = entry.usageCount ?? entry.useCount ?? 0;
        const active = idx === state.activeSuggestionIndex;
        return `
          <li
            id="suggestion-opt-${idx}"
            class="suggestion-item${active ? ' is-active' : ''}"
            role="option"
            aria-selected="${active}"
            data-suggestion-index="${idx}"
          >
            <div class="suggestion-top">
              <span class="suggestion-name">${escapeHtml(entry.name)}</span>
              ${price > 0 ? `<span class="suggestion-price">${escapeHtml(Data.formatPrice(price))}</span>` : ''}
            </div>
            <div class="suggestion-meta">
              <span><span class="cat-dot" style="display:inline-block;margin-right:4px;background:${escapeHtml(cat.color || '#64748b')};"></span>${escapeHtml(cat.label)}</span>
              <span>${escapeHtml(entry.defaultUnit || 'db')}</span>
              <span><span class="store-dot" style="display:inline-block;margin-right:4px;background:${escapeHtml(store.color || '#64748b')};"></span>${escapeHtml(getStoreLabel(store))}</span>
              <span>${usage}× használva</span>
            </div>
          </li>
        `;
      })
      .join('');

    els.suggestionsList.hidden = false;
    els.inputName.setAttribute('aria-expanded', 'true');
    if (state.activeSuggestionIndex >= 0) {
      els.inputName.setAttribute(
        'aria-activedescendant',
        `suggestion-opt-${state.activeSuggestionIndex}`
      );
      const activeEl = els.suggestionsList.querySelector(
        `[data-suggestion-index="${state.activeSuggestionIndex}"]`
      );
      if (activeEl && typeof activeEl.scrollIntoView === 'function') {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    } else {
      els.inputName.removeAttribute('aria-activedescendant');
    }
  }

  function refreshSuggestions() {
    if (typeof Data.searchCatalogSuggestions !== 'function') {
      closeSuggestions();
      return;
    }
    const query = els.inputName.value;
    const matches = Data.searchCatalogSuggestions(query) || [];
    state.suggestions = matches;
    state.activeSuggestionIndex = matches.length > 0 ? 0 : -1;
    renderSuggestions();
  }

  function setStoreSelectValue(selectEl, storeId) {
    const candidate = storeId || ANY_STORE_ID;
    const hasOption = Array.from(selectEl.options).some((opt) => opt.value === candidate);
    selectEl.value = hasOption ? candidate : ANY_STORE_ID;
  }

  function applySuggestion(entry) {
    if (!entry) return;
    els.inputName.value = entry.name || '';
    if (entry.defaultCategory) {
      els.inputCategory.value = entry.defaultCategory;
    }
    if (entry.defaultUnit) {
      if (!els.inputUnit.querySelector(`option[value="${CSS.escape(entry.defaultUnit)}"]`)) {
        const opt = document.createElement('option');
        opt.value = entry.defaultUnit;
        opt.textContent = entry.defaultUnit;
        els.inputUnit.appendChild(opt);
      }
      els.inputUnit.value = entry.defaultUnit;
    }
    setStoreSelectValue(els.inputStore, entry.defaultStoreId);
    const lastPrice = Number(entry.lastPrice) || 0;
    els.inputPrice.value = lastPrice > 0 ? String(lastPrice) : '';

    closeSuggestions();
    els.inputQuantity.focus();
    els.inputQuantity.select();
  }

  // ---------- Item Modal ----------

  function setFormError(message) {
    if (!message) {
      els.formError.hidden = true;
      els.formError.textContent = '';
      return;
    }
    els.formError.textContent = message;
    els.formError.hidden = false;
  }

  function openItemModal(item = null) {
    populateStoreSelects();
    setFormError('');
    closeSuggestions();

    if (item) {
      state.editingItemId = item.id;
      els.modalTitle.textContent = 'Tétel szerkesztése';
      els.btnSaveItem.textContent = 'Mentés';
      els.inputId.value = item.id;
      els.inputName.value = item.name || '';
      els.inputQuantity.value = item.quantity != null ? String(item.quantity) : '1';
      els.inputUnit.value = item.unit || 'db';
      els.inputCategory.value = item.category || 'egyeb';
      setStoreSelectValue(els.inputStore, item.storeId);
      els.inputPrice.value = Number(item.estimatedPrice) > 0 ? String(item.estimatedPrice) : '';
    } else {
      state.editingItemId = null;
      els.modalTitle.textContent = 'Új tétel felvétele';
      els.btnSaveItem.textContent = 'Hozzáadás';
      els.itemForm.reset();
      els.inputId.value = '';
      els.inputQuantity.value = '1';
      els.inputUnit.value = Data.DEFAULT_UNITS?.[0] || 'db';
      els.inputCategory.value =
        state.category !== 'all' ? state.category : Data.DEFAULT_CATEGORIES?.[0]?.id || 'egyeb';
      els.inputStore.value = state.storeId !== 'all' ? state.storeId : ANY_STORE_ID;
    }

    openDialog(els.itemModal, els.inputName);
  }

  function closeItemModal() {
    closeSuggestions();
    state.editingItemId = null;
    setFormError('');
    closeDialog(els.itemModal);
  }

  function handleItemFormSubmit(event) {
    event.preventDefault();
    setFormError('');

    if (els.inputQuantity.validity && els.inputQuantity.validity.badInput) {
      setFormError('A mennyiséghez érvényes számot adj meg.');
      els.inputQuantity.focus();
      return;
    }

    if (els.inputPrice.validity && els.inputPrice.validity.badInput) {
      setFormError('A becsült árhoz érvényes számot adj meg.');
      els.inputPrice.focus();
      return;
    }

    const rawQty = els.inputQuantity.value.trim();
    const rawPrice = els.inputPrice.value.trim();

    const candidate = {
      listId: state.activeListId,
      name: els.inputName.value,
      quantity: rawQty === '' ? 1 : rawQty,
      unit: els.inputUnit.value,
      category: els.inputCategory.value,
      storeId: els.inputStore.value || ANY_STORE_ID,
      estimatedPrice: rawPrice === '' ? 0 : rawPrice
    };

    const validation = Data.validateItemInput(candidate, false);
    if (!validation.valid) {
      setFormError(validation.error || 'Kérlek, ellenőrizd a megadott adatokat.');
      if (validation.errors && validation.errors.name) {
        els.inputName.focus();
      } else if (validation.errors && validation.errors.quantity) {
        els.inputQuantity.focus();
      } else if (validation.errors && validation.errors.estimatedPrice) {
        els.inputPrice.focus();
      }
      return;
    }

    const payload = {
      listId: state.activeListId,
      name: validation.data.name,
      quantity: validation.data.quantity,
      unit: validation.data.unit,
      category: validation.data.category,
      storeId: validation.data.storeId || els.inputStore.value || ANY_STORE_ID,
      estimatedPrice: validation.data.estimatedPrice
    };

    const result = state.editingItemId
      ? Data.updateItem(state.editingItemId, payload)
      : Data.addItem(payload);

    if (!result || !result.ok) {
      setFormError((result && result.error) || 'Nem sikerült elmenteni a tételt.');
      return;
    }

    const wasEditing = Boolean(state.editingItemId);
    closeItemModal();
    render();
    showFeedback(wasEditing ? 'Tétel frissítve.' : 'Új tétel hozzáadva.');
  }

  // ---------- List Actions ----------

  function promptCreateList() {
    openPromptDialog({
      title: 'Új bevásárlólista',
      label: 'Lista neve',
      placeholder: 'pl. Heti nagybevásárlás',
      confirmText: 'Létrehozás',
      onSubmit: (name) => {
        const res = Data.createList(name);
        if (!res || !res.ok) {
          return (res && res.error) || 'Nem sikerült létrehozni a listát.';
        }
        render();
        showFeedback(`„${res.list ? res.list.name : name}” lista létrehozva.`);
        return null;
      }
    });
  }

  function handleListAction(action, id) {
    const list = Data.getListById(id);
    if (!list) return;

    if (action === 'open') {
      switchView('list', id);
      return;
    }

    if (action === 'rename') {
      openPromptDialog({
        title: 'Lista átnevezése',
        label: 'Új név',
        initialValue: list.name,
        confirmText: 'Mentés',
        onSubmit: (name) => {
          const res = Data.renameList(id, name);
          if (!res || !res.ok) {
            return (res && res.error) || 'Nem sikerült átnevezni a listát.';
          }
          render();
          showFeedback('Lista átnevezve.');
          return null;
        }
      });
      return;
    }

    if (action === 'duplicate') {
      const res = Data.duplicateList(id);
      if (!res || !res.ok) {
        showFeedback((res && res.error) || 'Nem sikerült lemásolni a listát.', { isError: true });
        return;
      }
      render();
      showFeedback('Lista lemásolva.');
      return;
    }

    if (action === 'archive') {
      const res = Data.archiveList(id);
      if (!res || !res.ok) {
        showFeedback((res && res.error) || 'Nem sikerült archiválni a listát.', { isError: true });
        return;
      }
      render();
      showFeedback(`„${list.name}” archiválva.`);
      return;
    }

    if (action === 'unarchive') {
      const res = Data.unarchiveList(id);
      if (!res || !res.ok) {
        showFeedback((res && res.error) || 'Nem sikerült visszaállítani a listát.', { isError: true });
        return;
      }
      render();
      showFeedback(`„${list.name}” visszaállítva.`);
      return;
    }

    if (action === 'delete') {
      const count = (Data.getItems(id) || []).length;
      openConfirmDialog({
        title: 'Lista törlése',
        message: `Biztosan törlöd a(z) „${list.name}” listát? A lista ${count} tételt tartalmaz. Ez a művelet nem vonható vissza.`,
        confirmText: 'Lista törlése',
        danger: true,
        onConfirm: () => {
          const res = Data.deleteList(id);
          if (!res || !res.ok) {
            showFeedback((res && res.error) || 'Nem sikerült törölni a listát.', { isError: true });
            return;
          }
          if (state.activeListId === id) {
            state.activeListId = null;
            if (state.view === 'list') {
              state.view = 'overview';
            }
          }
          render();
          showFeedback(`„${list.name}” törölve.`);
        }
      });
    }
  }

  // ---------- Store Modal & Actions ----------

  function openStoreModal(store = null) {
    els.storeFormError.hidden = true;
    els.storeFormError.textContent = '';

    if (store) {
      state.editingStoreId = store.id;
      els.storeModalTitle.textContent = 'Üzlet szerkesztése';
      els.storeIdInput.value = store.id;
      els.storeNameInput.value = getStoreLabel(store);
      els.storeColorInput.value = store.color || STORE_SWATCHES[0];
    } else {
      state.editingStoreId = null;
      els.storeModalTitle.textContent = 'Új üzlet felvétele';
      els.storeIdInput.value = '';
      els.storeNameInput.value = '';
      els.storeColorInput.value = STORE_SWATCHES[0];
    }
    renderStoreSwatches(els.storeColorInput.value);
    openDialog(els.storeModal, els.storeNameInput);
  }

  function handleStoreFormSubmit(event) {
    event.preventDefault();
    const name = els.storeNameInput.value.trim();
    const color = els.storeColorInput.value;
    if (!name) {
      els.storeFormError.textContent = 'Az üzlet neve nem lehet üres.';
      els.storeFormError.hidden = false;
      els.storeNameInput.focus();
      return;
    }

    const res = state.editingStoreId
      ? Data.updateStore(state.editingStoreId, { name, color })
      : Data.createStore({ name, color });

    if (!res || !res.ok) {
      els.storeFormError.textContent = (res && res.error) || 'Nem sikerült menteni az üzletet.';
      els.storeFormError.hidden = false;
      return;
    }

    populateStoreSelects();
    closeDialog(els.storeModal);
    render();
    showFeedback(state.editingStoreId ? 'Üzlet frissítve.' : 'Új üzlet hozzáadva.');
  }

  function handleStoreDelete(id) {
    const store = typeof Data.getStoreById === 'function' ? Data.getStoreById(id) : null;
    if (!store || isAnyStore(store)) return;
    const usage = typeof Data.getStoreUsageCount === 'function' ? Data.getStoreUsageCount(id) : 0;
    openConfirmDialog({
      title: 'Üzlet törlése',
      message: `Biztosan törlöd a(z) „${getStoreLabel(store)}” üzletet? Jelenleg ${usage} tételt érint — ezek a tételek „Bárhol” értéket kapnak.`,
      confirmText: 'Üzlet törlése',
      danger: true,
      onConfirm: () => {
        const res = Data.deleteStore(id);
        if (!res || !res.ok) {
          showFeedback((res && res.error) || 'Nem sikerült törölni az üzletet.', { isError: true });
          return;
        }
        if (state.storeId === id) {
          state.storeId = 'all';
        }
        populateStoreSelects();
        render();
        showFeedback(`„${getStoreLabel(store)}” törölve.`);
      }
    });
  }

  // ---------- Catalog Modal & Merge ----------

  function openCatalogModal(entry = null) {
    populateStoreSelects();
    els.catalogFormError.hidden = true;
    els.catalogFormError.textContent = '';

    if (entry) {
      state.editingCatalogId = entry.id;
      els.catalogModalTitle.textContent = 'Tételtörzs szerkesztése';
      els.catalogIdInput.value = entry.id;
      els.catalogNameInput.value = entry.name || '';
      els.catalogCategoryInput.value = entry.defaultCategory || 'egyeb';
      els.catalogUnitInput.value = entry.defaultUnit || 'db';
      setStoreSelectValue(els.catalogStoreInput, entry.defaultStoreId);
      els.catalogPriceInput.value = Number(entry.lastPrice) > 0 ? String(entry.lastPrice) : '';
    } else {
      state.editingCatalogId = null;
      els.catalogModalTitle.textContent = 'Új tételtörzs bejegyzés';
      els.catalogForm.reset();
      els.catalogIdInput.value = '';
      els.catalogCategoryInput.value = Data.DEFAULT_CATEGORIES?.[0]?.id || 'egyeb';
      els.catalogUnitInput.value = Data.DEFAULT_UNITS?.[0] || 'db';
      els.catalogStoreInput.value = ANY_STORE_ID;
    }

    openDialog(els.catalogModal, els.catalogNameInput);
  }

  function handleCatalogFormSubmit(event) {
    event.preventDefault();
    const name = els.catalogNameInput.value.trim();
    if (!name) {
      els.catalogFormError.textContent = 'A termék neve nem lehet üres.';
      els.catalogFormError.hidden = false;
      els.catalogNameInput.focus();
      return;
    }

    const rawPrice = els.catalogPriceInput.value.trim();
    const lastPrice =
      rawPrice === '' ? 0 : Number(rawPrice.replace(/[\s\u00a0]/g, '').replace(',', '.'));
    if (!Number.isFinite(lastPrice) || lastPrice < 0) {
      els.catalogFormError.textContent = 'Érvényes, 0 vagy annál nagyobb árat adj meg.';
      els.catalogFormError.hidden = false;
      els.catalogPriceInput.focus();
      return;
    }

    const payload = {
      name,
      defaultCategory: els.catalogCategoryInput.value,
      defaultUnit: els.catalogUnitInput.value,
      defaultStoreId: els.catalogStoreInput.value || ANY_STORE_ID,
      lastPrice
    };

    const res = state.editingCatalogId
      ? Data.updateCatalogEntry(state.editingCatalogId, payload)
      : Data.createCatalogEntry(payload);

    if (!res || !res.ok) {
      els.catalogFormError.textContent = (res && res.error) || 'Nem sikerült menteni a bejegyzést.';
      els.catalogFormError.hidden = false;
      return;
    }

    closeDialog(els.catalogModal);
    render();
    showFeedback(state.editingCatalogId ? 'Bejegyzés frissítve.' : 'Bejegyzés hozzáadva a tételtörzshöz.');
  }

  function openMergeModal() {
    const entries = Data.getCatalog({}) || [];
    if (entries.length < 2) {
      showFeedback('Összevonáshoz legalább 2 tételtörzs-bejegyzés szükséges.', { isError: true });
      return;
    }

    const options = entries
      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)}</option>`)
      .join('');
    els.mergeSource.innerHTML = options;
    els.mergeTarget.innerHTML = options;
    els.mergeSource.selectedIndex = 0;
    els.mergeTarget.selectedIndex = 1;
    els.mergeName.value = entries[1].name || '';
    els.mergeFormError.hidden = true;
    els.mergeFormError.textContent = '';

    openDialog(els.mergeModal, els.mergeSource);
  }

  function handleMergeSubmit(event) {
    event.preventDefault();
    const sourceId = els.mergeSource.value;
    const targetId = els.mergeTarget.value;
    const chosenName = els.mergeName.value.trim();

    if (!sourceId || !targetId || sourceId === targetId) {
      els.mergeFormError.textContent = 'Válassz két különböző bejegyzést az összevonáshoz.';
      els.mergeFormError.hidden = false;
      return;
    }
    if (!chosenName) {
      els.mergeFormError.textContent = 'A megmaradó név nem lehet üres.';
      els.mergeFormError.hidden = false;
      els.mergeName.focus();
      return;
    }

    const res = Data.mergeCatalogEntries(sourceId, targetId, chosenName);
    if (!res || !res.ok) {
      els.mergeFormError.textContent = (res && res.error) || 'Nem sikerült összevonni a bejegyzéseket.';
      els.mergeFormError.hidden = false;
      return;
    }

    closeDialog(els.mergeModal);
    render();
    showFeedback('Tételtörzs bejegyzések összevonva.');
  }

  // ---------- Event Binding ----------

  function updateSyncStatusUI(status) {
    if (!els.syncStatusBadge || !els.syncStatusText) return;
    const current =
      status ||
      (Data && typeof Data.getSyncStatus === 'function' ? Data.getSyncStatus() : null) || {
        state: 'idle',
        lastSyncedAt: null,
        error: null,
        backend: 'local'
      };

    const syncState = current.state || 'idle';
    const backend = current.backend === 'sqlite' ? 'sqlite' : 'local';

    if (els.brandSubtitle) {
      els.brandSubtitle.textContent =
        backend === 'sqlite' ? 'SQLite • Offline PWA' : 'Helyi tárhely • Offline PWA';
    }

    els.syncStatusBadge.classList.remove(
      'is-idle',
      'is-syncing',
      'is-synced',
      'is-offline',
      'is-error'
    );
    els.syncStatusBadge.classList.add(`is-${syncState}`);
    els.syncStatusBadge.setAttribute('aria-busy', String(syncState === 'syncing'));
    els.syncStatusBadge.disabled = syncState === 'syncing';

    let label = 'Helyi mód';
    let title = 'Kattints az azonnali szinkronizáláshoz';

    if (syncState === 'syncing') {
      label = 'Szinkronizálás...';
      title = 'Szinkronizálás a szerverrel folyamatban...';
    } else if (syncState === 'synced') {
      label = backend === 'sqlite' ? 'SQLite • Szinkronizálva' : 'Szinkronizálva';
      if (current.lastSyncedAt) {
        const dt = new Date(current.lastSyncedAt);
        const formatted = Number.isNaN(dt.getTime())
          ? String(current.lastSyncedAt)
          : dt.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        title = `Utoljára szinkronizálva: ${formatted} — kattints a frissítéshez`;
      }
    } else if (syncState === 'offline') {
      label = 'Offline • Helyi mód';
      title = 'Nincs kapcsolat a szerverrel. Kattints az újrapróbálkozáshoz';
    } else if (syncState === 'error') {
      label = 'Szinkron hiba';
      title = current.error
        ? `Szinkron hiba: ${current.error} — kattints az újrapróbálkozáshoz`
        : 'Hiba történt a szinkronizálás során. Kattints az újrapróbálkozáshoz';
    } else {
      label = backend === 'sqlite' ? 'SQLite • Kész' : 'Helyi mód';
    }

    els.syncStatusText.textContent = label;
    els.syncStatusBadge.title = title;
  }

  function bindEvents() {
    // Manual server sync trigger
    if (els.syncStatusBadge) {
      els.syncStatusBadge.addEventListener('click', () => {
        if (Data && typeof Data.syncNow === 'function') {
          Promise.resolve(Data.syncNow()).catch((err) => {
            showFeedback(
              `Szinkronizálási hiba: ${err && err.message ? err.message : 'ismeretlen hiba'}`,
              { isError: true }
            );
          });
        }
      });
    }
    // Sidebar nav
    els.navOverview.addEventListener('click', () => switchView('overview'));
    els.navMaintenance.addEventListener('click', () => switchView('maintenance'));
    els.btnBackToLists.addEventListener('click', () => switchView('overview'));
    els.btnOpenMaintenanceTop.addEventListener('click', () => switchView('maintenance'));
    els.btnNewListTop.addEventListener('click', promptCreateList);

    // Feedback / Undo
    els.btnFeedbackClose.addEventListener('click', hideFeedback);
    els.btnFeedbackUndo.addEventListener('click', () => {
      const fn = state.undoAction;
      hideFeedback();
      if (typeof fn === 'function') {
        fn();
      }
    });

    // Overview tabs & cards
    els.overviewTabActive.addEventListener('click', () => {
      state.overviewFilter = 'active';
      render();
    });
    els.overviewTabArchived.addEventListener('click', () => {
      state.overviewFilter = 'archived';
      render();
    });

    els.listsGrid.addEventListener('click', (event) => {
      const createBtn = event.target.closest('[data-action="create-list"]');
      if (createBtn) {
        promptCreateList();
        return;
      }

      const actionBtn = event.target.closest('[data-list-action]');
      if (actionBtn) {
        event.stopPropagation();
        handleListAction(actionBtn.dataset.listAction, actionBtn.dataset.id);
        return;
      }

      const openCard = event.target.closest('[data-list-open]');
      if (openCard) {
        switchView('list', openCard.dataset.listOpen);
      }
    });

    els.listsGrid.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.target.closest('[data-list-action]')) return;
      const openCard = event.target.closest('[data-list-open]');
      if (openCard) {
        event.preventDefault();
        switchView('list', openCard.dataset.listOpen);
      }
    });

    // List view filters
    els.statusFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-status]');
      if (!btn) return;
      state.status = btn.dataset.status || 'all';
      render();
    });

    els.categoryFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-category]');
      if (!btn) return;
      state.category = btn.dataset.category || 'all';
      render();
    });

    els.storeFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-store-filter]');
      if (!btn) return;
      state.storeId = btn.dataset.storeFilter || 'all';
      render();
    });

    els.groupByCategory.addEventListener('click', () => {
      state.groupMode = 'category';
      render();
    });
    els.groupByStore.addEventListener('click', () => {
      state.groupMode = 'store';
      render();
    });

    els.searchInput.addEventListener('input', () => {
      state.query = els.searchInput.value;
      render();
    });

    els.btnClearSearch.addEventListener('click', () => {
      state.query = '';
      els.searchInput.value = '';
      els.searchInput.focus();
      render();
    });

    els.btnOpenNew.addEventListener('click', () => openItemModal());

    els.btnEmptyAction.addEventListener('click', () => {
      if (els.btnEmptyAction.dataset.emptyAction === 'reset') {
        state.status = 'all';
        state.category = 'all';
        state.storeId = 'all';
        state.query = '';
        els.searchInput.value = '';
        render();
      } else {
        openItemModal();
      }
    });

    els.btnClearPurchased.addEventListener('click', () => {
      const listId = state.activeListId;
      const result = Data.clearPurchased(listId);
      if (!result || !result.ok) {
        showFeedback(
          (result && result.error) || 'Nem sikerült törölni a megvásárolt tételeket.',
          { isError: true }
        );
        return;
      }
      render();
      const removedItems = Array.isArray(result.removedItems) ? result.removedItems : [];
      const count = result.removedCount || removedItems.length;
      if (count > 0) {
        showFeedback(`${count} megvásárolt tétel törölve.`, {
          durationMs: UNDO_TIMEOUT_MS,
          undo:
            removedItems.length > 0 && typeof Data.restoreItems === 'function'
              ? () => {
                  const res = Data.restoreItems(removedItems);
                  if (res && res.ok) {
                    render();
                    showFeedback(`${count} tétel visszaállítva.`);
                  }
                }
              : null
        });
      }
    });

    els.itemsContainer.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const { action, id } = target.dataset;
      if (!id) return;

      if (action === 'toggle') {
        const result = Data.togglePurchased(id);
        if (!result || !result.ok) {
          showFeedback(
            (result && result.error) || 'Nem sikerült módosítani az állapotot.',
            { isError: true }
          );
          return;
        }
        render();
        return;
      }

      if (action === 'edit') {
        const item = state.items.find((entry) => entry.id === id);
        if (item) openItemModal(item);
        return;
      }

      if (action === 'delete') {
        const result = Data.deleteItem(id);
        if (!result || !result.ok) {
          showFeedback(
            (result && result.error) || 'Nem sikerült törölni a tételt.',
            { isError: true }
          );
          return;
        }
        const deletedItem = result.deleted;
        render();
        showFeedback(`„${deletedItem ? deletedItem.name : 'Tétel'}” törölve.`, {
          durationMs: UNDO_TIMEOUT_MS,
          undo:
            deletedItem && typeof Data.restoreItem === 'function'
              ? () => {
                  const res = Data.restoreItem(deletedItem);
                  if (res && res.ok) {
                    render();
                    showFeedback('Tétel visszaállítva.');
                  }
                }
              : null
        });
      }
    });

    // Maintenance events
    els.maintTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.maintTab = tab.dataset.maintTab || 'lists';
        render();
      });
    });

    els.btnMaintNewList.addEventListener('click', promptCreateList);
    els.btnMaintNewStore.addEventListener('click', () => openStoreModal());
    els.btnMaintNewCatalog.addEventListener('click', () => openCatalogModal());
    els.btnMaintMergeCatalog.addEventListener('click', openMergeModal);

    els.catalogSearchInput.addEventListener('input', () => {
      state.catalogQuery = els.catalogSearchInput.value;
      renderMaintenance();
    });

    els.maintListsContainer.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-maint-list-action]');
      if (!btn) return;
      handleListAction(btn.dataset.maintListAction, btn.dataset.id);
    });

    els.maintStoresContainer.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-store-action]');
      if (!btn) return;
      const { storeAction, id } = btn.dataset;
      if (storeAction === 'edit') {
        const store = typeof Data.getStoreById === 'function' ? Data.getStoreById(id) : null;
        if (store && !isAnyStore(store)) openStoreModal(store);
      } else if (storeAction === 'delete') {
        handleStoreDelete(id);
      }
    });

    els.maintCatalogContainer.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-catalog-action]');
      if (!btn) return;
      const { catalogAction, id } = btn.dataset;
      const entries = Data.getCatalog({}) || [];
      const entry = entries.find((e) => e.id === id);
      if (!entry) return;

      if (catalogAction === 'edit') {
        openCatalogModal(entry);
      } else if (catalogAction === 'delete') {
        openConfirmDialog({
          title: 'Tételtörzs-bejegyzés törlése',
          message: `Biztosan törlöd a(z) „${entry.name}” bejegyzést a tételtörzsből? A meglévő bevásárlólistákon szereplő tételek NEM törlődnek.`,
          confirmText: 'Bejegyzés törlése',
          danger: true,
          onConfirm: () => {
            const res = Data.deleteCatalogEntry(id);
            if (!res || !res.ok) {
              showFeedback(
                (res && res.error) || 'Nem sikerült törölni a bejegyzést.',
                { isError: true }
              );
              return;
            }
            render();
            showFeedback('Bejegyzés törölve a tételtörzsből.');
          }
        });
      }
    });

    // Item Modal & Autocomplete
    els.itemForm.addEventListener('submit', handleItemFormSubmit);
    els.btnCloseModal.addEventListener('click', closeItemModal);
    els.btnCancelModal.addEventListener('click', closeItemModal);
    els.itemModal.addEventListener('click', (event) => {
      if (event.target === els.itemModal) closeItemModal();
    });

    els.inputName.addEventListener('input', refreshSuggestions);
    els.inputName.addEventListener('focus', () => {
      if (els.inputName.value.trim().length > 0) {
        refreshSuggestions();
      }
    });
    els.inputName.addEventListener('blur', () => {
      setTimeout(closeSuggestions, 120);
    });
    els.inputName.addEventListener('keydown', (event) => {
      if (els.suggestionsList.hidden || !state.suggestions.length) return;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        state.activeSuggestionIndex =
          (state.activeSuggestionIndex + 1) % state.suggestions.length;
        renderSuggestions();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        state.activeSuggestionIndex =
          (state.activeSuggestionIndex - 1 + state.suggestions.length) %
          state.suggestions.length;
        renderSuggestions();
      } else if (event.key === 'Enter' && state.activeSuggestionIndex >= 0) {
        event.preventDefault();
        applySuggestion(state.suggestions[state.activeSuggestionIndex]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeSuggestions();
      }
    });

    els.suggestionsList.addEventListener('mousedown', (event) => {
      const option = event.target.closest('[data-suggestion-index]');
      if (!option) return;
      event.preventDefault();
      const idx = Number(option.dataset.suggestionIndex);
      if (Number.isInteger(idx) && state.suggestions[idx]) {
        applySuggestion(state.suggestions[idx]);
      }
    });

    // Confirm Modal
    els.btnCloseConfirmModal.addEventListener('click', () => closeDialog(els.confirmModal));
    els.btnCancelConfirm.addEventListener('click', () => closeDialog(els.confirmModal));
    els.confirmModal.addEventListener('click', (event) => {
      if (event.target === els.confirmModal) closeDialog(els.confirmModal);
    });
    els.confirmForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const cb = state.confirmCallback;
      if (state.confirmMode === 'prompt') {
        const value = els.confirmInput.value.trim();
        if (!value && !state.confirmAllowEmpty) {
          els.confirmError.textContent = 'A név nem lehet üres.';
          els.confirmError.hidden = false;
          els.confirmInput.focus();
          return;
        }
        const err = typeof cb === 'function' ? cb(value) : null;
        if (err) {
          els.confirmError.textContent = err;
          els.confirmError.hidden = false;
          els.confirmInput.focus();
          return;
        }
        closeDialog(els.confirmModal);
      } else {
        closeDialog(els.confirmModal);
        if (typeof cb === 'function') cb();
      }
    });

    // Store Modal
    els.storeForm.addEventListener('submit', handleStoreFormSubmit);
    els.btnCloseStoreModal.addEventListener('click', () => closeDialog(els.storeModal));
    els.btnCancelStore.addEventListener('click', () => closeDialog(els.storeModal));
    els.storeModal.addEventListener('click', (event) => {
      if (event.target === els.storeModal) closeDialog(els.storeModal);
    });
    els.storeColorInput.addEventListener('input', () => {
      renderStoreSwatches(els.storeColorInput.value);
    });
    els.storeColorSwatches.addEventListener('click', (event) => {
      const swatch = event.target.closest('[data-swatch-color]');
      if (!swatch) return;
      els.storeColorInput.value = swatch.dataset.swatchColor;
      renderStoreSwatches(swatch.dataset.swatchColor);
    });

    // Catalog Modal
    els.catalogForm.addEventListener('submit', handleCatalogFormSubmit);
    els.btnCloseCatalogModal.addEventListener('click', () => closeDialog(els.catalogModal));
    els.btnCancelCatalog.addEventListener('click', () => closeDialog(els.catalogModal));
    els.catalogModal.addEventListener('click', (event) => {
      if (event.target === els.catalogModal) closeDialog(els.catalogModal);
    });

    // Merge Modal
    els.mergeForm.addEventListener('submit', handleMergeSubmit);
    els.btnCloseMergeModal.addEventListener('click', () => closeDialog(els.mergeModal));
    els.btnCancelMerge.addEventListener('click', () => closeDialog(els.mergeModal));
    els.mergeModal.addEventListener('click', (event) => {
      if (event.target === els.mergeModal) closeDialog(els.mergeModal);
    });
    els.mergeTarget.addEventListener('change', () => {
      const opt = els.mergeTarget.options[els.mergeTarget.selectedIndex];
      if (opt) els.mergeName.value = opt.textContent || '';
    });

    // Global keyboard: Escape & Focus Trap
    document.addEventListener('keydown', (event) => {
      const openModal = getOpenModalElement();
      if (!openModal) return;

      if (event.key === 'Escape') {
        if (openModal === els.itemModal && !els.suggestionsList.hidden) {
          closeSuggestions();
          return;
        }
        if (openModal === els.itemModal) {
          closeItemModal();
        } else {
          closeDialog(openModal);
        }
        return;
      }

      if (event.key === 'Tab') {
        const focusables = Array.from(
          openModal.querySelectorAll(
            'button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  function init() {
    if (!Data) {
      showFeedback('Hiba: az adatmodul (js/data.js) nem töltődött be.', { isError: true });
      return;
    }

    populateSelects();
    bindEvents();
    render();

    if (typeof Data.onSyncStatusChange === 'function') {
      Data.onSyncStatusChange(updateSyncStatusUI);
    }

    if (typeof Data.onDataChange === 'function') {
      Data.onDataChange(() => {
        populateSelects();
        if (state.view === 'list' && state.activeListId && !Data.getListById(state.activeListId)) {
          state.view = 'overview';
          state.activeListId = null;
        }
        if (state.storeId !== 'all' && typeof Data.getStoreById === 'function' && !Data.getStoreById(state.storeId)) {
          state.storeId = 'all';
        }
        render();
      });
    }

    if (typeof Data.getSyncStatus === 'function') {
      updateSyncStatusUI(Data.getSyncStatus());
    }

    if (typeof Data.initServerSync === 'function') {
      Promise.resolve(Data.initServerSync()).catch((err) => {
        console.warn('Szerveres szinkron indítási hiba:', err);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
