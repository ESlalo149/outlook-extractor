import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

let main;

beforeAll(() => {
  setupGlobals(['src/constants.js']);
});

beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();

  globalThis.matchMedia = vi.fn(() => ({ matches: false }));

  globalThis.state = {
    rootDir: null,
    exporting: false,
    folders: [],
    selectedFolders: new Set(),
    includeSubfolders: true,
    sortByCount: false,
  };

  const mockUi = {
    panel: null,
    header: null,
    toggle: null,
    stateBadge: { textContent: '', dataset: {} },
    themeBtn: { textContent: '', title: '', addEventListener: vi.fn() },
    tokenInput: { addEventListener: vi.fn(), value: '' },
    logBox: { textContent: '' },
    pickBtn: { addEventListener: vi.fn(), disabled: false },
    testBtn: { addEventListener: vi.fn(), disabled: false },
    startBtn: { addEventListener: vi.fn(), disabled: false },
    stopBtn: { addEventListener: vi.fn(), disabled: false },
    status: { textContent: '' },
    folderList: { querySelectorAll: () => [], replaceChildren: vi.fn() },
    folderSection: {},
    subCb: { checked: true, addEventListener: vi.fn() },
    sortBtn: { textContent: '', title: '', addEventListener: vi.fn() },
    selectAllBtn: { addEventListener: vi.fn() },
    deselectAllBtn: { addEventListener: vi.fn() },
    getToken: () => '',
    setToken: vi.fn(),
  };

  const panelEl = document.createElement('div');
  mockUi.panel = panelEl;
  mockUi.header = document.createElement('div');
  mockUi.toggle = document.createElement('span');

  globalThis.ui = mockUi;

  globalThis.buildUI = vi.fn(() => mockUi);
  globalThis.setCollapsed = vi.fn();
  globalThis.setupDrag = vi.fn();
  globalThis.toggleCollapsed = vi.fn();
  globalThis.updateButtons = vi.fn();
  globalThis.setStatus = vi.fn();
  globalThis.log = Object.assign(
    vi.fn(),
    { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  );
  globalThis.safeErrorMessage = (err) => (err && /** @type {Error} */ (err).message) || String(err);
  globalThis.extractBearerToken = vi.fn((s) => s);
  globalThis.requestCachedToken = vi.fn(() => Promise.resolve(null));
  globalThis.inspectJwt = vi.fn(() => null);
  globalThis.resolveBackend = vi.fn();
  globalThis.apiRequest = vi.fn();
  globalThis.summarizeMe = vi.fn(() => 'user@test.com');
  globalThis.fetchAndShowFolders = vi.fn();
  globalThis.renderFolderCheckboxes = vi.fn();
  globalThis.refreshFolderChecks = vi.fn();
  globalThis.startExport = vi.fn();
  globalThis.stopExport = vi.fn();

  globalThis.chrome = {
    runtime: { sendMessage: vi.fn() },
    storage: { session: { get: vi.fn(), set: vi.fn() } },
  };

  main = extractExports('src/main.js');
});

describe('setTheme', () => {
  it('sets dark mode by default', () => {
    const panel = globalThis.ui.panel;
    main.setTheme('dark');
    expect(panel.dataset.theme).toBe('dark');
    expect(globalThis.ui.themeBtn.textContent).toBe('☀');
    expect(globalThis.ui.themeBtn.title).toBe('Light mode');
    expect(localStorage.getItem('oeml-theme')).toBe('dark');
  });

  it('toggles to light mode', () => {
    const panel = globalThis.ui.panel;
    main.setTheme('light');
    expect(panel.dataset.theme).toBe('light');
    expect(globalThis.ui.themeBtn.textContent).toBe('☾');
    expect(globalThis.ui.themeBtn.title).toBe('Dark mode');
    expect(localStorage.getItem('oeml-theme')).toBe('light');
  });
});

