'use strict';

/**
 * @param {string} token
 * @param {import('./types').Backend|null|undefined} backend
 * @param {'json'|'bytes'} [kind]
 * @returns {Record<string, string>}
 */
function authHeaders(token, backend, kind = 'json') {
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
 * @param {Response} res
 * @param {string} bodyText
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @param {string} url
 * @returns {Error}
 */
function buildApiError(res, bodyText, token, backend, url) {
  let detail = bodyText.trim();
  try {
    const j = JSON.parse(bodyText);
    if (j?.error?.message) {
      detail = `${j.error.code || 'Error'}: ${j.error.message}`;
    }
  } catch {
    // ignore parse errors and keep the original bodyText as detail
  }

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

  let msg = `${res.status} ${res.statusText}`;
  if (detail) msg += ` — ${detail}`;
  if (hints.length) msg += `\nHints: ${hints.join(' | ')}`;
  return new Error(msg);
}

/**
 * @param {string} token
 * @param {import('./types').Backend} backend
 * @param {string} url
 * @param {'json'|'bytes'} [kind]
 * @param {number} [attempt]
 * @returns {Promise<any|Uint8Array>}
 */
async function apiRequest(token, backend, url, kind = 'json', attempt = 0) {
  const res = await fetch(url, {
    headers: authHeaders(token, backend, kind),
  });

  if (res.status === 429 && attempt < 8) {
    const retryAfter = Number(res.headers.get('Retry-After') || '5');
    log(`Rate-limited. Waiting ${retryAfter}s...`);
    await sleep(retryAfter * 1000);
    return apiRequest(token, backend, url, kind, attempt + 1);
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
 * @returns {AsyncGenerator<any, void, undefined>}
 */
async function* paged(token, backend, url) {
  while (url) {
    const page = await apiRequest(token, backend, url, 'json');
    for (const item of page.value || []) yield item;
    url = page['@odata.nextLink'] || page['@odata.nextlink'] || null;
  }
}

/**
 * @param {string} token
 * @returns {Promise<import('./types').Backend>}
 */
async function resolveBackend(token) {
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
      /** @type {import('./types').Backend} */
      const testBackend = { kind: 'outlook-rest', base, aud };
      const res = await fetch(`${base}/me/mailfolders?$top=1`, {
        headers: authHeaders(token, testBackend, 'json'),
      });
      const bodyText = await res.text().catch(() => '');

      if (res.ok) {
        return testBackend;
      }

      failures.push(
        `${base} -> ${res.status} ${res.statusText}${bodyText ? ` — ${bodyText.slice(0, 220)}` : ''}`,
      );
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
function topFoldersUrl(backend) {
  return backend.kind === 'graph'
    ? `${backend.base}/me/mailFolders?$top=100&$select=id,displayName,totalItemCount`
    : `${backend.base}/me/mailfolders?$top=100&$select=Id,DisplayName,TotalItemCount`;
}

/**
 * @param {import('./types').Backend} backend
 * @param {string} folderId
 * @returns {string}
 */
function childFoldersUrl(backend, folderId) {
  return backend.kind === 'graph'
    ? `${backend.base}/me/mailFolders/${encodeURIComponent(folderId)}/childFolders?$top=100`
    : `${backend.base}/me/mailfolders/${encodeURIComponent(folderId)}/childfolders?$top=100`;
}

/**
 * @param {import('./types').Backend} backend
 * @param {string} folderId
 * @returns {string}
 */
function messagesUrl(backend, folderId) {
  return backend.kind === 'graph'
    ? `${backend.base}/me/mailFolders/${encodeURIComponent(folderId)}/messages?$top=100&$select=id,subject,receivedDateTime,sentDateTime,createdDateTime,from,hasAttachments`
    : `${backend.base}/me/mailfolders/${encodeURIComponent(folderId)}/messages?$top=100&$select=Id,Subject,ReceivedDateTime,SentDateTime,LastModifiedDateTime,From,HasAttachments`;
}

/**
 * @param {import('./types').Backend} backend
 * @param {string} messageId
 * @returns {string}
 */
function mimeUrl(backend, messageId) {
  return `${backend.base}/me/messages/${encodeURIComponent(messageId)}/$value`;
}

/**
 * @param {any} raw
 * @param {import('./types').Backend} backend
 * @returns {import('./types').NormalizedFolder}
 */
function normalizeFolder(raw, backend) {
  return backend.kind === 'graph'
    ? { id: raw.id, displayName: raw.displayName, totalItemCount: raw.totalItemCount ?? 0 }
    : { id: raw.Id, displayName: raw.DisplayName, totalItemCount: raw.TotalItemCount ?? 0 };
}

/**
 * @param {any} raw
 * @param {import('./types').Backend} backend
 * @returns {import('./types').NormalizedMessage}
 */
function normalizeMessage(raw, backend) {
  return backend.kind === 'graph'
    ? {
        id: raw.id,
        subject: raw.subject,
        receivedDateTime: raw.receivedDateTime,
        sentDateTime: raw.sentDateTime,
        createdDateTime: raw.createdDateTime,
        fromAddress: raw.from?.emailAddress?.address || 'unknown',
      }
    : {
        id: raw.Id,
        subject: raw.Subject,
        receivedDateTime: raw.ReceivedDateTime,
        sentDateTime: raw.SentDateTime,
        createdDateTime: raw.LastModifiedDateTime,
        fromAddress: raw.From?.EmailAddress?.Address || 'unknown',
      };
}

/**
 * @param {any} me
 * @param {import('./types').Backend} backend
 * @returns {string}
 */
function summarizeMe(me, backend) {
  return backend.kind === 'graph'
    ? me.userPrincipalName || me.mail || me.displayName || me.id || '(unknown)'
    : me.EmailAddress || me.Name || me.DisplayName || me.Alias || me.Id || '(unknown)';
}
