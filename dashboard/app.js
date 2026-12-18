const APPS = [
  {
    id: 'timeline',
    number: '01',
    name: 'Marvel Timeline Scramble',
    subtitle: 'Rebuild the Multiverse',
    description:
      'Interactive MCU chronological ordering challenge with live scoring across the Infinity and Multiverse Sagas.',
    mountPath: '/timeline/',
    routes: [
      { label: 'Portal', path: '/timeline/' },
      { label: 'Register', path: '/timeline/register' },
    ],
    adminRoutes: [
      { label: 'Leaderboard', path: '/timeline/leaderboard' },
      { label: 'Projector', path: '/timeline/leaderboard?projector=1' },
      { label: 'TVA Admin', path: '/timeline/admin' },
    ],
  },
  {
    id: 'trivia',
    number: '02',
    name: 'DOOMSDAY Trivia',
    subtitle: 'The Ultimate Marvel Trivia',
    description:
      'Speed-scored Marvel trivia arena with rapid-response bonus tiers and multiverse lore challenges.',
    mountPath: '/trivia/',
    routes: [
      { label: 'Arena', path: '/trivia/' },
    ],
    adminRoutes: [
      { label: 'Leaderboard', path: '/trivia/leaderboard' },
      { label: 'Projector', path: '/trivia/leaderboard?projector=1' },
      { label: 'S.H.I.E.L.D. Admin', path: '/trivia/admin' },
    ],
  },
];

const appTabs = document.getElementById('appTabs');
const cardsGrid = document.getElementById('cardsGrid');
const overviewView = document.getElementById('overviewView');
const workspaceView = document.getElementById('workspaceView');
const workspaceTitle = document.getElementById('workspaceTitle');
const subroutePills = document.getElementById('subroutePills');
const workspaceUrl = document.getElementById('workspaceUrl');
const openExternalBtn = document.getElementById('openExternalBtn');
const childFrame = document.getElementById('childFrame');
const globalHealth = document.getElementById('globalHealth');
const globalHealthText = document.getElementById('globalHealthText');

const adminOpenBtn = document.getElementById('adminOpenBtn');
const adminModal = document.getElementById('adminModal');
const adminCloseBtn = document.getElementById('adminCloseBtn');
const adminLoginForm = document.getElementById('adminLoginForm');
const adminPasswordInput = document.getElementById('adminPasswordInput');
const adminLoginError = document.getElementById('adminLoginError');
const adminControlsBody = document.getElementById('adminControlsBody');
const visibilityList = document.getElementById('visibilityList');
const adminLogoutBtn = document.getElementById('adminLogoutBtn');

let activeAppId = null;
let activeRoutePath = null;
let healthState = {};
let visibility = { timeline: true, trivia: true };
let isAdmin = false;
let lastUiSnapshot = '';

function getDisplayApps() {
  return isAdmin ? APPS : APPS.filter((app) => visibility[app.id]);
}

function renderTabs() {
  const apps = getDisplayApps();
  const tabButtons = [
    `<button class="tab-btn ${!activeAppId ? 'active' : ''}" data-view="overview" type="button">Overview</button>`,
    ...apps.map((app) => {
      const ok = Boolean(healthState[app.id]?.ok);
      const dotClass = healthState[app.id] ? (ok ? 'online' : 'offline') : '';
      return `<button class="tab-btn ${activeAppId === app.id ? 'active' : ''}" data-app="${app.id}" type="button">
        <span class="dot ${dotClass}" data-dot="${app.id}"></span>
        ${app.name}
      </button>`;
    }),
  ];
  appTabs.innerHTML = tabButtons.join('');
}