describe('pickFolder', () => {
  it('logs error when showDirectoryPicker is unavailable', async () => {
    globalThis.state.rootDir = null;
    globalThis.window.showDirectoryPicker = undefined;
    const spy = vi.spyOn(globalThis.log, 'error');
    await main.pickFolder();
    expect(spy).toHaveBeenCalledWith(
      'showDirectoryPicker not available. Use a Chromium-based browser.',
    );
    spy.mockRestore();
  });

  it('handles AbortError gracefully', async () => {
    globalThis.state.rootDir = null;
    globalThis.window.showDirectoryPicker = vi.fn(() => {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    });
    const spy = vi.spyOn(globalThis.log, 'error');
    await main.pickFolder();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('stores the selected directory', async () => {
    const mockDir = { name: 'MyExports' };
    globalThis.window.showDirectoryPicker = vi.fn(() => Promise.resolve(mockDir));
    await main.pickFolder();
    expect(globalThis.state.rootDir).toBe(mockDir);
    expect(globalThis.setStatus).toHaveBeenCalledWith(
      expect.stringContaining('MyExports'),
    );
  });
});

describe('testToken', () => {
  const mockBackend = { kind: 'graph', base: 'https://graph.microsoft.com/v1.0' };

  beforeEach(() => {
    globalThis.ui.getToken = vi.fn(() => 'test-token-value');
    globalThis.ui.logBox.textContent = 'previous-content';
    globalThis.inspectJwt = vi.fn(() => ({
      payload: { exp: 1767225600, preferred_username: 'user@test.com' },
    }));
    globalThis.resolveBackend = vi.fn(() => Promise.resolve(mockBackend));
    globalThis.apiRequest = vi.fn(() => Promise.resolve({ id: 'me-id', displayName: 'User' }));
    globalThis.summarizeMe = vi.fn(() => 'user@test.com');
    globalThis.fetchAndShowFolders = vi.fn(() => Promise.resolve());
  });

  it('clears logBox and returns token from input', async () => {
    await main.testToken();
    expect(globalThis.ui.logBox.textContent).toBe('');
    expect(globalThis.extractBearerToken).toHaveBeenCalledWith('test-token-value');
  });

  it('sets token in UI with valid=false before probe', async () => {
    await main.testToken();
    expect(globalThis.ui.setToken).toHaveBeenCalledWith('test-token-value', false);
    expect(globalThis.updateButtons).toHaveBeenCalled();
  });

  it('logs JWT expiry and user when JWT payload present', async () => {
    await main.testToken();
    expect(globalThis.log.info).toHaveBeenCalledWith(expect.stringContaining('JWT exp'));
    expect(globalThis.log.info).toHaveBeenCalledWith(expect.stringContaining('user@test.com'));
  });

  it('resolves backend and logs it', async () => {
    await main.testToken();
    expect(globalThis.resolveBackend).toHaveBeenCalledWith('test-token-value');
    expect(globalThis.log.info).toHaveBeenCalledWith(expect.stringContaining('graph'));
  });

  it('performs identity and mail probes', async () => {
    await main.testToken();
    expect(globalThis.apiRequest).toHaveBeenCalledTimes(2);
    expect(globalThis.log.info).toHaveBeenCalledWith(expect.stringContaining('Identity probe OK'));
    expect(globalThis.log.info).toHaveBeenCalledWith(expect.stringContaining('Mail probe OK'));
  });

  it('sets token as valid and fetches folders after success', async () => {
    await main.testToken();
    expect(globalThis.ui.setToken).toHaveBeenLastCalledWith('test-token-value', true);
    expect(globalThis.fetchAndShowFolders).toHaveBeenCalledWith('test-token-value', mockBackend);
  });

  it('logs error when resolveBackend rejects', async () => {
    globalThis.resolveBackend = vi.fn(() => Promise.reject(new Error('Network error')));
    await main.testToken();
    expect(globalThis.log.error).toHaveBeenCalledWith('Network error');
  });

  it('handles error with null err object', async () => {
    globalThis.resolveBackend = vi.fn(() => Promise.reject(null));
    await main.testToken();
    expect(globalThis.log.error).toHaveBeenCalledWith('null');
  });
});
