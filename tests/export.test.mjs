import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const exp = extractExports('src/export.js');

beforeAll(() => {
  setupGlobals(['src/constants.js', 'src/jwt.js', 'src/utils.js']);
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
    getToken: () => '',
    setToken: vi.fn(),
    logBox: { textContent: '' },
  };

  globalThis.log = Object.assign(
    () => {},
    { info: () => {}, warn: () => {}, error: () => {} },
  );
  globalThis.safeErrorMessage = (err) => (err && /** @type {Error} */ (err).message) || String(err);
  globalThis.updateButtons = () => {};
  globalThis.setStatus = () => {};
  globalThis.setRunState = () => {};
});

describe('stopExport', () => {
  it('aborts when exporting', () => {
    globalThis.state.exporting = true;
    exp.stopExport();
  });

  it('does nothing when not exporting', () => {
    globalThis.state.exporting = false;
    exp.stopExport();
  });
});

describe('startExport guards', () => {
  it('rejects when no rootDir selected', async () => {
    globalThis.state.rootDir = null;
    const spy = vi.spyOn(globalThis.log, 'error').mockImplementation(() => {});
    await exp.startExport();
    expect(spy).toHaveBeenCalledWith('pick a folder first.');
    spy.mockRestore();
  });

  it('rejects on empty token', async () => {
    globalThis.state.rootDir = { name: 'test' };
    globalThis.state.exporting = false;
    globalThis.ui.getToken = () => '';
    const spy = vi.spyOn(globalThis.log, 'error').mockImplementation(() => {});
    await exp.startExport();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
