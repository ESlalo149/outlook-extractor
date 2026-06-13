'use strict';

/**
 * @param {...any} args
 */
function log(...args) {
  const line = args
    .map((x) => {
      if (typeof x === 'string') return x;
      try {
        return JSON.stringify(x);
      } catch {
        return String(x);
      }
    })
    .join(' ');

  console.log('[oeml]', ...args);
  ui.logBox.textContent += line + '\n';
  ui.logBox.scrollTop = ui.logBox.scrollHeight;
}

/**
 * @param {string} text
 */
function setStatus(text) {
  ui.status.textContent = text;
}

/**
 * @param {string} stateText
 */
function setRunState(stateText) {
  ui.stateBadge.textContent = stateText;
  ui.stateBadge.dataset.state = stateText;
}

/**
 * @param {boolean} value
 */
function setCollapsed(value) {
  isCollapsed = value;
  ui.panel.classList.toggle(CLASS_COLLAPSED, isCollapsed);
  ui.toggle.textContent = isCollapsed ? '▸' : '▾';
}

function toggleCollapsed() {
  setCollapsed(!isCollapsed);
}

function updateButtons() {
  const hasToken = !!ui.tokenInput.value.trim();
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
function setupDrag(panel, header, onToggle) {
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

function injectStyle() {
  const css = `
#${APP_ID} {
  position: fixed;
  top: 12px;
  right: 12px;
  width: 620px;
  max-width: calc(100vw - 24px);
  color: #eaeaea;
  background: rgba(0,0,0,0.90);
  font: 12px/1.4 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  border-radius: 10px;
  box-shadow: 0 6px 24px rgba(0,0,0,.35);
  z-index: 2147483647;
}
#${APP_ID}.${CLASS_COLLAPSED} {
  width: 280px;
}
#${APP_ID} .oeml-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  cursor: move;
  user-select: none;
  touch-action: none;
  background: rgba(255,255,255,0.06);
  border-top-left-radius: 10px;
  border-top-right-radius: 10px;
}
#${APP_ID} .oeml-title {
  font-weight: 700;
  font-size: 13px;
}
#${APP_ID} .oeml-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
#${APP_ID} .oeml-badge {
  padding: 2px 6px;
  border-radius: 6px;
  background: #333;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: .06em;
}
#${APP_ID} .oeml-badge[data-state="running"] { background: #107c10; }
#${APP_ID} .oeml-badge[data-state="done"] { background: #0f6cbd; }
#${APP_ID} .oeml-badge[data-state="stopped"] { background: #a4262c; }
#${APP_ID} .oeml-badge[data-state="error"] { background: #a4262c; }
#${APP_ID} .oeml-toggle { font-size: 14px; }
#${APP_ID} .oeml-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
}
#${APP_ID}.${CLASS_COLLAPSED} .oeml-body {
  display: none;
}
#${APP_ID} .oeml-help {
  display: none;
  font-size: 11px;
  color: #eaeaea;
}
#${APP_ID} .oeml-help.show {
  display: block;
}
#${APP_ID} .oeml-help-btn {
  background: none;
  border: 1px solid #555;
  color: #eaeaea;
  border-radius: 50%;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 10px;
  padding: 0;
}
#${APP_ID} .oeml-help-btn:hover {
  background: rgba(255,255,255,0.08);
}
#${APP_ID} .oeml-help ol {
  margin: 6px 0 8px 18px;
  padding: 0;
}
#${APP_ID} .oeml-help li {
  margin: 2px 0;
}
#${APP_ID} .oeml-help code {
  background: rgba(255,255,255,.08);
  padding: 1px 4px;
  border-radius: 4px;
}
#${APP_ID} .oeml-note {
  color: #eaeaea;
}
#${APP_ID} .oeml-input {
  display: none;
  width: 100%;
  box-sizing: border-box;
  background: #111;
  color: #eaeaea;
  border: 1px solid #444;
  border-radius: 6px;
  padding: 6px;
  font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  user-select: text;
}
#${APP_ID} .oeml-input.show {
  display: block;
}
#${APP_ID} .oeml-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
#${APP_ID} .oeml-btn {
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
  font-weight: 600;
}
#${APP_ID} .oeml-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
#${APP_ID} .oeml-status {
  color: #eaeaea;
}
#${APP_ID} .oeml-folder-section {
  margin: 4px 0;
}
#${APP_ID} .oeml-folder-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 700;
  font-size: 12px;
  margin-bottom: 4px;
}
#${APP_ID} .oeml-folder-title-group {
  display: flex;
  align-items: center;
  gap: 4px;
}
#${APP_ID} .oeml-folder-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: normal;
  font-size: 11px;
}
#${APP_ID} .oeml-folder-reload,
#${APP_ID} .oeml-folder-btn,
#${APP_ID} .oeml-folder-sub-label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  box-sizing: border-box;
  background: rgba(255,255,255,0.06);
  border: 1px solid #444;
  color: #eaeaea;
  border-radius: 4px;
  cursor: pointer;
  font-size: 10px;
  padding: 0 6px;
  user-select: none;
  font-weight: normal;
  text-decoration: none;
}
#${APP_ID} .oeml-folder-reload {
  font-size: 13px;
}
#${APP_ID} .oeml-folder-reload:hover,
#${APP_ID} .oeml-folder-btn:hover,
#${APP_ID} .oeml-folder-sub-label:hover {
  background: rgba(255,255,255,0.14);
  color: #fff;
  border-color: #666;
}
#${APP_ID} .oeml-folder-sub-label input[type="checkbox"] {
  margin-right: 4px;
}
#${APP_ID} .oeml-folder-list {
  max-height: 200px;
  overflow-y: auto;
  background: rgba(0,0,0,0.35);
  border-radius: 6px;
  padding: 4px 16px 4px 6px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,0.25) transparent;
}
#${APP_ID} .oeml-folder-list::-webkit-scrollbar {
  width: 6px;
}
#${APP_ID} .oeml-folder-list::-webkit-scrollbar-track {
  background: transparent;
}
#${APP_ID} .oeml-folder-list::-webkit-scrollbar-thumb {
  background: rgba(255,255,255,0.25);
  border-radius: 3px;
}
#${APP_ID} .oeml-folder-list::-webkit-scrollbar-thumb:hover {
  background: rgba(255,255,255,0.4);
}
#${APP_ID} .oeml-folder-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 2px;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
#${APP_ID} .oeml-folder-count {
  margin-left: auto;
  font-size: 10px;
  color: #888;
  padding-left: 8px;
}
#${APP_ID} input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  width: 12px;
  height: 12px;
  border: 1px solid #555;
  border-radius: 3px;
  background: #222;
  cursor: pointer;
  position: relative;
  outline: none;
  flex-shrink: 0;
  margin: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
#${APP_ID} input[type="checkbox"]:checked {
  background: #0f6cbd;
  border-color: #0f6cbd;
}
#${APP_ID} input[type="checkbox"]:checked::after {
  content: '';
  width: 2.5px;
  height: 5px;
  border: solid #fff;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
  position: absolute;
  top: 1.5px;
  left: 4px;
}
#${APP_ID} .oeml-folder-sub {
  margin-top: 4px;
  border-top: 1px solid #333;
  padding-top: 6px;
  font-style: italic;
}
#${APP_ID} .oeml-folder-loading,
#${APP_ID} .oeml-folder-error,
#${APP_ID} .oeml-folder-muted {
  padding: 6px 2px;
  font-size: 11px;
  color: #aaa;
}
#${APP_ID} .oeml-folder-error {
  color: #f88;
}
#${APP_ID} .oeml-log {
  padding: 8px;
  max-height: 45vh;
  overflow: auto;
  background: rgba(0,0,0,0.55);
  border-radius: 6px;
  white-space: pre-wrap;
  font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  user-select: text;
  cursor: text;
}
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
}

/**
 * @returns {import('./types').UIRefs}
 */
function buildUI() {
  const panel = document.createElement('div');
  panel.id = APP_ID;
  panel.className = CLASS_COLLAPSED;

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

  const helpBtn = document.createElement('button');
  helpBtn.className = 'oeml-help-btn';
  helpBtn.textContent = '?';
  helpBtn.title = 'Show usage help';

  const toggle = document.createElement('span');
  toggle.className = 'oeml-toggle';
  toggle.textContent = '▸';

  headerRight.append(helpBtn, stateBadge, toggle);
  header.append(title, headerRight);

  const body = document.createElement('div');
  body.className = 'oeml-body';

  const help = document.createElement('div');
  help.className = 'oeml-help';
  help.innerHTML = `
      <div><strong>Usage</strong></div>
      <ol>
        <li>Click <b>Pick export folder</b> (Chromium required).</li>
        <li>Token is auto-detected from Outlook network requests. If missing, paste a token manually below.</li>
        <li>Click <b>Test token</b> to verify the token works.</li>
        <li>Click <b>Start export</b> and keep this tab open. Re-runs skip existing files.</li>
      </ol>
      <div class="oeml-note">Exports .eml with attachments embedded. Drag the header to move; click it to collapse/expand.</div>
    `;

  helpBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  helpBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isCollapsed) {
      setCollapsed(false);
    }
    help.classList.toggle('show');
    tokenInput.classList.toggle('show');
  });

  const tokenInput = document.createElement('textarea');
  tokenInput.className = 'oeml-input';
  tokenInput.rows = 5;
  tokenInput.placeholder = 'Auto-detected from Outlook. Paste manually if needed.';
  tokenInput.spellcheck = false;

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
    const token = extractBearerToken(ui.tokenInput.value);
    ui.tokenInput.value = token;
    updateButtons();
    if (!token) {
      log('Paste a token first.');
      return;
    }
    try {
      const backend = await resolveBackend(token);
      await fetchAndShowFolders(token, backend);
    } catch (err) {
      log('ERROR:', /** @type {Error} */ (err).message || String(err));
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
  folderList.innerHTML = '<div class="oeml-folder-muted">Test your token to load folders.</div>';

  folderSection.append(folderHeader, folderList);

  const buttons = document.createElement('div');
  buttons.className = 'oeml-buttons';

  const pickBtn = makeButton('Pick export folder', '#0f6cbd');
  const testBtn = makeButton('Test token', '#5c2d91');
  const startBtn = makeButton('Start export', '#107c10');
  const stopBtn = makeButton('Stop', '#a4262c');

  buttons.append(pickBtn, testBtn, startBtn, stopBtn);

  const status = document.createElement('div');
  status.className = 'oeml-status';
  status.textContent = 'No folder selected.';

  const logBox = document.createElement('pre');
  logBox.className = 'oeml-log';
  logBox.tabIndex = 0;

  body.append(help, tokenInput, folderSection, buttons, status, logBox);
  panel.append(header, body);
  document.body.appendChild(panel);

  return {
    panel,
    header,
    toggle,
    stateBadge,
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
  };
}

/**
 * @param {string} label
 * @param {string} bg
 * @returns {HTMLButtonElement}
 */
function makeButton(label, bg) {
  const btn = document.createElement('button');
  btn.className = 'oeml-btn';
  btn.textContent = label;
  btn.style.background = bg;
  return btn;
}
