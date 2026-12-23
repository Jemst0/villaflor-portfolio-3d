import { PORTFOLIO_ITEMS, PROFILE_DATA, assetUrl } from '../data/portfolio.js';

const CATEGORIES = [
  { key: 'all', label: 'All Works' },
  { key: 'branding', label: 'Brand & Events' },
  { key: 'pubmats', label: 'Pubmats' },
  { key: 'merchandise', label: 'Merch & Print' },
  { key: 'tech', label: 'Tech & Innovation' },
];

/**
 * Manages all HUD widgets, contextual prompts, accessible modals,
 * archive filtering/search, keyboard/touch input mapping, and toasts.
 */
export class UIManager {
  constructor(soundEngine, callbacks = {}) {
    this.soundEngine = soundEngine;
    this.callbacks = callbacks;

    this.activeModalId = null;
    this.returnModalId = null;
    this.lastFocus = null;
    this.currentProjectIndex = 0;
    this.activeCategory = 'all';
    this.searchQuery = '';
    this.activeTrigger = null;
    this.toastTimer = null;

    this.cacheDom();
    this.populateAboutModal();
    this.buildArchiveTabs();
    this.renderArchive();
    this.initControlsVisibility();
    this.bindEvents();
  }

  initControlsVisibility() {
    let show = false;
    try {
      show = localStorage.getItem('villaflor3d_show_controls') === 'true';
    } catch {
      show = false;
    }
    this.setControlsVisible(show, false);
  }

  setControlsVisible(visible, announce = true) {
    const show = Boolean(visible);
    document.body.classList.toggle('show-controls', show);
    this.btnControlsToggle?.setAttribute('aria-pressed', String(show));
    this.modalControlsToggle?.setAttribute('aria-pressed', String(show));
    if (this.modalControlsToggle) {
      this.modalControlsToggle.textContent = show
        ? 'Hide On-Screen Controls (Click-to-Move Only)'
        : 'Show On-Screen Controls (WASD / Mobile Pad)';
    }
    try {
      localStorage.setItem('villaflor3d_show_controls', String(show));
    } catch {
      // ignore storage errors
    }
    if (announce) {
      this.showToast(show ? 'On-screen controls shown' : 'On-screen controls hidden (click ground to move)');
    }
  }

  toggleControlsHud() {
    const next = !document.body.classList.contains('show-controls');
    this.setControlsVisible(next, true);
  }

  cacheDom() {
    this.loader = document.getElementById('loader');
    this.loaderBar = document.getElementById('loader-bar');
    this.loaderStatus = document.getElementById('loader-status');
    this.fallback = document.getElementById('webgl-fallback');

    this.zonePrompt = document.getElementById('zone-prompt');
    this.zonePromptBtn = document.getElementById('zone-prompt-btn');
    this.promptBadge = document.getElementById('prompt-badge');
    this.promptTitle = document.getElementById('prompt-title');
    this.promptHint = document.getElementById('prompt-hint');

    this.speedValue = document.getElementById('speed-value');
    this.currentZone = document.getElementById('current-zone');
    this.lapHud = document.getElementById('lap-hud');
    this.lapTimeEl = document.getElementById('lap-time');
    this.lapGateEl = document.getElementById('lap-gate');
    this.toast = document.getElementById('toast');
    this.portalFade = document.getElementById('museum-portal-fade');
    this.btnControlsToggle = document.getElementById('btn-controls-toggle');
    this.modalControlsToggle = document.getElementById('modal-controls-toggle');

    this.btnAudio = document.getElementById('btn-audio');
    this.audioIcon = document.getElementById('audio-icon');
    this.btnCamera = document.getElementById('btn-camera');
    this.cameraLabel = document.getElementById('camera-label');
    this.btnReset = document.getElementById('btn-reset');
    this.btnHelp = document.getElementById('btn-help');
    this.btnArchive = document.getElementById('btn-archive');
    this.skipBtn = document.getElementById('skip-to-archive');

    this.projectImg = document.getElementById('project-modal-img');
    this.projectTitle = document.getElementById('project-modal-title');
    this.projectCounter = document.getElementById('project-modal-counter');
    this.projectTag = document.getElementById('project-modal-tag');
    this.projectEvent = document.getElementById('project-modal-event');
    this.projectOrg = document.getElementById('project-modal-org');
    this.projectCategory = document.getElementById('project-modal-category');
    this.projectRole = document.getElementById('project-modal-role');
    this.projectYear = document.getElementById('project-modal-year');
    this.projectDesc = document.getElementById('project-modal-desc');

    this.archiveSearch = document.getElementById('archive-search');
    this.archiveTabs = document.getElementById('archive-tabs');
    this.archiveGrid = document.getElementById('archive-grid');
    this.archiveCount = document.getElementById('archive-count');
    this.archiveEmpty = document.getElementById('archive-empty');
  }

