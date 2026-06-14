'use strict';

/** @type {import('./types').AppState} */
const state = {
  rootDir: null,
  exporting: false,
  folders: /** @type {import('./types').NormalizedFolder[]} */ ([]),
  selectedFolders: /** @type {Set<string>} */ (new Set()),
  includeSubfolders: true,
  sortByCount: true,
};

/** @type {import('./types').UIRefs} */
const uiTarget = {
  panel: /** @type {any} */ (null),
  header: /** @type {any} */ (null),
  toggle: /** @type {any} */ (null),
  stateBadge: /** @type {any} */ (null),
  tokenInput: /** @type {any} */ (null),
  folderSection: /** @type {any} */ (null),
  folderList: /** @type {any} */ (null),
  pickBtn: /** @type {any} */ (null),
  testBtn: /** @type {any} */ (null),
  startBtn: /** @type {any} */ (null),
  stopBtn: /** @type {any} */ (null),
  status: /** @type {any} */ (null),
  logBox: /** @type {any} */ (null),
  selectAllBtn: /** @type {any} */ (null),
  deselectAllBtn: /** @type {any} */ (null),
  subCb: /** @type {any} */ (null),
  sortBtn: /** @type {any} */ (null),
  themeBtn: /** @type {any} */ (null),
  getToken: () => '',
  setToken: () => {},
};

let isUiInitialized = false;
const ui = new Proxy(uiTarget, {
  get(target, prop) {
    if (prop !== 'initialized' && !isUiInitialized && target.panel === null) {
      throw new Error(
        `[oeml] Intento de acceso a ui.${String(prop)} antes de inicializar buildUI()`,
      );
    }
    const key = typeof prop === 'symbol' ? prop : String(prop);
    return /** @type {Record<string|symbol, any>} */ (target)[key];
  },
  set(target, prop, value) {
    const key = typeof prop === 'symbol' ? prop : String(prop);
    /** @type {Record<string|symbol, any>} */ (target)[key] = value;
    isUiInitialized = true;
    return true;
  },
});

export { state, ui };
