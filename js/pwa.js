(() => {
  'use strict';

  const installBtn = document.getElementById('btn-install-pwa');
  const installNote = document.getElementById('pwa-install-note');
  const statusBadge = document.getElementById('pwa-status-badge');
  const mobileInstallBtn = document.getElementById('mobile-btn-install-pwa');
  const mobileInstallNote = document.getElementById('mobile-pwa-install-note');
  const mobileStatusBadge = document.getElementById('mobile-pwa-status-badge');
  const updateBanner = document.getElementById('sw-update-banner');
  const updateBtn = document.getElementById('btn-sw-update');

  function tr(key, fallback) {
    const i18n = window.BevasarlolistaI18N;
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(key);
    }
    return fallback;
  }

  let deferredPrompt = null;
  let waitingWorker = null;
  let refreshing = false;
  let userRequestedUpdate = false;

  function isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function getManualInstallHint() {
    const ua = navigator.userAgent || '';
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isFirefox = /Firefox/i.test(ua);

    if (isIOS) {
      return tr(
        'pwa.hintIOS',
        'iOS Safari: koppints a Megosztás ikonra, majd válaszd a „Főképernyőhöz adás” opciót.'
      );
    }
    if (isFirefox) {
      return tr(
        'pwa.hintFirefox',
        'Firefox: a böngésző menüjéből add hozzá a kezdőképernyőhöz vagy a könyvjelzőkhöz.'
      );
    }
    const isDesktopChromeEdge =
      /(Chrome|Edg)\//i.test(ua) && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    if (isDesktopChromeEdge) {
      return tr(
        'pwa.hintDesktop',
        'Chrome / Edge: kattints a címsor jobb oldalán lévő telepítés ikonra, vagy a böngésző menüjében válaszd a „Telepítés” opciót.'
      );
    }
    return tr(
      'pwa.hintGeneric',
      'A böngésző menüjében válaszd a „Telepítés” vagy „Hozzáadás a kezdőképernyőhöz” lehetőséget.'
    );
  }

  let justInstalled = false;

  function updateInstallUI() {
    if (updateBtn) {
      updateBtn.textContent = userRequestedUpdate
        ? tr('update.updating', 'Frissítés...')
        : tr('update.btn', 'Frissítés');
    }

    const targets = [
      { btn: installBtn, note: installNote, badge: statusBadge },
      { btn: mobileInstallBtn, note: mobileInstallNote, badge: mobileStatusBadge }
    ].filter((item) => item.btn && item.note && item.badge);

    if (targets.length === 0) return;

    if (justInstalled || isStandalone()) {
      const badgeText = tr('pwa.badgeInstalled', 'Telepítve');
      const noteText = justInstalled
        ? tr(
            'pwa.noteJustInstalled',
            'Sikeresen telepítve! Most már a kezdőképernyőről is megnyithatod.'
          )
        : tr(
            'pwa.noteInstalled',
            'Az alkalmazás telepített, önálló módban fut és offline is elérhető.'
          );
      targets.forEach(({ btn, note, badge }) => {
        btn.hidden = true;
        badge.textContent = badgeText;
        badge.classList.add('is-installed');
        note.textContent = noteText;
      });
      return;
    }

    if (deferredPrompt) {
      const badgeText = tr('pwa.badgeInstallable', 'Telepíthető');
      const noteText = tr(
        'pwa.noteInstallable',
        'Telepítsd egy koppintással a gyorsabb és offline eléréshez.'
      );
      targets.forEach(({ btn, note, badge }) => {
        badge.classList.remove('is-installed');
        badge.textContent = badgeText;
        btn.hidden = false;
        note.textContent = noteText;
      });
    } else {
      const badgeText = tr('pwa.badgeWeb', 'Web');
      const hintText = getManualInstallHint();
      targets.forEach(({ btn, note, badge }) => {
        badge.classList.remove('is-installed');
        badge.textContent = badgeText;
        btn.hidden = true;
        note.textContent = hintText;
      });
    }
  }

  function showUpdateBanner(worker) {
    waitingWorker = worker;
    if (updateBanner) {
      updateBanner.hidden = false;
    }
  }

  function bindInstallEvents() {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredPrompt = event;
      updateInstallUI();
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      justInstalled = true;
      updateInstallUI();
    });

    const onInstallClick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try {
        await deferredPrompt.userChoice;
      } finally {
        deferredPrompt = null;
        updateInstallUI();
      }
    };

    if (installBtn) {
      installBtn.addEventListener('click', onInstallClick);
    }
    if (mobileInstallBtn) {
      mobileInstallBtn.addEventListener('click', onInstallClick);
    }

    if (updateBtn) {
      updateBtn.addEventListener('click', () => {
        if (waitingWorker) {
          userRequestedUpdate = true;
          updateBtn.disabled = true;
          updateBtn.textContent = tr('update.updating', 'Frissítés...');
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', updateInstallUI);
    }

    if (
      window.BevasarlolistaI18N &&
      typeof window.BevasarlolistaI18N.onChange === 'function'
    ) {
      window.BevasarlolistaI18N.onChange(updateInstallUI);
    }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;

    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing || (!hadController && !userRequestedUpdate)) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', async () => {
      try {
        const registration = await navigator.serviceWorker.register('./sw.js', {
          scope: './'
        });

        if (registration.waiting) {
          showUpdateBanner(registration.waiting);
        }

        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;

          newWorker.addEventListener('statechange', () => {
            if (
              newWorker.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              showUpdateBanner(newWorker);
            }
          });
        });

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
          }
        });
      } catch (err) {
        console.warn('Service Worker regisztráció sikertelen:', err);
      }
    });
  }

  bindInstallEvents();
  updateInstallUI();
  registerServiceWorker();
})();
