import { FEATURED_ITEMS, PORTFOLIO_ITEMS, assetUrl } from './data/portfolio.js';

const THEME_KEY = 'villaflor_gallery_theme';

const WINGS = [
  { key: 'all', label: 'All Works' },
  { key: 'branding', label: 'Brand & Events' },
  { key: 'pubmats', label: 'Pubmats' },
  { key: 'merchandise', label: 'Merch & Print' },
  { key: 'tech', label: 'Tech & Innovation' },
];

const SHORT_WING = {
  branding: 'Identity',
  pubmats: 'Pubmats',
  merchandise: 'Merch',
  tech: 'Tech',
};

const state = {
  category: 'all',
  year: 'all',
  sort: 'curated',
  query: '',
  currentList: [...PORTFOLIO_ITEMS],
  viewingIndex: 0,
  lastFocus: null,
  zoomed: false,
};

const dom = {
  arrival: document.getElementById('portal-arrival'),
  themeToggle: document.getElementById('theme-toggle'),
  themeLabel: document.getElementById('theme-toggle-label'),
  ledgerWings: document.getElementById('ledger-wings'),
  wingTabs: document.getElementById('wing-tabs'),
  search: document.getElementById('gallery-search'),
  year: document.getElementById('year-filter'),
  sort: document.getElementById('sort-filter'),
  resultsCount: document.getElementById('results-count'),
  spotlightSection: document.getElementById('spotlight-section'),
  spotlightRail: document.getElementById('spotlight-rail'),
  grid: document.getElementById('gallery-grid'),
  empty: document.getElementById('empty-state'),
  clearBtn: document.getElementById('clear-filters-btn'),
  modal: document.getElementById('viewing-modal'),
  viewingCatalog: document.getElementById('viewing-catalog'),
  viewingTitle: document.getElementById('viewing-title'),
  viewingImg: document.getElementById('viewing-img'),
  viewingStage: document.getElementById('viewing-stage'),
  viewingMatteBtn: document.getElementById('viewing-matte-btn'),
  viewingTag: document.getElementById('viewing-tag'),
  viewingEvent: document.getElementById('viewing-event'),
  viewingOrg: document.getElementById('viewing-org'),
  viewingCategory: document.getElementById('viewing-category'),
  viewingRole: document.getElementById('viewing-role'),
  viewingYear: document.getElementById('viewing-year'),
  viewingDesc: document.getElementById('viewing-desc'),
  zoomToggle: document.getElementById('zoom-toggle'),
  closeBtn: document.getElementById('close-viewing'),
  prevBtn: document.getElementById('prev-work'),
  nextBtn: document.getElementById('next-work'),
};

