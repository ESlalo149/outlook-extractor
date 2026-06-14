'use strict';

/**
 * @param {string} seg
 * @returns {string}
 */
export function b64urlDecode(seg) {
  const base64 = seg.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4 || 4)) % 4);
  return decodeURIComponent(
    Array.from(atob(padded), (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''),
  );
}

/**
 * @param {string|null|undefined} token
 * @returns {import('./types').JwtResult|null}
 */
export function inspectJwt(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  try {
    return {
      header: JSON.parse(b64urlDecode(parts[0])),
      payload: JSON.parse(b64urlDecode(parts[1])),
    };
  } catch {
    return null;
  }
}

/**
 * @param {string|null|undefined} token
 * @returns {string}
 */
export function tokenSummary(token) {
  token = String(token || '');
  if (token.length <= 24) return token;
  return `${token.slice(0, 12)}…${token.slice(-12)} (len ${token.length})`;
}
