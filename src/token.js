'use strict';

/**
 * @returns {Promise<{token: string}|null>}
 */
export async function requestCachedToken() {
  try {
    return await /** @type {Promise<{token: string}>} */ (
      chrome.runtime.sendMessage({ type: 'GET_TOKEN' })
    );
  } catch {
    return null;
  }
}

/**
 * @param {string|null|undefined} input
 * @returns {string}
 */
export function extractBearerToken(input) {
  let s = String(input ?? '').trim();
  if (!s) throw new Error('Empty token input.');

  s = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');

  const patterns = [
    /authorization["']?\s*:\s*["']\s*bearer\s+([^"'\\\r\n]+)["']/i,
    /authorization\s*:\s*["']?\s*bearer\s+["']?([^\s"'\\\r\n]+)["']?/i,
    /-H\s+['"]authorization:\s*Bearer\s+([^'"]+)['"]/i,
    /--header\s+['"]authorization:\s*Bearer\s+([^'"]+)['"]/i,
    /bearer\s+([^\s"'`,\\\r\n]+)/i,
  ];

  for (const re of patterns) {
    const m = s.match(re);
    if (m?.[1]) return m[1].trim();
  }

  s = s.replace(/^["'`\s]+|["'`,;\s]+$/g, '');
  if (!s) throw new Error('Could not extract a bearer token.');
  if (/\s/.test(s)) {
    throw new Error(
      'Could not extract a bearer token. Paste the raw token or full "Copy as fetch".',
    );
  }
  return s;
}
