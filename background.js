const API_PATTERNS = [
  'outlook.office.com',
  'outlook.office365.com',
  'outlook.live.com',
  'outlook.cloud.microsoft',
  'graph.microsoft.com',
];
const STORAGE_KEY = 'cached_token';

function isApiRequest(url) {
  try {
    const { hostname } = new URL(url);
    return API_PATTERNS.some(pattern => hostname === pattern || hostname.endsWith('.' + pattern));
  } catch {
    return false;
  }
}

let cachedToken = '';

chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    const authHeader = details.requestHeaders.find(
      h => h.name.toLowerCase() === 'authorization'
    );
    if (!authHeader) return;

    const match = authHeader.value.match(/^Bearer\s+(.+)$/i);
    if (!match) return;

    const token = match[1];
    if (token === cachedToken) return;

    cachedToken = token;
    chrome.storage.session.set({ [STORAGE_KEY]: token });
  },
  { urls: ['<all_urls>'] },
  ['requestHeaders', 'extraHeaders']
);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_TOKEN') {
    chrome.storage.session.get(STORAGE_KEY).then((result) => {
      sendResponse({ token: result[STORAGE_KEY] || '' });
    });
    return true;
  }
});
