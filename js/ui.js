(() => {
  'use strict';

  const Data = window.BevasarlolistaData;
  const I18N = window.BevasarlolistaI18N;

  function tr(key, params, fallback) {
    if (I18N && typeof I18N.t === 'function') {
      return I18N.t(key, params);
    }
    return fallback !== undefined ? fallback : key;
  }

  function getCategoryDisplayLabel(catOrId, fallbackLabel) {
    const id = typeof catOrId === 'string' ? catOrId : catOrId && catOrId.id;
    const fallback =
      fallbackLabel !== undefined
        ? fallbackLabel
        : typeof catOrId === 'object' && catOrId
          ? catOrId.label
          : id;
    if (I18N && typeof I18N.getCategoryLabel === 'function') {
      return I18N.getCategoryLabel(id, fallback);
    }
    return fallback || id || '';
  }

  function getCurrentCurrency() {
    if (I18N && typeof I18N.getCurrency === 'function') {
      return I18N.getCurrency();
    }
    return 'HUF';
  }

  function getCurrentLang() {
    if (I18N && typeof I18N.getLang === 'function') {
      return I18N.getLang();
    }
    return 'hu';
  }

  function updateItemPriceLabel() {
    if (!els.itemPriceLabel) return;
    const currency = getCurrentCurrency();
    const displayCurrency = getCurrentLang() === 'hu' && currency === 'HUF' ? 'Ft' : currency;
    els.itemPriceLabel.textContent = tr(
      'itemModal.priceLabel',
      { currency: displayCurrency },
      `Tétel becsült ára összesen (${displayCurrency})`
    );
  }

  function syncLocaleControls() {
    const lang = getCurrentLang();
    const currency = getCurrentCurrency();
    if (els.langButtons) {
      els.langButtons.forEach((btn) => {
        const active = btn.dataset.langChoice === lang;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
    if (els.currencySelect && els.currencySelect.value !== currency) {
      els.currencySelect.value = currency;
    }
    if (els.mobileCurrencySelect && els.mobileCurrencySelect.value !== currency) {
      els.mobileCurrencySelect.value = currency;
    }
    updateItemPriceLabel();
  }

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

  const UNDO_TIMEOUT_MS = 10000;
  const SORT_MODE_KEY = 'bevasarlolista_sort_mode_v1';
  const VALID_SORT_MODES = ['store_category', 'category', 'created'];
  const REMOTE_REFRESH_INTERVAL_MS = 12000;
  const NEWLY_ADDED_TTL_MS = 3000;

  function loadInitialSortMode() {
    try {
      const saved = window.localStorage.getItem(SORT_MODE_KEY);
      if (saved && VALID_SORT_MODES.includes(saved)) {
        return saved;
      }
    } catch (_) {
      // ignore storage errors
    }
    return window.innerWidth <= 768 ? 'store_category' : 'category';
  }

  function saveSortMode(mode) {
    try {
      window.localStorage.setItem(SORT_MODE_KEY, mode);
    } catch (_) {
      // ignore storage errors
    }
  }

  const state = {
    view: 'overview', // 'overview' | 'list' | 'maintenance'
    overviewFilter: 'active', // 'active' | 'archived'
    maintTab: 'lists', // 'lists' | 'stores' | 'catalog' | 'mcp'
    activeListId: null,
    items: [],
    status: 'all',
    category: 'all',
    storeId: 'all',
    query: '',
    groupMode: loadInitialSortMode(), // 'store_category' | 'category' | 'created'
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
    activeSuggestionIndex: -1,
    activeSheetOpen: false
  };

  let pendingRemoteRefresh = false;
  let remoteCheckInFlight = false;
  let remoteRefreshTimer = null;
  let pendingAddedItemIds = new Set();
  let pendingAddedListIds = new Set();
  const newlyAddedItemIds = new Set();
  const newlyAddedListIds = new Set();
  const newlyAddedTimers = new Map();

  const els = {
    // Sidebar / nav
    brandSubtitle: document.getElementById('brand-subtitle'),
    syncStatusBadge: document.getElementById('sync-status-badge'),
    syncStatusText: document.getElementById('sync-status-text'),
    langButtons: document.querySelectorAll('[data-lang-choice]'),
    currencySelect: document.getElementById('currency-select'),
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
    mobileStatRemaining: document.getElementById('mobile-stat-remaining'),
    mobileStatTotal: document.getElementById('mobile-stat-total'),
    mobileListFilters: document.getElementById('mobile-list-filters'),
    statPendingCount: document.getElementById('stat-pending-count'),
    statPendingHint: document.getElementById('stat-pending-hint'),
    statPurchasedCount: document.getElementById('stat-purchased-count'),
    statPurchasedHint: document.getElementById('stat-purchased-hint'),
    statPendingTotal: document.getElementById('stat-pending-total'),
    statTotalHint: document.getElementById('stat-total-hint'),
    listHeading: document.getElementById('list-heading'),
    listCount: document.getElementById('list-count'),
    groupByStoreCategory: document.getElementById('group-by-store-category'),
    groupByCategory: document.getElementById('group-by-category'),
    groupByCreated: document.getElementById('group-by-created'),
    btnClearPurchased: document.getElementById('btn-clear-purchased'),
    itemsContainer: document.getElementById('items-container'),
    emptyState: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDescription: document.getElementById('empty-description'),
    btnEmptyAction: document.getElementById('btn-empty-action'),

    // Mobile nav & sheets
    mobileNavOverview: document.getElementById('mobile-nav-overview'),
    mobileNavCatalog: document.getElementById('mobile-nav-catalog'),
    mobileNavStores: document.getElementById('mobile-nav-stores'),
    mobileNavSettings: document.getElementById('mobile-nav-settings'),
    mobileSettingsSheet: document.getElementById('mobile-settings-sheet'),
    btnCloseMobileSettings: document.getElementById('btn-close-mobile-settings'),
    mobileCurrencySelect: document.getElementById('mobile-currency-select'),
    mobileSyncStatusBadge: document.getElementById('mobile-sync-status-badge'),
    mobileSyncStatusText: document.getElementById('mobile-sync-status-text'),
    mobileBtnOpenMcp: document.getElementById('mobile-btn-open-mcp'),
    mobileBtnOpenHelp: document.getElementById('mobile-btn-open-help'),
    mobileVersionText: document.getElementById('mobile-version-text'),
    mobileBtnCheckUpdate: document.getElementById('mobile-btn-check-update'),
    mobileActionSheet: document.getElementById('mobile-action-sheet'),
    mobileActionSheetTitle: document.getElementById('mobile-action-sheet-title'),
    mobileActionSheetList: document.getElementById('mobile-action-sheet-list'),
    btnCloseActionSheet: document.getElementById('btn-close-action-sheet'),
    btnCheckUpdate: document.getElementById('btn-check-update'),
    sidebarVersionText: document.getElementById('sidebar-version-text'),
    appUpdateModal: document.getElementById('app-update-modal'),

    // Maintenance
    maintTabs: document.querySelectorAll('[data-maint-tab]'),
    maintPanelLists: document.getElementById('maint-panel-lists'),
    maintPanelStores: document.getElementById('maint-panel-stores'),
    maintPanelCatalog: document.getElementById('maint-panel-catalog'),
    maintPanelMcp: document.getElementById('maint-panel-mcp'),
    btnMaintNewList: document.getElementById('btn-maint-new-list'),
    btnMaintNewStore: document.getElementById('btn-maint-new-store'),
    btnMaintNewCatalog: document.getElementById('btn-maint-new-catalog'),
    btnMaintMergeCatalog: document.getElementById('btn-maint-merge-catalog'),
    btnClearCatalog: document.getElementById('btn-clear-catalog'),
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
    itemPriceLabel: document.getElementById('item-price-label'),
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
      name: id === ANY_STORE_ID ? tr('store.any', null, 'Bárhol') : id,
      label: id === ANY_STORE_ID ? tr('store.any', null, 'Bárhol') : id,
      color: '#64748b',
      isAnyStore: id === ANY_STORE_ID
    };
  }

  function getStoreLabel(meta) {
    if (I18N && typeof I18N.getStoreDisplayName === 'function') {
      return I18N.getStoreDisplayName(meta);
    }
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

  function isAnyBlockingOverlayOpen() {
    const updateModal = els.appUpdateModal || document.getElementById('app-update-modal');
    const helpModal = document.getElementById('help-modal');
    const mcpTokenModal = document.getElementById('mcp-token-modal');
    const modalOpen = [
      els.itemModal,
      els.confirmModal,
      els.storeModal,
      els.catalogModal,
      els.mergeModal,
      updateModal,
      helpModal,
      mcpTokenModal
    ].some((m) => m && !m.hidden);
    return modalOpen || Boolean(state.activeSheetOpen);
  }

  function updateModalBodyLock() {
    const anySheetOpen = [els.mobileSettingsSheet, els.mobileActionSheet].some(
      (s) => s && !s.hidden
    );
    state.activeSheetOpen = anySheetOpen;
    const anyOpen =
      [
        els.itemModal,
        els.confirmModal,
        els.storeModal,
        els.catalogModal,
        els.mergeModal
      ].some((m) => m && !m.hidden) || anySheetOpen;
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
    if (!isAnyBlockingOverlayOpen() && pendingRemoteRefresh) {
      flushPendingRemoteRefresh();
    }
  }

  function openMobileSettingsSheet() {
    if (!els.mobileSettingsSheet) return;
    if (els.mobileVersionText && els.sidebarVersionText) {
      els.mobileVersionText.textContent = els.sidebarVersionText.textContent;
    }
    syncLocaleControls();
    if (typeof Data.getSyncStatus === 'function') {
      updateSyncStatusUI(Data.getSyncStatus());
    }
    els.mobileSettingsSheet.hidden = false;
    updateModalBodyLock();
    updateMobileBottomNav();
  }

  function closeMobileSettingsSheet() {
    if (!els.mobileSettingsSheet || els.mobileSettingsSheet.hidden) return;
    els.mobileSettingsSheet.hidden = true;
    updateModalBodyLock();
    updateMobileBottomNav();
    if (!isAnyBlockingOverlayOpen() && pendingRemoteRefresh) {
      flushPendingRemoteRefresh();
    }
  }

  function openActionSheet(title, actions) {
    if (!els.mobileActionSheet || !els.mobileActionSheetList) return;
    els.mobileActionSheetTitle.textContent = title || tr('item.moreActionsAria', null, 'Műveletek');
    els.mobileActionSheetList.innerHTML = '';
    actions.forEach((act) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mobile-action-btn${act.danger ? ' is-danger' : ''}`;
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        closeActionSheet();
        if (typeof act.onClick === 'function') act.onClick();
      });
      els.mobileActionSheetList.appendChild(btn);
    });
    els.mobileActionSheet.hidden = false;
    updateModalBodyLock();
  }

  function closeActionSheet() {
    if (!els.mobileActionSheet || els.mobileActionSheet.hidden) return;
    els.mobileActionSheet.hidden = true;
    updateModalBodyLock();
    if (!isAnyBlockingOverlayOpen() && pendingRemoteRefresh) {
      flushPendingRemoteRefresh();
    }
  }

  function markNewlyAddedIds(itemIds, listIds) {
    const markSet = (targetSet, prefix, ids) => {
      if (!Array.isArray(ids)) return;
      ids.forEach((id) => {
        if (!id) return;
        const key = `${prefix}:${id}`;
        targetSet.add(id);
        if (newlyAddedTimers.has(key)) {
          clearTimeout(newlyAddedTimers.get(key));
        }
        newlyAddedTimers.set(
          key,
          setTimeout(() => {
            targetSet.delete(id);
            newlyAddedTimers.delete(key);
            document
              .querySelectorAll(
                prefix === 'item'
                  ? `.item-card[data-id="${CSS.escape(id)}"]`
                  : `.list-card[data-list-open="${CSS.escape(id)}"]`
              )
              .forEach((el) => el.classList.remove('is-newly-added'));
          }, NEWLY_ADDED_TTL_MS)
        );
      });
    };
    markSet(newlyAddedItemIds, 'item', itemIds);
    markSet(newlyAddedListIds, 'list', listIds);
  }

  function showRemoteRefreshToast(addedItemCount, addedListCount) {
    if (addedItemCount > 0 && addedListCount > 0) {
      showFeedback(
        tr(
          'sync.remoteAddedBoth',
          { lists: addedListCount, items: addedItemCount },
          `${addedListCount} új lista és ${addedItemCount} új tétel érkezett.`
        ),
        { durationMs: 3400 }
      );
    } else if (addedItemCount > 0) {
      showFeedback(
        tr(
          'sync.remoteAddedItems',
          { count: addedItemCount },
          `${addedItemCount} új tétel érkezett a listára.`
        ),
        { durationMs: 3400 }
      );
    } else if (addedListCount > 0) {
      showFeedback(
        tr(
          'sync.remoteAddedLists',
          { count: addedListCount },
          `${addedListCount} új lista érkezett.`
        ),
        { durationMs: 3400 }
      );
    }
  }

  function applyRemoteRefreshWithScroll(addedItemIds, addedListIds) {
    const savedScrollY = window.scrollY || 0;
    populateSelects();
    if (state.view === 'list' && state.activeListId && !Data.getListById(state.activeListId)) {
      state.view = 'overview';
      state.activeListId = null;
    }
    if (state.storeId !== 'all' && typeof Data.getStoreById === 'function' && !Data.getStoreById(state.storeId)) {
      state.storeId = 'all';
    }
    markNewlyAddedIds(addedItemIds, addedListIds);
    render();
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedScrollY, behavior: 'auto' });
    });
    showRemoteRefreshToast(addedItemIds.length, addedListIds.length);
  }

  function flushPendingRemoteRefresh() {
    if (!pendingRemoteRefresh || isAnyBlockingOverlayOpen()) return;
    pendingRemoteRefresh = false;
    const itemIds = Array.from(pendingAddedItemIds);
    const listIds = Array.from(pendingAddedListIds);
    pendingAddedItemIds.clear();
    pendingAddedListIds.clear();
    applyRemoteRefreshWithScroll(itemIds, listIds);
  }

  async function runRemoteRevisionCheck() {
    if (!Data || typeof Data.checkRemoteRevision !== 'function') return;
    if (document.visibilityState !== 'visible') return;
    if (remoteCheckInFlight) return;
    remoteCheckInFlight = true;
    try {
      const res = await Data.checkRemoteRevision({ skipNotify: true });
      if (!res || res.offline || res.ok === false) return;
      const addedItemIds = Array.isArray(res.addedItemIds) ? res.addedItemIds : [];
      const addedListIds = Array.isArray(res.addedListIds) ? res.addedListIds : [];
      const hasChanges = Boolean(res.changed || res.updated || addedItemIds.length > 0 || addedListIds.length > 0);
      if (!hasChanges) return;

      if (isAnyBlockingOverlayOpen()) {
        pendingRemoteRefresh = true;
        addedItemIds.forEach((id) => pendingAddedItemIds.add(id));
        addedListIds.forEach((id) => pendingAddedListIds.add(id));
        return;
      }

      applyRemoteRefreshWithScroll(addedItemIds, addedListIds);
    } catch (_) {
      // Offline or transient error: keep current known list intact
    } finally {
      remoteCheckInFlight = false;
    }
  }

  function openConfirmDialog({
    title = tr('confirmModal.title', null, 'Megerősítés'),
    message = '',
    confirmText = tr('action.delete', null, 'Törlés'),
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
    title = tr('confirmModal.nameTitle', null, 'Név megadása'),
    message = '',
    label = tr('confirmModal.nameLabel', null, 'Név'),
    initialValue = '',
    placeholder = '',
    confirmText = tr('action.save', null, 'Mentés'),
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
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(getCategoryDisplayLabel(c))}</option>`)
      .join('');
    const prevItemCat = els.inputCategory.value;
    const prevCatalogCat = els.catalogCategoryInput.value;
    els.inputCategory.innerHTML = catOptions;
    els.catalogCategoryInput.innerHTML = catOptions;
    if (prevItemCat && els.inputCategory.querySelector(`option[value="${CSS.escape(prevItemCat)}"]`)) {
      els.inputCategory.value = prevItemCat;
    }
    if (prevCatalogCat && els.catalogCategoryInput.querySelector(`option[value="${CSS.escape(prevCatalogCat)}"]`)) {
      els.catalogCategoryInput.value = prevCatalogCat;
    }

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

    const fallbackOption = `<option value="${escapeHtml(ANY_STORE_ID)}">${escapeHtml(tr('store.any', null, 'Bárhol'))}</option>`;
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
        aria-label="${escapeHtml(tr('storeModal.swatchAriaLabel', { color }, `Szín kiválasztása: ${color}`))}"
      ></button>`;
    }).join('');
  }

  // ---------- View Navigation ----------

  function switchView(view, listId = null) {
    if (view === 'list' && listId) {
      const list = Data.getListById(listId);
      if (!list) {
        showFeedback(tr('feedback.listNotFound', null, 'A kiválasztott lista nem található.'), { isError: true });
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

  function updateMobileBottomNav() {
    if (!els.mobileNavOverview) return;
    const settingsOpen = els.mobileSettingsSheet && !els.mobileSettingsSheet.hidden;
    const isOverview = !settingsOpen && (state.view === 'overview' || state.view === 'list');
    const isCatalog = !settingsOpen && state.view === 'maintenance' && state.maintTab === 'catalog';
    const isStores = !settingsOpen && state.view === 'maintenance' && state.maintTab === 'stores';

    els.mobileNavOverview.classList.toggle('is-active', isOverview);
    els.mobileNavOverview.setAttribute('aria-current', isOverview ? 'page' : 'false');
    els.mobileNavCatalog.classList.toggle('is-active', isCatalog);
    els.mobileNavCatalog.setAttribute('aria-current', isCatalog ? 'page' : 'false');
    els.mobileNavStores.classList.toggle('is-active', isStores);
    els.mobileNavStores.setAttribute('aria-current', isStores ? 'page' : 'false');
    els.mobileNavSettings.classList.toggle('is-active', Boolean(settingsOpen));
    els.mobileNavSettings.setAttribute('aria-expanded', String(Boolean(settingsOpen)));
  }

  function updateChrome() {
    const allLists = Data.getListSummaries({ includeArchived: true }) || [];
    const activeCount = allLists.filter((l) => !l.archived).length;
    els.navListsCount.textContent = String(activeCount);

    els.navOverview.classList.toggle('is-active', state.view === 'overview' || state.view === 'list');
    els.navMaintenance.classList.toggle('is-active', state.view === 'maintenance');
    els.navOverview.setAttribute('aria-current', state.view === 'overview' ? 'page' : 'false');
    els.navMaintenance.setAttribute('aria-current', state.view === 'maintenance' ? 'page' : 'false');
    updateMobileBottomNav();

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
      els.topbarTitle.textContent = tr('topbar.listsTitle', null, 'Bevásárlólisták');
      els.topbarSubtitle.textContent =
        state.overviewFilter === 'archived'
          ? tr('topbar.listsSubtitleArchived', null, 'Archivált listák áttekintése és visszaállítása')
          : tr('topbar.listsSubtitleActive', null, 'Válassz egy listát, vagy hozz létre újat');
    } else if (state.view === 'list') {
      const list = Data.getListById(state.activeListId);
      els.btnBackToLists.hidden = false;
      els.topbarSearchWrap.hidden = false;
      els.btnOpenNew.hidden = false;
      els.btnNewListTop.hidden = true;
      els.btnOpenMaintenanceTop.hidden = false;
      els.topbarTitle.textContent = list ? list.name : tr('app.title', null, 'Bevásárlólista');
      const viewLabel = getActiveViewLabel();
      els.topbarSubtitle.textContent = state.query.trim()
        ? tr('topbar.searchSuffix', { view: viewLabel, query: state.query.trim() }, `${viewLabel} • keresés: „${state.query.trim()}”`)
        : viewLabel;
    } else {
      els.btnBackToLists.hidden = false;
      els.topbarSearchWrap.hidden = true;
      els.btnOpenNew.hidden = true;
      els.btnNewListTop.hidden = true;
      els.btnOpenMaintenanceTop.hidden = true;
      els.topbarTitle.textContent = tr('topbar.maintenanceTitle', null, 'Karbantartás');
      els.topbarSubtitle.textContent = tr('topbar.maintenanceSubtitle', null, 'Listák, üzletek és a tételtörzs kezelése');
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

      const isNewlyAdded = newlyAddedListIds.has(list.id);

      return `
        <article
          class="list-card${isArchived ? ' is-archived' : ''}${isNewlyAdded ? ' is-newly-added' : ''}"
          data-list-open="${escapeHtml(list.id)}"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(tr('overview.openAriaLabel', { name: list.name }, `${list.name} lista megnyitása`))}"
        >
          <div class="list-card-header">
            <h3 class="list-card-title">${escapeHtml(list.name)}</h3>
            <div class="list-card-header-right">
              ${isArchived ? `<span class="archived-badge">${escapeHtml(tr('overview.archivedBadge', null, 'Archivált'))}</span>` : ''}
              <button
                type="button"
                class="list-card-more-btn"
                data-list-action="more"
                data-id="${escapeHtml(list.id)}"
                aria-label="${escapeHtml(tr('list.moreActionsAria', null, 'Lista műveletei'))}"
              >⋯</button>
            </div>
          </div>

          <div class="list-card-compact-meta">
            <span class="list-card-compact-count">${pendingCount}/${totalCount}</span>
            <span class="list-card-compact-total">${escapeHtml(Data.formatPrice(pendingTotal))}</span>
          </div>

          <div class="list-card-stats">
            <div class="list-card-stat">
              <span>${escapeHtml(tr('overview.statTotal', null, 'Összes'))}</span>
              <strong>${totalCount}</strong>
            </div>
            <div class="list-card-stat">
              <span>${escapeHtml(tr('overview.statRemaining', null, 'Hátralévő'))}</span>
              <strong>${pendingCount}</strong>
            </div>
            <div class="list-card-stat">
              <span>${escapeHtml(tr('overview.statPurchased', null, 'Megvásárolt'))}</span>
              <strong>${purchasedCount}</strong>
            </div>
          </div>

          <div class="list-card-total-row">
            <span class="list-card-total-label">${escapeHtml(tr('overview.estimatedTotal', null, 'Becsült végösszeg'))}</span>
            <span class="list-card-total-value">${escapeHtml(Data.formatPrice(pendingTotal))}</span>
          </div>

          <div class="list-card-dates">
            <span>${escapeHtml(tr('overview.createdAt', { date: safeFormatDate(list.createdAt) }, `Létrehozva: ${safeFormatDate(list.createdAt)}`))}</span>
            <span>${escapeHtml(tr('overview.updatedAt', { date: safeFormatDate(list.updatedAt || list.createdAt) }, `Módosítva: ${safeFormatDate(list.updatedAt || list.createdAt)}`))}</span>
          </div>

          <div class="list-card-actions">
            <button type="button" class="card-btn" data-list-action="rename" data-id="${escapeHtml(list.id)}">
              ${escapeHtml(tr('action.rename', null, 'Átnevezés'))}
            </button>
            <button type="button" class="card-btn" data-list-action="duplicate" data-id="${escapeHtml(list.id)}">
              ${escapeHtml(tr('action.duplicate', null, 'Másolás'))}
            </button>
            <button
              type="button"
              class="card-btn"
              data-list-action="${isArchived ? 'unarchive' : 'archive'}"
              data-id="${escapeHtml(list.id)}"
            >
              ${escapeHtml(isArchived ? tr('action.unarchive', null, 'Visszaállítás') : tr('action.archive', null, 'Archiválás'))}
            </button>
            <button type="button" class="card-btn card-btn--danger" data-list-action="delete" data-id="${escapeHtml(list.id)}">
              ${escapeHtml(tr('action.delete', null, 'Törlés'))}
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
          <span class="list-card-new-title">${escapeHtml(tr('overview.newListCardTitle', null, '+ Új lista'))}</span>
          <span class="list-card-new-desc">${escapeHtml(tr('overview.newListCardDesc', null, 'Hozz létre egy új bevásárlólistát'))}</span>
        </button>
      `);
      if (shownLists.length === 0) {
        els.overviewEmpty.hidden = false;
        els.overviewEmptyTitle.textContent = tr(
          'overview.emptyActiveTitle',
          null,
          'Még nincs aktív bevásárlólistád'
        );
        els.overviewEmptyDesc.textContent = tr(
          'overview.emptyActiveDesc',
          null,
          'Kattints az „+ Új lista” kártyára vagy a fejlécben lévő gombra az első listád létrehozásához.'
        );
      } else {
        els.overviewEmpty.hidden = true;
      }
    } else {
      els.overviewEmpty.hidden = shownLists.length > 0;
      els.overviewEmptyTitle.textContent = tr('overview.emptyArchivedTitle', null, 'Nincs archivált lista');
      els.overviewEmptyDesc.textContent = tr(
        'overview.emptyArchivedDesc',
        null,
        'Az archivált listák itt jelennek meg, és bármikor visszaállíthatók.'
      );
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
          ${escapeHtml(tr('filter.allCategories', null, 'Összes kategória'))}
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
            ${escapeHtml(getCategoryDisplayLabel(cat))}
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
          ${escapeHtml(tr('filter.allStores', null, 'Összes üzlet'))}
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
        ? tr('list.statPendingHintAllDone', null, 'Minden tétel a kosárban')
        : tr('list.statPendingHintOfTotal', { total: summary.totalCount }, `Összesen ${summary.totalCount} tételből`);

    els.statPurchasedHint.textContent =
      summary.purchasedCount === 0
        ? tr('list.statPurchasedHintNone', null, 'Még nincs bepipált tétel')
        : tr('list.statPurchasedHintValue', { total: Data.formatPrice(summary.purchasedTotal) }, `${Data.formatPrice(summary.purchasedTotal)} értékben`);

    els.statTotalHint.textContent =
      summary.purchasedCount > 0
        ? tr('list.statTotalHintGrand', { total: grandFormatted }, `Teljes lista: ${grandFormatted}`)
        : tr('list.statTotalHintOnlyPending', null, 'Csak a megvásárolandó tételekre');

    els.sidebarPendingCount.textContent = tr('filter.itemCount', { count: summary.pendingCount }, `${summary.pendingCount} tétel`);
    els.sidebarPurchasedCount.textContent = tr('filter.itemCount', { count: summary.purchasedCount }, `${summary.purchasedCount} tétel`);
    els.sidebarPendingTotal.textContent = pendingFormatted;
    if (els.mobileStatRemaining) {
      els.mobileStatRemaining.textContent = tr(
        'list.groupRemaining',
        { count: summary.pendingCount },
        `Hátralévő: ${summary.pendingCount} tétel`
      );
    }
    if (els.mobileStatTotal) {
      els.mobileStatTotal.textContent = pendingFormatted;
    }
    els.btnClearPurchased.hidden = summary.purchasedCount === 0;
  }

  function renderMobileListFilters(items) {
    if (!els.mobileListFilters) return;
    const chips = [];
    const statusOptions = [
      { id: 'all', label: tr('filter.all', null, 'Összes') },
      { id: 'pending', label: tr('filter.pending', null, 'Megvásárolandó') },
      { id: 'purchased', label: tr('filter.purchased', null, 'Megvásárolt') }
    ];
    statusOptions.forEach((opt) => {
      const active = state.status === opt.id;
      chips.push(
        `<button type="button" class="mobile-chip${active ? ' is-active' : ''}" data-mobile-status="${opt.id}" aria-pressed="${active}">${escapeHtml(opt.label)}</button>`
      );
    });

    const stores = typeof Data.getStores === 'function' ? Data.getStores() : [];
    const counts = getStoreCounts(items);
    const activeStores = stores.filter((s) => (counts[s.id] || 0) > 0 || state.storeId === s.id);
    if (activeStores.length > 0) {
      const allActive = state.storeId === 'all';
      chips.push(`<span class="mobile-chip-sep" aria-hidden="true"></span>`);
      chips.push(
        `<button type="button" class="mobile-chip${allActive ? ' is-active' : ''}" data-mobile-store="all" aria-pressed="${allActive}">${escapeHtml(tr('filter.allStores', null, 'Összes üzlet'))}</button>`
      );
      activeStores.forEach((store) => {
        const active = state.storeId === store.id;
        chips.push(
          `<button type="button" class="mobile-chip${active ? ' is-active' : ''}" data-mobile-store="${escapeHtml(store.id)}" aria-pressed="${active}">` +
            `<span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>` +
            `${escapeHtml(getStoreLabel(store))}` +
          `</button>`
        );
      });
    }

    els.mobileListFilters.innerHTML = chips.join('');
  }

  function getActiveViewLabel() {
    const statusMap = {
      all: tr('list.viewAll', null, 'Összes tétel'),
      pending: tr('list.viewPending', null, 'Megvásárolandó tételek'),
      purchased: tr('list.viewPurchased', null, 'Megvásárolt tételek')
    };
    const parts = [statusMap[state.status] || tr('list.headingDefault', null, 'Tételek')];
    if (state.category !== 'all') {
      const cat = Data.getCategoryMeta(state.category);
      parts.push(getCategoryDisplayLabel(cat));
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
    const priceText = priceValue > 0 ? Data.formatPrice(priceValue) : tr('list.noPrice', null, 'Nincs ár megadva');
    const isPurchased = Boolean(item.purchased);
    const anyStoreFlag = isAnyStore(store);
    const isNewlyAdded = newlyAddedItemIds.has(item.id);
    const priceDisplayMobile = priceValue > 0 ? Data.formatPrice(priceValue) : '';

    return `
      <article class="item-card${isPurchased ? ' is-purchased' : ''}${isNewlyAdded ? ' is-newly-added' : ''}" data-id="${escapeHtml(item.id)}">
        <div class="item-card-header">
          <button
            type="button"
            class="item-toggle"
            data-action="toggle"
            data-id="${escapeHtml(item.id)}"
            aria-pressed="${isPurchased}"
            aria-label="${escapeHtml(isPurchased ? tr('list.toggleToPendingAria', null, 'Visszaállítás megvásárolandónak') : tr('list.toggleToPurchasedAria', null, 'Megjelölés megvásároltként'))}"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m5 12 5 5L20 7" />
            </svg>
          </button>

          <div class="item-main">
            <h3 class="item-name">${escapeHtml(item.name)}</h3>
            <div class="item-badges">
              <span class="item-qty-inline">${escapeHtml(qty)} ${escapeHtml(unit)}</span>
              <span class="category-badge item-category-chip">
                <span class="cat-dot" style="background: ${escapeHtml(cat.color || '#64748b')};" aria-hidden="true"></span>
                ${escapeHtml(getCategoryDisplayLabel(cat))}
              </span>
              <span class="store-badge${anyStoreFlag ? ' is-any' : ''}">
                <span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>
                ${escapeHtml(storeLabel)}
              </span>
              <span class="status-badge ${isPurchased ? 'status-badge--purchased' : 'status-badge--pending'}">
                ${escapeHtml(isPurchased ? tr('list.statusPurchased', null, 'Megvásárolva') : tr('list.statusPending', null, 'Várakozik'))}
              </span>
            </div>
          </div>

          <div class="item-row-right">
            <span class="item-price-mobile${priceValue > 0 ? '' : ' is-empty'}">${escapeHtml(priceDisplayMobile)}</span>
            <button
              type="button"
              class="item-more-btn"
              data-action="more"
              data-id="${escapeHtml(item.id)}"
              aria-label="${escapeHtml(tr('item.moreActionsAria', null, 'Tétel műveletei'))}"
            >⋯</button>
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
            ${escapeHtml(isPurchased ? tr('action.restorePending', null, 'Visszaállít') : tr('action.markPurchased', null, 'Megvásárolva'))}
          </button>

          <div class="item-action-group">
            <button type="button" class="card-btn" data-action="edit" data-id="${escapeHtml(item.id)}">
              ${escapeHtml(tr('action.edit', null, 'Szerkesztés'))}
            </button>
            <button type="button" class="card-btn card-btn--danger" data-action="delete" data-id="${escapeHtml(item.id)}">
              ${escapeHtml(tr('action.delete', null, 'Törlés'))}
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
      els.emptyTitle.textContent = tr('list.emptyTitle', null, 'Ez a bevásárlólista még üres');
      els.emptyDescription.textContent = tr(
        'list.emptyDesc',
        null,
        'Vedd fel az első tételt, és máris követheted a kategóriákat, üzleteket és a becsült végösszeget.'
      );
      els.btnEmptyAction.textContent = tr('list.emptyAddBtn', null, '+ Új tétel felvétele');
      els.btnEmptyAction.dataset.emptyAction = 'add';
    } else if (hasFilters) {
      els.emptyTitle.textContent = tr('list.emptyFilteredTitle', null, 'Nincs a szűrésnek megfelelő tétel');
      els.emptyDescription.textContent = tr(
        'list.emptyFilteredDesc',
        null,
        'Próbálj más keresőkifejezést, vagy állítsd vissza az aktív szűrőket.'
      );
      els.btnEmptyAction.textContent = tr('list.emptyResetBtn', null, 'Szűrők törlése');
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
    renderMobileListFilters(state.items);
    updateSummary(summary);

    const viewLabel = getActiveViewLabel();
    els.listHeading.textContent = viewLabel;
    els.listCount.textContent = tr('list.resultCount', { count: filtered.length }, `${filtered.length} találat`);
    els.btnClearSearch.hidden = state.query.length === 0;

    const isStoreCategory = state.groupMode === 'store_category';
    const isCategoryMode = state.groupMode === 'category';
    const isCreatedMode = state.groupMode === 'created';

    if (els.groupByStoreCategory) {
      els.groupByStoreCategory.classList.toggle('is-active', isStoreCategory);
      els.groupByStoreCategory.setAttribute('aria-pressed', String(isStoreCategory));
    }
    if (els.groupByCategory) {
      els.groupByCategory.classList.toggle('is-active', isCategoryMode);
      els.groupByCategory.setAttribute('aria-pressed', String(isCategoryMode));
    }
    if (els.groupByCreated) {
      els.groupByCreated.classList.toggle('is-active', isCreatedMode);
      els.groupByCreated.setAttribute('aria-pressed', String(isCreatedMode));
    }

    els.itemsContainer.dataset.groupMode = state.groupMode;

    if (filtered.length > 0) {
      const groups = Data.groupItems(filtered, state.groupMode) || [];
      els.itemsContainer.hidden = false;
      els.itemsContainer.innerHTML = groups
        .map((group) => {
          const isAny = Boolean(group.isAnyStore || group.key === ANY_STORE_ID);
          let groupLabel = group.label || '';
          if (isCategoryMode) {
            groupLabel = getCategoryDisplayLabel(group.key, group.label);
          } else if (isStoreCategory && isAny) {
            groupLabel = tr('store.any', null, 'Bárhol');
          } else if (isCreatedMode && !groupLabel) {
            groupLabel = tr('list.groupCreated', null, 'Felvétel sorrendje');
          }
          const dotClass = isCategoryMode ? 'cat-dot' : 'store-dot';
          return `
            <section class="group-section">
              <header class="group-header${isAny && isStoreCategory ? ' is-any-store' : ''}">
                <div class="group-header-title">
                  <span class="${dotClass}" style="background: ${escapeHtml(group.color || '#64748b')};" aria-hidden="true"></span>
                  <span>${escapeHtml(groupLabel)}</span>
                </div>
                <div class="group-header-meta">
                  <span>${escapeHtml(tr('list.groupRemaining', { count: group.pendingCount ?? 0 }, `Hátralévő: ${group.pendingCount ?? 0} tétel`))}</span>
                  <span class="group-header-total">${escapeHtml(Data.formatPrice(group.pendingTotal ?? 0))}</span>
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
    if (els.maintPanelMcp) {
      els.maintPanelMcp.hidden = state.maintTab !== 'mcp';
    }

    if (state.maintTab === 'mcp') {
      if (window.BevasarlolistaMCP && typeof window.BevasarlolistaMCP.load === 'function') {
        window.BevasarlolistaMCP.load();
      }
      return;
    }

    if (state.maintTab === 'lists') {
      const lists = Data.getListSummaries({ includeArchived: true }) || [];
      if (lists.length === 0) {
        els.maintListsContainer.innerHTML =
          `<div class="empty-state"><p class="empty-description">${escapeHtml(tr('maint.listsEmpty', null, 'Még nincs létrehozott lista.'))}</p></div>`;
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
                  ${isArchived ? `<span class="archived-badge">${escapeHtml(tr('overview.archivedBadge', null, 'Archivált'))}</span>` : ''}
                </div>
                <div class="maint-row-meta">
                  <span>${escapeHtml(tr('filter.itemCount', { count: list.totalCount ?? 0 }, `${list.totalCount ?? 0} tétel`))}</span>
                  <span>${escapeHtml(tr('maint.listsRowRemaining', { count: list.pendingCount ?? 0 }, `Hátralévő: ${list.pendingCount ?? 0}`))}</span>
                  <span>${escapeHtml(tr('maint.listsRowEstimated', { total: Data.formatPrice(list.pendingTotal ?? 0) }, `Becsült: ${Data.formatPrice(list.pendingTotal ?? 0)}`))}</span>
                  <span>${escapeHtml(tr('maint.listsRowUpdated', { date: safeFormatDate(list.updatedAt || list.createdAt) }, `Módosítva: ${safeFormatDate(list.updatedAt || list.createdAt)}`))}</span>
                </div>
              </div>
              <div class="maint-row-actions">
                <button type="button" class="card-btn" data-maint-list-action="open" data-id="${escapeHtml(list.id)}">${escapeHtml(tr('action.open', null, 'Megnyitás'))}</button>
                <button type="button" class="card-btn" data-maint-list-action="rename" data-id="${escapeHtml(list.id)}">${escapeHtml(tr('action.rename', null, 'Átnevezés'))}</button>
                <button type="button" class="card-btn" data-maint-list-action="duplicate" data-id="${escapeHtml(list.id)}">${escapeHtml(tr('action.duplicate', null, 'Másolás'))}</button>
                <button type="button" class="card-btn" data-maint-list-action="${isArchived ? 'unarchive' : 'archive'}" data-id="${escapeHtml(list.id)}">
                  ${escapeHtml(isArchived ? tr('action.unarchive', null, 'Visszaállítás') : tr('action.archive', null, 'Archiválás'))}
                </button>
                <button type="button" class="card-btn card-btn--danger" data-maint-list-action="delete" data-id="${escapeHtml(list.id)}">${escapeHtml(tr('action.delete', null, 'Törlés'))}</button>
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
                  ${sys ? `<span class="system-badge">${escapeHtml(tr('maint.systemBadge', null, 'Rendszerérték'))}</span>` : ''}
                </div>
                <div class="maint-row-meta">
                  <span>${escapeHtml(tr('maint.storeUsage', { count: usage }, `Használatban: ${usage} tételen`))}</span>
                </div>
              </div>
              <div class="maint-row-actions">
                ${
                  sys
                    ? ''
                    : `
                  <button type="button" class="card-btn" data-store-action="edit" data-id="${escapeHtml(store.id)}">${escapeHtml(tr('action.edit', null, 'Szerkesztés'))}</button>
                  <button type="button" class="card-btn card-btn--danger" data-store-action="delete" data-id="${escapeHtml(store.id)}">${escapeHtml(tr('action.delete', null, 'Törlés'))}</button>
                `
                }
              </div>
            </div>
          `;
        })
        .join('');
    } else if (state.maintTab === 'catalog') {
      const allEntries = Data.getCatalog({}) || [];
      const totalCount = allEntries.length;
      const entries = Data.getCatalog({ query: state.catalogQuery }) || [];
      els.btnMaintMergeCatalog.disabled = totalCount < 2;
      if (els.btnClearCatalog) {
        els.btnClearCatalog.hidden = totalCount === 0;
      }

      if (entries.length === 0) {
        const emptyMessage =
          state.catalogQuery.trim() === ''
            ? tr('maint.catalogEmpty', null, 'Még nincs bejegyzés a tételtörzsben.')
            : tr('maint.catalogNoMatch', null, 'Nincs találat.');
        els.maintCatalogContainer.innerHTML =
          `<div class="empty-state"><p class="empty-description">${escapeHtml(emptyMessage)}</p></div>`;
        return;
      }

      els.maintCatalogContainer.innerHTML = entries
        .map((entry) => {
          const cat = Data.getCategoryMeta(entry.defaultCategory);
          const store = getStoreMetaSafe(entry.defaultStoreId || ANY_STORE_ID);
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
                    ${escapeHtml(getCategoryDisplayLabel(cat))}
                  </span>
                  <span class="store-badge${isAnyStore(store) ? ' is-any' : ''}">
                    <span class="store-dot" style="background: ${escapeHtml(store.color || '#64748b')};" aria-hidden="true"></span>
                    ${escapeHtml(getStoreLabel(store))}
                  </span>
                  <span>${escapeHtml(tr('maint.catalogDefaultUnit', { unit: entry.defaultUnit || 'db' }, `Alap egység: ${entry.defaultUnit || 'db'}`))}</span>
                  <span>${escapeHtml(tr('maint.catalogUsedCount', { count: usage }, `Használva: ${usage}×`))}</span>
                </div>
              </div>
              <div class="maint-row-actions">
                <button type="button" class="card-btn" data-catalog-action="edit" data-id="${escapeHtml(entry.id)}">${escapeHtml(tr('action.edit', null, 'Szerkesztés'))}</button>
                <button type="button" class="card-btn card-btn--danger" data-catalog-action="delete" data-id="${escapeHtml(entry.id)}">${escapeHtml(tr('action.delete', null, 'Törlés'))}</button>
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
            </div>
            <div class="suggestion-meta">
              <span><span class="cat-dot" style="display:inline-block;margin-right:4px;background:${escapeHtml(cat.color || '#64748b')};"></span>${escapeHtml(getCategoryDisplayLabel(cat))}</span>
              <span>${escapeHtml(entry.defaultUnit || 'db')}</span>
              <span><span class="store-dot" style="display:inline-block;margin-right:4px;background:${escapeHtml(store.color || '#64748b')};"></span>${escapeHtml(getStoreLabel(store))}</span>
              <span>${escapeHtml(tr('maint.suggestionUsedCount', { count: usage }, `${usage}× használva`))}</span>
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

  function ensureSelectHasOption(selectEl, value) {
    if (!selectEl) return;
    const normalized = value == null ? '' : String(value).trim();
    if (!normalized) {
      return;
    }
    const hasOption = Array.from(selectEl.options).some((opt) => opt.value === normalized);
    if (!hasOption) {
      const opt = document.createElement('option');
      opt.value = normalized;
      opt.textContent = normalized;
      selectEl.appendChild(opt);
    }
    selectEl.value = normalized;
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
      ensureSelectHasOption(els.inputUnit, entry.defaultUnit);
    }
    setStoreSelectValue(els.inputStore, entry.defaultStoreId);
    els.inputPrice.value = '';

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
    updateItemPriceLabel();
    setFormError('');
    closeSuggestions();

    if (item) {
      state.editingItemId = item.id;
      els.modalTitle.textContent = tr('itemModal.editTitle', null, 'Tétel szerkesztése');
      els.btnSaveItem.textContent = tr('action.save', null, 'Mentés');
      els.inputId.value = item.id;
      els.inputName.value = item.name || '';
      els.inputQuantity.value = item.quantity != null ? String(item.quantity) : '1';
      ensureSelectHasOption(els.inputUnit, item.unit || 'db');
      els.inputCategory.value = item.category || 'egyeb';
      setStoreSelectValue(els.inputStore, item.storeId);
      els.inputPrice.value = Number(item.estimatedPrice) > 0 ? String(item.estimatedPrice) : '';
    } else {
      state.editingItemId = null;
      els.modalTitle.textContent = tr('itemModal.newTitle', null, 'Új tétel felvétele');
      els.btnSaveItem.textContent = tr('action.add', null, 'Hozzáadás');
      els.itemForm.reset();
      els.inputId.value = '';
      els.inputQuantity.value = '1';
      ensureSelectHasOption(els.inputUnit, Data.DEFAULT_UNITS?.[0] || 'db');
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
      setFormError(tr('itemModal.errBadQuantity', null, 'A mennyiséghez érvényes számot adj meg.'));
      els.inputQuantity.focus();
      return;
    }

    if (els.inputPrice.validity && els.inputPrice.validity.badInput) {
      setFormError(tr('itemModal.errBadPrice', null, 'A becsült árhoz érvényes számot adj meg.'));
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
      setFormError(validation.error || tr('itemModal.errValidation', null, 'Kérlek, ellenőrizd a megadott adatokat.'));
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
      setFormError((result && result.error) || tr('itemModal.errSave', null, 'Nem sikerült elmenteni a tételt.'));
      return;
    }

    const wasEditing = Boolean(state.editingItemId);
    closeItemModal();
    render();
    showFeedback(wasEditing ? tr('feedback.itemUpdated', null, 'Tétel frissítve.') : tr('feedback.itemAdded', null, 'Új tétel hozzáadva.'));
  }

  // ---------- List Actions ----------

  function promptCreateList() {
    openPromptDialog({
      title: tr('confirmModal.newListTitle', null, 'Új bevásárlólista'),
      label: tr('confirmModal.newListLabel', null, 'Lista neve'),
      placeholder: tr('confirmModal.newListPlaceholder', null, 'pl. Heti nagybevásárlás'),
      confirmText: tr('action.create', null, 'Létrehozás'),
      onSubmit: (name) => {
        const res = Data.createList(name);
        if (!res || !res.ok) {
          return (res && res.error) || tr('err.createList', null, 'Nem sikerült létrehozni a listát.');
        }
        render();
        showFeedback(tr('feedback.listCreated', { name: res.list ? res.list.name : name }, `„${res.list ? res.list.name : name}” lista létrehozva.`));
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
        title: tr('confirmModal.renameListTitle', null, 'Lista átnevezése'),
        label: tr('confirmModal.renameListLabel', null, 'Új név'),
        initialValue: list.name,
        confirmText: tr('action.save', null, 'Mentés'),
        onSubmit: (name) => {
          const res = Data.renameList(id, name);
          if (!res || !res.ok) {
            return (res && res.error) || tr('err.renameList', null, 'Nem sikerült átnevezni a listát.');
          }
          render();
          showFeedback(tr('feedback.listRenamed', null, 'Lista átnevezve.'));
          return null;
        }
      });
      return;
    }

    if (action === 'duplicate') {
      const res = Data.duplicateList(id);
      if (!res || !res.ok) {
        showFeedback((res && res.error) || tr('err.duplicateList', null, 'Nem sikerült lemásolni a listát.'), { isError: true });
        return;
      }
      render();
      showFeedback(tr('feedback.listDuplicated', null, 'Lista lemásolva.'));
      return;
    }

    if (action === 'archive') {
      const res = Data.archiveList(id);
      if (!res || !res.ok) {
        showFeedback((res && res.error) || tr('err.archiveList', null, 'Nem sikerült archiválni a listát.'), { isError: true });
        return;
      }
      render();
      showFeedback(tr('feedback.listArchived', { name: list.name }, `„${list.name}” archiválva.`));
      return;
    }

    if (action === 'unarchive') {
      const res = Data.unarchiveList(id);
      if (!res || !res.ok) {
        showFeedback((res && res.error) || tr('err.unarchiveList', null, 'Nem sikerült visszaállítani a listát.'), { isError: true });
        return;
      }
      render();
      showFeedback(tr('feedback.listUnarchived', { name: list.name }, `„${list.name}” visszaállítva.`));
      return;
    }

    if (action === 'delete') {
      const count = (Data.getItems(id) || []).length;
      openConfirmDialog({
        title: tr('confirmModal.deleteListTitle', null, 'Lista törlése'),
        message: tr(
          'confirmModal.deleteListMsg',
          { name: list.name, count },
          `Biztosan törlöd a(z) „${list.name}” listát? A lista ${count} tételt tartalmaz. Ez a művelet nem vonható vissza.`
        ),
        confirmText: tr('confirmModal.deleteListBtn', null, 'Lista törlése'),
        danger: true,
        onConfirm: () => {
          const res = Data.deleteList(id);
          if (!res || !res.ok) {
            showFeedback((res && res.error) || tr('err.deleteList', null, 'Nem sikerült törölni a listát.'), { isError: true });
            return;
          }
          if (state.activeListId === id) {
            state.activeListId = null;
            if (state.view === 'list') {
              state.view = 'overview';
            }
          }
          render();
          showFeedback(tr('feedback.listDeleted', { name: list.name }, `„${list.name}” törölve.`));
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
      els.storeModalTitle.textContent = tr('storeModal.editTitle', null, 'Üzlet szerkesztése');
      els.storeIdInput.value = store.id;
      els.storeNameInput.value = getStoreLabel(store);
      els.storeColorInput.value = store.color || STORE_SWATCHES[0];
    } else {
      state.editingStoreId = null;
      els.storeModalTitle.textContent = tr('storeModal.newTitle', null, 'Új üzlet felvétele');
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
      els.storeFormError.textContent = tr('storeModal.errEmptyName', null, 'Az üzlet neve nem lehet üres.');
      els.storeFormError.hidden = false;
      els.storeNameInput.focus();
      return;
    }

    const res = state.editingStoreId
      ? Data.updateStore(state.editingStoreId, { name, color })
      : Data.createStore({ name, color });

    if (!res || !res.ok) {
      els.storeFormError.textContent = (res && res.error) || tr('storeModal.errSave', null, 'Nem sikerült menteni az üzletet.');
      els.storeFormError.hidden = false;
      return;
    }

    populateStoreSelects();
    closeDialog(els.storeModal);
    render();
    showFeedback(state.editingStoreId ? tr('feedback.storeUpdated', null, 'Üzlet frissítve.') : tr('feedback.storeAdded', null, 'Új üzlet hozzáadva.'));
  }

  function handleStoreDelete(id) {
    const store = typeof Data.getStoreById === 'function' ? Data.getStoreById(id) : null;
    if (!store || isAnyStore(store)) return;
    const usage = typeof Data.getStoreUsageCount === 'function' ? Data.getStoreUsageCount(id) : 0;
    openConfirmDialog({
      title: tr('confirmModal.deleteStoreTitle', null, 'Üzlet törlése'),
      message: tr(
        'confirmModal.deleteStoreMsg',
        { name: getStoreLabel(store), count: usage },
        `Biztosan törlöd a(z) „${getStoreLabel(store)}” üzletet? Jelenleg ${usage} tételt érint — ezek a tételek „Bárhol” értéket kapnak.`
      ),
      confirmText: tr('confirmModal.deleteStoreBtn', null, 'Üzlet törlése'),
      danger: true,
      onConfirm: () => {
        const res = Data.deleteStore(id);
        if (!res || !res.ok) {
          showFeedback((res && res.error) || tr('err.deleteStore', null, 'Nem sikerült törölni az üzletet.'), { isError: true });
          return;
        }
        if (state.storeId === id) {
          state.storeId = 'all';
        }
        populateStoreSelects();
        render();
        showFeedback(tr('feedback.storeDeleted', { name: getStoreLabel(store) }, `„${getStoreLabel(store)}” törölve.`));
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
      els.catalogModalTitle.textContent = tr('catalogModal.editTitle', null, 'Tételtörzs szerkesztése');
      els.catalogIdInput.value = entry.id;
      els.catalogNameInput.value = entry.name || '';
      els.catalogCategoryInput.value = entry.defaultCategory || 'egyeb';
      ensureSelectHasOption(els.catalogUnitInput, entry.defaultUnit || 'db');
      setStoreSelectValue(els.catalogStoreInput, entry.defaultStoreId);
    } else {
      state.editingCatalogId = null;
      els.catalogModalTitle.textContent = tr('catalogModal.newTitle', null, 'Új tételtörzs bejegyzés');
      els.catalogForm.reset();
      els.catalogIdInput.value = '';
      els.catalogCategoryInput.value = Data.DEFAULT_CATEGORIES?.[0]?.id || 'egyeb';
      ensureSelectHasOption(els.catalogUnitInput, Data.DEFAULT_UNITS?.[0] || 'db');
      els.catalogStoreInput.value = ANY_STORE_ID;
    }

    openDialog(els.catalogModal, els.catalogNameInput);
  }

  function handleCatalogFormSubmit(event) {
    event.preventDefault();
    const name = els.catalogNameInput.value.trim();
    if (!name) {
      els.catalogFormError.textContent = tr('catalogModal.errEmptyName', null, 'A termék neve nem lehet üres.');
      els.catalogFormError.hidden = false;
      els.catalogNameInput.focus();
      return;
    }

    const payload = {
      name,
      defaultCategory: els.catalogCategoryInput.value,
      defaultUnit: els.catalogUnitInput.value,
      defaultStoreId: els.catalogStoreInput.value || ANY_STORE_ID
    };

    const res = state.editingCatalogId
      ? Data.updateCatalogEntry(state.editingCatalogId, payload)
      : Data.createCatalogEntry(payload);

    if (!res || !res.ok) {
      els.catalogFormError.textContent = (res && res.error) || tr('catalogModal.errSave', null, 'Nem sikerült menteni a bejegyzést.');
      els.catalogFormError.hidden = false;
      return;
    }

    closeDialog(els.catalogModal);
    render();
    showFeedback(
      state.editingCatalogId
        ? tr('feedback.catalogUpdated', null, 'Bejegyzés frissítve.')
        : tr('feedback.catalogAdded', null, 'Bejegyzés hozzáadva a tételtörzshöz.')
    );
  }

  function openMergeModal() {
    const entries = Data.getCatalog({}) || [];
    if (entries.length < 2) {
      showFeedback(tr('feedback.catalogMergeMin', null, 'Összevonáshoz legalább 2 tételtörzs-bejegyzés szükséges.'), { isError: true });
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
      els.mergeFormError.textContent = tr('mergeModal.errDifferent', null, 'Válassz két különböző bejegyzést az összevonáshoz.');
      els.mergeFormError.hidden = false;
      return;
    }
    if (!chosenName) {
      els.mergeFormError.textContent = tr('mergeModal.errEmptyName', null, 'A megmaradó név nem lehet üres.');
      els.mergeFormError.hidden = false;
      els.mergeName.focus();
      return;
    }

    const res = Data.mergeCatalogEntries(sourceId, targetId, chosenName);
    if (!res || !res.ok) {
      els.mergeFormError.textContent = (res && res.error) || tr('mergeModal.errMerge', null, 'Nem sikerült összevonni a bejegyzéseket.');
      els.mergeFormError.hidden = false;
      return;
    }

    closeDialog(els.mergeModal);
    render();
    showFeedback(tr('feedback.catalogMerged', null, 'Tételtörzs bejegyzések összevonva.'));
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
        backend === 'sqlite'
          ? tr('app.brandSubtitleSqlite', null, 'SQLite • Offline PWA')
          : tr('app.brandSubtitleLocal', null, 'Helyi tárhely • Offline PWA');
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

    let label = tr('sync.localMode', null, 'Helyi mód');
    let title = tr('sync.titleIdle', null, 'Kattints az azonnali szinkronizáláshoz');

    if (syncState === 'syncing') {
      label = tr('sync.syncing', null, 'Szinkronizálás...');
      title = tr('sync.titleSyncing', null, 'Szinkronizálás a szerverrel folyamatban...');
    } else if (syncState === 'synced') {
      label =
        backend === 'sqlite'
          ? tr('sync.sqliteSynced', null, 'SQLite • Szinkronizálva')
          : tr('sync.synced', null, 'Szinkronizálva');
      if (current.lastSyncedAt) {
        const dt = new Date(current.lastSyncedAt);
        const formatted = Number.isNaN(dt.getTime())
          ? String(current.lastSyncedAt)
          : I18N && typeof I18N.formatTime === 'function'
            ? I18N.formatTime(dt)
            : dt.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        title = tr(
          'sync.titleSyncedAt',
          { time: formatted },
          `Utoljára szinkronizálva: ${formatted} — kattints a frissítéshez`
        );
      }
    } else if (syncState === 'offline') {
      label = tr('sync.offline', null, 'Offline • Helyi mód');
      title = tr('sync.titleOffline', null, 'Nincs kapcsolat a szerverrel. Kattints az újrapróbálkozáshoz');
    } else if (syncState === 'error') {
      label = tr('sync.error', null, 'Szinkron hiba');
      title = current.error
        ? tr(
            'sync.titleError',
            { error: current.error },
            `Szinkron hiba: ${current.error} — kattints az újrapróbálkozáshoz`
          )
        : tr(
            'sync.titleErrorGeneric',
            null,
            'Hiba történt a szinkronizálás során. Kattints az újrapróbálkozáshoz'
          );
    } else {
      label =
        backend === 'sqlite'
          ? tr('sync.sqliteReady', null, 'SQLite • Kész')
          : tr('sync.localMode', null, 'Helyi mód');
    }

    els.syncStatusText.textContent = label;
    els.syncStatusBadge.title = title;

    if (els.mobileSyncStatusBadge && els.mobileSyncStatusText) {
      els.mobileSyncStatusBadge.classList.remove(
        'is-idle',
        'is-syncing',
        'is-synced',
        'is-offline',
        'is-error'
      );
      els.mobileSyncStatusBadge.classList.add(`is-${syncState}`);
      els.mobileSyncStatusBadge.setAttribute('aria-busy', String(syncState === 'syncing'));
      els.mobileSyncStatusBadge.disabled = syncState === 'syncing';
      els.mobileSyncStatusText.textContent = label;
      els.mobileSyncStatusBadge.title = title;
    }
  }

  function bindEvents() {
    // Language & currency switcher
    if (els.langButtons) {
      els.langButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextLang = btn.dataset.langChoice;
          if (!I18N || !nextLang) return;
          I18N.setLang(nextLang);
        });
      });
    }
    if (els.currencySelect) {
      els.currencySelect.addEventListener('change', () => {
        if (!I18N) return;
        I18N.setCurrency(els.currencySelect.value);
      });
    }
    if (els.mobileCurrencySelect) {
      els.mobileCurrencySelect.addEventListener('change', () => {
        if (!I18N) return;
        I18N.setCurrency(els.mobileCurrencySelect.value);
      });
    }

    // Manual server sync trigger
    const triggerManualSync = () => {
      if (Data && typeof Data.syncNow === 'function') {
        Promise.resolve(Data.syncNow()).catch((err) => {
          showFeedback(
            tr(
              'sync.feedbackError',
              { error: err && err.message ? err.message : tr('sync.unknownError', null, 'ismeretlen hiba') },
              `Szinkronizálási hiba: ${err && err.message ? err.message : 'ismeretlen hiba'}`
            ),
            { isError: true }
          );
        });
      }
    };
    if (els.syncStatusBadge) {
      els.syncStatusBadge.addEventListener('click', triggerManualSync);
    }
    if (els.mobileSyncStatusBadge) {
      els.mobileSyncStatusBadge.addEventListener('click', triggerManualSync);
    }

    // Mobile bottom navigation
    if (els.mobileNavOverview) {
      els.mobileNavOverview.addEventListener('click', () => {
        closeMobileSettingsSheet();
        switchView('overview');
      });
    }
    if (els.mobileNavCatalog) {
      els.mobileNavCatalog.addEventListener('click', () => {
        closeMobileSettingsSheet();
        state.maintTab = 'catalog';
        switchView('maintenance');
      });
    }
    if (els.mobileNavStores) {
      els.mobileNavStores.addEventListener('click', () => {
        closeMobileSettingsSheet();
        state.maintTab = 'stores';
        switchView('maintenance');
      });
    }
    if (els.mobileNavSettings) {
      els.mobileNavSettings.addEventListener('click', () => {
        if (els.mobileSettingsSheet && !els.mobileSettingsSheet.hidden) {
          closeMobileSettingsSheet();
        } else {
          openMobileSettingsSheet();
        }
      });
    }

    // Mobile settings sheet actions
    if (els.btnCloseMobileSettings) {
      els.btnCloseMobileSettings.addEventListener('click', closeMobileSettingsSheet);
    }
    if (els.mobileSettingsSheet) {
      els.mobileSettingsSheet.addEventListener('click', (event) => {
        if (event.target === els.mobileSettingsSheet) closeMobileSettingsSheet();
      });
    }
    if (els.mobileBtnOpenMcp) {
      els.mobileBtnOpenMcp.addEventListener('click', () => {
        closeMobileSettingsSheet();
        state.maintTab = 'mcp';
        switchView('maintenance');
      });
    }
    if (els.mobileBtnOpenHelp) {
      els.mobileBtnOpenHelp.addEventListener('click', () => {
        closeMobileSettingsSheet();
        const helpBtn = document.getElementById('btn-open-help');
        if (helpBtn) helpBtn.click();
      });
    }
    if (els.mobileBtnCheckUpdate) {
      els.mobileBtnCheckUpdate.addEventListener('click', () => {
        closeMobileSettingsSheet();
        if (els.btnCheckUpdate) els.btnCheckUpdate.click();
      });
    }

    // Mobile action sheet
    if (els.btnCloseActionSheet) {
      els.btnCloseActionSheet.addEventListener('click', closeActionSheet);
    }
    if (els.mobileActionSheet) {
      els.mobileActionSheet.addEventListener('click', (event) => {
        if (event.target === els.mobileActionSheet) closeActionSheet();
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
        const act = actionBtn.dataset.listAction;
        const listId = actionBtn.dataset.id;
        if (act === 'more') {
          const list = Data.getListById(listId);
          if (!list) return;
          const isArchived = Boolean(list.archived);
          openActionSheet(list.name, [
            { label: tr('action.rename', null, 'Átnevezés'), onClick: () => handleListAction('rename', listId) },
            { label: tr('action.duplicate', null, 'Másolás'), onClick: () => handleListAction('duplicate', listId) },
            {
              label: isArchived ? tr('action.unarchive', null, 'Visszaállítás') : tr('action.archive', null, 'Archiválás'),
              onClick: () => handleListAction(isArchived ? 'unarchive' : 'archive', listId)
            },
            { label: tr('action.delete', null, 'Törlés'), danger: true, onClick: () => handleListAction('delete', listId) }
          ]);
          return;
        }
        handleListAction(act, listId);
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

    if (els.mobileListFilters) {
      els.mobileListFilters.addEventListener('click', (event) => {
        const statusBtn = event.target.closest('[data-mobile-status]');
        if (statusBtn) {
          state.status = statusBtn.dataset.mobileStatus || 'all';
          render();
          return;
        }
        const storeBtn = event.target.closest('[data-mobile-store]');
        if (storeBtn) {
          state.storeId = storeBtn.dataset.mobileStore || 'all';
          render();
        }
      });
    }

    const setGroupMode = (mode) => {
      if (!VALID_SORT_MODES.includes(mode)) return;
      state.groupMode = mode;
      saveSortMode(mode);
      render();
    };

    if (els.groupByStoreCategory) {
      els.groupByStoreCategory.addEventListener('click', () => setGroupMode('store_category'));
    }
    if (els.groupByCategory) {
      els.groupByCategory.addEventListener('click', () => setGroupMode('category'));
    }
    if (els.groupByCreated) {
      els.groupByCreated.addEventListener('click', () => setGroupMode('created'));
    }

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
          (result && result.error) || tr('err.clearPurchased', null, 'Nem sikerült törölni a megvásárolt tételeket.'),
          { isError: true }
        );
        return;
      }
      render();
      const removedItems = Array.isArray(result.removedItems) ? result.removedItems : [];
      const count = result.removedCount || removedItems.length;
      if (count > 0) {
        showFeedback(tr('feedback.purchasedCleared', { count }, `${count} megvásárolt tétel törölve.`), {
          durationMs: UNDO_TIMEOUT_MS,
          undo:
            removedItems.length > 0 && typeof Data.restoreItems === 'function'
              ? () => {
                  const res = Data.restoreItems(removedItems);
                  if (res && res.ok) {
                    render();
                    showFeedback(tr('feedback.itemsRestored', { count }, `${count} tétel visszaállítva.`));
                  }
                }
              : null
        });
      }
    });

    els.itemsContainer.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) {
        // Mobilon a sor fő részére koppintva is kipipálható
        if (window.innerWidth <= 768) {
          const card = event.target.closest('.item-card[data-id]');
          if (card && !event.target.closest('button, a, input, select')) {
            const id = card.dataset.id;
            const result = Data.togglePurchased(id);
            if (result && result.ok) {
              render();
            } else if (result && result.error) {
              showFeedback(result.error, { isError: true });
            }
          }
        }
        return;
      }
      const { action, id } = target.dataset;
      if (!id) return;

      if (action === 'more') {
        const item = state.items.find((entry) => entry.id === id);
        if (!item) return;
        openActionSheet(item.name, [
          {
            label: tr('action.edit', null, 'Szerkesztés'),
            onClick: () => openItemModal(item)
          },
          {
            label: tr('action.delete', null, 'Törlés'),
            danger: true,
            onClick: () => {
              const delBtn = els.itemsContainer.querySelector(
                `[data-action="delete"][data-id="${CSS.escape(id)}"]`
              );
              if (delBtn) {
                delBtn.click();
              }
            }
          }
        ]);
        return;
      }

      if (action === 'toggle') {
        const result = Data.togglePurchased(id);
        if (!result || !result.ok) {
          showFeedback(
            (result && result.error) || tr('err.toggleStatus', null, 'Nem sikerült módosítani az állapotot.'),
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
            (result && result.error) || tr('err.deleteItem', null, 'Nem sikerült törölni a tételt.'),
            { isError: true }
          );
          return;
        }
        const deletedItem = result.deleted;
        render();
        showFeedback(
          tr(
            'feedback.itemDeleted',
            { name: deletedItem ? deletedItem.name : tr('list.headingDefault', null, 'Tétel') },
            `„${deletedItem ? deletedItem.name : 'Tétel'}” törölve.`
          ),
          {
            durationMs: UNDO_TIMEOUT_MS,
            undo:
              deletedItem && typeof Data.restoreItem === 'function'
                ? () => {
                    const res = Data.restoreItem(deletedItem);
                    if (res && res.ok) {
                      render();
                      showFeedback(tr('feedback.itemRestored', null, 'Tétel visszaállítva.'));
                    }
                  }
                : null
          }
        );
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
    if (els.btnClearCatalog) {
      els.btnClearCatalog.addEventListener('click', () => {
        const allEntries = Data.getCatalog({}) || [];
        const totalCount = allEntries.length;
        if (totalCount === 0) return;

        openConfirmDialog({
          title: tr('confirmModal.clearCatalogTitle', null, 'Tételtörzs ürítése'),
          message: tr(
            'confirmModal.clearCatalogMsg',
            { count: totalCount },
            `Biztosan törlöd a tételtörzs mind a(z) ${totalCount} bejegyzését? Ez csak a tételtörzset üríti, a listák és a listákon lévő tételek nem törlődnek.`
          ),
          confirmText: tr('confirmModal.clearCatalogBtn', null, 'Tételtörzs ürítése'),
          danger: true,
          onConfirm: () => {
            if (typeof Data.clearCatalog !== 'function') {
              showFeedback(tr('feedback.catalogClearUnavailable', null, 'A tételtörzs ürítése jelenleg nem érhető el.'), { isError: true });
              return;
            }
            const res = Data.clearCatalog();
            if (!res || !res.ok) {
              showFeedback(
                (res && res.error) || tr('err.clearCatalog', null, 'Nem sikerült kiüríteni a tételtörzset.'),
                { isError: true }
              );
              return;
            }
            const removedCount =
              typeof res.removedCount === 'number' ? res.removedCount : totalCount;
            render();
            showFeedback(tr('feedback.catalogCleared', { count: removedCount }, `Tételtörzs kiürítve (${removedCount} bejegyzés).`));
          }
        });
      });
    }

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
          title: tr('confirmModal.deleteCatalogTitle', null, 'Tételtörzs-bejegyzés törlése'),
          message: tr(
            'confirmModal.deleteCatalogMsg',
            { name: entry.name },
            `Biztosan törlöd a(z) „${entry.name}” bejegyzést a tételtörzsből? A meglévő bevásárlólistákon szereplő tételek NEM törlődnek.`
          ),
          confirmText: tr('confirmModal.deleteCatalogBtn', null, 'Bejegyzés törlése'),
          danger: true,
          onConfirm: () => {
            const res = Data.deleteCatalogEntry(id);
            if (!res || !res.ok) {
              showFeedback(
                (res && res.error) || tr('err.deleteCatalog', null, 'Nem sikerült törölni a bejegyzést.'),
                { isError: true }
              );
              return;
            }
            render();
            showFeedback(tr('feedback.catalogDeleted', null, 'Bejegyzés törölve a tételtörzsből.'));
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
          els.confirmError.textContent = tr('confirmModal.errEmptyName', null, 'A név nem lehet üres.');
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
      if (event.key === 'Escape') {
        if (els.mobileActionSheet && !els.mobileActionSheet.hidden) {
          closeActionSheet();
          return;
        }
        if (els.mobileSettingsSheet && !els.mobileSettingsSheet.hidden) {
          closeMobileSettingsSheet();
          return;
        }
      }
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
      showFeedback(tr('feedback.dataModuleMissing', null, 'Hiba: az adatmodul (js/data.js) nem töltődött be.'), { isError: true });
      return;
    }

    if (I18N && typeof I18N.applyTranslations === 'function') {
      I18N.applyTranslations();
    }
    syncLocaleControls();
    populateSelects();
    bindEvents();
    render();

    if (I18N && typeof I18N.onChange === 'function') {
      I18N.onChange(() => {
        I18N.applyTranslations();
        syncLocaleControls();
        populateSelects();
        if (typeof Data.getSyncStatus === 'function') {
          updateSyncStatusUI(Data.getSyncStatus());
        } else {
          updateSyncStatusUI();
        }
        render();
      });
    }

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

    // Automatikus háttérfrissítés előtérbe kerüléskor és 12 másodpercenként
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        runRemoteRevisionCheck();
      }
    });
    window.addEventListener('focus', () => {
      runRemoteRevisionCheck();
    });
    if (remoteRefreshTimer) {
      clearInterval(remoteRefreshTimer);
    }
    remoteRefreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        runRemoteRevisionCheck();
      }
    }, REMOTE_REFRESH_INTERVAL_MS);

    // Figyeljük a külső modálok (pl. app-update-modal) bezárását is
    const appUpdateModalEl = document.getElementById('app-update-modal');
    if (appUpdateModalEl && typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (!isAnyBlockingOverlayOpen() && pendingRemoteRefresh) {
          flushPendingRemoteRefresh();
        }
      });
      obs.observe(appUpdateModalEl, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
