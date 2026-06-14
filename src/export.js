import { ABORT_MSG, REQUEST_DELAY_MS, MAX_FOLDER_DEPTH, MAX_DIRNAME_BYTES } from './constants.js';
import { sleep, safePart } from './utils.js';
import { inspectJwt, tokenSummary } from './jwt.js';
import { extractBearerToken } from './token.js';
import {
  resolveBackend,
  apiRequest,
  paged,
  topFoldersUrl,
  messagesUrl,
  mimeUrl,
  childFoldersUrl,
  normalizeFolder,
  normalizeMessage,
} from './api.js';
import {
  buildMessageFilename,
  writeBytesSafe,
  getOrCreateDir,
  scanExisting,
} from './filesystem.js';
import { log, updateButtons, setStatus, setRunState } from './panel.js';
import { state, ui } from './globals.js';

('use strict');

/**
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @param {FileSystemDirectoryHandle} rootDir
 * @returns {Promise<void>}
 */
async function runExport(token, backend, rootDir) {
  const assertNotAborted = () => {
    if (state.abort) throw new Error(ABORT_MSG);
  };

  /**
   * @param {string} folderId
   * @param {FileSystemDirectoryHandle} dir
   * @param {{ names: Set<string>, keys: Set<string> }} existing
   * @param {number} depth
   */
  async function exportMessagesForFolder(folderId, dir, existing, depth) {
    const pad = '  '.repeat(depth);
    let seen = 0;
    let saved = 0;
    let skipped = 0;

    for await (const rawMsg of paged(token, backend, messagesUrl(backend, folderId))) {
      assertNotAborted();
      seen += 1;

      const msg = normalizeMessage(rawMsg, backend);
      const meta = buildMessageFilename(msg);

      if (
        existing.keys.has(meta.stableKey) ||
        existing.keys.has(meta.legacyKey) ||
        existing.names.has(meta.filename)
      ) {
        skipped += 1;
        if (skipped % 100 === 0) log(`${pad}  skipped existing: ${skipped}`);
        continue;
      }

      const bytes = /** @type {Uint8Array} */ (
        await apiRequest(token, backend, mimeUrl(backend, msg.id), 'bytes')
      );
      const actualName = await writeBytesSafe(dir, meta.filename, bytes, meta.stableKey, meta.date);

      existing.names.add(actualName);
      existing.keys.add(meta.stableKey);
      existing.keys.add(meta.legacyKey);

      saved += 1;
      if (saved % 20 === 0) log(`${pad}  saved: ${saved}`);
      await sleep(REQUEST_DELAY_MS);
    }

    log(`${pad}  messages complete: seen=${seen}, saved=${saved}, skipped=${skipped}`);
  }

  /**
   * @param {any} rawFolder
   * @param {FileSystemDirectoryHandle} parentDir
   * @param {number} [depth]
   */
  async function exportFolder(rawFolder, parentDir, depth = 0) {
    assertNotAborted();

    if (depth >= MAX_FOLDER_DEPTH) {
      log('Skipping deep nesting at depth ' + depth);
      return;
    }

    const folder = normalizeFolder(rawFolder, backend);
    const folderName = safePart(folder.displayName || 'folder', 'folder', MAX_DIRNAME_BYTES);
    const dir = await getOrCreateDir(parentDir, folderName);
    const existing = await scanExisting(dir);

    const pad = '  '.repeat(depth);
    log(`${pad}Folder: ${folderName}`);
    setStatus(`Exporting: ${folderName}`);

    await exportMessagesForFolder(folder.id, dir, existing, depth);

    if (state.includeSubfolders) {
      for await (const childRaw of paged(token, backend, childFoldersUrl(backend, folder.id))) {
        await exportFolder(childRaw, dir, depth + 1);
      }
    }
  }

  for await (const rawFolder of paged(token, backend, topFoldersUrl(backend))) {
    const folder = normalizeFolder(rawFolder, backend);
    if (!state.selectedFolders.has(folder.id)) continue;
    await exportFolder(rawFolder, rootDir, 0);
  }
}

export async function startExport() {
  if (!state.rootDir) {
    log('ERROR: pick a folder first.');
    return;
  }

  let token;
  try {
    token = extractBearerToken(ui.getToken());
    ui.setToken(token, false);
    updateButtons();
  } catch (err) {
    log('ERROR:', /** @type {Error} */ (err).message || String(err));
    return;
  }

  state.exporting = true;
  state.abort = false;
  updateButtons();
  ui.logBox.textContent = '';

  setRunState('running');
  setStatus('Export running...');

  try {
    const backend = await resolveBackend(token);
    log(`Starting export with backend ${backend.kind} @ ${backend.base}`);
    log(`Token: ${tokenSummary(token)}`);
    await runExport(token, backend, /** @type {FileSystemDirectoryHandle} */ (state.rootDir));
    log('DONE');
    setRunState('done');
    setStatus('Export complete.');
  } catch (err) {
    if (/** @type {Error} */ (err).message === ABORT_MSG) {
      log('Stopped by user.');
      setRunState('stopped');
      setStatus('Stopped.');
    } else {
      log('ERROR:', /** @type {Error} */ (err).message || String(err));
      setRunState('error');
      setStatus('Error. See log for details.');
    }
  } finally {
    state.exporting = false;
    updateButtons();
  }
}

export function stopExport() {
  if (state.exporting) {
    state.abort = true;
    log('Stop requested (will finish current request).');
  }
}
