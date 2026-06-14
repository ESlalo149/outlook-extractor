import { MAX_DIRNAME_BYTES, MAX_FILENAME_BYTES } from './constants.js';
import {
  safePart,
  fnv1a64,
  stamp,
  messageKey,
  shortId,
  utf8Len,
  truncateUtf8,
  sanitizeWholeFilename,
  truncateFilenamePreserveExt,
} from './utils.js';

('use strict');

/**
 * @param {FileSystemDirectoryHandle} parent
 * @param {string} name
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
export async function getOrCreateDir(parent, name) {
  const dirName = safePart(name, 'folder', MAX_DIRNAME_BYTES);
  try {
    return await parent.getDirectoryHandle(dirName, { create: true });
  } catch {
    const fallback = `folder-${fnv1a64(dirName).slice(0, 8)}`;
    return parent.getDirectoryHandle(fallback, { create: true });
  }
}

/**
 * @param {FileSystemDirectoryHandle} dir
 * @returns {Promise<{names: Set<string>, keys: Set<string>}>}
 */
export async function scanExisting(dir) {
  const names = new Set();
  const keys = new Set();
  const keyRegex = /(?:__)?(m-[0-9a-f]{16}|[A-Za-z0-9_-]{1,24})\.eml$/i;

  try {
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== 'file') continue;
      names.add(name);

      const m = name.match(keyRegex);
      if (m?.[1]) keys.add(m[1]);
    }
  } catch (err) {
    console.warn('[oeml] scanExisting failed:', err);
  }

  return { names, keys };
}

/**
 * @param {import('./types').NormalizedMessage} msg
 * @returns {{ filename: string, stableKey: string, legacyKey: string, date: string }}
 */
export function buildMessageFilename(msg) {
  const date = safePart(
    stamp(msg.receivedDateTime || msg.sentDateTime || msg.createdDateTime),
    'unknown-date',
    32,
  );
  const sender = safePart(msg.fromAddress || 'unknown', 'unknown', 48);
  const subject = safePart(msg.subject || '(no subject)', 'no-subject', 96);

  const stableKey = messageKey(msg.id);
  const legacyKey = shortId(msg.id);

  const suffix = `__${stableKey}.eml`;
  let prefix = `${date}__${sender}__${subject}`;
  const maxPrefixBytes = Math.max(1, MAX_FILENAME_BYTES - utf8Len(suffix));
  prefix = truncateUtf8(prefix, maxPrefixBytes).replace(/[. ]+$/g, '');
  if (!prefix) prefix = date || 'message';

  let filename = sanitizeWholeFilename(`${prefix}${suffix}`);
  filename = truncateFilenamePreserveExt(filename, MAX_FILENAME_BYTES);

  return { filename, stableKey, legacyKey, date };
}

/**
 * @param {FileSystemDirectoryHandle} dir
 * @param {string} preferredName
 * @param {Uint8Array} bytes
 * @param {string} stableKey
 * @param {string} date
 * @returns {Promise<string>}
 */
export async function writeBytesSafe(dir, preferredName, bytes, stableKey, date) {
  const candidates = [preferredName, `${date}__${stableKey}.eml`, `${stableKey}.eml`]
    .map((n) => truncateFilenamePreserveExt(n, MAX_FILENAME_BYTES))
    .filter((v, i, a) => v && a.indexOf(v) === i);

  /** @type {any} */
  let lastErr = null;

  for (const name of candidates) {
    try {
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await w.write(/** @type {FileSystemWriteChunkType} */ (bytes));
      await w.close();
      return name;
    } catch (e) {
      lastErr = e;
      if (!(e instanceof TypeError)) throw e;
    }
  }

  throw lastErr || new Error('Failed to write file.');
}