function init() {
  requestAnimationFrame(() => {
    setTimeout(() => dom.arrival?.classList.add('is-cleared'), 80);
  });

  const savedTheme = localStorage.getItem(THEME_KEY) === 'evening' ? 'evening' : 'daylight';
  applyTheme(savedTheme);

  renderLedgerWings();
  renderWingTabs();
  renderSpotlight();
  renderWall();
  bindEvents();

  const workId = new URLSearchParams(window.location.search).get('work');
  if (workId) {
    const idx = PORTFOLIO_ITEMS.findIndex((p) => p.id === workId);
    if (idx >= 0) {
      state.currentList = [...PORTFOLIO_ITEMS];
      openViewingRoom(idx);
    }
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-gallery-theme', theme);
  const isEvening = theme === 'evening';
  dom.themeToggle?.setAttribute('aria-pressed', String(isEvening));
  if (dom.themeLabel) dom.themeLabel.textContent = isEvening ? 'Daylight Wing' : 'Nocturne Wing';
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

function renderLedgerWings() {
  if (!dom.ledgerWings) return;
  const parts = WINGS.filter((w) => w.key !== 'all').map((w) => {
    const count = PORTFOLIO_ITEMS.filter((i) => i.category === w.key).length;
    return `${SHORT_WING[w.key]} (${count})`;
  });
  dom.ledgerWings.textContent = parts.join(' · ');
}

function renderWingTabs() {
  dom.wingTabs.innerHTML = '';
  WINGS.forEach((wing) => {
    const count = wing.key === 'all'
      ? PORTFOLIO_ITEMS.length
      : PORTFOLIO_ITEMS.filter((i) => i.category === wing.key).length;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `wing-tab${state.category === wing.key ? ' is-active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(state.category === wing.key));
    btn.dataset.wing = wing.key;
    btn.textContent = `${wing.label} (${count})`;
    btn.addEventListener('click', () => {
      state.category = wing.key;
      renderWingTabs();
      renderWall();
    });
    dom.wingTabs.appendChild(btn);
  });
}

function createExhibitCard(item, catalogNum, onOpen) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'exhibit-card';

  const frame = document.createElement('div');
  frame.className = 'frame-shell';
  const fillet = document.createElement('div');
  fillet.className = 'frame-fillet';
  const matte = document.createElement('div');
  matte.className = 'frame-matte';

  const img = document.createElement('img');
  img.src = assetUrl(item.thumb);
  img.alt = `${item.title} — ${item.event}`;
  img.loading = 'lazy';
  img.addEventListener('load', () => img.classList.add('is-loaded'));
  if (img.complete) img.classList.add('is-loaded');

  matte.appendChild(img);
  fillet.appendChild(matte);
  frame.appendChild(fillet);

  const wingShort = SHORT_WING[item.category] || 'Archive';
  const placard = document.createElement('div');
  placard.className = 'museum-placard';
  placard.innerHTML = `
    <div class="placard-meta-line">
      <span>CAT. ${String(catalogNum).padStart(2, '0')} &middot; ${escapeHtml(wingShort)}</span>
      <span>${escapeHtml(item.year)}</span>
    </div>
    <h3 class="placard-title">${escapeHtml(item.title)}</h3>
    <p class="placard-sub">${escapeHtml(item.org)}</p>
  `;

  card.append(frame, placard);
  card.addEventListener('click', onOpen);
  return card;
}

function renderSpotlight() {
  dom.spotlightRail.innerHTML = '';
  FEATURED_ITEMS.forEach((item) => {
    const catalogNum = PORTFOLIO_ITEMS.findIndex((p) => p.id === item.id) + 1;
    const card = createExhibitCard(item, catalogNum, () => {
      state.currentList = [...PORTFOLIO_ITEMS];
      openViewingRoom(catalogNum - 1);
    });
    dom.spotlightRail.appendChild(card);
  });
}

function getFilteredItems() {
  const q = state.query.trim().toLowerCase();
  const list = PORTFOLIO_ITEMS.filter((item) => {
    if (state.category !== 'all' && item.category !== state.category) return false;
    if (state.year !== 'all' && item.year !== state.year) return false;
    if (!q) return true;
    return [item.title, item.event, item.org, item.role, item.tag, item.categoryLabel, item.year, item.description]
      .some((f) => String(f).toLowerCase().includes(q));
  });

  if (state.sort === 'newest') {
    list.sort((a, b) => Number(b.year) - Number(a.year) || a.title.localeCompare(b.title));
  } else if (state.sort === 'title') {
    list.sort((a, b) => a.title.localeCompare(b.title));
  }
  return list;
}

function renderWall() {
  const showSpotlight = state.category === 'all' && state.year === 'all' && !state.query.trim();
  dom.spotlightSection.hidden = !showSpotlight;

  const items = getFilteredItems();
  state.currentList = items;
  dom.resultsCount.textContent = `Showing ${items.length} of ${PORTFOLIO_ITEMS.length} cataloged works`;
  dom.grid.innerHTML = '';

  if (items.length === 0) {
    dom.empty.hidden = false;
    return;
  }
  dom.empty.hidden = true;

  items.forEach((item, idx) => {
    const catalogNum = PORTFOLIO_ITEMS.findIndex((p) => p.id === item.id) + 1;
    const card = createExhibitCard(item, catalogNum, () => openViewingRoom(idx));
    dom.grid.appendChild(card);
  });
}

function openViewingRoom(index) {
  const list = state.currentList.length ? state.currentList : PORTFOLIO_ITEMS;
  const wrapped = ((index % list.length) + list.length) % list.length;
  state.viewingIndex = wrapped;
  const item = list[wrapped];
  const catalogNum = PORTFOLIO_ITEMS.findIndex((p) => p.id === item.id) + 1;

  if (dom.modal.hidden) {
    state.lastFocus = document.activeElement;
    dom.modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  setZoom(false);
  dom.viewingCatalog.textContent = `CAT. ${String(catalogNum).padStart(2, '0')} · ${wrapped + 1} / ${list.length}`;
  dom.viewingTitle.textContent = item.title;
  dom.viewingImg.src = assetUrl(item.opt);
  dom.viewingImg.alt = `${item.title} — ${item.event}`;
  dom.viewingTag.textContent = item.tag;
  dom.viewingEvent.textContent = item.event;
  dom.viewingOrg.textContent = item.org;
  dom.viewingCategory.textContent = item.categoryLabel;
  dom.viewingRole.textContent = item.role;
  dom.viewingYear.textContent = item.year;
  dom.viewingDesc.textContent = item.description;

  dom.closeBtn?.focus();
}

function closeViewingRoom() {
  dom.modal.hidden = true;
  document.body.style.overflow = '';
  setZoom(false);
  state.lastFocus?.focus?.();
}

function setZoom(zoomed) {
  state.zoomed = Boolean(zoomed);
  dom.viewingStage.classList.toggle('is-zoomed', state.zoomed);
  dom.zoomToggle.setAttribute('aria-pressed', String(state.zoomed));
  dom.zoomToggle.textContent = state.zoomed ? 'Zoom 1×' : 'Zoom 2×';
}

function bindEvents() {
  dom.themeToggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-gallery-theme');
    applyTheme(cur === 'evening' ? 'daylight' : 'evening');
  });

  dom.search.addEventListener('input', (e) => {
    state.query = e.target.value;
    renderWall();
  });

  dom.year.addEventListener('change', (e) => {
    state.year = e.target.value;
    renderWall();
  });

  dom.sort.addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderWall();
  });

  dom.clearBtn.addEventListener('click', () => {
    state.category = 'all';
    state.year = 'all';
    state.sort = 'curated';
    state.query = '';
    dom.search.value = '';
    dom.year.value = 'all';
    dom.sort.value = 'curated';
    renderWingTabs();
    renderWall();
  });

  dom.closeBtn.addEventListener('click', closeViewingRoom);
  dom.modal.addEventListener('click', (e) => {
    if (e.target === dom.modal) closeViewingRoom();
  });
  dom.zoomToggle.addEventListener('click', () => setZoom(!state.zoomed));
  dom.viewingMatteBtn?.addEventListener('click', () => setZoom(!state.zoomed));
  dom.prevBtn.addEventListener('click', () => openViewingRoom(state.viewingIndex - 1));
  dom.nextBtn.addEventListener('click', () => openViewingRoom(state.viewingIndex + 1));

  window.addEventListener('keydown', (e) => {
    if (dom.modal.hidden) return;
    if (e.code === 'Escape') closeViewingRoom();
    if (e.code === 'ArrowLeft') openViewingRoom(state.viewingIndex - 1);
    if (e.code === 'ArrowRight') openViewingRoom(state.viewingIndex + 1);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

init();
