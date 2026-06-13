const API_PATTERNS = [
  'outlook.office.com',
  'outlook.office365.com',
  'outlook.live.com',
  'outlook.cloud.microsoft',
  'graph.microsoft.com',
];
const STORAGE_KEY = 'cached_token';

/**
 * @param {string} url
 * @returns {boolean}
 */
function isApiRequest(url) {
  try {
    const { hostname } = new URL(url);
    return API_PATTERNS.some(pattern => hostname === pattern || hostname.endsWith('.' + pattern));
  } catch {
    return false;
  }
}

/** @type {string} */
let cachedToken = '';

chrome.webRequest.onBeforeSendHeaders.addListener(
  /**
   * @param {any} details
   */
  (details) => {
    const authHeader = details.requestHeaders?.find(
      /** @param {{name: string, value: string}} h */
      /** @param {{name: string}} h */ (h) => h.name.toLowerCase() === 'authorization'
    );
    if (!authHeader?.value) return;

    const match = authHeader.value.match(/^Bearer\s+(.+)$/i);
    if (!match) return;

    const token = match[1];
    if (token === cachedToken) return;

    cachedToken = token;
    chrome.storage.session.set({ [STORAGE_KEY]: token }).catch(() => {});
  },
  { urls: ['<all_urls>'] },
  ['requestHeaders', 'extraHeaders']
);

chrome.runtime.onMessage.addListener(
  /**
   * @param {{ type: string }} message
   * @param {chrome.runtime.MessageSender} sender
   * @param {(response: {token: string}) => void} sendResponse
   * @returns {boolean}
   */
  (message, sender, sendResponse) => {
    if (message.type === 'GET_TOKEN') {
      chrome.storage.session.get(STORAGE_KEY).then((result) => {
        sendResponse({ token: /** @type {string} */ (result[STORAGE_KEY]) || '' });
      }).catch(() => {
        sendResponse({ token: '' });
      });
      return true;
    }
    return false;
  }
);
