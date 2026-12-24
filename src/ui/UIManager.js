import { PORTFOLIO_ITEMS, PROFILE_DATA, assetUrl } from '../data/portfolio.js';
import { ZONE_CARDS, createMapTransform, detectZoneKey } from '../world/CampusMap.js';

/**
 * Manages the architectural HUD, Settings popover, Zone Preview Card,
 * curved-arc speedometer, interactive Full-Campus Map modal, accessible modals,
 * keyboard/touch controls, and WebGL fallback launcher.
 */
export class UIManager {
  constructor(soundEngine, callbacks = {}) {
    this.soundEngine = soundEngine;
    this.callbacks = callbacks;

    this.activeModalId = null;
    this.lastFocus = null;
    this.currentProjectIndex = 0;
    this.activeTrigger = null;
    this.activeZoneCard = null;
    this.toastTimer = null;
    this.settingsOpen = false;
    this.drawerOpen = false;
    this.perfHudVisible = false;
    this.perfHudPushed = false;
    this.perfPollTimer = null;

    this.cacheDom();
    this.populateAboutAndContact();
    this.initControlsVisibility();
    this.initPerfHud();
    this.bindEvents();
  }

  cacheDom() {
    this.loader = document.getElementById('loader');
    this.loaderBar = document.getElementById('loader-bar');
    this.loaderStatus = document.getElementById('loader-status');
    this.fallback = document.getElementById('webgl-fallback');

    this.btnSettings = document.getElementById('btn-settings');
    this.settingsPopover = document.getElementById('settings-popover');
    this.btnMobileMenu = document.getElementById('btn-mobile-menu');
    this.mobileDrawer = document.getElementById('mobile-drawer');

    this.qualitySelect = document.getElementById('quality-select');
    this.qualitySelectMobile = document.getElementById('quality-select-mobile');

    this.btnAudio = document.getElementById('btn-audio');
    this.audioState = document.getElementById('audio-state');
    this.settingsControlsToggle = document.getElementById('settings-controls-toggle');
    this.controlsState = document.getElementById('controls-state');
    this.btnControlsToggle = document.getElementById('btn-controls-toggle');
    this.btnPerfHud = document.getElementById('btn-perf-hud');
    this.perfHudState = document.getElementById('perf-hud-state');
    this.perfHud = document.getElementById('perf-hud');
    this.perfFps = document.getElementById('perf-fps');
    this.perfFrame = document.getElementById('perf-frame');
    this.perfDraws = document.getElementById('perf-draws');
    this.perfTris = document.getElementById('perf-tris');
    this.perfTex = document.getElementById('perf-tex');
    this.perfProfile = document.getElementById('perf-profile');
    this.perfGpu = document.getElementById('perf-gpu');
    this.btnReset = document.getElementById('btn-reset');
    this.btnHelp = document.getElementById('btn-help');
    this.btnOpenMap = document.getElementById('btn-open-map');
    this.drawerMapBtn = document.getElementById('drawer-map-btn');
    this.btnMinimap = document.getElementById('btn-minimap');
    this.fullMapCanvas = document.getElementById('full-map-canvas');

    this.zonePrompt = document.getElementById('zone-prompt');
    this.zonePromptBtn = document.getElementById('zone-prompt-btn');
    this.promptTitle = document.getElementById('prompt-title');

    this.zoneCard = document.getElementById('zone-card');
    this.zoneCardTitle = document.getElementById('zone-card-title');
    this.zoneCardMedia = document.getElementById('zone-card-media');
    this.zoneCardImg = document.getElementById('zone-card-img');
    this.zoneCardDesc = document.getElementById('zone-card-desc');
    this.zoneCardCta = document.getElementById('zone-card-cta');
    this.zoneCardCtaLabel = document.getElementById('zone-card-cta-label');

    this.speedValue = document.getElementById('speed-value');
    this.speedArcFill = document.getElementById('speed-arc-fill');
    this.currentZone = document.getElementById('current-zone');
    this.lapHud = document.getElementById('lap-hud');
    this.lapTimeEl = document.getElementById('lap-time');
    this.lapGateEl = document.getElementById('lap-gate');
    this.toast = document.getElementById('toast');
    this.portalFade = document.getElementById('museum-portal-fade');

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
    this.settingsControlsToggle?.setAttribute('aria-pressed', String(show));
    if (this.controlsState) this.controlsState.textContent = show ? 'ON' : 'OFF';
    try {
      localStorage.setItem('villaflor3d_show_controls', String(show));
    } catch {
      // ignore storage errors
    }
    if (announce) {
      this.showToast(show ? 'On-screen controls enabled' : 'On-screen controls hidden');
    }
  }

