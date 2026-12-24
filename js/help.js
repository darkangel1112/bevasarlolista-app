(() => {
  'use strict';

  const openBtn = document.getElementById('btn-open-help');
  const modal = document.getElementById('help-modal');
  const closeBtn = document.getElementById('btn-close-help');
  const closeFooterBtn = document.getElementById('btn-close-help-footer');
  const searchInput = document.getElementById('help-search-input');
  const clearSearchBtn = document.getElementById('btn-clear-help-search');
  const sectionsContainer = document.getElementById('help-sections');
  const emptyState = document.getElementById('help-empty');
  const navButtons = Array.from(document.querySelectorAll('[data-help-jump]'));

  let lastFocused = null;

  function normalizeText(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function filterHelp() {
    if (!sectionsContainer || !searchInput) return;
    const raw = searchInput.value;
    const query = normalizeText(raw);

    if (clearSearchBtn) {
      clearSearchBtn.hidden = raw.length === 0;
    }

    const cards = Array.from(sectionsContainer.querySelectorAll('.help-card'));
    let visibleCount = 0;

    cards.forEach((card) => {
      if (!query) {
        card.hidden = false;
        visibleCount += 1;
        return;
      }
      const haystack = normalizeText(card.textContent);
      const match = haystack.includes(query);
      card.hidden = !match;
      if (match) visibleCount += 1;
    });

    if (emptyState) {
      emptyState.hidden = visibleCount > 0;
    }
  }

  function openHelp() {
    if (!modal || !modal.hidden) return;
    lastFocused = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    filterHelp();
    requestAnimationFrame(() => {
      if (searchInput) searchInput.focus();
    });
  }

  function closeHelp() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
  }

  if (openBtn) {
    openBtn.addEventListener('click', openHelp);
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', closeHelp);
  }
  if (closeFooterBtn) {
    closeFooterBtn.addEventListener('click', closeHelp);
  }

  if (modal) {
    modal.addEventListener('click', (event) => {
      if (event.target === modal) {
        closeHelp();
      }
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', filterHelp);
  }

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      filterHelp();
    });
  }

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.helpJump;
      if (!targetId) return;
      if (searchInput && searchInput.value) {
        searchInput.value = '';
        filterHelp();
      }
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  document.addEventListener('keydown', (event) => {
    if (!modal || modal.hidden) return;

    if (event.key === 'Escape') {
      event.stopPropagation();
      closeHelp();
      return;
    }

    if (event.key === 'Tab') {
      const focusables = Array.from(
        modal.querySelectorAll(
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

  if (window.BevasarlolistaI18N && typeof window.BevasarlolistaI18N.onChange === 'function') {
    window.BevasarlolistaI18N.onChange(() => {
      if (modal && !modal.hidden) {
        filterHelp();
      }
    });
  }
})();
