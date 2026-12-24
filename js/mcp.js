(() => {
  'use strict';

  const I18N = window.BevasarlolistaI18N;
  const Data = window.BevasarlolistaData;

  const DEFAULT_VERSION = '1.0.0';
  const DEFAULT_COPYRIGHT = '© 2026 darkangel1112 • MIT';

  function tr(key, params, fallback) {
    if (I18N && typeof I18N.t === 'function') {
      return I18N.t(key, params);
    }
    return fallback !== undefined ? fallback : key;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateTime(value) {
    if (!value) return '—';
    if (I18N && typeof I18N.formatDate === 'function') {
      const formatted = I18N.formatDate(value);
      if (formatted) return formatted;
    }
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString(I18N && I18N.getLang && I18N.getLang() === 'en' ? 'en-GB' : 'hu-HU');
  }

  function normalizeVersion(v) {
    const raw = String(v || DEFAULT_VERSION).trim();
    if (!raw) return 'v' + DEFAULT_VERSION;
    return raw.startsWith('v') ? raw : 'v' + raw;
  }

  function buildFooterText(version, copyright) {
    const vText = normalizeVersion(version || state.version);
    const cRaw = String(copyright || state.copyright || DEFAULT_COPYRIGHT).trim();
    if (!cRaw) return vText;
    if (cRaw.includes('MIT')) return `${vText} • ${cRaw}`;
    return `${vText} • ${cRaw} • MIT`;
  }

  const state = {
    version: DEFAULT_VERSION,
    copyright: DEFAULT_COPYRIGHT,
    loadedOnce: false,
    loadingTokens: false,
    loadingLogs: false,
    tokensData: null,
    logs: [],
    pendingRevokeId: null,
    updateInfo: null,
    lastFocused: null,
    feedbackTimer: null,
    statusTimer: null
  };

  const els = {
    // Footer & version
    sidebarVersionText: document.getElementById('sidebar-version-text'),
    helpVersionText: document.getElementById('help-version-text'),
    btnCheckUpdate: document.getElementById('btn-check-update'),
    sidebarUpdateStatus: document.getElementById('sidebar-update-status'),

    // Update modal
    updateModal: document.getElementById('app-update-modal'),
    updateModalSubtitle: document.getElementById('app-update-modal-subtitle'),
    updateCurrent: document.getElementById('app-update-current'),
    updateLatest: document.getElementById('app-update-latest'),
    updateReleaseLink: document.getElementById('app-update-release-link'),
    updateNotes: document.getElementById('app-update-notes'),
    updateDockerBox: document.getElementById('app-update-docker-box'),
    updateDockerCmd: document.getElementById('app-update-docker-cmd'),
    btnCopyDockerCmd: document.getElementById('btn-copy-docker-cmd'),
    updateDirtyBox: document.getElementById('app-update-dirty-box'),
    updateBackupBox: document.getElementById('app-update-backup-box'),
    updateFeedback: document.getElementById('app-update-feedback'),
    btnCloseUpdateModal: document.getElementById('btn-close-update-modal'),
    btnCancelUpdateModal: document.getElementById('btn-cancel-update-modal'),
    btnConfirmAppUpdate: document.getElementById('btn-confirm-app-update'),

    // MCP Panel
    btnRefresh: document.getElementById('btn-mcp-refresh'),
    inlineFeedback: document.getElementById('mcp-inline-feedback'),
    enabledBadge: document.getElementById('mcp-enabled-badge'),
    accessBadge: document.getElementById('mcp-access-badge'),
    endpointUrl: document.getElementById('mcp-endpoint-url'),
    btnCopyUrl: document.getElementById('btn-mcp-copy-url'),
    endpointHint: document.getElementById('mcp-endpoint-hint'),

    tokenForm: document.getElementById('mcp-token-form'),
    tokenNameInput: document.getElementById('mcp-token-name'),
    btnCreateToken: document.getElementById('btn-mcp-create-token'),
    newTokenBox: document.getElementById('mcp-new-token-box'),
    newTokenValue: document.getElementById('mcp-new-token-value'),
    btnCopyNewToken: document.getElementById('btn-mcp-copy-new-token'),
    btnDismissNewToken: document.getElementById('btn-mcp-dismiss-new-token'),
    tokensList: document.getElementById('mcp-tokens-list'),

    btnRefreshLogs: document.getElementById('btn-mcp-refresh-logs'),
    logsContainer: document.getElementById('mcp-logs-container')
  };

  async function apiJson(url, options = {}) {
    const { headers, ...restOptions } = options;
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...restOptions,
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {})
      }
    });
    let payload = null;
    try {
      payload = await res.json();
    } catch (err) {
      payload = null;
    }
    if (!res.ok || (payload && payload.ok === false)) {
      const msg = (payload && (payload.error || payload.message)) || `HTTP ${res.status}`;
      const error = new Error(msg);
      error.status = res.status;
      error.payload = payload;
      throw error;
    }
    return payload || {};
  }

  async function copyText(text) {
    const value = String(text || '');
    if (!value) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (err) {
      // fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function showMcpFeedback(message, isError = false) {
    if (!els.inlineFeedback) return;
    if (state.feedbackTimer) {
      clearTimeout(state.feedbackTimer);
      state.feedbackTimer = null;
    }
    els.inlineFeedback.textContent = message;
    els.inlineFeedback.classList.toggle('is-error', isError);
    els.inlineFeedback.hidden = false;
    if (!isError) {
      state.feedbackTimer = setTimeout(() => {
        els.inlineFeedback.hidden = true;
      }, 3600);
    }
  }

  function showSidebarStatus(message, isError = false) {
    if (!els.sidebarUpdateStatus) return;
    if (state.statusTimer) {
      clearTimeout(state.statusTimer);
      state.statusTimer = null;
    }
    els.sidebarUpdateStatus.textContent = message;
    els.sidebarUpdateStatus.classList.toggle('is-error', isError);
    els.sidebarUpdateStatus.hidden = false;
    state.statusTimer = setTimeout(() => {
      els.sidebarUpdateStatus.hidden = true;
    }, 5000);
  }

  function showUpdateFeedback(message, isError = false) {
    if (!els.updateFeedback) return;
    els.updateFeedback.textContent = message;
    els.updateFeedback.classList.toggle('is-error', isError);
    els.updateFeedback.hidden = false;
  }

  function renderVersionText() {
    const text = buildFooterText(state.version, state.copyright);
    if (els.sidebarVersionText) els.sidebarVersionText.textContent = text;
    if (els.helpVersionText) els.helpVersionText.textContent = text;
  }

  async function fetchVersionInfo() {
    try {
      const data = await apiJson('./api/version', { method: 'GET' });
      if (data.version) state.version = data.version;
      if (data.copyright) state.copyright = data.copyright;
      renderVersionText();
    } catch (err) {
      // Fallback to ./api/health if /api/version is unavailable
      try {
        const health = await apiJson('./api/health', { method: 'GET' });
        if (health.version) state.version = health.version;
        if (health.copyright) state.copyright = health.copyright;
        renderVersionText();
      } catch (innerErr) {
        renderVersionText();
      }
    }
  }

  // ---------- Release Update Modal ----------

  function openUpdateModal(info) {
    if (!els.updateModal) return;
    state.updateInfo = info || {};
    state.lastFocused = document.activeElement;

    const currentV = normalizeVersion(info.currentVersion || state.version);
    const latestV = normalizeVersion(info.latestVersion || info.releaseName || currentV);
    const releaseName = info.releaseName ? String(info.releaseName) : latestV;

    if (els.updateCurrent) els.updateCurrent.textContent = currentV;
    if (els.updateLatest) els.updateLatest.textContent = releaseName;

    if (els.updateModalSubtitle) {
      if (info.publishedAt) {
        els.updateModalSubtitle.textContent = tr(
          'version.publishedAt',
          { date: formatDateTime(info.publishedAt) },
          `Kiadva: ${formatDateTime(info.publishedAt)}`
        );
        els.updateModalSubtitle.hidden = false;
      } else {
        els.updateModalSubtitle.textContent = '';
        els.updateModalSubtitle.hidden = true;
      }
    }

    if (els.updateReleaseLink) {
      const safeUrl =
        typeof info.releaseUrl === 'string' && /^https?:\/\//i.test(info.releaseUrl)
          ? info.releaseUrl
          : '';
      if (safeUrl) {
        els.updateReleaseLink.href = safeUrl;
        els.updateReleaseLink.hidden = false;
      } else {
        els.updateReleaseLink.hidden = true;
      }
    }

    if (els.updateNotes) {
      const notes = String(info.releaseNotes || '').trim();
      els.updateNotes.textContent =
        notes || tr('version.noNotes', null, 'Nincs megadott változáslista ehhez a kiadáshoz.');
    }

    const isDocker = Boolean(info.isDocker);
    const isDirty = Boolean(info.dirty);

    if (els.updateDockerBox) els.updateDockerBox.hidden = !isDocker;
    if (els.updateDirtyBox) els.updateDirtyBox.hidden = isDocker || !isDirty;
    if (els.updateBackupBox) els.updateBackupBox.hidden = isDocker || isDirty;

    if (els.btnConfirmAppUpdate) {
      els.btnConfirmAppUpdate.hidden = isDocker;
      els.btnConfirmAppUpdate.disabled = isDocker || isDirty;
      els.btnConfirmAppUpdate.textContent = tr('version.updateNowBtn', null, 'Frissítés most');
    }

    if (els.updateFeedback) {
      els.updateFeedback.hidden = true;
      els.updateFeedback.textContent = '';
    }

    els.updateModal.hidden = false;
    document.body.classList.add('modal-open');
    requestAnimationFrame(() => {
      if (els.btnCancelUpdateModal) els.btnCancelUpdateModal.focus();
    });
  }

  function closeUpdateModal() {
    if (!els.updateModal || els.updateModal.hidden) return;
    els.updateModal.hidden = true;
    document.body.classList.remove('modal-open');
    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      state.lastFocused.focus();
      state.lastFocused = null;
    }
  }

  async function handleCheckUpdate() {
    if (!els.btnCheckUpdate) return;
    els.btnCheckUpdate.disabled = true;
    const prevLabel = tr('version.checkBtn', null, 'Frissítés ellenőrzése');
    els.btnCheckUpdate.textContent = tr('version.checking', null, 'Ellenőrzés...');

    try {
      const info = await apiJson('./api/version/check', { method: 'GET' });
      if (info.currentVersion) {
        state.version = info.currentVersion;
        renderVersionText();
      }
      if (info.updateAvailable) {
        if (els.sidebarUpdateStatus) els.sidebarUpdateStatus.hidden = true;
        openUpdateModal(info);
      } else {
        showSidebarStatus(
          info.message || tr('version.upToDate', null, 'Naprakész — nincs újabb kiadás.'),
          false
        );
      }
    } catch (err) {
      showSidebarStatus(
        err.message || tr('version.checkError', null, 'Nem sikerült ellenőrizni a frissítéseket.'),
        true
      );
    } finally {
      els.btnCheckUpdate.disabled = false;
      els.btnCheckUpdate.textContent = prevLabel;
    }
  }

  async function handleConfirmUpdate() {
    if (!els.btnConfirmAppUpdate || els.btnConfirmAppUpdate.disabled) return;
    els.btnConfirmAppUpdate.disabled = true;
    if (els.btnCancelUpdateModal) els.btnCancelUpdateModal.disabled = true;
    els.btnConfirmAppUpdate.textContent = tr('version.updating', null, 'Frissítés...');

    try {
      const res = await apiJson('./api/update', {
        method: 'POST',
        body: JSON.stringify({ confirm: true })
      });
      const updatedTo = normalizeVersion(res.updatedTo || (state.updateInfo && state.updateInfo.latestVersion));
      state.version = updatedTo;
      renderVersionText();

      const msg = res.restartScheduled
        ? tr(
            'version.updateSuccessRestart',
            { version: updatedTo },
            `Sikeresen frissítve (${updatedTo}). A szerver újraindítása ütemezve lett.`
          )
        : res.message ||
          tr(
            'version.updateSuccess',
            { version: updatedTo },
            `Sikeresen frissítve erre a verzióra: ${updatedTo}.`
          );
      showUpdateFeedback(msg, false);
    } catch (err) {
      showUpdateFeedback(
        err.message || tr('version.updateError', null, 'Nem sikerült végrehajtani a frissítést.'),
        true
      );
      els.btnConfirmAppUpdate.disabled = false;
      els.btnConfirmAppUpdate.textContent = tr('version.updateNowBtn', null, 'Frissítés most');
    } finally {
      if (els.btnCancelUpdateModal) els.btnCancelUpdateModal.disabled = false;
    }
  }

  // ---------- MCP Tokens & Logs ----------

  function renderEndpointStatus() {
    const data = state.tokensData;
    const endpointPath = (data && data.mcpEndpoint) || '/mcp';
    const relPath = endpointPath.startsWith('./')
      ? endpointPath
      : `./${endpointPath.replace(/^\/+/, '')}`;
    let fullUrl = endpointPath;
    if (typeof window !== 'undefined' && window.location && window.location.href) {
      try {
        fullUrl = new URL(relPath, window.location.href).href;
      } catch (err) {
        fullUrl = `${window.location.origin}${endpointPath.startsWith('/') ? '' : '/'}${endpointPath}`;
      }
    }

    if (els.endpointUrl) {
      els.endpointUrl.value = fullUrl;
    }

    if (!data) {
      if (els.enabledBadge) {
        els.enabledBadge.className = 'mcp-badge mcp-badge--neutral';
        els.enabledBadge.textContent = '—';
      }
      if (els.accessBadge) {
        els.accessBadge.className = 'mcp-badge mcp-badge--neutral';
        els.accessBadge.textContent = '—';
      }
      if (els.endpointHint) els.endpointHint.textContent = '';
      return;
    }

    const enabled = Boolean(data.mcpEnabled);
    const allowPublic = Boolean(data.mcpAllowPublic);

    if (els.enabledBadge) {
      els.enabledBadge.className = `mcp-badge ${enabled ? 'mcp-badge--ok' : 'mcp-badge--danger'}`;
      els.enabledBadge.textContent = enabled
        ? tr('mcp.enabledBadge', null, 'Engedélyezve')
        : tr('mcp.disabledBadge', null, 'Letiltva');
    }

    if (els.accessBadge) {
      els.accessBadge.className = `mcp-badge ${allowPublic ? 'mcp-badge--warn' : 'mcp-badge--info'}`;
      els.accessBadge.textContent = allowPublic
        ? tr('mcp.accessPublicBadge', null, 'Nyilvános hozzáférés engedélyezett')
        : tr('mcp.accessTailnetBadge', null, 'Csak helyi / Tailscale');
    }

    if (els.endpointHint) {
      if (!enabled) {
        els.endpointHint.textContent = tr(
          'mcp.hintDisabled',
          null,
          'Az MCP-szerver jelenleg le van tiltva a szerver beállításaiban (MCP_ENABLED=false).'
        );
      } else if (allowPublic) {
        els.endpointHint.textContent = tr(
          'mcp.hintEnabledPublic',
          null,
          'A végpont aktív, és nyilvános elérés is engedélyezett (token továbbra is kötelező).'
        );
      } else {
        els.endpointHint.textContent = tr(
          'mcp.hintEnabledTailnet',
          null,
          'A végpont aktív, és csak privát hálózatról vagy Tailscale-ről fogad kéréseket.'
        );
      }
    }
  }

  function renderTokens() {
    if (!els.tokensList) return;
    const tokens = (state.tokensData && Array.isArray(state.tokensData.tokens))
      ? state.tokensData.tokens
      : [];

    if (tokens.length === 0) {
      els.tokensList.innerHTML = `<div class="mcp-empty">${escapeHtml(
        tr('mcp.tokensEmpty', null, 'Még nincs létrehozott MCP token.')
      )}</div>`;
      return;
    }

    els.tokensList.innerHTML = tokens
      .map((tok) => {
        const revoked = Boolean(tok.revoked);
        const isConfirming = !revoked && state.pendingRevokeId === tok.id;
        const createdText = formatDateTime(tok.createdAt);
        const lastUsedText = tok.lastUsedAt
          ? formatDateTime(tok.lastUsedAt)
          : tr('mcp.neverUsed', null, 'még nem volt használva');

        return `
          <div class="mcp-token-row${revoked ? ' is-revoked' : ''}">
            <div class="mcp-token-main">
              <div class="mcp-token-title-row">
                <span class="mcp-token-name">${escapeHtml(tok.name || '—')}</span>
                <span class="mcp-badge ${revoked ? 'mcp-badge--danger' : 'mcp-badge--ok'}">
                  ${escapeHtml(
                    revoked
                      ? tr('mcp.statusRevoked', null, 'Visszavonva')
                      : tr('mcp.statusActive', null, 'Aktív')
                  )}
                </span>
              </div>
              <div class="mcp-token-meta">
                <code class="mcp-masked">${escapeHtml(tok.tokenMasked || '••••')}</code>
                <span>${escapeHtml(
                  tr('mcp.createdAtLabel', { date: createdText }, `Létrehozva: ${createdText}`)
                )}</span>
                <span>${escapeHtml(
                  tr('mcp.lastUsedLabel', { date: lastUsedText }, `Utolsó használat: ${lastUsedText}`)
                )}</span>
              </div>
            </div>
            <div class="mcp-token-actions">
              ${
                revoked
                  ? ''
                  : isConfirming
                    ? `
                      <span class="mcp-inline-confirm-text">${escapeHtml(
                        tr('mcp.revokeConfirmText', null, 'Biztosan visszavonod a tokent?')
                      )}</span>
                      <button type="button" class="card-btn" data-mcp-revoke-cancel="1">
                        ${escapeHtml(tr('action.cancel', null, 'Mégse'))}
                      </button>
                      <button type="button" class="card-btn card-btn--danger" data-mcp-revoke-confirm="${escapeHtml(tok.id)}">
                        ${escapeHtml(tr('mcp.revokeConfirmBtn', null, 'Igen, visszavonás'))}
                      </button>
                    `
                    : `
                      <button type="button" class="card-btn card-btn--danger" data-mcp-revoke-ask="${escapeHtml(tok.id)}">
                        ${escapeHtml(tr('mcp.revokeBtn', null, 'Visszavonás'))}
                      </button>
                    `
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  function getLogStatusMeta(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'ok') {
      return { cls: 'mcp-badge--ok', label: tr('mcp.logStatusOk', null, 'OK') };
    }
    if (s === 'confirmation_required') {
      return { cls: 'mcp-badge--warn', label: tr('mcp.logStatusConfirm', null, 'Jóváhagyás kell') };
    }
    return { cls: 'mcp-badge--danger', label: tr('mcp.logStatusError', null, 'Hiba') };
  }

  function renderLogs() {
    if (!els.logsContainer) return;
    const logs = Array.isArray(state.logs) ? state.logs : [];

    if (logs.length === 0) {
      els.logsContainer.innerHTML = `<div class="mcp-empty">${escapeHtml(
        tr('mcp.logsEmpty', null, 'Még nincs naplózott MCP művelet.')
      )}</div>`;
      return;
    }

    const rowsHtml = logs
      .map((entry) => {
        const meta = getLogStatusMeta(entry.status);
        return `
          <tr>
            <td class="mcp-col-nowrap" data-label="${escapeHtml(tr('mcp.logColTime', null, 'Időpont'))}">
              ${escapeHtml(formatDateTime(entry.createdAt))}
            </td>
            <td data-label="${escapeHtml(tr('mcp.logColClient', null, 'Kliens'))}">
              ${escapeHtml(entry.clientName || '—')}
            </td>
            <td data-label="${escapeHtml(tr('mcp.logColTool', null, 'Eszköz'))}">
              <code class="mcp-tool-code">${escapeHtml(entry.toolName || '—')}</code>
            </td>
            <td data-label="${escapeHtml(tr('mcp.logColTarget', null, 'Érintett elem'))}">
              ${escapeHtml(entry.target || '—')}
            </td>
            <td data-label="${escapeHtml(tr('mcp.logColStatus', null, 'Állapot'))}">
              <span class="mcp-badge ${meta.cls}">${escapeHtml(meta.label)}</span>
            </td>
            <td data-label="${escapeHtml(tr('mcp.logColSummary', null, 'Összefoglaló'))}">
              ${escapeHtml(entry.summary || '—')}
            </td>
          </tr>
        `;
      })
      .join('');

    els.logsContainer.innerHTML = `
      <div class="mcp-table-scroll">
        <table class="mcp-log-table">
          <thead>
            <tr>
              <th>${escapeHtml(tr('mcp.logColTime', null, 'Időpont'))}</th>
              <th>${escapeHtml(tr('mcp.logColClient', null, 'Kliens'))}</th>
              <th>${escapeHtml(tr('mcp.logColTool', null, 'Eszköz'))}</th>
              <th>${escapeHtml(tr('mcp.logColTarget', null, 'Érintett elem'))}</th>
              <th>${escapeHtml(tr('mcp.logColStatus', null, 'Állapot'))}</th>
              <th>${escapeHtml(tr('mcp.logColSummary', null, 'Összefoglaló'))}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  async function loadTokens() {
    if (state.loadingTokens) return;
    state.loadingTokens = true;
    try {
      const data = await apiJson('./api/mcp/tokens', { method: 'GET' });
      state.tokensData = data;
      renderEndpointStatus();
      renderTokens();
    } catch (err) {
      renderEndpointStatus();
      showMcpFeedback(
        err.message || tr('mcp.tokensLoadError', null, 'Nem sikerült betölteni az MCP tokeneket.'),
        true
      );
    } finally {
      state.loadingTokens = false;
    }
  }

  async function loadLogs() {
    if (state.loadingLogs) return;
    state.loadingLogs = true;
    try {
      const data = await apiJson('./api/mcp/logs?limit=100', { method: 'GET' });
      state.logs = Array.isArray(data.logs) ? data.logs : [];
      renderLogs();
    } catch (err) {
      showMcpFeedback(
        err.message || tr('mcp.logsLoadError', null, 'Nem sikerült betölteni az MCP-naplót.'),
        true
      );
    } finally {
      state.loadingLogs = false;
    }
  }

  async function load() {
    state.loadedOnce = true;
    await Promise.all([loadTokens(), loadLogs()]);
  }

  async function handleCreateToken(event) {
    event.preventDefault();
    const name = els.tokenNameInput ? els.tokenNameInput.value.trim() : '';
    if (!name) {
      showMcpFeedback(tr('mcp.tokenNameRequired', null, 'Adj meg egy nevet a tokennek.'), true);
      if (els.tokenNameInput) els.tokenNameInput.focus();
      return;
    }

    if (els.btnCreateToken) els.btnCreateToken.disabled = true;
    try {
      const res = await apiJson('./api/mcp/tokens', {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      if (els.tokenNameInput) els.tokenNameInput.value = '';
      if (res.token && els.newTokenBox && els.newTokenValue) {
        els.newTokenValue.value = res.token;
        els.newTokenBox.hidden = false;
      }
      showMcpFeedback(tr('mcp.tokenCreated', null, 'Új MCP token létrehozva. Másold ki most!'), false);
      await loadTokens();
    } catch (err) {
      showMcpFeedback(
        err.message || tr('mcp.tokenCreateError', null, 'Nem sikerült létrehozni a tokent.'),
        true
      );
    } finally {
      if (els.btnCreateToken) els.btnCreateToken.disabled = false;
    }
  }

  async function handleRevokeToken(tokenId) {
    if (!tokenId) return;
    try {
      await apiJson(`./api/mcp/tokens/${encodeURIComponent(tokenId)}`, {
        method: 'DELETE'
      });
      state.pendingRevokeId = null;
      showMcpFeedback(tr('mcp.tokenRevoked', null, 'Token visszavonva.'), false);
      await loadTokens();
    } catch (err) {
      showMcpFeedback(
        err.message || tr('mcp.tokenRevokeError', null, 'Nem sikerült visszavonni a tokent.'),
        true
      );
    }
  }

  function bindEvents() {
    if (els.btnCheckUpdate) {
      els.btnCheckUpdate.addEventListener('click', handleCheckUpdate);
    }
    if (els.btnCloseUpdateModal) {
      els.btnCloseUpdateModal.addEventListener('click', closeUpdateModal);
    }
    if (els.btnCancelUpdateModal) {
      els.btnCancelUpdateModal.addEventListener('click', closeUpdateModal);
    }
    if (els.updateModal) {
      els.updateModal.addEventListener('click', (event) => {
        if (event.target === els.updateModal) closeUpdateModal();
      });
    }
    if (els.btnConfirmAppUpdate) {
      els.btnConfirmAppUpdate.addEventListener('click', handleConfirmUpdate);
    }
    if (els.btnCopyDockerCmd) {
      els.btnCopyDockerCmd.addEventListener('click', async () => {
        const ok = await copyText(els.updateDockerCmd ? els.updateDockerCmd.value : '');
        showUpdateFeedback(
          ok
            ? tr('mcp.copied', null, 'Másolva a vágólapra.')
            : tr('mcp.copyFailed', null, 'A másolás nem sikerült.'),
          !ok
        );
      });
    }

    if (els.btnRefresh) {
      els.btnRefresh.addEventListener('click', load);
    }
    if (els.btnRefreshLogs) {
      els.btnRefreshLogs.addEventListener('click', loadLogs);
    }
    if (els.btnCopyUrl) {
      els.btnCopyUrl.addEventListener('click', async () => {
        const ok = await copyText(els.endpointUrl ? els.endpointUrl.value : '');
        showMcpFeedback(
          ok
            ? tr('mcp.copied', null, 'Másolva a vágólapra.')
            : tr('mcp.copyFailed', null, 'A másolás nem sikerült.'),
          !ok
        );
      });
    }
    if (els.tokenForm) {
      els.tokenForm.addEventListener('submit', handleCreateToken);
    }
    if (els.btnCopyNewToken) {
      els.btnCopyNewToken.addEventListener('click', async () => {
        const ok = await copyText(els.newTokenValue ? els.newTokenValue.value : '');
        showMcpFeedback(
          ok
            ? tr('mcp.copied', null, 'Másolva a vágólapra.')
            : tr('mcp.copyFailed', null, 'A másolás nem sikerült.'),
          !ok
        );
      });
    }
    if (els.btnDismissNewToken) {
      els.btnDismissNewToken.addEventListener('click', () => {
        if (els.newTokenBox) els.newTokenBox.hidden = true;
        if (els.newTokenValue) els.newTokenValue.value = '';
      });
    }

    if (els.tokensList) {
      els.tokensList.addEventListener('click', (event) => {
        const askBtn = event.target.closest('[data-mcp-revoke-ask]');
        if (askBtn) {
          state.pendingRevokeId = askBtn.dataset.mcpRevokeAsk;
          renderTokens();
          return;
        }
        const cancelBtn = event.target.closest('[data-mcp-revoke-cancel]');
        if (cancelBtn) {
          state.pendingRevokeId = null;
          renderTokens();
          return;
        }
        const confirmBtn = event.target.closest('[data-mcp-revoke-confirm]');
        if (confirmBtn) {
          handleRevokeToken(confirmBtn.dataset.mcpRevokeConfirm);
        }
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && els.updateModal && !els.updateModal.hidden) {
        event.stopPropagation();
        closeUpdateModal();
      }
    });

    if (I18N && typeof I18N.onChange === 'function') {
      I18N.onChange(() => {
        renderVersionText();
        renderEndpointStatus();
        renderTokens();
        renderLogs();
      });
    }
  }

  function init() {
    renderVersionText();
    renderEndpointStatus();
    bindEvents();
    fetchVersionInfo();
  }

  window.BevasarlolistaMCP = {
    load,
    loadTokens,
    loadLogs,
    checkUpdate: handleCheckUpdate
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