function renderCards() {
  const apps = getDisplayApps();
  if (apps.length === 0) {
    cardsGrid.innerHTML = `
      <div class="standby-card">
        <h2>Event Standby</h2>
        <p>No activities are currently visible to participants. Please wait for the organizer to open an activity.</p>
      </div>
    `;
    return;
  }

  cardsGrid.innerHTML = apps
    .map((app) => {
      const svc = healthState[app.id];
      const online = Boolean(svc?.ok);
      const badgeClass = svc ? (online ? 'online' : 'offline') : '';
      const badgeText = svc ? (online ? 'Online' : 'Offline') : 'Checking';
      const isVisible = Boolean(visibility[app.id]);

      const metaChips = isAdmin
        ? [
            `<span class="meta-chip">Mount: <code>${app.mountPath}</code></span>`,
            svc?.detail ? `<span class="meta-chip">${svc.detail}</span>` : '',
          ]
            .filter(Boolean)
            .join('')
        : '';

      const visibleRoutes = isAdmin ? [...app.routes, ...(app.adminRoutes || [])] : app.routes;
      const routeButtons = visibleRoutes
        .map(
          (r) =>
            `<button class="route-pill" type="button" data-open-app="${app.id}" data-open-path="${r.path}">${r.label}</button>`,
        )
        .join('');

      const adminVisibilityBadge = isAdmin
        ? `<span class="status-badge ${isVisible ? 'online' : 'hidden-badge'}">${
            isVisible ? 'Visible to Participants' : 'Hidden from Participants'
          }</span>`
        : '';

      const adminToggleBtn = isAdmin
        ? `<button class="btn btn-ghost" type="button" data-toggle-vis="${app.id}">${
            isVisible ? 'Hide from Participants' : 'Make Visible'
          }</button>`
        : '';

      return `
        <article class="app-card ${isAdmin && !isVisible ? 'is-hidden-app' : ''}" data-theme="${app.id}">
          <div>
            <div class="card-top">
              <div>
                <div class="card-tag">${app.number} · ${app.subtitle}</div>
                <h2 class="card-title">${app.name}</h2>
              </div>
              <div class="card-badges">
                <span class="status-badge ${badgeClass}">${badgeText}</span>
                ${adminVisibilityBadge}
              </div>
            </div>
            <p class="card-desc">${app.description}</p>
          </div>

          ${metaChips ? `<div class="card-meta">${metaChips}</div>` : ''}

          <div class="quick-routes">${routeButtons}</div>

          <div class="card-actions">
            <button class="btn btn-primary" type="button" data-open-app="${app.id}" data-open-path="${app.mountPath}">
              Open in Dashboard
            </button>
            <a class="btn btn-ghost" href="${app.mountPath}" target="_blank" rel="noopener noreferrer">
              New Tab ↗
            </a>
            ${adminToggleBtn}
          </div>
        </article>
      `;
    })
    .join('');
}

function renderAdminModal() {
  adminOpenBtn.classList.toggle('hidden', !isAdmin);
  adminOpenBtn.textContent = isAdmin ? 'Admin Active' : 'Admin Controls';
  adminOpenBtn.classList.toggle('is-admin', isAdmin);

  adminLoginForm.classList.toggle('hidden', isAdmin);
  adminControlsBody.classList.toggle('hidden', !isAdmin);

  if (!isAdmin) return;

  visibilityList.innerHTML = APPS.map((app) => {
    const vis = Boolean(visibility[app.id]);
    return `
      <div class="vis-row">
        <div>
          <div class="vis-name">${app.name}</div>
          <div class="vis-sub">Mount path: <code>${app.mountPath}</code></div>
        </div>
        <button
          type="button"
          class="toggle-btn ${vis ? 'is-visible' : 'is-hidden'}"
          data-toggle-vis="${app.id}"
        >
          ${vis ? 'Visible' : 'Hidden'}
        </button>
      </div>
    `;
  }).join('');
}