  toggleControlsHud() {
    this.setControlsVisible(!document.body.classList.contains('show-controls'), true);
  }

  initPerfHud() {
    const enabled = new URLSearchParams(window.location.search).get('perf') === '1';
    this.setPerfHudVisible(enabled, false);
  }

  setPerfHudVisible(visible, announce = true) {
    const show = Boolean(visible);
    this.perfHudVisible = show;
    if (this.perfHud) this.perfHud.hidden = !show;
    this.btnPerfHud?.setAttribute('aria-pressed', String(show));
    if (this.perfHudState) this.perfHudState.textContent = show ? 'ON' : 'OFF';

    if (show) {
      if (window.__VILLAFLOR_STATS__) {
        this.renderPerfStats(window.__VILLAFLOR_STATS__);
      }
      if (!this.perfHudPushed && !this.perfPollTimer) {
        this.perfPollTimer = setInterval(() => {
          if (this.perfHudVisible && window.__VILLAFLOR_STATS__) {
            this.renderPerfStats(window.__VILLAFLOR_STATS__);
          }
        }, 400);
      }
    } else if (this.perfPollTimer) {
      clearInterval(this.perfPollTimer);
      this.perfPollTimer = null;
    }

    if (announce) {
      this.showToast(show ? 'Performance stats enabled' : 'Performance stats hidden');
    }
  }

  togglePerfHud() {
    this.setPerfHudVisible(!this.perfHudVisible, true);
  }

  updatePerfHud(stats) {
    if (!this.perfHudPushed) {
      this.perfHudPushed = true;
      if (this.perfPollTimer) {
        clearInterval(this.perfPollTimer);
        this.perfPollTimer = null;
      }
    }
    if (!this.perfHud || !this.perfHudVisible || !stats) return;
    this.renderPerfStats(stats);
  }

