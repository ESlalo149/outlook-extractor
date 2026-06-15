import { APP_ID, CLASS_COLLAPSED, DRAG_THRESHOLD_PX } from './constants.js';
import { extractBearerToken } from './token.js';
import { resolveBackend } from './api.js';
import { fetchAndShowFolders } from './folders.js';
import { state, ui } from './globals.js';
import { log, safeErrorMessage } from './log.js';

/** @type {boolean} */
let isCollapsed = true;

/**
 * @param {string} text
 */
export function setStatus(text) {
  ui.status.textContent = text;
}

/**
 * @param {string} stateText
 */
export function setRunState(stateText) {
  ui.stateBadge.textContent = stateText;
  ui.stateBadge.dataset.state = stateText;
}

/**
 * @param {boolean} value
 */
export function setCollapsed(value) {
  isCollapsed = value;
  ui.panel.classList.toggle(CLASS_COLLAPSED, isCollapsed);
  ui.toggle.textContent = isCollapsed ? '▸' : '▾';
}

export function toggleCollapsed() {
  setCollapsed(!isCollapsed);
}

export function updateButtons() {
  const hasToken = !!ui.getToken().trim();
  const hasFolder = !!state.rootDir;

  ui.pickBtn.disabled = state.exporting;
  ui.testBtn.disabled = state.exporting || !hasToken;
  ui.startBtn.disabled = state.exporting || !hasToken || !hasFolder;
  ui.stopBtn.disabled = !state.exporting;

  const folderInputs = /** @type {NodeListOf<HTMLInputElement|HTMLButtonElement>} */ (
    ui.folderList.querySelectorAll('input, button')
  );
  folderInputs.forEach((el) => {
    el.disabled = state.exporting;
  });
}

/**
 * @param {HTMLDivElement} panel
 * @param {HTMLDivElement} header
 * @param {() => void} onToggle
 */
