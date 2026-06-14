import { paged, topFoldersUrl, normalizeFolder } from './api.js';
import { log, updateButtons } from './panel.js';
import { state, ui } from './globals.js';

('use strict');

/**
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @returns {Promise<void>}
 */
export async function fetchAndShowFolders(token, backend) {
  state.folders = /** @type {import('./types').NormalizedFolder[]} */ ([]);
  state.selectedFolders = new Set();
  ui.folderList.replaceChildren(
    Object.assign(document.createElement('div'), {
      className: 'oeml-folder-loading',
      textContent: 'Loading folders...',
    }),
  );

  try {
    const rawFolders = /** @type {import('./types').NormalizedFolder[]} */ ([]);
    for await (const item of paged(token, backend, topFoldersUrl(backend))) {
      rawFolders.push(normalizeFolder(item, backend));
    }

    state.folders = rawFolders;
    state.selectedFolders = new Set(rawFolders.map((f) => f.id));

    renderFolderCheckboxes();
    log.info(`${rawFolders.length} folder(s) loaded.`);
  } catch (err) {
    log.error('loading folders: ' + /** @type {Error} */ ((err).message || String(err)));
    ui.folderList.replaceChildren(
      Object.assign(document.createElement('div'), {
        className: 'oeml-folder-error',
        textContent: 'Failed to load folders.',
      }),
    );
    state.folders = /** @type {import('./types').NormalizedFolder[]} */ ([]);
  }

  updateButtons();
}

export function renderFolderCheckboxes() {
  const container = ui.folderList;
  container.replaceChildren();

  if (!state.folders.length) {
    container.replaceChildren(
      Object.assign(document.createElement('div'), {
        className: 'oeml-folder-muted',
        textContent: 'No folders loaded. Test your token first.',
      }),
    );
    return;
  }

  const sorted = [...state.folders];
  if (state.sortByCount) {
    sorted.sort((a, b) => (b.totalItemCount ?? 0) - (a.totalItemCount ?? 0));
  }
  sorted.forEach((f) => {
    const label = document.createElement('label');
    label.className = 'oeml-folder-item';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = state.selectedFolders.has(f.id);
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedFolders.add(f.id);
      else state.selectedFolders.delete(f.id);
    });

    const span = document.createElement('span');
    span.textContent = f.displayName || '(unnamed)';

    const count = document.createElement('span');
    count.className = 'oeml-folder-count';
    count.textContent = `${f.totalItemCount ?? 0}`;

    label.append(cb, span, count);
    container.append(label);
  });
}

export function refreshFolderChecks() {
  const folders = /** @type {NodeListOf<HTMLInputElement>} */ (
    ui.folderList.querySelectorAll('.oeml-folder-item input[type="checkbox"]')
  );
  folders.forEach((cb, i) => {
    if (i < state.folders.length) {
      cb.checked = state.selectedFolders.has(state.folders[i].id);
    }
  });
}