  renderPerfStats(stats) {
    const setText = (el, val) => {
      if (el && el.textContent !== val) el.textContent = val;
    };
    const fps = stats.fps != null ? String(Math.round(stats.fps)) : '—';
    const frameRaw = stats.frameMs ?? stats.frame;
    const frame = typeof frameRaw === 'number' ? `${frameRaw.toFixed(1)}ms` : '—';
    const drawsRaw = stats.drawCalls ?? stats.draws;
    const draws = drawsRaw != null ? String(drawsRaw) : '—';
    const trisRaw = stats.triangles ?? stats.tris;
    const tris = trisRaw == null
      ? '—'
      : trisRaw >= 1000
        ? `${(trisRaw / 1000).toFixed(1)}k`
        : String(trisRaw);
    const texRaw = stats.textures ?? stats.tex;
    const tex = texRaw != null ? String(texRaw) : '—';
    const profileRaw = stats.quality ?? stats.profile;
    const profile = profileRaw ? String(profileRaw).toUpperCase() : '—';
    const gpu = stats.gpu ? String(stats.gpu) : '—';

    setText(this.perfFps, fps);
    setText(this.perfFrame, frame);
    setText(this.perfDraws, draws);
    setText(this.perfTris, tris);
    setText(this.perfTex, tex);
    setText(this.perfProfile, profile);
    setText(this.perfGpu, gpu);
    if (this.perfGpu && this.perfGpu.title !== gpu) {
      this.perfGpu.title = gpu;
    }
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
    }, 2600);
  }

  syncQuality(key) {
    if (this.qualitySelect && this.qualitySelect.value !== key) this.qualitySelect.value = key;
    if (this.qualitySelectMobile && this.qualitySelectMobile.value !== key) this.qualitySelectMobile.value = key;
  }

  syncMood(moodKey) {
    const map = { day: '0', sunset: '1', night: '2' };
    const idx = map[moodKey] ?? '1';
    document.querySelectorAll('[data-mood]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mood === idx);
    });
  }

  syncCameraMode(mode) {
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.cam === mode);
    });
  }

  setSettingsOpen(open) {
    this.settingsOpen = Boolean(open);
    if (this.settingsPopover) this.settingsPopover.hidden = !this.settingsOpen;
    this.btnSettings?.setAttribute('aria-expanded', String(this.settingsOpen));
    if (this.zoneCard) {
      this.zoneCard.hidden = this.settingsOpen || !this.activeZoneCard;
    }
    if (this.settingsOpen) this.setDrawerOpen(false);
  }

  setDrawerOpen(open) {
    this.drawerOpen = Boolean(open);
    if (this.mobileDrawer) this.mobileDrawer.hidden = !this.drawerOpen;
    this.btnMobileMenu?.setAttribute('aria-expanded', String(this.drawerOpen));
    if (this.drawerOpen) this.setSettingsOpen(false);
  }

  setTrigger(trigger) {
    this.activeTrigger = trigger;
    if (!trigger) {
      this.zonePrompt.classList.remove('is-visible');
      return;
    }
    this.promptTitle.textContent = trigger.label;
    this.zonePrompt.classList.add('is-visible');
  }

  setZoneCard(zoneKey) {
    const card = ZONE_CARDS[zoneKey];
    if (!card) {
      this.activeZoneCard = null;
      if (this.zoneCard) this.zoneCard.hidden = true;
      return;
    }
    this.activeZoneCard = card;
    if (!this.zoneCard) return;
    this.zoneCardTitle.textContent = card.title;
    this.zoneCardDesc.textContent = card.description;
    this.zoneCardCtaLabel.textContent = card.cta;
    if (card.thumb) {
      this.zoneCardMedia.hidden = false;
      this.zoneCardImg.src = assetUrl(card.thumb);
      this.zoneCardImg.alt = `${card.title} preview`;
    } else {
      this.zoneCardMedia.hidden = true;
    }
    this.zoneCard.hidden = false;
  }

  updateTelemetry(kmh, zoneLabel) {
    if (this.speedValue) this.speedValue.textContent = String(kmh);
    if (this.speedArcFill) {
      const pct = Math.min(1, kmh / 120);
      this.speedArcFill.setAttribute('stroke-dashoffset', String(165 * (1 - pct)));
    }
    if (this.currentZone && this.currentZone.textContent !== zoneLabel) {
      this.currentZone.textContent = zoneLabel;
    }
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

  openModal(modalId) {
    this.setSettingsOpen(false);
    this.setDrawerOpen(false);
    if (this.activeModalId && this.activeModalId !== modalId) {
      const prev = document.getElementById(this.activeModalId);
      if (prev) prev.hidden = true;
    }
    const el = document.getElementById(modalId);
    if (!el) return;
    if (!this.activeModalId) this.lastFocus = document.activeElement;
    el.hidden = false;
    this.activeModalId = modalId;
    if (modalId === 'map-modal') {
      this.callbacks.onRenderFullMap?.(this.fullMapCanvas);
    }
    this.callbacks.onModalStateChange?.(modalId !== 'map-modal');
    el.querySelector('button[data-close-modal], input, button')?.focus();
  }

  closeModal(modalId = this.activeModalId) {
    if (!modalId) return;
    const el = document.getElementById(modalId);
    if (el) el.hidden = true;
    if (this.activeModalId === modalId) {
      this.activeModalId = null;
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
    }, reduced ? 60 : 540);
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
    } else if (type === 'contact') {
      this.openModal('contact-modal');
    } else if (type === 'email') {
      this.copyEmail();
    } else if (type === 'linkedin') {
      window.open(PROFILE_DATA.linkedin, '_blank', 'noopener,noreferrer');
    } else if (type === 'mood') {
      this.callbacks.onCycleMood?.();
    } else if (type === 'rerack') {
      this.callbacks.onRerackBowling?.();
    } else if (type === 'reset') {
      this.callbacks.onReset?.();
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
    this.projectTag.style.backgroundColor = item.accentColor || '#1f5a56';
    this.projectEvent.textContent = item.event;
    this.projectOrg.textContent = item.org;
    this.projectCategory.textContent = item.categoryLabel;
    this.projectRole.textContent = item.role;
    this.projectYear.textContent = item.year;
    this.projectDesc.textContent = item.description;

    this.openModal('project-modal');
  }

  populateAboutAndContact() {
    const portrait = document.getElementById('about-portrait');
    if (portrait) portrait.src = assetUrl(PROFILE_DATA.portrait);
    document.getElementById('about-headline').textContent = PROFILE_DATA.headline;
    document.getElementById('about-tagline').textContent = PROFILE_DATA.tagline;

    document.getElementById('about-metrics').innerHTML = PROFILE_DATA.metrics.map((m) => `
      <div class="metric-card">
        <div class="metric-val">${escapeHtml(m.value)}</div>
        <div class="metric-label">${escapeHtml(m.label)}</div>
      </div>
    `).join('');

    document.getElementById('about-timeline').innerHTML = PROFILE_DATA.leadership.map((l) => `
      <li class="timeline-item">
        <div class="timeline-period">${escapeHtml(l.period)}</div>
        <h4 class="timeline-role">${escapeHtml(l.role)}</h4>
        <p class="timeline-org">${escapeHtml(l.org)}</p>
        <p class="timeline-desc">${escapeHtml(l.desc)}</p>
      </li>
    `).join('');

    document.getElementById('about-awards').innerHTML = PROFILE_DATA.awards.map((a) => `
      <article class="award-card">
        <div class="award-meta"><span>${escapeHtml(a.category)}</span><span>${escapeHtml(a.year)}</span></div>
        <h4 class="award-title">${escapeHtml(a.title)}</h4>
        <p class="award-desc">${escapeHtml(a.desc)}</p>
      </article>
    `).join('');

    document.getElementById('contact-email-val').textContent = PROFILE_DATA.email;
    document.getElementById('contact-phone-val').textContent = PROFILE_DATA.phone;
    document.getElementById('contact-loc-val').textContent = PROFILE_DATA.location;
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
    // Zone warps (wordmark, map pills, mobile drawer)
    document.querySelectorAll('[data-warp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.soundEngine.unlock();
        this.setDrawerOpen(false);
        this.setSettingsOpen(false);
        if (this.activeModalId === 'map-modal') this.closeModal('map-modal');
        this.callbacks.onWarp?.(btn.dataset.warp);
      });
    });

    // Primary nav actions
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.nav;
        if (target === 'explore') {
          if (this.activeModalId) this.closeModal();
          this.setSettingsOpen(false);
          this.setDrawerOpen(false);
        } else if (target === 'about') {
          this.openModal('about-modal');
        } else if (target === 'contact') {
          this.openModal('contact-modal');
        }
      });
    });

    // Popovers & Drawers
    this.btnSettings?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setSettingsOpen(!this.settingsOpen);
    });
    this.btnMobileMenu?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setDrawerOpen(!this.drawerOpen);
    });
    document.addEventListener('click', (e) => {
      if (this.settingsOpen && !this.settingsPopover.contains(e.target) && !this.btnSettings.contains(e.target)) {
        this.setSettingsOpen(false);
      }
      if (this.drawerOpen && !this.mobileDrawer.contains(e.target) && !this.btnMobileMenu.contains(e.target)) {
        this.setDrawerOpen(false);
      }
    });

    // Quality selectors
    const onQuality = (e) => {
      const key = e.target.value;
      this.syncQuality(key);
      this.callbacks.onSetQuality?.(key);
      this.showToast(`Graphics: ${e.target.options[e.target.selectedIndex].text}`);
    };
    this.qualitySelect?.addEventListener('change', onQuality);
    this.qualitySelectMobile?.addEventListener('change', onQuality);

    // Mood & Camera segmented controls
    document.querySelectorAll('[data-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.soundEngine.unlock();
        this.callbacks.onSetMood?.(parseInt(btn.dataset.mood, 10));
      });
    });
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSetCameraMode?.(btn.dataset.cam);
      });
    });

    // Settings & Map actions
    this.btnAudio?.addEventListener('click', () => {
      this.soundEngine.unlock();
      const muted = this.soundEngine.toggleMute();
      this.btnAudio.setAttribute('aria-pressed', String(muted));
      if (this.audioState) this.audioState.textContent = muted ? 'OFF' : 'ON';
      this.showToast(muted ? 'Audio muted' : 'Audio enabled');
    });
    this.btnControlsToggle?.addEventListener('click', () => this.toggleControlsHud());
    this.settingsControlsToggle?.addEventListener('click', () => this.toggleControlsHud());
    this.btnPerfHud?.addEventListener('click', () => this.togglePerfHud());
    this.btnReset?.addEventListener('click', () => {
      this.soundEngine.unlock();
      this.setSettingsOpen(false);
      this.callbacks.onReset?.();
    });
    this.btnHelp?.addEventListener('click', () => this.openModal('help-modal'));
    this.btnOpenMap?.addEventListener('click', () => this.openModal('map-modal'));
    this.drawerMapBtn?.addEventListener('click', () => this.openModal('map-modal'));
    this.btnMinimap?.addEventListener('click', () => this.openModal('map-modal'));

    // Click directly on Full-Campus Map canvas to jump to nearest zone
    this.fullMapCanvas?.addEventListener('click', (e) => {
      const rect = this.fullMapCanvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * this.fullMapCanvas.width;
      const cy = ((e.clientY - rect.top) / rect.height) * this.fullMapCanvas.height;
      const tf = createMapTransform(this.fullMapCanvas.width, this.fullMapCanvas.height, 18);
      const [wx, wz] = tf.toWorld(cx, cy);
      const zoneKey = detectZoneKey({ x: wx, z: wz });
      this.closeModal('map-modal');
      this.callbacks.onWarp?.(zoneKey);
    });

    // Contextual action pill & Zone Preview Card CTA
    this.zonePromptBtn?.addEventListener('click', () => {
      this.soundEngine.unlock();
      if (this.activeTrigger) {
        this.handleAction(this.activeTrigger.actionType, this.activeTrigger.payload);
      }
    });
    this.zoneCardCta?.addEventListener('click', () => {
      this.soundEngine.unlock();
      if (this.activeZoneCard) {
        this.handleAction(this.activeZoneCard.actionType, this.activeZoneCard.payload);
      }
    });

    // WebGL Fallback buttons
    document.getElementById('fallback-about-btn')?.addEventListener('click', () => this.openModal('about-modal'));
    document.getElementById('fallback-contact-btn')?.addEventListener('click', () => this.openModal('contact-modal'));
    document.getElementById('fallback-retry-btn')?.addEventListener('click', () => window.location.reload());

    // Email copy buttons
    document.getElementById('about-copy-email')?.addEventListener('click', () => this.copyEmail());
    document.getElementById('contact-copy-email')?.addEventListener('click', () => this.copyEmail());

    // Modals close & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.closeModal(backdrop.id);
      });
    });

    // Project Lightbox nav
    document.getElementById('project-prev-btn')?.addEventListener('click', () => this.openProject(this.currentProjectIndex - 1));
    document.getElementById('project-next-btn')?.addEventListener('click', () => this.openProject(this.currentProjectIndex + 1));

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

    // Keyboard bindings
    window.addEventListener('keydown', (e) => {
      const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

      if (e.code === 'Escape') {
        if (this.activeModalId) this.closeModal();
        else if (this.settingsOpen) this.setSettingsOpen(false);
        else if (this.drawerOpen) this.setDrawerOpen(false);
        return;
      }

      if (this.activeModalId === 'project-modal') {
        if (e.code === 'ArrowLeft') this.openProject(this.currentProjectIndex - 1);
        if (e.code === 'ArrowRight') this.openProject(this.currentProjectIndex + 1);
        return;
      }

      if (this.activeModalId === 'map-modal' && e.code === 'KeyM') {
        this.closeModal('map-modal');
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
        case 'KeyC':
          this.callbacks.onCycleCamera?.();
          break;
        case 'KeyL':
          this.callbacks.onCycleMood?.();
          break;
        case 'KeyM':
          this.openModal('map-modal');
          break;
        case 'KeyH':
          this.soundEngine.playHorn();
          this.showToast('Beep!');
          break;
        case 'KeyR':
          this.callbacks.onReset?.();
          break;
        case 'Slash':
          if (e.shiftKey) this.openModal('help-modal');
          break;
        case 'KeyE':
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
    const map = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', ShiftRight: 'ShiftLeft' };
    const key = map[code] || code;
    document.querySelector(`.keycap[data-key="${key}"]`)?.classList.toggle('is-pressed', pressed);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