async function updateVisibility(patch) {
  const res = await fetch('/api/panel-admin/visibility', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (res.ok) {
    const data = await res.json();
    visibility = data.visibility;
    syncUiAfterVisibilityChange();
  }
}

function syncUiAfterVisibilityChange(force = false) {
  if (activeAppId && !isAdmin && !visibility[activeAppId]) {
    openOverview();
  }
  const snapshot = JSON.stringify({
    activeAppId,
    activeRoutePath,
    healthState,
    visibility,
    isAdmin,
  });
  if (!force && snapshot === lastUiSnapshot) {
    return;
  }
  lastUiSnapshot = snapshot;
  renderTabs();
  renderCards();
  renderAdminModal();
}

function openOverview() {
  activeAppId = null;
  activeRoutePath = null;
  overviewView.classList.remove('hidden');
  workspaceView.classList.add('hidden');
  childFrame.src = 'about:blank';
  renderTabs();
  history.replaceState(null, '', '/');
}

function openWorkspace(appId, path) {
  const app = APPS.find((a) => a.id === appId);
  if (!app) return;
  if (!isAdmin && !visibility[app.id]) return;

  const targetPath = path || app.mountPath;
  activeAppId = app.id;
  activeRoutePath = targetPath;

  overviewView.classList.add('hidden');
  workspaceView.classList.remove('hidden');
  workspaceTitle.textContent = app.name;
  workspaceUrl.textContent = targetPath;
  openExternalBtn.href = targetPath;
  childFrame.src = targetPath;

  subroutePills.innerHTML = app.routes
    .map(
      (r) =>
        `<button class="subroute-btn ${r.path === targetPath ? 'active' : ''}" type="button" data-subroute="${r.path}">${r.label}</button>`,
    )
    .join('');

  renderTabs();
  const url = new URL(window.location.href);
  url.searchParams.set('app', app.id);
  url.searchParams.set('path', targetPath);
  history.replaceState(null, '', url.pathname + url.search);
}

async function refreshHealth() {
  if (document.hidden) return;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const data = await res.json();
    healthState = data.services || {};
    if (data.visibility) visibility = data.visibility;
    if (typeof data.isAdmin === 'boolean') isAdmin = data.isAdmin;

    const visibleApps = getDisplayApps();
    const onlineCount = visibleApps.filter((app) => healthState[app.id]?.ok).length;
    globalHealth.classList.toggle('ok', visibleApps.length > 0 && onlineCount === visibleApps.length);
    globalHealth.classList.toggle('warn', visibleApps.length === 0 || onlineCount < visibleApps.length);
    globalHealthText.textContent =
      visibleApps.length === 0
        ? 'Standby Mode'
        : `${onlineCount}/${visibleApps.length} Activities Online`;
  } catch {
    globalHealth.classList.remove('ok');
    globalHealth.classList.add('warn');
    globalHealthText.textContent = 'Gateway unreachable';
  }
  syncUiAfterVisibilityChange();
}

function connectVisibilityEvents() {
  let openedAt = 0;
  let quickCloses = 0;
  const es = new EventSource('/api/panel-events');
  es.onopen = () => {
    openedAt = Date.now();
  };
  es.addEventListener('visibility', (event) => {
    try {
      const payload = JSON.parse(event.data);
      if (payload.visibility) {
        const nextJson = JSON.stringify(payload.visibility);
        if (nextJson !== JSON.stringify(visibility)) {
          visibility = payload.visibility;
          syncUiAfterVisibilityChange();
        }
      }
    } catch {
      // ignore
    }
  });
  es.onerror = () => {
    // Serverless endpoints close SSE immediately; stop reconnecting if stream cannot stay open
    if (openedAt && Date.now() - openedAt < 2000) {
      quickCloses += 1;
      if (quickCloses >= 2) {
        es.close();
      }
    }
  };
}