export function setupDrag(panel, header, onToggle) {
  let active = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;

  header.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    active = true;
    moved = false;

    const rect = panel.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;

    header.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  header.addEventListener('pointermove', (e) => {
    if (!active) return;

    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    moved = true;

    const rect = panel.getBoundingClientRect();
    const panelW = rect.width;
    const panelH = rect.height;

    let newLeft = startLeft + dx;
    let newTop = startTop + dy;

    const maxLeft = Math.max(0, window.innerWidth - panelW);
    const maxTop = Math.max(0, window.innerHeight - panelH);

    newLeft = Math.max(0, Math.min(newLeft, maxLeft));
    newTop = Math.max(0, Math.min(newTop, maxTop));

    panel.style.left = `${newLeft}px`;
    panel.style.top = `${newTop}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  });

  /**
   * @param {PointerEvent} e
   */
  function endDrag(e) {
    if (!active) return;
    active = false;
    header.releasePointerCapture(e.pointerId);
    if (!moved) onToggle();
  }

  header.addEventListener('pointerup', endDrag);
  header.addEventListener('pointercancel', endDrag);
}

/**
 * @returns {{ header: HTMLDivElement, stateBadge: HTMLSpanElement, helpBtn: HTMLButtonElement,
 *   themeBtn: HTMLButtonElement, toggle: HTMLSpanElement }}
 */
function createHeader() {
  const header = document.createElement('div');
  header.className = 'oeml-header';

  const title = document.createElement('div');
  title.className = 'oeml-title';
  title.textContent = 'Outlook → EML Export';

  const headerRight = document.createElement('div');
  headerRight.className = 'oeml-header-right';

  const stateBadge = document.createElement('span');
  stateBadge.className = 'oeml-badge';
  stateBadge.textContent = 'idle';
  stateBadge.dataset.state = 'idle';

  const themeBtn = document.createElement('button');
  themeBtn.className = 'oeml-theme-btn';
  themeBtn.title = 'Toggle dark/light mode';
  themeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());

  const helpBtn = document.createElement('button');
  helpBtn.className = 'oeml-help-btn';
  helpBtn.textContent = '?';
  helpBtn.title = 'Show usage help';

  const toggle = document.createElement('span');
  toggle.className = 'oeml-toggle';
  toggle.textContent = '▸';

  headerRight.append(themeBtn, helpBtn, stateBadge, toggle);
  header.append(title, headerRight);

  return { header, stateBadge, helpBtn, themeBtn, toggle };
}

/**
 * @param {HTMLButtonElement} helpBtn
 * @returns {{ help: HTMLDivElement, tokenInput: HTMLTextAreaElement, getToken: () => string, setToken: (newToken: string, masked: boolean) => void, toggleBtn: HTMLButtonElement, tokenRow: HTMLDivElement }}
 */
function createHelpSection(helpBtn) {
  let token = '';

  const help = document.createElement('div');
  help.className = 'oeml-help';

  const title = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = 'Usage';
  title.append(strong);
  help.append(title);

  const list = document.createElement('ol');
  const items = [
    ['Click ', 'Pick export folder', ' (Chromium required).'],
    [
      'Token is auto-detected from Outlook network requests. If missing, paste a token manually below.',
    ],
    ['Click ', 'Test token', ' to verify the token works.'],
    ['Click ', 'Start export', ' and keep this tab open. Re-runs skip existing files.'],
  ];
  for (const parts of items) {
    const li = document.createElement('li');
    li.append(document.createTextNode(parts[0]));
    if (parts.length > 1) {
      const b = document.createElement('b');
      b.textContent = parts[1];
      li.append(b);
      li.append(document.createTextNode(parts[2]));
    }
    list.append(li);
  }
  help.append(list);

  const note = document.createElement('div');
  note.className = 'oeml-note';
  note.textContent =
    'Exports .eml with attachments embedded. Drag the header to move; click it to collapse/expand.';
  help.append(note);

  const tokenInput = document.createElement('textarea');
  tokenInput.className = 'oeml-input';
  tokenInput.rows = 5;
  tokenInput.placeholder = 'Auto-detected from Outlook. Paste manually if needed.';
  tokenInput.spellcheck = false;
  tokenInput.autocomplete = 'off';

  let isTokenRevealed = false;
  let lastTokenValue = '';

  tokenInput.addEventListener('input', () => {
    if (!isTokenRevealed) return;
    token = tokenInput.value;
    lastTokenValue = token;
  });

  const tokenRow = document.createElement('div');
  tokenRow.className = 'oeml-token-row';

  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'oeml-btn oeml-btn-eye';
  toggleBtn.textContent = '👁';
  toggleBtn.title = 'Show token';
  toggleBtn.type = 'button';

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    isTokenRevealed = !isTokenRevealed;
    if (isTokenRevealed) {
      tokenInput.value = token;
      toggleBtn.textContent = '👁‍🗨';
      toggleBtn.title = 'Hide token';
    } else {
      tokenInput.value = '••••••••';
      toggleBtn.textContent = '👁';
      toggleBtn.title = 'Show token';
    }
  });

  tokenRow.append(tokenInput, toggleBtn);

  helpBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  helpBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isCollapsed) {
      setCollapsed(false);
    }
    help.classList.toggle('show');
    tokenRow.classList.toggle('show');
  });

  const getToken = () => token;
  /**
   * @param {string} newToken
   * @param {boolean} _masked
   */
  const setToken = (newToken, _masked) => {
    token = newToken;
    lastTokenValue = newToken;
    tokenInput.value = isTokenRevealed ? token : '••••••••';
  };

  return { help, tokenInput, getToken, setToken, toggleBtn, tokenRow };
}

/**
 * @returns {{ folderSection: HTMLDivElement, folderList: HTMLDivElement,
 *   sortBtn: HTMLButtonElement, selectAllBtn: HTMLButtonElement, deselectAllBtn: HTMLButtonElement, subCb: HTMLInputElement }}
 */
function createFolderSection() {
  const folderSection = document.createElement('div');
  folderSection.className = 'oeml-folder-section';

  const folderHeader = document.createElement('div');
  folderHeader.className = 'oeml-folder-header';

  const folderTitleGroup = document.createElement('div');
  folderTitleGroup.className = 'oeml-folder-title-group';
  folderTitleGroup.textContent = 'Folders';

  const folderReload = document.createElement('button');
  folderReload.className = 'oeml-folder-reload';
  folderReload.textContent = '↻';
  folderReload.title = 'Reload folders from server';
  folderReload.addEventListener('click', async () => {
    try {
      const token = extractBearerToken(ui.getToken());
      ui.setToken(token, false);
      updateButtons();
      if (!token) {
        log.warn('Paste a token first.');
        return;
      }
      const backend = await resolveBackend(token);
      await fetchAndShowFolders(token, backend);
    } catch (err) {
      log.error(safeErrorMessage(err));
    }
  });

  folderTitleGroup.append(folderReload);

  const folderControls = document.createElement('div');
  folderControls.className = 'oeml-folder-controls';

  const sortBtn = document.createElement('button');
  sortBtn.className = 'oeml-folder-btn';
  sortBtn.textContent = '↓';
  sortBtn.title = 'Sort by count (highest first)';

  const selectAllBtn = document.createElement('button');
  selectAllBtn.className = 'oeml-folder-btn';
  selectAllBtn.textContent = 'All';
  selectAllBtn.title = 'Select all';

  const deselectAllBtn = document.createElement('button');
  deselectAllBtn.className = 'oeml-folder-btn';
  deselectAllBtn.textContent = 'None';
  deselectAllBtn.title = 'Deselect all';

  const subLabel = document.createElement('label');
  subLabel.className = 'oeml-folder-sub-label';
  const subCb = document.createElement('input');
  subCb.type = 'checkbox';
  subCb.checked = true;
  subLabel.append(subCb, document.createTextNode(' Subs'));

  folderControls.append(sortBtn, selectAllBtn, deselectAllBtn, subLabel);
  folderHeader.append(folderTitleGroup, folderControls);

  const folderList = document.createElement('div');
  folderList.className = 'oeml-folder-list';
  folderList.append(
    Object.assign(document.createElement('div'), {
      className: 'oeml-folder-muted',
      textContent: 'Test your token to load folders.',
    }),
  );

  folderSection.append(folderHeader, folderList);

  return { folderSection, folderList, sortBtn, selectAllBtn, deselectAllBtn, subCb };
}

/**
 * @returns {{ buttons: HTMLDivElement, pickBtn: HTMLButtonElement, testBtn: HTMLButtonElement, startBtn: HTMLButtonElement, stopBtn: HTMLButtonElement }}
 */
function createButtonBar() {
  const buttons = document.createElement('div');
  buttons.className = 'oeml-buttons';

  const pickBtn = makeButton('Pick export folder', 'pick');
  const testBtn = makeButton('Test token', 'test');
  const startBtn = makeButton('Start export', 'start');
  const stopBtn = makeButton('Stop', 'stop');

  buttons.append(pickBtn, testBtn, startBtn, stopBtn);
  return { buttons, pickBtn, testBtn, startBtn, stopBtn };
}

/**
 * @returns {HTMLDivElement}
 */
function createStatusBar() {
  const status = document.createElement('div');
  status.className = 'oeml-status';
  status.textContent = 'No folder selected.';
  return status;
}

/**
 * @returns {HTMLPreElement}
 */
function createLogBox() {
  const logBox = document.createElement('pre');
  logBox.className = 'oeml-log';
  logBox.tabIndex = 0;
  return logBox;
}

/**
 * @returns {import('./types').UIRefs}
 */
export function buildUI() {
  const panel = document.createElement('div');
  panel.id = APP_ID;
  panel.className = CLASS_COLLAPSED;

  const { header, stateBadge, helpBtn, themeBtn, toggle } = createHeader();
  const { help, tokenInput, getToken, setToken, tokenRow } = createHelpSection(helpBtn);
  const { folderSection, folderList, sortBtn, selectAllBtn, deselectAllBtn, subCb } =
    createFolderSection();
  const { buttons, pickBtn, testBtn, startBtn, stopBtn } = createButtonBar();
  const status = createStatusBar();
  const logBox = createLogBox();

  const body = document.createElement('div');
  body.className = 'oeml-body';
  body.append(help, tokenRow, folderSection, buttons, status, logBox);
  panel.append(header, body);
  document.body.appendChild(panel);

  return {
    panel,
    header,
    toggle,
    stateBadge,
    themeBtn,
    tokenInput,
    folderSection,
    folderList,
    pickBtn,
    testBtn,
    startBtn,
    stopBtn,
    status,
    logBox,
    selectAllBtn,
    deselectAllBtn,
    subCb,
    sortBtn,
    getToken,
    setToken,
  };
}

/**
 * @param {string} label
 * @param {string} variant
 * @returns {HTMLButtonElement}
 */
function makeButton(label, variant) {
  const btn = document.createElement('button');
  btn.className = `oeml-btn oeml-btn-${variant}`;
  btn.textContent = label;
  return btn;
}
