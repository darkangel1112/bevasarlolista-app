(function (global) {
  'use strict';

  var FAB_POS_KEY = 'bevasarlolista_ai_fab_pos_v1';
  var DRAG_THRESHOLD_PX = 6;
  var FAB_MARGIN_PX = 12;
  var MAX_IMAGE_SIDE_PX = 1280;
  var IMAGE_JPEG_QUALITY = 0.85;
  var TEXT_FILE_EXTENSIONS = ['.txt', '.csv', '.md', '.json'];

  var API = {
    settings: './api/ai/settings',
    models: './api/ai/models',
    chat: './api/ai/chat',
    confirm: './api/ai/confirm'
  };

  var DEFAULT_QUICK_PROMPTS = [
    'Milyen tételek vannak a listán?',
    'Hozz létre egy hétvégi listát',
    'Adj hozzá tejet, kenyeret és tojást'
  ];

  var state = {
    isOpen: false,
    view: 'chat', // 'chat' | 'settings'
    isLoading: false,
    settingsLoaded: false,
    settings: {
      baseUrl: '',
      hasApiKey: false,
      apiKeyMasked: '',
      model: '',
      assistantName: 'Bevásárló Asszisztens',
      presetId: '',
      systemPrompt: '',
      updatedAt: null
    },
    presets: [],
    models: [],
    clearApiKeyPending: false,
    messages: [],
    attachments: [],
    recognition: null,
    isRecording: false
  };

  var el = {};

  function readCssPxVar(name) {
    try {
      var val = global.getComputedStyle(document.documentElement).getPropertyValue(name);
      var parsed = parseFloat(val);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch (err) {
      return 0;
    }
  }

  function getSafeInsets() {
    return {
      top: FAB_MARGIN_PX + readCssPxVar('--safe-top'),
      right: FAB_MARGIN_PX + readCssPxVar('--safe-right'),
      bottom: FAB_MARGIN_PX + readCssPxVar('--safe-bottom'),
      left: FAB_MARGIN_PX + readCssPxVar('--safe-left')
    };
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineMarkdown(escaped) {
    return escaped
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function renderSafeMessageHtml(rawText) {
    var escaped = escapeHtml(rawText || '');
    var lines = escaped.split(/\r?\n/);
    var htmlParts = [];
    var inList = false;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
      if (bulletMatch) {
        if (!inList) {
          htmlParts.push('<ul class="ai-msg-list">');
          inList = true;
        }
        htmlParts.push('<li>' + formatInlineMarkdown(bulletMatch[1]) + '</li>');
      } else {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        if (line.trim() === '') {
          htmlParts.push('<div class="ai-msg-spacer"></div>');
        } else {
          htmlParts.push('<p class="ai-msg-p">' + formatInlineMarkdown(line) + '</p>');
        }
      }
    }

    if (inList) {
      htmlParts.push('</ul>');
    }

    return htmlParts.join('');
  }

  function generateLocalId(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function getActiveListId() {
    var viewList = document.getElementById('view-list');
    if (viewList && !viewList.hidden && viewList.dataset && viewList.dataset.activeListId) {
      return viewList.dataset.activeListId;
    }
    return null;
  }

  async function apiRequest(url, options) {
    var fetchOptions = Object.assign(
      {
        headers: {
          Accept: 'application/json'
        }
      },
      options || {}
    );
    if (fetchOptions.body && typeof fetchOptions.body !== 'string') {
      fetchOptions.headers = Object.assign({ 'Content-Type': 'application/json' }, fetchOptions.headers);
      fetchOptions.body = JSON.stringify(fetchOptions.body);
    }

    var response = await fetch(url, fetchOptions);
    var data = null;
    try {
      data = await response.json();
    } catch (err) {
      data = null;
    }

    if (!response.ok || (data && data.ok === false)) {
      var errMsg =
        (data && (data.error || data.message)) ||
        'Szerverhiba (HTTP ' + response.status + ').';
      var error = new Error(errMsg);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data || { ok: true };
  }

  async function triggerServerSyncIfNeeded(dataChanged) {
    if (!dataChanged) {
      return;
    }
    try {
      if (global.BevasarlolistaData && typeof global.BevasarlolistaData.initServerSync === 'function') {
        await global.BevasarlolistaData.initServerSync();
      }
    } catch (err) {
      // Csendben elnyeljük, hogy ne törje meg a chat megjelenítését
    }
  }

  // ============================================================================
  // DOM gyűjtése / létrehozása
  // ============================================================================

  function collectElements() {
    el.root = document.getElementById('ai-root');
    if (!el.root) {
      return false;
    }

    el.fab = document.getElementById('ai-fab');
    el.fabStatus = document.getElementById('ai-fab-status');
    el.panel = document.getElementById('ai-panel');

    el.assistantName = document.getElementById('ai-assistant-name');
    el.modelBadge = document.getElementById('ai-model-badge');
    el.btnSettings = document.getElementById('ai-btn-settings');
    el.btnNewChat = document.getElementById('ai-btn-new-chat');
    el.btnClose = document.getElementById('ai-btn-close');

    el.viewChat = document.getElementById('ai-view-chat');
    el.messages = document.getElementById('ai-messages');
    el.inlineNotice = document.getElementById('ai-inline-notice');
    el.attachmentsWrap = document.getElementById('ai-attachments');
    el.fileInput = document.getElementById('ai-file-input');
    el.btnAttach = document.getElementById('ai-btn-attach');
    el.btnMic = document.getElementById('ai-btn-mic');
    el.input = document.getElementById('ai-input');
    el.btnSend = document.getElementById('ai-btn-send');

    el.viewSettings = document.getElementById('ai-view-settings');
    el.settingsForm = document.getElementById('ai-settings-form');
    el.settingBaseUrl = document.getElementById('ai-setting-base-url');
    el.settingApiKey = document.getElementById('ai-setting-api-key');
    el.keyStatus = document.getElementById('ai-key-status');
    el.keyStatusText = document.getElementById('ai-key-status-text');
    el.btnClearKey = document.getElementById('ai-btn-clear-key');
    el.btnFetchModels = document.getElementById('ai-btn-fetch-models');
    el.modelsFeedback = document.getElementById('ai-models-feedback');
    el.modelSelect = document.getElementById('ai-model-select');
    el.settingModel = document.getElementById('ai-setting-model');
    el.settingName = document.getElementById('ai-setting-name');
    el.settingPreset = document.getElementById('ai-setting-preset');
    el.settingPrompt = document.getElementById('ai-setting-prompt');
    el.settingsFeedback = document.getElementById('ai-settings-feedback');
    el.btnSaveSettings = document.getElementById('ai-btn-save-settings');
    el.btnBackToChat = document.getElementById('ai-btn-back-to-chat');

    return Boolean(el.fab && el.panel && el.messages && el.input && el.btnSend);
  }

  // ============================================================================
  // Lebegő ikon pozicionálása és mozgatása (drag & drop + localStorage)
  // ============================================================================

  function clampFabPosition(left, top) {
    var rect = el.fab.getBoundingClientRect();
    var width = rect.width || 56;
    var height = rect.height || 56;
    var insets = getSafeInsets();
    var maxLeft = Math.max(insets.left, window.innerWidth - width - insets.right);
    var maxTop = Math.max(insets.top, window.innerHeight - height - insets.bottom);
    return {
      left: Math.min(Math.max(left, insets.left), maxLeft),
      top: Math.min(Math.max(top, insets.top), maxTop)
    };
  }

  function applyFabPosition(left, top, persist) {
    var clamped = clampFabPosition(left, top);
    el.fab.style.left = Math.round(clamped.left) + 'px';
    el.fab.style.top = Math.round(clamped.top) + 'px';
    el.fab.style.right = 'auto';
    el.fab.style.bottom = 'auto';
    if (persist) {
      try {
        global.localStorage.setItem(FAB_POS_KEY, JSON.stringify(clamped));
      } catch (err) {
        // Ignoráljuk, ha a localStorage nem írható
      }
    }
  }

  function restoreFabPosition() {
    var saved = null;
    try {
      var raw = global.localStorage.getItem(FAB_POS_KEY);
      if (raw) {
        saved = JSON.parse(raw);
      }
    } catch (err) {
      saved = null;
    }

    if (
      saved &&
      typeof saved.left === 'number' &&
      typeof saved.top === 'number' &&
      Number.isFinite(saved.left) &&
      Number.isFinite(saved.top)
    ) {
      applyFabPosition(saved.left, saved.top, false);
    } else {
      var defaultLeft = window.innerWidth - 56 - 20;
      var defaultTop = window.innerHeight - 56 - 20;
      applyFabPosition(defaultLeft, defaultTop, false);
    }
  }

  function keepFabInViewport() {
    var rect = el.fab.getBoundingClientRect();
    applyFabPosition(rect.left, rect.top, false);
  }

  function setupFabDragging() {
    var drag = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      originLeft: 0,
      originTop: 0,
      moved: false
    };

    el.fab.addEventListener('pointerdown', function (event) {
      if (event.button !== 0 && event.pointerType === 'mouse') {
        return;
      }
      var rect = el.fab.getBoundingClientRect();
      drag.active = true;
      drag.pointerId = event.pointerId;
      drag.startX = event.clientX;
      drag.startY = event.clientY;
      drag.originLeft = rect.left;
      drag.originTop = rect.top;
      drag.moved = false;
      el.fab.classList.add('is-dragging');
      try {
        el.fab.setPointerCapture(event.pointerId);
      } catch (err) {
        // Fallback nélkül is működik
      }
    });

    el.fab.addEventListener('pointermove', function (event) {
      if (!drag.active || event.pointerId !== drag.pointerId) {
        return;
      }
      var dx = event.clientX - drag.startX;
      var dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        drag.moved = true;
      }
      if (drag.moved) {
        applyFabPosition(drag.originLeft + dx, drag.originTop + dy, false);
      }
    });

    function finishDrag(event) {
      if (!drag.active || event.pointerId !== drag.pointerId) {
        return;
      }
      drag.active = false;
      el.fab.classList.remove('is-dragging');
      try {
        el.fab.releasePointerCapture(event.pointerId);
      } catch (err) {
        // Ignoráljuk
      }

      if (drag.moved) {
        var rect = el.fab.getBoundingClientRect();
        applyFabPosition(rect.left, rect.top, true);
      } else {
        togglePanel();
      }
    }

    el.fab.addEventListener('pointerup', finishDrag);
    el.fab.addEventListener('pointercancel', finishDrag);

    // Billentyűzet támogatás (Enter / Space)
    el.fab.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        togglePanel();
      }
    });

    window.addEventListener('resize', keepFabInViewport);
    window.addEventListener('orientationchange', function () {
      setTimeout(keepFabInViewport, 120);
    });
  }

  // ============================================================================
  // Panel / Nézet kezelés
  // ============================================================================

  function updateHeaderAndStatus() {
    var name = (state.settings && state.settings.assistantName) || 'Bevásárló Asszisztens';
    var model = (state.settings && state.settings.model) || '';

    if (el.assistantName) {
      el.assistantName.textContent = name;
    }
    if (el.modelBadge) {
      if (model) {
        el.modelBadge.textContent = model;
        el.modelBadge.title = 'Aktív modell: ' + model;
        el.modelBadge.hidden = false;
      } else {
        el.modelBadge.textContent = 'Nincs modell';
        el.modelBadge.title = 'Állítsd be a modellt a fogaskerék ikonnal';
        el.modelBadge.hidden = false;
      }
    }

    if (el.fabStatus) {
      el.fabStatus.classList.remove('is-ready', 'is-busy', 'is-warn');
      if (state.isLoading) {
        el.fabStatus.classList.add('is-busy');
        el.fabStatus.title = 'Az asszisztens gondolkodik...';
      } else if (state.settings && state.settings.baseUrl && state.settings.model) {
        el.fabStatus.classList.add('is-ready');
        el.fabStatus.title = 'AI asszisztens kész';
      } else {
        el.fabStatus.classList.add('is-warn');
        el.fabStatus.title = 'AI asszisztens beállításra vár';
      }
    }
  }

  function setView(viewName) {
    state.view = viewName === 'settings' ? 'settings' : 'chat';
    var isSettings = state.view === 'settings';
    el.viewChat.hidden = isSettings;
    el.viewSettings.hidden = !isSettings;
    if (el.btnSettings) {
      el.btnSettings.classList.toggle('is-active', isSettings);
      el.btnSettings.setAttribute('aria-pressed', isSettings ? 'true' : 'false');
    }
    if (isSettings) {
      hideSettingsFeedback();
      populateSettingsForm();
    } else {
      scrollMessagesToBottom();
      setTimeout(function () {
        if (state.isOpen && el.input) {
          el.input.focus();
        }
      }, 40);
    }
  }

  function openPanel() {
    state.isOpen = true;
    el.panel.hidden = false;
    el.fab.setAttribute('aria-expanded', 'true');
    el.fab.classList.add('is-open');

    if (!state.settingsLoaded) {
      loadSettings(true);
    }

    renderMessages();
    updateHeaderAndStatus();
    if (state.view === 'chat') {
      scrollMessagesToBottom();
      setTimeout(function () {
        if (el.input && window.innerWidth > 640) {
          el.input.focus();
        }
      }, 40);
    }
  }

  function closePanel() {
    state.isOpen = false;
    el.panel.hidden = true;
    el.fab.setAttribute('aria-expanded', 'false');
    el.fab.classList.remove('is-open');
    stopRecording();
  }

  function togglePanel() {
    if (state.isOpen) {
      closePanel();
    } else {
      openPanel();
    }
  }

  function startNewChat() {
    state.messages = [];
    state.attachments = [];
    renderAttachments();
    clearInlineNotice();
    setView('chat');
    renderMessages();
    if (el.input) {
      el.input.value = '';
      autoResizeInput();
      el.input.focus();
    }
  }

  function showInlineNotice(text, isError) {
    if (!el.inlineNotice) {
      return;
    }
    el.inlineNotice.textContent = text;
    el.inlineNotice.classList.toggle('is-error', Boolean(isError));
    el.inlineNotice.hidden = false;
  }

  function clearInlineNotice() {
    if (!el.inlineNotice) {
      return;
    }
    el.inlineNotice.hidden = true;
    el.inlineNotice.textContent = '';
    el.inlineNotice.classList.remove('is-error');
  }

  // ============================================================================
  // Chat üzenetek megjelenítése
  // ============================================================================

  function scrollMessagesToBottom() {
    if (!el.messages) {
      return;
    }
    requestAnimationFrame(function () {
      el.messages.scrollTop = el.messages.scrollHeight;
    });
  }

  function renderMessages() {
    if (!el.messages) {
      return;
    }

    if (state.messages.length === 0) {
      var name = escapeHtml((state.settings && state.settings.assistantName) || 'Bevásárló Asszisztens');
      var configuredHint =
        state.settings && state.settings.baseUrl && state.settings.model
          ? 'Kérdezz bármit a listáidról, diktálj tételeket, vagy csatolj képet, szöveget vagy PDF-et.'
          : 'Kezdéshez kattints a fejlécben a fogaskerékre, és állítsd be az AI végpontot és modellt.';

      var chipsHtml = DEFAULT_QUICK_PROMPTS.map(function (prompt) {
        return (
          '<button type="button" class="ai-quick-btn" data-prompt="' +
          escapeHtml(prompt) +
          '">' +
          escapeHtml(prompt) +
          '</button>'
        );
      }).join('');

      el.messages.innerHTML =
        '<div class="ai-welcome">' +
        '<div class="ai-welcome-icon" aria-hidden="true">' +
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/>' +
        '<path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>' +
        '</svg>' +
        '</div>' +
        '<h3 class="ai-welcome-title">Szia! Én vagyok a ' +
        name +
        '</h3>' +
        '<p class="ai-welcome-text">' +
        escapeHtml(configuredHint) +
        '</p>' +
        '<div class="ai-quick-prompts">' +
        chipsHtml +
        '</div>' +
        '</div>';
      return;
    }

    var html = [];
    for (var i = 0; i < state.messages.length; i++) {
      var msg = state.messages[i];
      var roleClass = msg.role === 'user' ? 'ai-msg--user' : 'ai-msg--assistant';
      if (msg.isError) {
        roleClass += ' ai-msg--error';
      }

      var attachmentsHtml = '';
      if (Array.isArray(msg.attachmentNames) && msg.attachmentNames.length > 0) {
        attachmentsHtml =
          '<div class="ai-msg-attachments">' +
          msg.attachmentNames
            .map(function (n) {
              return '<span class="ai-msg-att-chip">' + escapeHtml(n) + '</span>';
            })
            .join('') +
          '</div>';
      }

      var actionsHtml = '';
      if (Array.isArray(msg.executedActions) && msg.executedActions.length > 0) {
        actionsHtml =
          '<div class="ai-actions-list">' +
          msg.executedActions
            .map(function (act) {
              return (
                '<div class="ai-action-badge">' +
                '<span class="ai-action-check" aria-hidden="true">✓</span>' +
                '<span>' +
                escapeHtml(act.summary || act.toolName || 'Művelet végrehajtva') +
                '</span>' +
                '</div>'
              );
            })
            .join('') +
          '</div>';
      }

      var warningsHtml = '';
      if (Array.isArray(msg.warnings) && msg.warnings.length > 0) {
        warningsHtml =
          '<div class="ai-warnings-list">' +
          msg.warnings
            .map(function (w) {
              return '<div class="ai-warning-bar">' + escapeHtml(w) + '</div>';
            })
            .join('') +
          '</div>';
      }

      var pendingHtml = '';
      if (Array.isArray(msg.pendingActions) && msg.pendingActions.length > 0) {
        pendingHtml =
          '<div class="ai-pending-list">' +
          msg.pendingActions
            .map(function (pa) {
              var status = pa.status || 'pending'; // 'pending' | 'loading' | 'approved' | 'rejected' | 'error'
              var controls = '';
              if (status === 'pending') {
                controls =
                  '<div class="ai-pending-actions">' +
                  '<button type="button" class="btn ai-btn-approve" data-confirm-token="' +
                  escapeHtml(pa.token) +
                  '" data-confirm-approve="true">Jóváhagyás</button>' +
                  '<button type="button" class="btn ai-btn-reject" data-confirm-token="' +
                  escapeHtml(pa.token) +
                  '" data-confirm-approve="false">Elvetés</button>' +
                  '</div>';
              } else if (status === 'loading') {
                controls = '<div class="ai-pending-status">Feldolgozás...</div>';
              } else if (status === 'approved') {
                controls =
                  '<div class="ai-pending-status is-approved">✓ Jóváhagyva' +
                  (pa.resultSummary ? ': ' + escapeHtml(pa.resultSummary) : '') +
                  '</div>';
              } else if (status === 'rejected') {
                controls =
                  '<div class="ai-pending-status is-rejected">Elvetve' +
                  (pa.resultSummary ? ': ' + escapeHtml(pa.resultSummary) : '') +
                  '</div>';
              } else if (status === 'error') {
                controls =
                  '<div class="ai-pending-status is-error">Hiba: ' +
                  escapeHtml(pa.resultSummary || 'Sikertelen művelet') +
                  '</div>';
              }

              return (
                '<div class="ai-pending-card">' +
                '<div class="ai-pending-title">' +
                escapeHtml(pa.title || 'Jóváhagyás szükséges') +
                '</div>' +
                '<div class="ai-pending-desc">' +
                escapeHtml(pa.description || '') +
                '</div>' +
                controls +
                '</div>'
              );
            })
            .join('') +
          '</div>';
      }

      html.push(
        '<div class="ai-msg ' +
          roleClass +
          '">' +
          '<div class="ai-msg-bubble">' +
          attachmentsHtml +
          '<div class="ai-msg-text">' +
          renderSafeMessageHtml(msg.content) +
          '</div>' +
          actionsHtml +
          warningsHtml +
          pendingHtml +
          '</div>' +
          '</div>'
      );
    }

    if (state.isLoading) {
      html.push(
        '<div class="ai-msg ai-msg--assistant ai-msg--typing">' +
          '<div class="ai-msg-bubble">' +
          '<span class="ai-typing-dots" aria-label="Válasz készül">' +
          '<span></span><span></span><span></span>' +
          '</span>' +
          '</div>' +
          '</div>'
      );
    }

    el.messages.innerHTML = html.join('');
    scrollMessagesToBottom();
  }

  // ============================================================================
  // Üzenet küldés & jóváhagyás
  // ============================================================================

  function setBusy(busy) {
    state.isLoading = Boolean(busy);
    if (el.btnSend) {
      el.btnSend.disabled = state.isLoading;
    }
    if (el.btnAttach) {
      el.btnAttach.disabled = state.isLoading;
    }
    updateHeaderAndStatus();
  }

  async function sendChatMessage(overrideText) {
    if (state.isLoading) {
      return;
    }

    var text = typeof overrideText === 'string' ? overrideText.trim() : el.input.value.trim();
    var currentAttachments = state.attachments.slice();

    if (!text && currentAttachments.length === 0) {
      return;
    }

    clearInlineNotice();
    stopRecording();

    var attachmentNames = currentAttachments.map(function (a) {
      return a.name;
    });

    state.messages.push({
      id: generateLocalId('msg'),
      role: 'user',
      content: text || '(Csatolt fájl)',
      attachmentNames: attachmentNames
    });

    if (typeof overrideText !== 'string') {
      el.input.value = '';
      autoResizeInput();
    }
    state.attachments = [];
    renderAttachments();

    setBusy(true);
    renderMessages();

    var apiMessages = state.messages
      .filter(function (m) {
        return (m.role === 'user' || m.role === 'assistant') && !m.isError;
      })
      .map(function (m) {
        return {
          role: m.role,
          content: m.content
        };
      });

    var apiAttachments = currentAttachments.map(function (a) {
      var payload = {
        name: a.name,
        mimeType: a.mimeType
      };
      if (typeof a.textContent === 'string') {
        payload.textContent = a.textContent;
      }
      if (typeof a.dataBase64 === 'string') {
        payload.dataBase64 = a.dataBase64;
      }
      return payload;
    });

    try {
      var response = await apiRequest(API.chat, {
        method: 'POST',
        body: {
          messages: apiMessages,
          attachments: apiAttachments,
          activeListId: getActiveListId()
        }
      });

      var pending = Array.isArray(response.pendingActions)
        ? response.pendingActions.map(function (p) {
            return {
              token: p.token,
              toolName: p.toolName,
              title: p.title,
              description: p.description,
              status: 'pending',
              resultSummary: ''
            };
          })
        : [];

      state.messages.push({
        id: generateLocalId('msg'),
        role: 'assistant',
        content: response.reply || 'Kész.',
        executedActions: Array.isArray(response.executedActions) ? response.executedActions : [],
        pendingActions: pending,
        warnings: Array.isArray(response.warnings) ? response.warnings : []
      });

      if (response.model && state.settings && !state.settings.model) {
        state.settings.model = response.model;
      }

      if (response.dataChanged) {
        await triggerServerSyncIfNeeded(true);
      }
    } catch (err) {
      state.messages.push({
        id: generateLocalId('msg'),
        role: 'assistant',
        isError: true,
        content: err && err.message ? err.message : 'Nem sikerült elérni az AI asszisztenst.'
      });
    } finally {
      setBusy(false);
      renderMessages();
    }
  }

  function findPendingActionByToken(token) {
    for (var i = 0; i < state.messages.length; i++) {
      var list = state.messages[i].pendingActions;
      if (!Array.isArray(list)) {
        continue;
      }
      for (var j = 0; j < list.length; j++) {
        if (list[j].token === token) {
          return list[j];
        }
      }
    }
    return null;
  }

  async function handleConfirmAction(token, approve) {
    var action = findPendingActionByToken(token);
    if (!action || action.status !== 'pending') {
      return;
    }

    action.status = 'loading';
    renderMessages();

    try {
      var res = await apiRequest(API.confirm, {
        method: 'POST',
        body: {
          token: token,
          approve: Boolean(approve)
        }
      });

      action.status = res.approved ? 'approved' : 'rejected';
      action.resultSummary = res.summary || '';

      if (res.dataChanged) {
        await triggerServerSyncIfNeeded(true);
      }
    } catch (err) {
      action.status = 'error';
      action.resultSummary = (err && err.message) || 'A megerősítés sikertelen.';
    }

    renderMessages();
  }

  // ============================================================================
  // Csatolmányok (szöveg, kép átméretezve, PDF)
  // ============================================================================

  function isTextFile(file) {
    var lower = (file.name || '').toLowerCase();
    if (file.type && (file.type.indexOf('text/') === 0 || file.type === 'application/json')) {
      return true;
    }
    for (var i = 0; i < TEXT_FILE_EXTENSIONS.length; i++) {
      if (lower.endsWith(TEXT_FILE_EXTENSIONS[i])) {
        return true;
      }
    }
    return false;
  }

  function isPdfFile(file) {
    var lower = (file.name || '').toLowerCase();
    return file.type === 'application/pdf' || lower.endsWith('.pdf');
  }

  function isImageFile(file) {
    return Boolean(file.type && file.type.indexOf('image/') === 0);
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('Nem sikerült beolvasni a fájlt: ' + file.name));
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('Nem sikerült beolvasni a fájlt: ' + file.name));
      };
      reader.readAsDataURL(file);
    });
  }

  function resizeImageToJpegBase64(file) {
    return readFileAsDataUrl(file).then(function (dataUrl) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          var width = img.naturalWidth || img.width;
          var height = img.naturalHeight || img.height;
          var longest = Math.max(width, height);

          if (longest > MAX_IMAGE_SIDE_PX) {
            var scale = MAX_IMAGE_SIDE_PX / longest;
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }

          var canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          var ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('A kép átméretezése nem sikerült.'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          var outUrl = canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY);
          var commaIndex = outUrl.indexOf(',');
          resolve(commaIndex >= 0 ? outUrl.slice(commaIndex + 1) : outUrl);
        };
        img.onerror = function () {
          reject(new Error('Nem sikerült betölteni a képet: ' + file.name));
        };
        img.src = dataUrl;
      });
    });
  }

  function renderAttachments() {
    if (!el.attachmentsWrap) {
      return;
    }
    if (state.attachments.length === 0) {
      el.attachmentsWrap.innerHTML = '';
      el.attachmentsWrap.hidden = true;
      return;
    }

    el.attachmentsWrap.hidden = false;
    el.attachmentsWrap.innerHTML = state.attachments
      .map(function (att) {
        return (
          '<span class="ai-att-chip">' +
          '<span class="ai-att-name" title="' +
          escapeHtml(att.name) +
          '">' +
          escapeHtml(att.name) +
          '</span>' +
          '<button type="button" class="ai-att-remove" data-remove-att="' +
          escapeHtml(att.id) +
          '" aria-label="Csatolmány eltávolítása">×</button>' +
          '</span>'
        );
      })
      .join('');
  }

  async function handleFilesSelected(fileList) {
    if (!fileList || fileList.length === 0) {
      return;
    }
    clearInlineNotice();

    var MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
    for (var i = 0; i < fileList.length; i++) {
      var file = fileList[i];
      try {
        if (!isImageFile(file) && file.size > MAX_ATTACHMENT_BYTES) {
          showInlineNotice(
            'A fájl túl nagy (max. 15 MB): ' + file.name,
            true
          );
          continue;
        }
        if (isImageFile(file)) {
          var imgBase64 = await resizeImageToJpegBase64(file);
          state.attachments.push({
            id: generateLocalId('att'),
            name: file.name,
            mimeType: 'image/jpeg',
            dataBase64: imgBase64
          });
        } else if (isPdfFile(file)) {
          var pdfDataUrl = await readFileAsDataUrl(file);
          var commaIndex = pdfDataUrl.indexOf(',');
          state.attachments.push({
            id: generateLocalId('att'),
            name: file.name,
            mimeType: 'application/pdf',
            dataBase64: commaIndex >= 0 ? pdfDataUrl.slice(commaIndex + 1) : pdfDataUrl
          });
        } else if (isTextFile(file)) {
          var textContent = await readFileAsText(file);
          state.attachments.push({
            id: generateLocalId('att'),
            name: file.name,
            mimeType: file.type || 'text/plain',
            textContent: textContent
          });
        } else {
          showInlineNotice('Nem támogatott fájltípus: ' + file.name, true);
        }
      } catch (err) {
        showInlineNotice(err && err.message ? err.message : 'Fájlfeldolgozási hiba.', true);
      }
    }

    renderAttachments();
    if (el.fileInput) {
      el.fileInput.value = '';
    }
  }

  // ============================================================================
  // Diktálás (Web Speech API, hu-HU)
  // ============================================================================

  function getSpeechRecognitionCtor() {
    return global.SpeechRecognition || global.webkitSpeechRecognition || null;
  }

  function stopRecording() {
    if (state.recognition && state.isRecording) {
      try {
        state.recognition.stop();
      } catch (err) {
        // Ignoráljuk
      }
    }
    state.isRecording = false;
    if (el.btnMic) {
      el.btnMic.classList.remove('is-recording');
      el.btnMic.setAttribute('aria-pressed', 'false');
      el.btnMic.title = getSpeechRecognitionCtor()
        ? 'Diktálás (magyar)'
        : 'A böngésző nem támogatja a hangalapú diktálást';
    }
  }

  function toggleRecording() {
    var SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      showInlineNotice(
        'Ez a böngésző nem támogatja a hangalapú diktálást (Web Speech API).',
        true
      );
      return;
    }

    if (state.isRecording) {
      stopRecording();
      return;
    }

    clearInlineNotice();
    try {
      var recognition = new SpeechCtor();
      recognition.lang = 'hu-HU';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = function () {
        state.isRecording = true;
        if (el.btnMic) {
          el.btnMic.classList.add('is-recording');
          el.btnMic.setAttribute('aria-pressed', 'true');
          el.btnMic.title = 'Diktálás folyamatban... kattints a leállításhoz';
        }
      };

      recognition.onresult = function (event) {
        if (!event.results || !event.results.length) {
          return;
        }
        var chunks = [];
        for (var i = event.resultIndex || 0; i < event.results.length; i++) {
          var res = event.results[i];
          if (res && res[0] && res[0].transcript) {
            chunks.push(res[0].transcript.trim());
          }
        }
        var transcript = chunks.join(' ').trim();
        if (transcript && el.input) {
          var prefix = el.input.value.trim();
          el.input.value = prefix ? prefix + ' ' + transcript : transcript;
          autoResizeInput();
          el.input.focus();
        }
      };

      recognition.onerror = function (event) {
        var code = event && event.error ? event.error : '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          showInlineNotice('Nincs engedélyezve a mikrofon hozzáférés.', true);
        } else if (code && code !== 'no-speech' && code !== 'aborted') {
          showInlineNotice('Diktálási hiba: ' + code, true);
        }
      };

      recognition.onend = function () {
        stopRecording();
      };

      state.recognition = recognition;
      recognition.start();
    } catch (err) {
      stopRecording();
      showInlineNotice('Nem sikerült elindítani a diktálást.', true);
    }
  }

  // ============================================================================
  // Beállítások kezelése
  // ============================================================================

  function showSettingsFeedback(message, isError) {
    if (!el.settingsFeedback) {
      return;
    }
    el.settingsFeedback.textContent = message;
    el.settingsFeedback.classList.toggle('is-error', Boolean(isError));
    el.settingsFeedback.hidden = false;
  }

  function hideSettingsFeedback() {
    if (!el.settingsFeedback) {
      return;
    }
    el.settingsFeedback.hidden = true;
    el.settingsFeedback.textContent = '';
    el.settingsFeedback.classList.remove('is-error');
  }

  function renderPresetOptions() {
    if (!el.settingPreset) {
      return;
    }
    var options = ['<option value="">Egyéni / sablon választása...</option>'];
    for (var i = 0; i < state.presets.length; i++) {
      var p = state.presets[i];
      options.push(
        '<option value="' +
          escapeHtml(p.id) +
          '">' +
          escapeHtml(p.label || p.name || p.id) +
          '</option>'
      );
    }
    el.settingPreset.innerHTML = options.join('');
    if (state.settings && state.settings.presetId) {
      el.settingPreset.value = state.settings.presetId;
    }
  }

  function renderModelSelectOptions(models, selectedModel) {
    if (!el.modelSelect) {
      return;
    }
    var list = Array.isArray(models) ? models : [];
    var options = ['<option value="">Válassz a lekérdezett modellek közül...</option>'];
    var hasSelected = false;

    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var id = typeof m === 'string' ? m : m.id;
      if (!id) {
        continue;
      }
      if (id === selectedModel) {
        hasSelected = true;
      }
      options.push('<option value="' + escapeHtml(id) + '">' + escapeHtml(id) + '</option>');
    }

    if (selectedModel && !hasSelected) {
      options.push(
        '<option value="' +
          escapeHtml(selectedModel) +
          '">' +
          escapeHtml(selectedModel) +
          ' (jelenlegi)</option>'
      );
    }

    el.modelSelect.innerHTML = options.join('');
    if (selectedModel) {
      el.modelSelect.value = selectedModel;
    }
  }

  function updateKeyStatusUi() {
    if (!el.keyStatus || !el.keyStatusText || !el.btnClearKey) {
      return;
    }
    if (state.clearApiKeyPending) {
      el.keyStatus.hidden = false;
      el.keyStatusText.textContent = 'Az API kulcs mentéskor törlésre kerül.';
      el.btnClearKey.hidden = true;
      return;
    }
    if (state.settings && state.settings.hasApiKey) {
      el.keyStatus.hidden = false;
      el.keyStatusText.textContent =
        'Mentve: ' + (state.settings.apiKeyMasked || '********');
      el.btnClearKey.hidden = false;
    } else {
      el.keyStatus.hidden = true;
      el.keyStatusText.textContent = '';
      el.btnClearKey.hidden = true;
    }
  }

  function populateSettingsForm() {
    var s = state.settings || {};
    state.clearApiKeyPending = false;
    if (el.settingBaseUrl) {
      el.settingBaseUrl.value = s.baseUrl || '';
    }
    if (el.settingApiKey) {
      el.settingApiKey.value = '';
    }
    updateKeyStatusUi();
    renderModelSelectOptions(state.models, s.model || '');
    if (el.settingModel) {
      el.settingModel.value = s.model || '';
    }
    if (el.settingName) {
      el.settingName.value = s.assistantName || 'Bevásárló Asszisztens';
    }
    renderPresetOptions();
    if (el.settingPrompt) {
      el.settingPrompt.value = s.systemPrompt || '';
    }
    if (el.modelsFeedback) {
      el.modelsFeedback.textContent = '';
      el.modelsFeedback.classList.remove('is-error');
    }
  }

  async function loadSettings(silent) {
    try {
      var res = await apiRequest(API.settings, { method: 'GET' });
      state.settingsLoaded = true;
      if (res.settings) {
        state.settings = Object.assign({}, state.settings, res.settings);
      }
      if (Array.isArray(res.presets)) {
        state.presets = res.presets;
      }
      updateHeaderAndStatus();
      if (state.view === 'settings') {
        populateSettingsForm();
      } else if (state.messages.length === 0) {
        renderMessages();
      }
    } catch (err) {
      if (!silent && state.view === 'settings') {
        showSettingsFeedback(
          (err && err.message) || 'Nem sikerült betölteni az AI beállításokat.',
          true
        );
      }
    }
  }

  async function fetchModels() {
    if (!el.btnFetchModels) {
      return;
    }
    var baseUrl = el.settingBaseUrl ? el.settingBaseUrl.value.trim() : '';
    var apiKey = el.settingApiKey ? el.settingApiKey.value.trim() : '';

    var payload = {};
    if (baseUrl) {
      payload.baseUrl = baseUrl;
    }
    if (apiKey) {
      payload.apiKey = apiKey;
    }

    el.btnFetchModels.disabled = true;
    var originalLabel = el.btnFetchModels.textContent;
    el.btnFetchModels.textContent = 'Lekérdezés...';
    if (el.modelsFeedback) {
      el.modelsFeedback.textContent = '';
      el.modelsFeedback.classList.remove('is-error');
    }

    try {
      var res = await apiRequest(API.models, {
        method: 'POST',
        body: payload
      });

      state.models = Array.isArray(res.models) ? res.models : [];
      if (res.resolvedBaseUrl && el.settingBaseUrl && res.resolvedBaseUrl !== baseUrl) {
        el.settingBaseUrl.value = res.resolvedBaseUrl;
      }

      var currentModel = el.settingModel ? el.settingModel.value.trim() : '';
      renderModelSelectOptions(state.models, currentModel);

      if (!currentModel && state.models.length > 0) {
        var firstId = typeof state.models[0] === 'string' ? state.models[0] : state.models[0].id;
        if (firstId) {
          if (el.modelSelect) {
            el.modelSelect.value = firstId;
          }
          if (el.settingModel) {
            el.settingModel.value = firstId;
          }
        }
      }

      if (el.modelsFeedback) {
        el.modelsFeedback.textContent = state.models.length + ' modell található.';
        el.modelsFeedback.classList.remove('is-error');
      }
    } catch (err) {
      if (el.modelsFeedback) {
        el.modelsFeedback.textContent =
          (err && err.message) || 'Nem sikerült lekérdezni a modelleket.';
        el.modelsFeedback.classList.add('is-error');
      }
    } finally {
      el.btnFetchModels.disabled = false;
      el.btnFetchModels.textContent = originalLabel;
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    hideSettingsFeedback();

    var payload = {
      baseUrl: el.settingBaseUrl ? el.settingBaseUrl.value.trim() : '',
      model:
        (el.settingModel && el.settingModel.value.trim()) ||
        (el.modelSelect && el.modelSelect.value.trim()) ||
        '',
      assistantName: el.settingName ? el.settingName.value.trim() : '',
      presetId: el.settingPreset ? el.settingPreset.value : '',
      systemPrompt: el.settingPrompt ? el.settingPrompt.value : ''
    };

    var newApiKey = el.settingApiKey ? el.settingApiKey.value.trim() : '';
    if (newApiKey) {
      payload.apiKey = newApiKey;
    } else if (state.clearApiKeyPending) {
      payload.clearApiKey = true;
    }

    if (el.btnSaveSettings) {
      el.btnSaveSettings.disabled = true;
    }

    try {
      var res = await apiRequest(API.settings, {
        method: 'PUT',
        body: payload
      });

      state.settingsLoaded = true;
      state.clearApiKeyPending = false;
      if (res.settings) {
        state.settings = Object.assign({}, state.settings, res.settings);
      }
      if (Array.isArray(res.presets)) {
        state.presets = res.presets;
      }
      if (el.settingApiKey) {
        el.settingApiKey.value = '';
      }
      updateKeyStatusUi();
      updateHeaderAndStatus();
      renderPresetOptions();
      showSettingsFeedback('Beállítások elmentve.', false);
      if (state.messages.length === 0) {
        renderMessages();
      }
    } catch (err) {
      showSettingsFeedback(
        (err && err.message) || 'Nem sikerült elmenteni a beállításokat.',
        true
      );
    } finally {
      if (el.btnSaveSettings) {
        el.btnSaveSettings.disabled = false;
      }
    }
  }

  // ============================================================================
  // Auto-height textarea & események
  // ============================================================================

  function autoResizeInput() {
    if (!el.input) {
      return;
    }
    el.input.style.height = 'auto';
    var nextHeight = Math.min(Math.max(el.input.scrollHeight, 40), 120);
    el.input.style.height = nextHeight + 'px';
  }

  function bindEvents() {
    if (el.btnClose) {
      el.btnClose.addEventListener('click', closePanel);
    }

    if (el.btnNewChat) {
      el.btnNewChat.addEventListener('click', startNewChat);
    }

    if (el.btnSettings) {
      el.btnSettings.addEventListener('click', function () {
        setView(state.view === 'settings' ? 'chat' : 'settings');
      });
    }

    if (el.btnBackToChat) {
      el.btnBackToChat.addEventListener('click', function () {
        setView('chat');
      });
    }

    if (el.btnSend) {
      el.btnSend.addEventListener('click', function () {
        sendChatMessage();
      });
    }

    if (el.input) {
      el.input.addEventListener('input', autoResizeInput);
      el.input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          sendChatMessage();
        }
      });
    }

    if (el.btnAttach && el.fileInput) {
      el.btnAttach.addEventListener('click', function () {
        el.fileInput.click();
      });
      el.fileInput.addEventListener('change', function () {
        handleFilesSelected(el.fileInput.files);
      });
    }

    if (el.attachmentsWrap) {
      el.attachmentsWrap.addEventListener('click', function (event) {
        var btn = event.target.closest('[data-remove-att]');
        if (!btn) {
          return;
        }
        var id = btn.getAttribute('data-remove-att');
        state.attachments = state.attachments.filter(function (a) {
          return a.id !== id;
        });
        renderAttachments();
      });
    }

    if (el.btnMic) {
      el.btnMic.title = getSpeechRecognitionCtor()
        ? 'Diktálás (magyar)'
        : 'A böngésző nem támogatja a hangalapú diktálást';
      el.btnMic.addEventListener('click', toggleRecording);
    }

    if (el.messages) {
      el.messages.addEventListener('click', function (event) {
        var quickBtn = event.target.closest('[data-prompt]');
        if (quickBtn) {
          sendChatMessage(quickBtn.getAttribute('data-prompt'));
          return;
        }
        var confirmBtn = event.target.closest('[data-confirm-token]');
        if (confirmBtn) {
          var token = confirmBtn.getAttribute('data-confirm-token');
          var approve = confirmBtn.getAttribute('data-confirm-approve') === 'true';
          handleConfirmAction(token, approve);
        }
      });
    }

    if (el.btnClearKey) {
      el.btnClearKey.addEventListener('click', function () {
        state.clearApiKeyPending = true;
        if (el.settingApiKey) {
          el.settingApiKey.value = '';
        }
        updateKeyStatusUi();
      });
    }

    if (el.btnFetchModels) {
      el.btnFetchModels.addEventListener('click', fetchModels);
    }

    if (el.modelSelect) {
      el.modelSelect.addEventListener('change', function () {
        if (el.modelSelect.value && el.settingModel) {
          el.settingModel.value = el.modelSelect.value;
        }
      });
    }

    if (el.settingPreset) {
      el.settingPreset.addEventListener('change', function () {
        var selectedId = el.settingPreset.value;
        if (!selectedId) {
          return;
        }
        for (var i = 0; i < state.presets.length; i++) {
          if (state.presets[i].id === selectedId) {
            if (el.settingPrompt) {
              el.settingPrompt.value = state.presets[i].systemPrompt || '';
            }
            break;
          }
        }
      });
    }

    if (el.settingsForm) {
      el.settingsForm.addEventListener('submit', saveSettings);
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && state.isOpen) {
        closePanel();
      }
    });
  }

  function init() {
    if (!collectElements()) {
      return;
    }
    restoreFabPosition();
    setupFabDragging();
    bindEvents();
    updateHeaderAndStatus();
    renderMessages();
    loadSettings(true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.BevasarlolistaAI = Object.freeze({
    open: openPanel,
    close: closePanel,
    toggle: togglePanel,
    reloadSettings: function () {
      return loadSettings(false);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