document.addEventListener('click', (event) => {
  const toggleBtn = event.target.closest('[data-toggle-vis]');
  if (toggleBtn && isAdmin) {
    const appId = toggleBtn.dataset.toggleVis;
    void updateVisibility({ [appId]: !visibility[appId] });
    return;
  }

  const openTrigger = event.target.closest('[data-open-app]');
  if (openTrigger) {
    openWorkspace(openTrigger.dataset.openApp, openTrigger.dataset.openPath);
    return;
  }

  const subrouteTrigger = event.target.closest('[data-subroute]');
  if (subrouteTrigger && activeAppId) {
    openWorkspace(activeAppId, subrouteTrigger.dataset.subroute);
    return;
  }

  const tabBtn = event.target.closest('.tab-btn');
  if (tabBtn) {
    if (tabBtn.dataset.view === 'overview') {
      openOverview();
    } else if (tabBtn.dataset.app) {
      openWorkspace(tabBtn.dataset.app);
    }
  }
});

function isAdminPortalUrl() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  return path === '/admin' || path === '/panel-admin' || params.get('admin') === '1';
}

function openAdminModal() {
  adminModal.classList.remove('hidden');
  adminLoginError.classList.add('hidden');
  renderAdminModal();
}

function closeAdminModal() {
  adminModal.classList.add('hidden');
  if (isAdminPortalUrl() && !isAdmin) {
    history.replaceState(null, '', '/');
  }
}

adminOpenBtn.addEventListener('click', openAdminModal);

adminCloseBtn.addEventListener('click', closeAdminModal);

adminModal.addEventListener('click', (event) => {
  if (event.target === adminModal) {
    closeAdminModal();
  }
});

adminLoginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  adminLoginError.classList.add('hidden');
  try {
    const res = await fetch('/api/panel-admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminPasswordInput.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      adminLoginError.textContent = data.error || 'Login failed';
      adminLoginError.classList.remove('hidden');
      return;
    }
    adminPasswordInput.value = '';
    isAdmin = true;
    visibility = data.visibility || visibility;
    syncUiAfterVisibilityChange();
    await refreshHealth();
  } catch {
    adminLoginError.textContent = 'Unable to reach server.';
    adminLoginError.classList.remove('hidden');
  }
});

adminLogoutBtn.addEventListener('click', async () => {
  await fetch('/api/panel-admin/logout', { method: 'POST' }).catch(() => {});
  isAdmin = false;
  syncUiAfterVisibilityChange();
  adminModal.classList.add('hidden');
  if (isAdminPortalUrl()) {
    history.replaceState(null, '', '/');
  }
  await refreshHealth();
});

document.getElementById('showAllBtn').addEventListener('click', () => {
  void updateVisibility({ timeline: true, trivia: true });
});

document.getElementById('hideAllBtn').addEventListener('click', () => {
  void updateVisibility({ timeline: false, trivia: false });
});

document.getElementById('brandBtn').addEventListener('click', openOverview);
document.getElementById('backOverviewBtn').addEventListener('click', openOverview);

document.getElementById('reloadFrameBtn').addEventListener('click', () => {
  if (activeRoutePath) {
    childFrame.src = activeRoutePath;
  }
});

document.getElementById('copyUrlBtn').addEventListener('click', async () => {
  if (!activeRoutePath) return;
  const fullUrl = `${window.location.origin}${activeRoutePath}`;
  try {
    await navigator.clipboard.writeText(fullUrl);
    const btn = document.getElementById('copyUrlBtn');
    const prev = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => {
      btn.textContent = prev;
    }, 1500);
  } catch {
    // Ignore clipboard error
  }
});

renderTabs();
renderCards();
connectVisibilityEvents();
void refreshHealth().then(() => {
  const initialParams = new URLSearchParams(window.location.search);
  const initialApp = initialParams.get('app');
  const initialPath = initialParams.get('path');
  if (isAdminPortalUrl()) {
    openAdminModal();
  } else if (initialApp && (isAdmin || visibility[initialApp])) {
    openWorkspace(initialApp, initialPath || undefined);
  }
});
setInterval(refreshHealth, 30000);
