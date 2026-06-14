import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const folders = extractExports('src/folders.js');

beforeAll(() => {
  setupGlobals(['src/constants.js']);
  globalThis.log = Object.assign(
    () => {},
    { info: () => {}, warn: () => {}, error: () => {} },
  );
  globalThis.updateButtons = () => {};
});

beforeEach(() => {
  // Reset state
  globalThis.state = {
    folders: [],
    selectedFolders: new Set(),
    sortByCount: false,
  };

  // Mock global document and ui
  globalThis.document = {
    createElement: (tag) => {
      const el = {
        tagName: tag.toUpperCase(),
        classList: {
          add: (c) => { el.className = (el.className || '') + ' ' + c; },
          toggle: vi.fn(),
        },
        append: (...args) => { el.children.push(...args); },
        children: [],
        addEventListener: vi.fn(),
      };
      return el;
    },
  };

  globalThis.ui = {
    folderList: {
      children: [],
      replaceChildren: function (...args) {
        this.children = args;
      },
      append: function (arg) {
        this.children.push(arg);
      },
      querySelectorAll: () => [],
    },
  };
});

describe('renderFolderCheckboxes', () => {
  it('renders muted message when no folders are loaded', () => {
    state.folders = [];
    folders.renderFolderCheckboxes();
    expect(ui.folderList.children.length).toBe(1);
    expect(ui.folderList.children[0].className).toBe('oeml-folder-muted');
  });

  it('renders folders items when folders exist', () => {
    state.folders = [
      { id: 'f1', displayName: 'Inbox', totalItemCount: 12 },
      { id: 'f2', displayName: 'Archive', totalItemCount: 4 },
    ];
    state.selectedFolders = new Set(['f1']);

    folders.renderFolderCheckboxes();
    expect(ui.folderList.children.length).toBe(2);
  });
});
