'use strict';

const utf8 = new TextEncoder();

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string|null|undefined} s
 * @returns {number}
 */
export function utf8Len(s) {
  return utf8.encode(String(s ?? '')).length;
}

/**
 * @param {string|null|undefined} s
 * @param {number} maxBytes
 * @returns {string}
 */
export function truncateUtf8(s, maxBytes) {
  s = String(s ?? '');
  const encoded = utf8.encode(s);
  if (encoded.length <= maxBytes) return s;
  let end = maxBytes;
  while (end > 0 && (encoded[end] & 0xc0) === 0x80) end--;
  return new TextDecoder().decode(encoded.subarray(0, end));
}

/** @type {RegExp} */
const reservedWin = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * @param {string|null|undefined} s
 * @returns {string}
 */
export function sanitizePartRaw(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
}

/**
 * @param {string|null|undefined} s
 * @param {string} [fallback]
 * @param {number} [maxBytes]
 * @returns {string}
 */
export function safePart(s, fallback = 'untitled', maxBytes = 100) {
  s = sanitizePartRaw(s);
  if (!s) s = fallback;
  s = truncateUtf8(s, maxBytes);
  s = s.replace(/[. ]+$/g, '');
  if (!s) s = fallback;
  if (reservedWin.test(s)) s = '_' + s;
  return s;
}

/**
 * @param {string|null|undefined} name
 * @returns {string}
 */
export function sanitizeWholeFilename(name) {
  let s = String(name ?? '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/[ ]+$/g, '');

  if (s.toLowerCase().endsWith('.eml')) {
    const base = s.slice(0, -4).replace(/[. ]+$/g, '');
    s = (base || 'message') + '.eml';
  } else {
    s = s.replace(/[. ]+$/g, '');
  }

  if (!s) s = 'message.eml';
  if (reservedWin.test(s)) s = '_' + s;
  return s;
}

/**
 * @param {string|null|undefined} name
 * @param {number} [maxBytes]
 * @returns {string}
 */
export function truncateFilenamePreserveExt(name, maxBytes = 180) {
  name = sanitizeWholeFilename(name);
  const ext = name.toLowerCase().endsWith('.eml') ? '.eml' : '';
  let base = ext ? name.slice(0, -4) : name;

  if (utf8Len(name) <= maxBytes) return name;

  const budget = Math.max(1, maxBytes - utf8Len(ext));
  base = truncateUtf8(base, budget).replace(/[. ]+$/g, '');
  if (!base) base = 'message';
  return base + ext;
}

/**
 * @param {string|null|undefined} id
 * @returns {string}
 */
export function shortId(id) {
  return (
    String(id ?? '')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(-24) || 'id'
  );
}

/**
 * @param {string|null|undefined} str
 * @returns {string}
 */
export function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  for (const b of utf8.encode(String(str ?? ''))) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

/**
 * @param {string|null|undefined} id
 * @returns {string}
 */
export function messageKey(id) {
  return `m-${fnv1a64(id)}`;
}

/**
 * @param {string|null|undefined} dt
 * @returns {string}
 */
export function stamp(dt) {
  if (!dt) return 'unknown-date';
  return String(dt)
    .replace(/:/g, '-')
    .replace(/\.\d+Z$/, 'Z')
    .replace('T', '_');
}
