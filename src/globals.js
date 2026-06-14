'use strict';

/** @type {import('./types').AppState} */
const state = {
  rootDir: null,
  exporting: false,
  abort: false,
  folders: /** @type {import('./types').NormalizedFolder[]} */ ([]),
  selectedFolders: /** @type {Set<string>} */ (new Set()),
  includeSubfolders: true,
  sortByCount: true,
};

/** @type {import('./types').UIRefs} */
const ui = /** @type {import('./types').UIRefs} */ ({});

export { state, ui };
