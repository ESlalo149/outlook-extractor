'use strict';

const STORAGE_KEY = 'cached_token';

/** @type {string} */
let cachedToken = '';

chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    const authHeader = details.requestHeaders?.find(
      (h) => h.name.toLowerCase() === 'authorization'
    );
    if (!authHeader?.value) return undefined;

    const match = authHeader.value.match(/^Bearer\s+(.+)$/i);
    if (!match) return undefined;

    const token = match[1];
    if (token === cachedToken) return undefined;

    cachedToken = token;
    chrome.storage.session.set({ [STORAGE_KEY]: token }).catch((err) => {
      console.warn('[oeml] Failed to cache token:', err);
    });
    return undefined;
  },
  {
    urls: [
      'https://outlook.office.com/*',
      'https://outlook.office365.com/*',
      'https://outlook.live.com/*',
      'https://outlook.cloud.microsoft/*',
      'https://graph.microsoft.com/*',
    ],
  },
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
