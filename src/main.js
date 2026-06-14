import { APP_ID } from './constants.js';
import { state, ui } from './globals.js';
import {
  buildUI,
  setCollapsed,
  setupDrag,
  toggleCollapsed,
  updateButtons,
  setStatus,
  log,
} from './panel.js';
import { extractBearerToken, requestCachedToken } from './token.js';
import { inspectJwt } from './jwt.js';
import { resolveBackend, apiRequest, summarizeMe } from './api.js';
import { fetchAndShowFolders, renderFolderCheckboxes, refreshFolderChecks } from './folders.js';
import { startExport, stopExport } from './export.js';

const existing = document.getElementById(APP_ID);
if (existing) {
  existing.remove();
  if (/** @type {any} */ (window).__oeml_onResize) {
    window.removeEventListener('resize', /** @type {any} */ (window).__oeml_onResize);
    /** @type {any} */ (window).__oeml_onResize = null;
  }
}

Object.assign(ui, buildUI());
const { panel } = ui;

setCollapsed(true);
setupDrag(panel, ui.header, toggleCollapsed);

const savedTheme = /** @type {'dark' | 'light'} */ (
  localStorage.getItem('oeml-theme') ||
    (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
);

/**
 * @param {'dark' | 'light'} theme
 */
function setTheme(theme) {
  panel.dataset.theme = theme;
  ui.themeBtn.textContent = theme === 'dark' ? '☀' : '☾';
  ui.themeBtn.title = theme === 'dark' ? 'Light mode' : 'Dark mode';
  localStorage.setItem('oeml-theme', theme);
}

setTheme(savedTheme);

/** @type {any} */ (window).__oeml_onResize = () => {
  const rect = panel.getBoundingClientRect();
  const maxLeft = Math.max(0, window.innerWidth - rect.width);
  const maxTop = Math.max(0, window.innerHeight - rect.height);
  let nx = rect.left;
  let ny = rect.top;

  if (nx > maxLeft) nx = maxLeft;
  if (ny > maxTop) ny = maxTop;

  panel.style.left = `${nx}px`;
  panel.style.top = `${ny}px`;
};
window.addEventListener('resize', /** @type {any} */ (window).__oeml_onResize);

ui.tokenInput.addEventListener('input', updateButtons);
ui.themeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = panel.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
});
ui.pickBtn.addEventListener('click', pickFolder);
ui.testBtn.addEventListener('click', testToken);
ui.startBtn.addEventListener('click', startExport);
ui.stopBtn.addEventListener('click', stopExport);

ui.selectAllBtn.addEventListener('click', () => {
  state.folders.forEach((f) => state.selectedFolders.add(f.id));
  refreshFolderChecks();
});
ui.deselectAllBtn.addEventListener('click', () => {
  state.selectedFolders.clear();
  refreshFolderChecks();
});
ui.subCb.addEventListener('change', () => {
  state.includeSubfolders = ui.subCb.checked;
});
ui.sortBtn.addEventListener('click', () => {
  state.sortByCount = !state.sortByCount;
  ui.sortBtn.textContent = state.sortByCount ? '↓' : '×';
  ui.sortBtn.title = state.sortByCount ? 'Sort by count (highest first)' : 'Default order';
  renderFolderCheckboxes();
});

requestCachedToken()
  .then(async (response) => {
    if (response?.token) {
      ui.setToken(response.token, true);
      log.info('Token auto-detected from Outlook network requests.');
      updateButtons();
      try {
        const backend = await resolveBackend(response.token);
        await fetchAndShowFolders(response.token, backend);
      } catch (e) {
        log.warn('Auto-load folders failed:', (e && /** @type {Error} */ (e).message) || String(e));
      }
    } else {
      log.info('Open Outlook mail to auto-detect token, or paste one manually below.');
    }
  })
  .catch((err) => {
    log.warn('Token initialization failed:', err?.message || String(err));
  });

updateButtons();

/**
 * @returns {Promise<void>}
 */
async function pickFolder() {
  if (!(/** @type {any} */ (window).showDirectoryPicker)) {
    log.error('showDirectoryPicker not available. Use a Chromium-based browser.');
    return;
  }

  try {
    state.rootDir = await /** @type {any} */ (window).showDirectoryPicker({ mode: 'readwrite' });
    setStatus(
      `Folder selected: ${/** @type {FileSystemDirectoryHandle} */ (state.rootDir).name || '(unnamed)'}`,
    );
  } catch (e) {
    if (/** @type {DOMException} */ (e).name !== 'AbortError')
      log.error((e && /** @type {Error} */ (e).message) || String(e));
  }

  updateButtons();
}

/**
 * @returns {Promise<void>}
 */
async function testToken() {
  ui.logBox.textContent = '';

  try {
    const token = extractBearerToken(ui.getToken());
    ui.setToken(token, false);
    updateButtons();

    const jwt = inspectJwt(token);
    if (jwt) {
      const exp = jwt.payload.exp ? new Date(jwt.payload.exp * 1000).toISOString() : '(none)';
      log.info(`JWT exp: ${exp}`);
      if (jwt.payload.preferred_username || jwt.payload.upn) {
        log.info(`JWT user: ${jwt.payload.preferred_username || jwt.payload.upn}`);
      }
    }

    const backend = await resolveBackend(token);
    log.info(`Backend: ${backend.kind} @ ${backend.base}`);

    const me = await apiRequest(
      token,
      backend,
      backend.kind === 'graph'
        ? `${backend.base}/me?$select=id,displayName,userPrincipalName,mail`
        : `${backend.base}/me`,
      'json',
    );
    log.info(`Identity probe OK: ${summarizeMe(me, backend)}`);

    const folderProbe = await apiRequest(
      token,
      backend,
      backend.kind === 'graph'
        ? `${backend.base}/me/mailFolders?$top=1&$select=id,displayName`
        : `${backend.base}/me/mailfolders?$top=1&$select=Id,DisplayName`,
      'json',
    );
    log.info(`Mail probe OK: ${folderProbe.value?.length ?? 0} item(s) returned in probe`);
    log.info('Token test PASSED.');
    ui.setToken(token, true);

    await fetchAndShowFolders(token, backend);
  } catch (err) {
    log.error((err && /** @type {Error} */ (err).message) || String(err));
  }
}
