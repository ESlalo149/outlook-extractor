'use strict';

const utf8 = new TextEncoder();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function utf8Len(s) {
    return utf8.encode(String(s ?? '')).length;
}

function truncateUtf8(s, maxBytes) {
    s = String(s ?? '');
    if (utf8Len(s) <= maxBytes) return s;
    let out = '';
    let used = 0;
    for (const ch of s) {
        const n = utf8Len(ch);
        if (used + n > maxBytes) break;
        out += ch;
        used += n;
    }
    return out;
}

const reservedWin = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function sanitizePartRaw(s) {
    return String(s ?? '')
        .normalize('NFKD')
        .replace(/\p{M}+/gu, '')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/g, '');
}

function safePart(s, fallback = 'untitled', maxBytes = 100) {
    s = sanitizePartRaw(s);
    if (!s) s = fallback;
    s = truncateUtf8(s, maxBytes);
    s = s.replace(/[. ]+$/g, '');
    if (!s) s = fallback;
    if (reservedWin.test(s)) s = '_' + s;
    return s;
}

function sanitizeWholeFilename(name) {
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

function truncateFilenamePreserveExt(name, maxBytes = MAX_FILENAME_BYTES) {
    name = sanitizeWholeFilename(name);
    const ext = name.toLowerCase().endsWith('.eml') ? '.eml' : '';
    let base = ext ? name.slice(0, -4) : name;

    if (utf8Len(name) <= maxBytes) return name;

    const budget = Math.max(1, maxBytes - utf8Len(ext));
    base = truncateUtf8(base, budget).replace(/[. ]+$/g, '');
    if (!base) base = 'message';
    return base + ext;
}

function shortId(id) {
    return String(id ?? '')
        .replace(/[^A-Za-z0-9_-]/g, '_')
        .slice(-24) || 'id';
}

function fnv1a64(str) {
    let h = 0xcbf29ce484222325n;
    for (const b of utf8.encode(String(str ?? ''))) {
        h ^= BigInt(b);
        h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
    }
    return h.toString(16).padStart(16, '0');
}

function messageKey(id) {
    return `m-${fnv1a64(id)}`;
}

function stamp(dt) {
    if (!dt) return 'unknown-date';
    return String(dt)
        .replace(/:/g, '-')
        .replace(/\.\d+Z$/, 'Z')
        .replace('T', '_');
}