  setLoading(percent, status) {
    if (this.loaderBar) this.loaderBar.style.width = `${Math.min(100, Math.max(5, percent))}%`;
    if (this.loaderStatus && status) this.loaderStatus.textContent = status;
  }

  hideLoader() {
    this.loader?.classList.add('is-hidden');
  }

  showFallback() {
    this.hideLoader();
    if (this.fallback) this.fallback.hidden = false;
  }

  showToast(message) {
    if (!this.toast) return;
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast.classList.remove('is-visible');
    }, 2800);
  }

  setTrigger(trigger) {
    this.activeTrigger = trigger;
    if (!trigger) {
      this.zonePrompt.classList.remove('is-visible');
      return;
    }
    this.promptBadge.textContent = trigger.badge || 'OPEN';
    this.promptTitle.textContent = trigger.label;
    this.promptHint.textContent = trigger.hint || 'Press ENTER or click';
    this.zonePrompt.classList.add('is-visible');
  }

  updateTelemetry(kmh, zoneName) {
    if (this.speedValue) this.speedValue.textContent = String(kmh);
    if (this.currentZone) this.currentZone.textContent = zoneName;
    const keyMap = {
      'Design Lab': 'lab',
      'Test Track': 'track',
    };
    const key = keyMap[zoneName] || zoneName.toLowerCase();
    document.querySelectorAll('.zone-pill').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.warp === key);
    });
  }

  updateLapHud(state) {
    if (!this.lapHud) return;
    if (!state || !state.active) {
      this.lapHud.hidden = true;
      return;
    }
    this.lapHud.hidden = false;
    if (this.lapTimeEl) {
      const mins = Math.floor(state.time / 60);
      const rem = state.time - mins * 60;
      this.lapTimeEl.textContent = mins > 0
        ? `${mins}:${rem.toFixed(2).padStart(5, '0')}`
        : `${rem.toFixed(2)}s`;
    }
    if (this.lapGateEl) {
      const displayGate = state.gate === 0 ? state.totalGates : state.gate;
      this.lapGateEl.textContent = `GATE ${displayGate} / ${state.totalGates}`;
    }
  }

  openModal(modalId, { fromModal = null } = {}) {
    if (this.activeModalId && this.activeModalId !== modalId) {
      const prev = document.getElementById(this.activeModalId);
      if (prev) prev.hidden = true;
    }
    if (fromModal) this.returnModalId = fromModal;
    else if (!this.activeModalId) this.returnModalId = null;
    const el = document.getElementById(modalId);
    if (!el) return;
    if (!this.activeModalId) this.lastFocus = document.activeElement;
    el.hidden = false;
    this.activeModalId = modalId;
    this.callbacks.onModalStateChange?.(true);

    const focusTarget = el.querySelector('input, button[data-close-modal], button');
    focusTarget?.focus();
  }

  closeModal(modalId = this.activeModalId) {
    if (!modalId) return;
    const el = document.getElementById(modalId);
    if (el) el.hidden = true;
    if (this.activeModalId === modalId) {
      const nextModal = modalId === 'project-modal' ? this.returnModalId : null;
      this.activeModalId = null;
      if (nextModal) {
        this.returnModalId = null;
        this.openModal(nextModal);
        return;
      }
      this.returnModalId = null;
      this.callbacks.onModalStateChange?.(false);
      this.lastFocus?.focus?.();
    }
  }

  enterMuseumGallery() {
    if (this.navigatingToGallery) return;
    this.navigatingToGallery = true;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.portalFade?.classList.add('is-active');
    setTimeout(() => {
      window.location.href = './gallery.html';
    }, reduced ? 60 : 620);
  }

  playMuseumExitFade() {
    if (!this.portalFade) return;
    this.portalFade.classList.add('is-active');
    requestAnimationFrame(() => {
      setTimeout(() => {
        this.portalFade?.classList.remove('is-active');
      }, 120);
    });
  }

  handleAction(type, payload) {
    if (type === 'project') {
      const idx = PORTFOLIO_ITEMS.findIndex((p) => p.id === payload);
      this.openProject(idx >= 0 ? idx : 0);
    } else if (type === 'museum' || type === 'archive') {
      this.enterMuseumGallery();
    } else if (type === 'about') {
      this.openModal('about-modal');
    } else if (type === 'email') {
      this.copyEmail();
    } else if (type === 'linkedin') {
      window.open(PROFILE_DATA.linkedin, '_blank', 'noopener,noreferrer');
      this.showToast('Opening LinkedIn profile…');
    } else if (type === 'mood') {
      this.callbacks.onCycleMood?.();
    } else if (type === 'rerack') {
      this.callbacks.onRerackBowling?.();
    }
  }

  openProject(index) {
    const total = PORTFOLIO_ITEMS.length;
    this.currentProjectIndex = ((index % total) + total) % total;
    const item = PORTFOLIO_ITEMS[this.currentProjectIndex];

    this.projectTitle.textContent = item.title;
    this.projectCounter.textContent = `${this.currentProjectIndex + 1} / ${total}`;
    this.projectImg.src = assetUrl(item.opt);
    this.projectImg.alt = `${item.title} — ${item.event}`;
    this.projectTag.textContent = item.tag;
    this.projectTag.style.backgroundColor = item.accentColor || '#c83e29';
    this.projectEvent.textContent = item.event;
    this.projectOrg.textContent = item.org;
    this.projectCategory.textContent = item.categoryLabel;
    this.projectRole.textContent = item.role;
    this.projectYear.textContent = item.year;
    this.projectDesc.textContent = item.description;

    this.openModal('project-modal');
  }

  buildArchiveTabs() {
    this.archiveTabs.innerHTML = '';
    CATEGORIES.forEach((cat) => {
      const count = cat.key === 'all'
        ? PORTFOLIO_ITEMS.length
        : PORTFOLIO_ITEMS.filter((i) => i.category === cat.key).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-tab${cat.key === this.activeCategory ? ' is-active' : ''}`;
      btn.dataset.category = cat.key;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(cat.key === this.activeCategory));
      btn.innerHTML = `${cat.label} <span class="tab-count">${count}</span>`;
      btn.addEventListener('click', () => {
        this.activeCategory = cat.key;
        this.archiveTabs.querySelectorAll('.filter-tab').forEach((t) => {
          const active = t.dataset.category === cat.key;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', String(active));
        });
        this.renderArchive();
      });
      this.archiveTabs.appendChild(btn);
    });
  }

  renderArchive() {
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = PORTFOLIO_ITEMS.filter((item) => {
      if (this.activeCategory !== 'all' && item.category !== this.activeCategory) return false;
      if (!q) return true;
      return [item.title, item.event, item.org, item.role, item.tag, item.categoryLabel]
        .some((field) => String(field).toLowerCase().includes(q));
    });

    this.archiveCount.textContent = `Showing ${filtered.length} of ${PORTFOLIO_ITEMS.length} verified projects`;
    this.archiveGrid.innerHTML = '';

    if (filtered.length === 0) {
      this.archiveEmpty.hidden = false;
      return;
    }
    this.archiveEmpty.hidden = true;

    filtered.forEach((item) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'work-card';
      card.innerHTML = `
        <img class="work-card-thumb" src="${assetUrl(item.thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" />
        <div class="work-card-body">
          <span class="work-card-tag">${escapeHtml(item.tag)}</span>
          <span class="work-card-title">${escapeHtml(item.title)}</span>
          <span class="work-card-meta">${escapeHtml(item.org)} • ${escapeHtml(item.year)}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        const idx = PORTFOLIO_ITEMS.findIndex((p) => p.id === item.id);
        this.returnModalId = 'archive-modal';
        this.openProject(idx);
      });
      this.archiveGrid.appendChild(card);
    });
  }

  populateAboutModal() {
    const portrait = document.getElementById('about-portrait');
    if (portrait) portrait.src = assetUrl(PROFILE_DATA.portrait);
    document.getElementById('about-headline').textContent = PROFILE_DATA.headline;
    document.getElementById('about-tagline').textContent = PROFILE_DATA.tagline;

    const metricsEl = document.getElementById('about-metrics');
    metricsEl.innerHTML = PROFILE_DATA.metrics.map((m) => `
      <div class="metric-card">
        <div class="metric-val">${escapeHtml(m.value)}</div>
        <div class="metric-label">${escapeHtml(m.label)}</div>
      </div>
    `).join('');

    const timelineEl = document.getElementById('about-timeline');
    timelineEl.innerHTML = PROFILE_DATA.leadership.map((l) => `
      <li class="timeline-item">
        <div class="timeline-period">${escapeHtml(l.period)}</div>
        <h4 class="timeline-role">${escapeHtml(l.role)}</h4>
        <p class="timeline-org">${escapeHtml(l.org)}</p>
        <p class="timeline-desc">${escapeHtml(l.desc)}</p>
      </li>
    `).join('');

    const awardsEl = document.getElementById('about-awards');
    awardsEl.innerHTML = PROFILE_DATA.awards.map((a) => `
      <article class="award-card">
        <div class="award-meta"><span>${escapeHtml(a.category)}</span><span>${escapeHtml(a.year)}</span></div>
        <h4 class="award-title">${escapeHtml(a.title)}</h4>
        <p class="award-desc">${escapeHtml(a.desc)}</p>
      </article>
    `).join('');
  }

  async copyEmail() {
    try {
      await navigator.clipboard.writeText(PROFILE_DATA.email);
      this.showToast(`Copied: ${PROFILE_DATA.email}`);
    } catch {
      this.showToast(`Email: ${PROFILE_DATA.email}`);
    }
  }

  bindEvents() {
    // Warp buttons
    document.querySelectorAll('[data-warp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.soundEngine.unlock();
        this.callbacks.onWarp?.(btn.dataset.warp);
      });
    });

    // Header actions
    this.btnArchive.addEventListener('click', () => {
      this.soundEngine.unlock();
      this.soundEngine.playMuseumEnter();
      this.enterMuseumGallery();
    });
    this.btnHelp.addEventListener('click', () => this.openModal('help-modal'));
    this.btnControlsToggle?.addEventListener('click', () => this.toggleControlsHud());
    this.modalControlsToggle?.addEventListener('click', () => this.toggleControlsHud());
    this.btnReset.addEventListener('click', () => {
      this.soundEngine.unlock();
      this.callbacks.onReset?.();
    });

    this.btnAudio.addEventListener('click', () => {
      this.soundEngine.unlock();
      const muted = this.soundEngine.toggleMute();
      this.btnAudio.setAttribute('aria-pressed', String(muted));
      this.audioIcon.textContent = muted ? 'OFF' : 'SFX';
      this.showToast(muted ? 'Audio muted' : 'Audio enabled');
    });

    this.btnCamera.addEventListener('click', () => {
      const wide = this.callbacks.onToggleCamera?.();
      this.btnCamera.setAttribute('aria-pressed', String(wide));
      this.cameraLabel.textContent = wide ? 'WIDE' : 'CAM';
      this.showToast(wide ? 'Camera: Wide overview' : 'Camera: Isometric follow');
    });

    // Fallback buttons
    document.getElementById('fallback-archive-btn')?.addEventListener('click', () => {
      window.location.href = './gallery.html';
    });
    document.getElementById('fallback-retry-btn')?.addEventListener('click', () => window.location.reload());

    // Prompt click
    this.zonePromptBtn.addEventListener('click', () => {
      this.soundEngine.unlock();
      if (this.activeTrigger) {
        this.handleAction(this.activeTrigger.actionType, this.activeTrigger.payload);
      }
    });

    // Modal close buttons & backdrop clicks
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.closeModal(backdrop.id);
      });
    });

    // Project Lightbox nav
    document.getElementById('project-prev-btn').addEventListener('click', () => this.openProject(this.currentProjectIndex - 1));
    document.getElementById('project-next-btn').addEventListener('click', () => this.openProject(this.currentProjectIndex + 1));
    document.getElementById('project-archive-btn').addEventListener('click', () => this.openModal('archive-modal'));

    // Archive search & clear
    this.archiveSearch.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      this.renderArchive();
    });
    document.getElementById('archive-clear-btn').addEventListener('click', () => {
      this.searchQuery = '';
      this.activeCategory = 'all';
      this.archiveSearch.value = '';
      this.buildArchiveTabs();
      this.renderArchive();
    });

    // About email copy
    document.getElementById('about-copy-email').addEventListener('click', () => this.copyEmail());

    // Touch controls
    document.querySelectorAll('[data-touch]').forEach((btn) => {
      const action = btn.dataset.touch;
      const setState = (val) => {
        this.soundEngine.unlock();
        btn.classList.toggle('is-active', val);
        this.callbacks.onControlChange?.({ [action]: val });
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture?.(e.pointerId);
        setState(true);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
        btn.addEventListener(ev, () => setState(false));
      });
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

      if (e.code === 'Escape' && this.activeModalId) {
        this.closeModal();
        return;
      }

      if (this.activeModalId === 'project-modal') {
        if (e.code === 'ArrowLeft') this.openProject(this.currentProjectIndex - 1);
        if (e.code === 'ArrowRight') this.openProject(this.currentProjectIndex + 1);
        return;
      }

      if (this.activeModalId || isTyping) return;

      this.soundEngine.unlock();
      this.setKeycapPressed(e.code, true);

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.callbacks.onControlChange?.({ forward: true });
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.callbacks.onControlChange?.({ backward: true });
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.callbacks.onControlChange?.({ left: true });
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.callbacks.onControlChange?.({ right: true });
          break;
        case 'Space':
          e.preventDefault();
          this.callbacks.onControlChange?.({ brake: true });
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.callbacks.onControlChange?.({ boost: true });
          break;
        case 'KeyH':
          this.soundEngine.playHorn();
          this.showToast('BEEP BEEP!');
          break;
        case 'KeyL':
          this.callbacks.onCycleMood?.();
          break;
        case 'KeyR':
          this.callbacks.onReset?.();
          break;
        case 'Enter':
          if (this.activeTrigger) {
            e.preventDefault();
            this.handleAction(this.activeTrigger.actionType, this.activeTrigger.payload);
          }
          break;
        default:
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.setKeycapPressed(e.code, false);
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.callbacks.onControlChange?.({ forward: false });
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.callbacks.onControlChange?.({ backward: false });
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.callbacks.onControlChange?.({ left: false });
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.callbacks.onControlChange?.({ right: false });
          break;
        case 'Space':
          this.callbacks.onControlChange?.({ brake: false });
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.callbacks.onControlChange?.({ boost: false });
          break;
        default:
          break;
      }
    });

    window.addEventListener('blur', () => {
      document.querySelectorAll('.keycap.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
      this.callbacks.onControlClear?.();
    });
  }

  setKeycapPressed(code, pressed) {
    const map = {
      ArrowUp: 'KeyW',
      ArrowDown: 'KeyS',
      ArrowLeft: 'KeyA',
      ArrowRight: 'KeyD',
      ShiftRight: 'ShiftLeft',
    };
    const key = map[code] || code;
    const cap = document.querySelector(`.keycap[data-key="${key}"]`);
    cap?.classList.toggle('is-pressed', pressed);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
