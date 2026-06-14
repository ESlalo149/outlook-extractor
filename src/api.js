import {
  BACKOFF_BASE_MS,
  BACKOFF_CAP_MS,
  BACKOFF_JITTER,
  ADAPTIVE_RTT_WINDOW,
} from './constants.js';
import { inspectJwt } from './jwt.js';
import { sleep } from './utils.js';
import { log } from './panel.js';

('use strict');

/**
 * Pick Graph or Outlook-REST field/value based on backend kind.
 * @template T
 * @param {import('./types').Backend} backend
 * @param {T} graphValue
 * @param {T} restValue
 * @returns {T}
 */
export function field(backend, graphValue, restValue) {
  return backend.kind === 'graph' ? graphValue : restValue;
}

/**
 * @param {import('./types').Backend} backend
 * @returns {string}
 */
export function foldersSegment(backend) {
  return field(backend, 'mailFolders', 'mailfolders');
}

/**
 * @param {string} token
 * @param {import('./types').Backend|null|undefined} backend
 * @param {'json'|'bytes'} [kind]
 * @returns {Record<string, string>}
 */
export function authHeaders(token, backend, kind = 'json') {
  /** @type {Record<string, string>} */
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: kind === 'bytes' ? '*/*' : 'application/json',
  };

  if (backend?.kind === 'outlook-rest') {
    const p = /** @type {import('./types').JwtPayload|null} */ (inspectJwt(token)?.payload) || {};
    const anchor = p.preferred_username || p.upn || p.unique_name || p.email;

    if (anchor) headers['X-AnchorMailbox'] = anchor;
    headers['X-PreferServerAffinity'] = 'true';
  }

  return headers;
}

/**
 * Generate diagnostic hints from an API error response.
 * @param {string} detail
 * @param {import('./types').Backend|null|undefined} backend
 * @param {string} token
 * @param {string} url
 * @returns {string[]}
 */
export function buildErrorHints(detail, backend, token, url) {
  const jwt = /** @type {import('./types').JwtResult|null} */ (inspectJwt(token));
  const aud = String(jwt?.payload?.aud || '');
  const scp = String(jwt?.payload?.scp || '');
  const hints = [];

  if (backend?.kind === 'graph' && /^https:\/\/outlook\.office\.com/i.test(aud)) {
    hints.push('wrong audience: token is for outlook.office.com, not Graph');
  }

  if (
    backend?.kind === 'outlook-rest' &&
    /(graph\.microsoft\.com|00000003-0000-0000-c000-000000000000)/i.test(aud)
  ) {
    hints.push('wrong audience: token is for Graph, not outlook.office.com');
  }

  if (
    backend?.kind === 'graph' &&
    /\/me\/mailFolders|\/me\/messages/i.test(url) &&
    !/\bMail\./i.test(scp)
  ) {
    hints.push('this Graph token lacks Mail.* scopes');
  }

  if (/invalid audience/i.test(detail)) {
    hints.push('copy a token from a request to the same host as the API being called');
  }

  if (/CompactToken|malformed|parse|IDX14100|IDX12729|JWT|invalid token/i.test(detail)) {
    hints.push('token was likely truncated; paste full "Copy as fetch"');
  }

  if (/expired/i.test(detail)) {
    hints.push('token may be expired; reload Outlook and copy a fresh request');
  }

  return hints;
}

/**
 * @param {Response} res
 * @param {string} bodyText
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @param {string} url
 * @returns {Error}
 */
export function buildApiError(res, bodyText, token, backend, url) {
  let detail = bodyText.trim();
  try {
    const j = JSON.parse(bodyText);
    if (j?.error?.message) {
      detail = `${j.error.code || 'Error'}: ${j.error.message}`;
    }
  } catch {
    // ignore parse errors and keep the original bodyText as detail
  }

  const hints = buildErrorHints(detail, backend, token, url);

  let msg = `${res.status} ${res.statusText}`;
  if (detail) msg += ` — ${detail}`;
  if (hints.length) msg += `\nHints: ${hints.join(' | ')}`;
  return new Error(msg);
}

/** @type {number[]} */
export const rttSamples = [];

/**
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @param {string} url
 * @param {'json'|'bytes'} [kind]
 * @param {number} [attempt]
 * @param {AbortSignal} [signal]
 * @returns {Promise<any|Uint8Array>}
 */
export async function apiRequest(token, backend, url, kind = 'json', attempt = 0, signal) {
  const startTime = Date.now();
  const res = await fetch(url, {
    headers: authHeaders(token, backend, kind),
    signal,
  });

  const rtt = Date.now() - startTime;
  rttSamples.push(rtt);
  if (rttSamples.length > ADAPTIVE_RTT_WINDOW) {
    rttSamples.shift();
  }

  if (res.status === 429 && attempt < 8) {
    const retryAfter = Number(res.headers.get('Retry-After') || '0') * 1000;
    const avgRtt = rttSamples.length
      ? rttSamples.reduce((sum, r) => sum + r, 0) / rttSamples.length
      : 0;
    let delay = (BACKOFF_BASE_MS + avgRtt) * Math.pow(2, attempt);
    delay = Math.min(delay, BACKOFF_CAP_MS);
    if (BACKOFF_JITTER) {
      delay = (0.5 + Math.random() * 0.5) * delay;
    }
    const finalDelay = Math.max(retryAfter, delay);
    log.warn(`Rate-limited. Waiting ${(finalDelay / 1000).toFixed(2)}s...`);
    await sleep(finalDelay);
    return apiRequest(token, backend, url, kind, attempt + 1, signal);
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw buildApiError(res, bodyText, token, backend, url);
  }

  if (kind === 'bytes') return new Uint8Array(await res.arrayBuffer());
  return res.json();
}

