import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const panel = extractExports('src/panel.js');

beforeAll(() => {
  setupGlobals(['src/constants.js']);
});

beforeEach(() => {
  globalThis.state = {
    rootDir: null,
    exporting: false,
    folders: [],
    selectedFolders: new Set(),
    includeSubfolders: true,
    sortByCount: false,
  };

  globalThis.ui = {
    status: { textContent: '' },
    stateBadge: { textContent: '', dataset: {} },
    panel: { classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn() } },
    toggle: { textContent: '' },
    logBox: { insertAdjacentText: vi.fn(), scrollTop: 0, scrollHeight: 0 },
    tokenInput: { value: '' },
    getToken: () => '',
    setToken: vi.fn(),
    pickBtn: { disabled: false },
    testBtn: { disabled: false },
    startBtn: { disabled: false },
    stopBtn: { disabled: false },
    folderList: { querySelectorAll: () => [] },
    folderSection: {},
  };

  globalThis.document = {
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      style: {},
      className: '',
      textContent: '',
      children: [],
      classList: { add: vi.fn(), toggle: vi.fn() },
      append: function (...args) { this.children.push(...args); },
      addEventListener: vi.fn(),
      dataset: {},
    }),
    body: { appendChild: vi.fn() },
  };

  globalThis.requestAnimationFrame = (cb) => cb();
});

describe('setStatus', () => {
  it('sets status textContent', () => {
    panel.setStatus('Loading...');
    expect(ui.status.textContent).toBe('Loading...');
  });
});

describe('setRunState', () => {
  it('sets badge text and dataset', () => {
    panel.setRunState('running');
    expect(ui.stateBadge.textContent).toBe('running');
    expect(ui.stateBadge.dataset.state).toBe('running');
  });
});

describe('setCollapsed', () => {
  it('collapses panel', () => {
    panel.setCollapsed(true);
    expect(ui.panel.classList.toggle).toHaveBeenCalledWith('oeml-collapsed', true);
    expect(ui.toggle.textContent).toBe('▸');
  });

  it('expands panel', () => {
    panel.setCollapsed(false);
    expect(ui.panel.classList.toggle).toHaveBeenCalledWith('oeml-collapsed', false);
    expect(ui.toggle.textContent).toBe('▾');
  });
});

describe('updateButtons', () => {
  it('disables test and start when no token', () => {
    globalThis.ui.getToken = () => '';
    globalThis.ui.startBtn = { disabled: false };
    globalThis.ui.testBtn = { disabled: false };
    panel.updateButtons();
    expect(ui.testBtn.disabled).toBe(true);
    expect(ui.startBtn.disabled).toBe(true);
  });

  it('enables test when token present', () => {
    globalThis.ui.getToken = () => 'token123';
    globalThis.ui.testBtn = { disabled: false };
    globalThis.ui.startBtn = { disabled: false };
    globalThis.state.rootDir = { name: 'folder' };
    panel.updateButtons();
    expect(ui.testBtn.disabled).toBe(false);
    expect(ui.startBtn.disabled).toBe(false);
  });

  it('disables all buttons during export', () => {
    globalThis.state.exporting = true;
    globalThis.ui.getToken = () => 'token123';
    globalThis.ui.pickBtn = { disabled: false };
    globalThis.ui.testBtn = { disabled: false };
    globalThis.ui.startBtn = { disabled: false };
    globalThis.ui.stopBtn = { disabled: false };
    panel.updateButtons();
    expect(ui.pickBtn.disabled).toBe(true);
    expect(ui.testBtn.disabled).toBe(true);
    expect(ui.startBtn.disabled).toBe(true);
    expect(ui.stopBtn.disabled).toBe(false);
  });
});

describe('log', () => {
  it('formats messages with space separator', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    globalThis.ui.logBox = { insertAdjacentText: vi.fn(), scrollTop: 0, scrollHeight: 100 };
    panel.log('Hello', 'world');
    expect(ui.logBox.insertAdjacentText).toHaveBeenCalledWith('beforeend', 'Hello world\n');
    spy.mockRestore();
  });

  it('log.warn prefixes with [WARN]', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    globalThis.ui.logBox = { insertAdjacentText: vi.fn(), scrollTop: 0, scrollHeight: 100 };
    panel.log.warn('test');
    expect(ui.logBox.insertAdjacentText).toHaveBeenCalledWith('beforeend', '[WARN] test\n');
    spy.mockRestore();
  });
});
