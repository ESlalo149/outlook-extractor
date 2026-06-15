import { APP_ID } from './constants.js';
import { state, ui } from './globals.js';
import { log, safeErrorMessage } from './log.js';
import {
  buildUI,
  setCollapsed,
  setupDrag,
  toggleCollapsed,
  updateButtons,
  setStatus,
} from './panel.js';
import { extractBearerToken, requestCachedToken } from './token.js';
import { inspectJwt } from './jwt.js';
import { resolveBackend, apiRequest, summarizeMe } from './api.js';
import { fetchAndShowFolders, renderFolderCheckboxes, refreshFolderChecks } from './folders.js';
import { startExport, stopExport } from './export.js';

let onResize;

/**
 * @param {'dark' | 'light'} theme
 */
function setTheme(theme) {
  const p = /** @type {HTMLDivElement} */ (ui.panel);
  p.dataset.theme = theme;
  const tb = /** @type {HTMLButtonElement} */ (ui.themeBtn);
  tb.textContent = theme === 'dark' ? '☀' : '☾';
  tb.title = theme === 'dark' ? 'Light mode' : 'Dark mode';
  localStorage.setItem('oeml-theme', theme);
}

try {
  const existing = document.getElementById(APP_ID);
  if (existing) {
    existing.remove();
    if (onResize) {
      window.removeEventListener('resize', onResize);
      onResize = null;
    }
  }

  Object.assign(ui, buildUI());

  setCollapsed(true);
  setupDrag(
    /** @type {HTMLDivElement} */ (ui.panel),
    /** @type {HTMLDivElement} */ (ui.header),
    toggleCollapsed,
  );

  setTheme(
    /** @type {'dark' | 'light'} */ (
      localStorage.getItem('oeml-theme') ||
        (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    ),
  );

  const p = /** @type {HTMLDivElement} */ (ui.panel);
  onResize = () => {
    const rect = p.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    let nx = rect.left;
    let ny = rect.top;

    if (nx > maxLeft) nx = maxLeft;
    if (ny > maxTop) ny = maxTop;

    p.style.left = `${nx}px`;
    p.style.top = `${ny}px`;
  };
  window.addEventListener('resize', onResize);

  const ti = /** @type {HTMLTextAreaElement} */ (ui.tokenInput);
  ti.addEventListener('input', updateButtons);
  const tb = /** @type {HTMLButtonElement} */ (ui.themeBtn);
  tb.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = p.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  });
  /** @type {HTMLButtonElement} */ (ui.pickBtn).addEventListener('click', pickFolder);
  /** @type {HTMLButtonElement} */ (ui.testBtn).addEventListener('click', testToken);
  /** @type {HTMLButtonElement} */ (ui.startBtn).addEventListener('click', startExport);
  /** @type {HTMLButtonElement} */ (ui.stopBtn).addEventListener('click', stopExport);

  /** @type {HTMLButtonElement} */ (ui.selectAllBtn).addEventListener('click', () => {
    state.folders.forEach((f) => state.selectedFolders.add(f.id));
    refreshFolderChecks();
  });
  /** @type {HTMLButtonElement} */ (ui.deselectAllBtn).addEventListener('click', () => {
    state.selectedFolders.clear();
    refreshFolderChecks();
  });
  const sc = /** @type {HTMLInputElement} */ (ui.subCb);
  sc.addEventListener('change', () => {
    state.includeSubfolders = sc.checked;
  });
  const sb = /** @type {HTMLButtonElement} */ (ui.sortBtn);
  sb.addEventListener('click', () => {
    state.sortByCount = !state.sortByCount;
    sb.textContent = state.sortByCount ? '↓' : '×';
    sb.title = state.sortByCount ? 'Sort by count (highest first)' : 'Default order';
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
          log.warn('Auto-load folders failed:', safeErrorMessage(e));
        }
      } else {
        log.info('Open Outlook mail to auto-detect token, or paste one manually below.');
      }
    })
    .catch((err) => {
      log.warn('Token initialization failed:', safeErrorMessage(err));
    });

  updateButtons();
} catch (initErr) {
  console.error('[oeml] Initialization failed:', initErr);
}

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
    if (e && /** @type {DOMException} */ (e).name !== 'AbortError') log.error(safeErrorMessage(e));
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
    log.error(safeErrorMessage(err));
  }
}