/**
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {AsyncGenerator<any, void, undefined>}
 */
export async function* paged(token, backend, url, signal) {
  while (url) {
    const page = await apiRequest(token, backend, url, 'json', 0, signal);
    for (const item of page.value || []) yield item;
    url = page['@odata.nextLink'] || page['@odata.nextlink'] || null;
  }
}

/**
 * @param {string} token
 * @param {string} base
 * @param {string} aud
 * @returns {Promise<{ backend: import('./types').Backend|null, failure: string|null }>}
 */
export async function probeOutlookRestEndpoint(token, base, aud) {
  /** @type {import('./types').Backend} */
  const backend = { kind: 'outlook-rest', base, aud };
  const res = await fetch(`${base}/me/mailfolders?$top=1`, {
    headers: authHeaders(token, backend, 'json'),
  });
  const bodyText = await res.text().catch(() => '');

  if (res.ok) {
    return { backend, failure: null };
  }

  return {
    backend: null,
    failure: `${base} -> ${res.status} ${res.statusText}${bodyText ? ` — ${bodyText.slice(0, 220)}` : ''}`,
  };
}

/**
 * @param {string} token
 * @returns {Promise<import('./types').Backend>}
 */
export async function resolveBackend(token) {
  const aud = String(
    /** @type {import('./types').JwtResult|null} */ (inspectJwt(token))?.payload?.aud || '',
  );

  if (/(graph\.microsoft\.com|00000003-0000-0000-c000-000000000000)/i.test(aud)) {
    return { kind: 'graph', base: 'https://graph.microsoft.com/v1.0', aud };
  }

  if (/^https:\/\/outlook\.office\.com\/?$/i.test(aud)) {
    const candidates = [
      'https://outlook.office.com/api/v2.0',
      'https://outlook.office.com/api/beta',
    ];

    const failures = [];
    for (const base of candidates) {
      const result = await probeOutlookRestEndpoint(token, base, aud);
      if (result.backend) return result.backend;
      if (result.failure) failures.push(result.failure);
    }

    throw new Error(
      `Token audience is outlook.office.com, but no supported Outlook mail endpoint accepted it.\n` +
        failures.join('\n'),
    );
  }

  throw new Error(`Unsupported token audience: ${aud || '(none)'}`);
}

/**
 * @param {import('./types').Backend} backend
 * @returns {string}
 */
export function topFoldersUrl(backend) {
  const seg = foldersSegment(backend);
  const select = field(backend, 'id,displayName,totalItemCount', 'Id,DisplayName,TotalItemCount');
  return `${backend.base}/me/${seg}?$top=100&$select=${select}`;
}

/**
 * @param {import('./types').Backend} backend
 * @param {string} folderId
 * @returns {string}
 */
export function childFoldersUrl(backend, folderId) {
  const seg = foldersSegment(backend);
  const sub = field(backend, 'childFolders', 'childfolders');
  return `${backend.base}/me/${seg}/${encodeURIComponent(folderId)}/${sub}?$top=100`;
}

/**
 * @param {import('./types').Backend} backend
 * @param {string} folderId
 * @returns {string}
 */
export function messagesUrl(backend, folderId) {
  const seg = foldersSegment(backend);
  const select = field(
    backend,
    'id,subject,receivedDateTime,sentDateTime,createdDateTime,from,hasAttachments',
    'Id,Subject,ReceivedDateTime,SentDateTime,LastModifiedDateTime,From,HasAttachments',
  );
  return `${backend.base}/me/${seg}/${encodeURIComponent(folderId)}/messages?$top=100&$select=${select}`;
}

/**
 * @param {import('./types').Backend} backend
 * @param {string} messageId
 * @returns {string}
 */
export function mimeUrl(backend, messageId) {
  return `${backend.base}/me/messages/${encodeURIComponent(messageId)}/$value`;
}

/**
 * @param {any} raw
 * @param {import('./types').Backend} backend
 * @returns {import('./types').NormalizedFolder}
 */
export function normalizeFolder(raw, backend) {
  return {
    id: field(backend, raw.id, raw.Id),
    displayName: field(backend, raw.displayName, raw.DisplayName),
    totalItemCount: field(backend, raw.totalItemCount ?? 0, raw.TotalItemCount ?? 0),
  };
}

/**
 * @param {any} raw
 * @param {import('./types').Backend} backend
 * @returns {import('./types').NormalizedMessage}
 */
export function normalizeMessage(raw, backend) {
  return {
    id: field(backend, raw.id, raw.Id),
    subject: field(backend, raw.subject, raw.Subject),
    receivedDateTime: field(backend, raw.receivedDateTime, raw.ReceivedDateTime),
    sentDateTime: field(backend, raw.sentDateTime, raw.SentDateTime),
    createdDateTime: field(backend, raw.createdDateTime, raw.CreatedDateTime),
    fromAddress: field(
      backend,
      raw.from?.emailAddress?.address || 'unknown',
      raw.From?.EmailAddress?.Address || 'unknown',
    ),
  };
}

/**
 * @param {any} me
 * @param {import('./types').Backend} backend
 * @returns {string}
 */
export function summarizeMe(me, backend) {
  return backend.kind === 'graph'
    ? me.userPrincipalName || me.mail || me.displayName || me.id || '(unknown)'
    : me.EmailAddress || me.Name || me.DisplayName || me.Alias || me.Id || '(unknown)';
}
