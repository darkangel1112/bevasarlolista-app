(() => {
  'use strict';

  const installBtn = document.getElementById('btn-install-pwa');
  const installNote = document.getElementById('pwa-install-note');
  const statusBadge = document.getElementById('pwa-status-badge');
  const updateBanner = document.getElementById('sw-update-banner');
  const updateBtn = document.getElementById('btn-sw-update');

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
      return 'iOS Safari: koppints a Megosztás ikonra, majd válaszd a „Főképernyőhöz adás” opciót.';
    }
    if (isFirefox) {
      return 'Firefox: a böngésző menüjéből add hozzá a kezdőképernyőhöz vagy a könyvjelzőkhöz.';
    }
    return 'A böngésző menüjében válaszd a „Telepítés” vagy „Hozzáadás a kezdőképernyőhöz” lehetőséget.';
  }

  function updateInstallUI() {
    if (!installBtn || !installNote || !statusBadge) return;

    if (isStandalone()) {
      installBtn.hidden = true;
      statusBadge.textContent = 'Telepítve';
      statusBadge.classList.add('is-installed');
      installNote.textContent =
        'Az alkalmazás telepített, önálló módban fut és offline is elérhető.';
      return;
    }

    statusBadge.classList.remove('is-installed');

    if (deferredPrompt) {
      statusBadge.textContent = 'Telepíthető';
      installBtn.hidden = false;
      installNote.textContent =
        'Telepítsd egy koppintással a gyorsabb és offline eléréshez.';
    } else {
      statusBadge.textContent = 'Web';
      installBtn.hidden = true;
      installNote.textContent = getManualInstallHint();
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
      if (statusBadge) {
        statusBadge.textContent = 'Telepítve';
        statusBadge.classList.add('is-installed');
      }
      if (installBtn) {
        installBtn.hidden = true;
      }
      if (installNote) {
        installNote.textContent =
          'Sikeresen telepítve! Most már a kezdőképernyőről is megnyithatod.';
      }
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        try {
          await deferredPrompt.userChoice;
        } finally {
          deferredPrompt = null;
          updateInstallUI();
        }
      });
    }

    if (updateBtn) {
      updateBtn.addEventListener('click', () => {
        if (waitingWorker) {
          userRequestedUpdate = true;
          updateBtn.disabled = true;
          updateBtn.textContent = 'Frissítés...';
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', updateInstallUI);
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
