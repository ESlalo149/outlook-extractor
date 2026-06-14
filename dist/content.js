"use strict";
(() => {
  // src/constants.js
  var APP_ID = "oeml-exporter-panel";
  var CLASS_COLLAPSED = "oeml-collapsed";
  var DRAG_THRESHOLD_PX = 4;
  var ABORT_MSG = "Aborted by user.";
  var REQUEST_DELAY_MS = 120;
  var MAX_FILENAME_BYTES = 180;
  var MAX_DIRNAME_BYTES = 80;
  var MAX_FOLDER_DEPTH = 10;
  var BACKOFF_BASE_MS = 50;
  var BACKOFF_CAP_MS = 2e3;
  var BACKOFF_JITTER = true;
  var ADAPTIVE_RTT_WINDOW = 10;

  // src/globals.js
  var state = {
    rootDir: null,
    exporting: false,
    abort: false,
    folders: (
      /** @type {import('./types').NormalizedFolder[]} */
      []
    ),
    selectedFolders: (
      /** @type {Set<string>} */
      /* @__PURE__ */ new Set()
    ),
    includeSubfolders: true,
    sortByCount: true
  };
  var ui = (
    /** @type {import('./types').UIRefs} */
    {}
  );

  // src/token.js
  async function requestCachedToken() {
    try {
      return await /** @type {Promise<{token: string}>} */
      chrome.runtime.sendMessage({ type: "GET_TOKEN" });
    } catch {
      return null;
    }
  }
  function extractBearerToken(input) {
    let s = String(input ?? "").trim();
    if (!s) throw new Error("Empty token input.");
    s = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
    const patterns = [
      /authorization["']?\s*:\s*["']\s*bearer\s+([^"'\\\r\n]+)["']/i,
      /authorization\s*:\s*["']?\s*bearer\s+["']?([^\s"'\\\r\n]+)["']?/i,
      /-H\s+['"]authorization:\s*Bearer\s+([^'"]+)['"]/i,
      /--header\s+['"]authorization:\s*Bearer\s+([^'"]+)['"]/i,
      /bearer\s+([^\s"'`,\\\r\n]+)/i
    ];
    for (const re of patterns) {
      const m = s.match(re);
      if (m?.[1]) return m[1].trim();
    }
    s = s.replace(/^["'`\s]+|["'`,;\s]+$/g, "");
    if (!s) throw new Error("Could not extract a bearer token.");
    if (/\s/.test(s)) {
      throw new Error(
        'Could not extract a bearer token. Paste the raw token or full "Copy as fetch".'
      );
    }
    return s;
  }

  // src/jwt.js
  function b64urlDecode(seg) {
    const base64 = seg.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4 || 4)) % 4);
    return decodeURIComponent(
      Array.from(atob(padded), (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")
    );
  }
  function inspectJwt(token) {
    const parts = String(token).split(".");
    if (parts.length !== 3) return null;
    try {
      return {
        header: JSON.parse(b64urlDecode(parts[0])),
        payload: JSON.parse(b64urlDecode(parts[1]))
      };
    } catch {
      return null;
    }
  }
  function tokenSummary(token) {
    token = String(token || "");
    if (token.length <= 24) return token;
    return `${token.slice(0, 12)}\u2026${token.slice(-12)} (len ${token.length})`;
  }

  // src/utils.js
  var utf8 = new TextEncoder();
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function utf8Len(s) {
    return utf8.encode(String(s ?? "")).length;
  }
  function truncateUtf8(s, maxBytes) {
    s = String(s ?? "");
    const encoded = utf8.encode(s);
    if (encoded.length <= maxBytes) return s;
    let end = maxBytes;
    while (end > 0 && (encoded[end] & 192) === 128) end--;
    return new TextDecoder().decode(encoded.subarray(0, end));
  }
  var reservedWin = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  function sanitizePartRaw(s) {
    return String(s ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").replace(/\s+/g, " ").trim().replace(/[. ]+$/g, "");
  }
  function safePart(s, fallback = "untitled", maxBytes = 100) {
    s = sanitizePartRaw(s);
    if (!s) s = fallback;
    s = truncateUtf8(s, maxBytes);
    s = s.replace(/[. ]+$/g, "");
    if (!s) s = fallback;
    if (reservedWin.test(s)) s = "_" + s;
    return s;
  }
  function sanitizeWholeFilename(name) {
    let s = String(name ?? "").replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").replace(/[ ]+$/g, "");
    if (s.toLowerCase().endsWith(".eml")) {
      const base = s.slice(0, -4).replace(/[. ]+$/g, "");
      s = (base || "message") + ".eml";
    } else {
      s = s.replace(/[. ]+$/g, "");
    }
    if (!s) s = "message.eml";
    if (reservedWin.test(s)) s = "_" + s;
    return s;
  }
  function truncateFilenamePreserveExt(name, maxBytes = 180) {
    name = sanitizeWholeFilename(name);
    const ext = name.toLowerCase().endsWith(".eml") ? ".eml" : "";
    let base = ext ? name.slice(0, -4) : name;
    if (utf8Len(name) <= maxBytes) return name;
    const budget = Math.max(1, maxBytes - utf8Len(ext));
    base = truncateUtf8(base, budget).replace(/[. ]+$/g, "");
    if (!base) base = "message";
    return base + ext;
  }
  function shortId(id) {
    return String(id ?? "").replace(/[^A-Za-z0-9_-]/g, "_").slice(-24) || "id";
  }
  function fnv1a64(str) {
    let h = 0xcbf29ce484222325n;
    for (const b of utf8.encode(String(str ?? ""))) {
      h ^= BigInt(b);
      h = h * 0x100000001b3n & 0xffffffffffffffffn;
    }
    return h.toString(16).padStart(16, "0");
  }
  function messageKey(id) {
    return `m-${fnv1a64(id)}`;
  }
  function stamp(dt) {
    if (!dt) return "unknown-date";
    return String(dt).replace(/:/g, "-").replace(/\.\d+Z$/, "Z").replace("T", "_");
  }

  // src/api.js
  function field(backend, graphValue, restValue) {
    return backend.kind === "graph" ? graphValue : restValue;
  }
  function foldersSegment(backend) {
    return field(backend, "mailFolders", "mailfolders");
  }
  function authHeaders(token, backend, kind = "json") {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: kind === "bytes" ? "*/*" : "application/json"
    };
    if (backend?.kind === "outlook-rest") {
      const p = (
        /** @type {import('./types').JwtPayload|null} */
        inspectJwt(token)?.payload || {}
      );
      const anchor = p.preferred_username || p.upn || p.unique_name || p.email;
      if (anchor) headers["X-AnchorMailbox"] = anchor;
      headers["X-PreferServerAffinity"] = "true";
    }
    return headers;
  }
  function buildErrorHints(detail, backend, token, url) {
    const jwt = (
      /** @type {import('./types').JwtResult|null} */
      inspectJwt(token)
    );
    const aud = String(jwt?.payload?.aud || "");
    const scp = String(jwt?.payload?.scp || "");
    const hints = [];
    if (backend?.kind === "graph" && /^https:\/\/outlook\.office\.com/i.test(aud)) {
      hints.push("wrong audience: token is for outlook.office.com, not Graph");
    }
    if (backend?.kind === "outlook-rest" && /(graph\.microsoft\.com|00000003-0000-0000-c000-000000000000)/i.test(aud)) {
      hints.push("wrong audience: token is for Graph, not outlook.office.com");
    }
    if (backend?.kind === "graph" && /\/me\/mailFolders|\/me\/messages/i.test(url) && !/\bMail\./i.test(scp)) {
      hints.push("this Graph token lacks Mail.* scopes");
    }
    if (/invalid audience/i.test(detail)) {
      hints.push("copy a token from a request to the same host as the API being called");
    }
    if (/CompactToken|malformed|parse|IDX14100|IDX12729|JWT|invalid token/i.test(detail)) {
      hints.push('token was likely truncated; paste full "Copy as fetch"');
    }
    if (/expired/i.test(detail)) {
      hints.push("token may be expired; reload Outlook and copy a fresh request");
    }
    return hints;
  }
  function buildApiError(res, bodyText, token, backend, url) {
    let detail = bodyText.trim();
    try {
      const j = JSON.parse(bodyText);
      if (j?.error?.message) {
        detail = `${j.error.code || "Error"}: ${j.error.message}`;
      }
    } catch {
    }
    const hints = buildErrorHints(detail, backend, token, url);
    let msg = `${res.status} ${res.statusText}`;
    if (detail) msg += ` \u2014 ${detail}`;
    if (hints.length) msg += `
Hints: ${hints.join(" | ")}`;
    return new Error(msg);
  }
  var rttSamples = [];
  async function apiRequest(token, backend, url, kind = "json", attempt = 0) {
    const startTime = Date.now();
    const res = await fetch(url, {
      headers: authHeaders(token, backend, kind)
    });
    const rtt = Date.now() - startTime;
    rttSamples.push(rtt);
    if (rttSamples.length > ADAPTIVE_RTT_WINDOW) {
      rttSamples.shift();
    }
    if (res.status === 429 && attempt < 8) {
      const retryAfter = Number(res.headers.get("Retry-After") || "0") * 1e3;
      const avgRtt = rttSamples.length ? rttSamples.reduce((sum, r) => sum + r, 0) / rttSamples.length : 0;
      let delay = (BACKOFF_BASE_MS + avgRtt) * Math.pow(2, attempt);
      delay = Math.min(delay, BACKOFF_CAP_MS);
      if (BACKOFF_JITTER) {
        delay = (0.5 + Math.random() * 0.5) * delay;
      }
      const finalDelay = Math.max(retryAfter, delay);
      log(`Rate-limited. Waiting ${(finalDelay / 1e3).toFixed(2)}s...`);
      await sleep(finalDelay);
      return apiRequest(token, backend, url, kind, attempt + 1);
    }
    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw buildApiError(res, bodyText, token, backend, url);
    }
    if (kind === "bytes") return new Uint8Array(await res.arrayBuffer());
    return res.json();
  }
  async function* paged(token, backend, url) {
    while (url) {
      const page = await apiRequest(token, backend, url, "json");
      for (const item of page.value || []) yield item;
      url = page["@odata.nextLink"] || page["@odata.nextlink"] || null;
    }
  }
  async function probeOutlookRestEndpoint(token, base, aud) {
    const backend = { kind: "outlook-rest", base, aud };
    const res = await fetch(`${base}/me/mailfolders?$top=1`, {
      headers: authHeaders(token, backend, "json")
    });
    const bodyText = await res.text().catch(() => "");
    if (res.ok) {
      return { backend, failure: null };
    }
    return {
      backend: null,
      failure: `${base} -> ${res.status} ${res.statusText}${bodyText ? ` \u2014 ${bodyText.slice(0, 220)}` : ""}`
    };
  }
  async function resolveBackend(token) {
    const aud = String(
      /** @type {import('./types').JwtResult|null} */
      inspectJwt(token)?.payload?.aud || ""
    );
    if (/(graph\.microsoft\.com|00000003-0000-0000-c000-000000000000)/i.test(aud)) {
      return { kind: "graph", base: "https://graph.microsoft.com/v1.0", aud };
    }
    if (/^https:\/\/outlook\.office\.com\/?$/i.test(aud)) {
      const candidates = [
        "https://outlook.office.com/api/v2.0",
        "https://outlook.office.com/api/beta"
      ];
      const failures = [];
      for (const base of candidates) {
        const result = await probeOutlookRestEndpoint(token, base, aud);
        if (result.backend) return result.backend;
        if (result.failure) failures.push(result.failure);
      }
      throw new Error(
        `Token audience is outlook.office.com, but no supported Outlook mail endpoint accepted it.
` + failures.join("\n")
      );
    }
    throw new Error(`Unsupported token audience: ${aud || "(none)"}`);
  }
  function topFoldersUrl(backend) {
    const seg = foldersSegment(backend);
    const select = field(backend, "id,displayName,totalItemCount", "Id,DisplayName,TotalItemCount");
    return `${backend.base}/me/${seg}?$top=100&$select=${select}`;
  }
  function childFoldersUrl(backend, folderId) {
    const seg = foldersSegment(backend);
    const sub = field(backend, "childFolders", "childfolders");
    return `${backend.base}/me/${seg}/${encodeURIComponent(folderId)}/${sub}?$top=100`;
  }
  function messagesUrl(backend, folderId) {
    const seg = foldersSegment(backend);
    const select = field(
      backend,
      "id,subject,receivedDateTime,sentDateTime,createdDateTime,from,hasAttachments",
      "Id,Subject,ReceivedDateTime,SentDateTime,LastModifiedDateTime,From,HasAttachments"
    );
    return `${backend.base}/me/${seg}/${encodeURIComponent(folderId)}/messages?$top=100&$select=${select}`;
  }
  function mimeUrl(backend, messageId) {
    return `${backend.base}/me/messages/${encodeURIComponent(messageId)}/$value`;
  }
  function normalizeFolder(raw, backend) {
    return {
      id: field(backend, raw.id, raw.Id),
      displayName: field(backend, raw.displayName, raw.DisplayName),
      totalItemCount: field(backend, raw.totalItemCount ?? 0, raw.TotalItemCount ?? 0)
    };
  }
  function normalizeMessage(raw, backend) {
    return {
      id: field(backend, raw.id, raw.Id),
      subject: field(backend, raw.subject, raw.Subject),
      receivedDateTime: field(backend, raw.receivedDateTime, raw.ReceivedDateTime),
      sentDateTime: field(backend, raw.sentDateTime, raw.SentDateTime),
      createdDateTime: field(backend, raw.createdDateTime, raw.CreatedDateTime),
      fromAddress: field(
        backend,
        raw.from?.emailAddress?.address || "unknown",
        raw.From?.EmailAddress?.Address || "unknown"
      )
    };
  }
  function summarizeMe(me, backend) {
    return backend.kind === "graph" ? me.userPrincipalName || me.mail || me.displayName || me.id || "(unknown)" : me.EmailAddress || me.Name || me.DisplayName || me.Alias || me.Id || "(unknown)";
  }

  // src/folders.js
  async function fetchAndShowFolders(token, backend) {
    state.folders = /** @type {import('./types').NormalizedFolder[]} */
    [];
    state.selectedFolders = /* @__PURE__ */ new Set();
    ui.folderList.replaceChildren(
      Object.assign(document.createElement("div"), {
        className: "oeml-folder-loading",
        textContent: "Loading folders..."
      })
    );
    try {
      const rawFolders = (
        /** @type {import('./types').NormalizedFolder[]} */
        []
      );
      for await (const item of paged(token, backend, topFoldersUrl(backend))) {
        rawFolders.push(normalizeFolder(item, backend));
      }
      state.folders = rawFolders;
      state.selectedFolders = new Set(rawFolders.map((f) => f.id));
      renderFolderCheckboxes();
      log(`${rawFolders.length} folder(s) loaded.`);
    } catch (err) {
      log(
        "ERROR loading folders:",
        /** @type {Error} */
        err.message || String(err)
      );
      ui.folderList.replaceChildren(
        Object.assign(document.createElement("div"), {
          className: "oeml-folder-error",
          textContent: "Failed to load folders."
        })
      );
      state.folders = /** @type {import('./types').NormalizedFolder[]} */
      [];
    }
    updateButtons();
  }
  function renderFolderCheckboxes() {
    const container = ui.folderList;
    container.replaceChildren();
    if (!state.folders.length) {
      container.replaceChildren(
        Object.assign(document.createElement("div"), {
          className: "oeml-folder-muted",
          textContent: "No folders loaded. Test your token first."
        })
      );
      return;
    }
    const sorted = [...state.folders];
    if (state.sortByCount) {
      sorted.sort((a, b) => (b.totalItemCount ?? 0) - (a.totalItemCount ?? 0));
    }
    sorted.forEach((f) => {
      const label = document.createElement("label");
      label.className = "oeml-folder-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = state.selectedFolders.has(f.id);
      cb.addEventListener("change", () => {
        if (cb.checked) state.selectedFolders.add(f.id);
        else state.selectedFolders.delete(f.id);
      });
      const span = document.createElement("span");
      span.textContent = f.displayName || "(unnamed)";
      const count = document.createElement("span");
      count.className = "oeml-folder-count";
      count.textContent = `${f.totalItemCount ?? 0}`;
      label.append(cb, span, count);
      container.append(label);
    });
  }
  function refreshFolderChecks() {
    const folders = (
      /** @type {NodeListOf<HTMLInputElement>} */
      ui.folderList.querySelectorAll('.oeml-folder-item input[type="checkbox"]')
    );
    folders.forEach((cb, i) => {
      if (i < state.folders.length) {
        cb.checked = state.selectedFolders.has(state.folders[i].id);
      }
    });
  }

  // src/panel.js
  var logScrollScheduled = false;
  var isCollapsed = true;
  function log(...args) {
    const line = args.map((x) => {
      if (typeof x === "string") return x;
      try {
        return JSON.stringify(x);
      } catch {
        return String(x);
      }
    }).join(" ");
    console.log("[oeml]", ...args);
    ui.logBox.insertAdjacentText("beforeend", line + "\n");
    if (!logScrollScheduled) {
      logScrollScheduled = true;
      requestAnimationFrame(() => {
        ui.logBox.scrollTop = ui.logBox.scrollHeight;
        logScrollScheduled = false;
      });
    }
  }
  function setStatus(text) {
    ui.status.textContent = text;
  }
  function setRunState(stateText) {
    ui.stateBadge.textContent = stateText;
    ui.stateBadge.dataset.state = stateText;
  }
  function setCollapsed(value) {
    isCollapsed = value;
    ui.panel.classList.toggle(CLASS_COLLAPSED, isCollapsed);
    ui.toggle.textContent = isCollapsed ? "\u25B8" : "\u25BE";
  }
  function toggleCollapsed() {
    setCollapsed(!isCollapsed);
  }
  function updateButtons() {
    const hasToken = !!ui.getToken().trim();
    const hasFolder = !!state.rootDir;
    ui.pickBtn.disabled = state.exporting;
    ui.testBtn.disabled = state.exporting || !hasToken;
    ui.startBtn.disabled = state.exporting || !hasToken || !hasFolder;
    ui.stopBtn.disabled = !state.exporting;
    const folderInputs = (
      /** @type {NodeListOf<HTMLInputElement|HTMLButtonElement>} */
      ui.folderList.querySelectorAll("input, button")
    );
    folderInputs.forEach((el) => {
      el.disabled = state.exporting;
    });
  }
  function setupDrag(panel2, header, onToggle) {
    let active = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    header.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      active = true;
      moved = false;
      const rect = panel2.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      startLeft = rect.left;
      startTop = rect.top;
      header.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    header.addEventListener("pointermove", (e) => {
      if (!active) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      moved = true;
      const rect = panel2.getBoundingClientRect();
      const panelW = rect.width;
      const panelH = rect.height;
      let newLeft = startLeft + dx;
      let newTop = startTop + dy;
      const maxLeft = Math.max(0, window.innerWidth - panelW);
      const maxTop = Math.max(0, window.innerHeight - panelH);
      newLeft = Math.max(0, Math.min(newLeft, maxLeft));
      newTop = Math.max(0, Math.min(newTop, maxTop));
      panel2.style.left = `${newLeft}px`;
      panel2.style.top = `${newTop}px`;
      panel2.style.right = "auto";
      panel2.style.bottom = "auto";
    });
    function endDrag(e) {
      if (!active) return;
      active = false;
      header.releasePointerCapture(e.pointerId);
      if (!moved) onToggle();
    }
    header.addEventListener("pointerup", endDrag);
    header.addEventListener("pointercancel", endDrag);
  }
  function createHeader() {
    const header = document.createElement("div");
    header.className = "oeml-header";
    const title = document.createElement("div");
    title.className = "oeml-title";
    title.textContent = "Outlook \u2192 EML Export";
    const headerRight = document.createElement("div");
    headerRight.className = "oeml-header-right";
    const stateBadge = document.createElement("span");
    stateBadge.className = "oeml-badge";
    stateBadge.textContent = "idle";
    stateBadge.dataset.state = "idle";
    const themeBtn = document.createElement("button");
    themeBtn.className = "oeml-theme-btn";
    themeBtn.title = "Toggle dark/light mode";
    themeBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    const helpBtn = document.createElement("button");
    helpBtn.className = "oeml-help-btn";
    helpBtn.textContent = "?";
    helpBtn.title = "Show usage help";
    const toggle = document.createElement("span");
    toggle.className = "oeml-toggle";
    toggle.textContent = "\u25B8";
    headerRight.append(themeBtn, helpBtn, stateBadge, toggle);
    header.append(title, headerRight);
    return { header, stateBadge, helpBtn, themeBtn, toggle };
  }
  function createHelpSection(helpBtn) {
    let token = "";
    const help = document.createElement("div");
    help.className = "oeml-help";
    help.innerHTML = `
      <div><strong>Usage</strong></div>
      <ol>
        <li>Click <b>Pick export folder</b> (Chromium required).</li>
        <li>Token is auto-detected from Outlook network requests. If missing, paste a token manually below.</li>
        <li>Click <b>Test token</b> to verify the token works.</li>
        <li>Click <b>Start export</b> and keep this tab open. Re-runs skip existing files.</li>
      </ol>
      <div class="oeml-note">Exports .eml with attachments embedded. Drag the header to move; click it to collapse/expand.</div>
    `;
    const tokenInput = document.createElement("textarea");
    tokenInput.className = "oeml-input";
    tokenInput.rows = 5;
    tokenInput.placeholder = "Auto-detected from Outlook. Paste manually if needed.";
    tokenInput.spellcheck = false;
    tokenInput.autocomplete = "off";
    tokenInput.addEventListener("input", () => {
      if (!tokenInput.value.includes("\u2022")) {
        token = tokenInput.value;
      }
    });
    helpBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    helpBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (isCollapsed) {
        setCollapsed(false);
      }
      help.classList.toggle("show");
      tokenInput.classList.toggle("show");
    });
    const getToken = () => token;
    const setToken = (newToken, masked) => {
      token = newToken;
      tokenInput.value = masked ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : token;
    };
    return { help, tokenInput, getToken, setToken };
  }
  function createFolderSection() {
    const folderSection = document.createElement("div");
    folderSection.className = "oeml-folder-section";
    const folderHeader = document.createElement("div");
    folderHeader.className = "oeml-folder-header";
    const folderTitleGroup = document.createElement("div");
    folderTitleGroup.className = "oeml-folder-title-group";
    folderTitleGroup.textContent = "Folders";
    const folderReload = document.createElement("button");
    folderReload.className = "oeml-folder-reload";
    folderReload.textContent = "\u21BB";
    folderReload.title = "Reload folders from server";
    folderReload.addEventListener("click", async () => {
      try {
        const token = extractBearerToken(ui.getToken());
        ui.setToken(token, false);
        updateButtons();
        if (!token) {
          log("Paste a token first.");
          return;
        }
        const backend = await resolveBackend(token);
        await fetchAndShowFolders(token, backend);
      } catch (err) {
        log(
          "ERROR:",
          /** @type {Error} */
          err.message || String(err)
        );
      }
    });
    folderTitleGroup.append(folderReload);
    const folderControls = document.createElement("div");
    folderControls.className = "oeml-folder-controls";
    const sortBtn = document.createElement("button");
    sortBtn.className = "oeml-folder-btn";
    sortBtn.textContent = "\u2193";
    sortBtn.title = "Sort by count (highest first)";
    const selectAllBtn = document.createElement("button");
    selectAllBtn.className = "oeml-folder-btn";
    selectAllBtn.textContent = "All";
    selectAllBtn.title = "Select all";
    const deselectAllBtn = document.createElement("button");
    deselectAllBtn.className = "oeml-folder-btn";
    deselectAllBtn.textContent = "None";
    deselectAllBtn.title = "Deselect all";
    const subLabel = document.createElement("label");
    subLabel.className = "oeml-folder-sub-label";
    const subCb = document.createElement("input");
    subCb.type = "checkbox";
    subCb.checked = true;
    subLabel.append(subCb, document.createTextNode(" Subs"));
    folderControls.append(sortBtn, selectAllBtn, deselectAllBtn, subLabel);
    folderHeader.append(folderTitleGroup, folderControls);
    const folderList = document.createElement("div");
    folderList.className = "oeml-folder-list";
    folderList.innerHTML = '<div class="oeml-folder-muted">Test your token to load folders.</div>';
    folderSection.append(folderHeader, folderList);
    return { folderSection, folderList, sortBtn, selectAllBtn, deselectAllBtn, subCb };
  }
  function createButtonBar() {
    const buttons = document.createElement("div");
    buttons.className = "oeml-buttons";
    const pickBtn = makeButton("Pick export folder", "#0f6cbd");
    const testBtn = makeButton("Test token", "#5c2d91");
    const startBtn = makeButton("Start export", "#107c10");
    const stopBtn = makeButton("Stop", "#a4262c");
    buttons.append(pickBtn, testBtn, startBtn, stopBtn);
    return { buttons, pickBtn, testBtn, startBtn, stopBtn };
  }
  function createStatusBar() {
    const status = document.createElement("div");
    status.className = "oeml-status";
    status.textContent = "No folder selected.";
    return status;
  }
  function createLogBox() {
    const logBox = document.createElement("pre");
    logBox.className = "oeml-log";
    logBox.tabIndex = 0;
    return logBox;
  }
  function buildUI() {
    const panel2 = document.createElement("div");
    panel2.id = APP_ID;
    panel2.className = CLASS_COLLAPSED;
    const { header, stateBadge, helpBtn, themeBtn, toggle } = createHeader();
    const { help, tokenInput, getToken, setToken } = createHelpSection(helpBtn);
    const { folderSection, folderList, sortBtn, selectAllBtn, deselectAllBtn, subCb } = createFolderSection();
    const { buttons, pickBtn, testBtn, startBtn, stopBtn } = createButtonBar();
    const status = createStatusBar();
    const logBox = createLogBox();
    const body = document.createElement("div");
    body.className = "oeml-body";
    body.append(help, tokenInput, folderSection, buttons, status, logBox);
    panel2.append(header, body);
    document.body.appendChild(panel2);
    return {
      panel: panel2,
      header,
      toggle,
      stateBadge,
      themeBtn,
      tokenInput,
      folderSection,
      folderList,
      pickBtn,
      testBtn,
      startBtn,
      stopBtn,
      status,
      logBox,
      selectAllBtn,
      deselectAllBtn,
      subCb,
      sortBtn,
      getToken,
      setToken
    };
  }
  function makeButton(label, bg) {
    const btn = document.createElement("button");
    btn.className = "oeml-btn";
    btn.textContent = label;
    btn.style.background = bg;
    return btn;
  }

  // src/filesystem.js
  async function getOrCreateDir(parent, name) {
    const dirName = safePart(name, "folder", MAX_DIRNAME_BYTES);
    try {
      return await parent.getDirectoryHandle(dirName, { create: true });
    } catch {
      const fallback = `folder-${fnv1a64(dirName).slice(0, 8)}`;
      return parent.getDirectoryHandle(fallback, { create: true });
    }
  }
  async function scanExisting(dir) {
    const names = /* @__PURE__ */ new Set();
    const keys = /* @__PURE__ */ new Set();
    const keyRegex = /(?:__)?(m-[0-9a-f]{16}|[A-Za-z0-9_-]{1,24})\.eml$/i;
    try {
      for await (const [name, handle] of dir.entries()) {
        if (handle.kind !== "file") continue;
        names.add(name);
        const m = name.match(keyRegex);
        if (m?.[1]) keys.add(m[1]);
      }
    } catch (err) {
      console.warn("[oeml] scanExisting failed:", err);
    }
    return { names, keys };
  }
  function buildMessageFilename(msg) {
    const date = safePart(
      stamp(msg.receivedDateTime || msg.sentDateTime || msg.createdDateTime),
      "unknown-date",
      32
    );
    const sender = safePart(msg.fromAddress || "unknown", "unknown", 48);
    const subject = safePart(msg.subject || "(no subject)", "no-subject", 96);
    const stableKey = messageKey(msg.id);
    const legacyKey = shortId(msg.id);
    const suffix = `__${stableKey}.eml`;
    let prefix = `${date}__${sender}__${subject}`;
    const maxPrefixBytes = Math.max(1, MAX_FILENAME_BYTES - utf8Len(suffix));
    prefix = truncateUtf8(prefix, maxPrefixBytes).replace(/[. ]+$/g, "");
    if (!prefix) prefix = date || "message";
    let filename = sanitizeWholeFilename(`${prefix}${suffix}`);
    filename = truncateFilenamePreserveExt(filename, MAX_FILENAME_BYTES);
    return { filename, stableKey, legacyKey, date };
  }
  async function writeBytesSafe(dir, preferredName, bytes, stableKey, date) {
    const candidates = [preferredName, `${date}__${stableKey}.eml`, `${stableKey}.eml`].map((n) => truncateFilenamePreserveExt(n, MAX_FILENAME_BYTES)).filter((v, i, a) => v && a.indexOf(v) === i);
    let lastErr = null;
    for (const name of candidates) {
      try {
        const fh = await dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(
          /** @type {FileSystemWriteChunkType} */
          bytes
        );
        await w.close();
        return name;
      } catch (e) {
        lastErr = e;
        if (!(e instanceof TypeError)) throw e;
      }
    }
    throw lastErr || new Error("Failed to write file.");
  }

  // src/export.js
  async function runExport(token, backend, rootDir) {
    const assertNotAborted = () => {
      if (state.abort) throw new Error(ABORT_MSG);
    };
    async function exportMessagesForFolder(folderId, dir, existing2, depth) {
      const pad = "  ".repeat(depth);
      let seen = 0;
      let saved = 0;
      let skipped = 0;
      for await (const rawMsg of paged(token, backend, messagesUrl(backend, folderId))) {
        assertNotAborted();
        seen += 1;
        const msg = normalizeMessage(rawMsg, backend);
        const meta = buildMessageFilename(msg);
        if (existing2.keys.has(meta.stableKey) || existing2.keys.has(meta.legacyKey) || existing2.names.has(meta.filename)) {
          skipped += 1;
          if (skipped % 100 === 0) log(`${pad}  skipped existing: ${skipped}`);
          continue;
        }
        const bytes = (
          /** @type {Uint8Array} */
          await apiRequest(token, backend, mimeUrl(backend, msg.id), "bytes")
        );
        const actualName = await writeBytesSafe(dir, meta.filename, bytes, meta.stableKey, meta.date);
        existing2.names.add(actualName);
        existing2.keys.add(meta.stableKey);
        existing2.keys.add(meta.legacyKey);
        saved += 1;
        if (saved % 20 === 0) log(`${pad}  saved: ${saved}`);
        await sleep(REQUEST_DELAY_MS);
      }
      log(`${pad}  messages complete: seen=${seen}, saved=${saved}, skipped=${skipped}`);
    }
    async function exportFolder(rawFolder, parentDir, depth = 0) {
      assertNotAborted();
      if (depth >= MAX_FOLDER_DEPTH) {
        log("Skipping deep nesting at depth " + depth);
        return;
      }
      const folder = normalizeFolder(rawFolder, backend);
      const folderName = safePart(folder.displayName || "folder", "folder", MAX_DIRNAME_BYTES);
      const dir = await getOrCreateDir(parentDir, folderName);
      const existing2 = await scanExisting(dir);
      const pad = "  ".repeat(depth);
      log(`${pad}Folder: ${folderName}`);
      setStatus(`Exporting: ${folderName}`);
      await exportMessagesForFolder(folder.id, dir, existing2, depth);
      if (state.includeSubfolders) {
        for await (const childRaw of paged(token, backend, childFoldersUrl(backend, folder.id))) {
          await exportFolder(childRaw, dir, depth + 1);
        }
      }
    }
    for await (const rawFolder of paged(token, backend, topFoldersUrl(backend))) {
      const folder = normalizeFolder(rawFolder, backend);
      if (!state.selectedFolders.has(folder.id)) continue;
      await exportFolder(rawFolder, rootDir, 0);
    }
  }
  async function startExport() {
    if (!state.rootDir) {
      log("ERROR: pick a folder first.");
      return;
    }
    let token;
    try {
      token = extractBearerToken(ui.getToken());
      ui.setToken(token, false);
      updateButtons();
    } catch (err) {
      log(
        "ERROR:",
        /** @type {Error} */
        err.message || String(err)
      );
      return;
    }
    state.exporting = true;
    state.abort = false;
    updateButtons();
    ui.logBox.textContent = "";
    setRunState("running");
    setStatus("Export running...");
    try {
      const backend = await resolveBackend(token);
      log(`Starting export with backend ${backend.kind} @ ${backend.base}`);
      log(`Token: ${tokenSummary(token)}`);
      await runExport(
        token,
        backend,
        /** @type {FileSystemDirectoryHandle} */
        state.rootDir
      );
      log("DONE");
      setRunState("done");
      setStatus("Export complete.");
    } catch (err) {
      if (
        /** @type {Error} */
        err.message === ABORT_MSG
      ) {
        log("Stopped by user.");
        setRunState("stopped");
        setStatus("Stopped.");
      } else {
        log(
          "ERROR:",
          /** @type {Error} */
          err.message || String(err)
        );
        setRunState("error");
        setStatus("Error. See log for details.");
      }
    } finally {
      state.exporting = false;
      updateButtons();
    }
  }
  function stopExport() {
    if (state.exporting) {
      state.abort = true;
      log("Stop requested (will finish current request).");
    }
  }

  // src/main.js
  var onResize;
  var existing = document.getElementById(APP_ID);
  if (existing) {
    existing.remove();
    if (onResize) window.removeEventListener("resize", onResize);
  }
  Object.assign(ui, buildUI());
  var { panel } = ui;
  setCollapsed(true);
  setupDrag(panel, ui.header, toggleCollapsed);
  var savedTheme = (
    /** @type {'dark' | 'light'} */
    localStorage.getItem("oeml-theme") || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
  );
  function setTheme(theme) {
    panel.dataset.theme = theme;
    ui.themeBtn.textContent = theme === "dark" ? "\u2600" : "\u263E";
    ui.themeBtn.title = theme === "dark" ? "Light mode" : "Dark mode";
    localStorage.setItem("oeml-theme", theme);
  }
  setTheme(savedTheme);
  onResize = () => {
    const rect = panel.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    let nx = rect.left;
    let ny = rect.top;
    if (nx > maxLeft) nx = maxLeft;
    if (ny > maxTop) ny = maxTop;
    panel.style.left = `${nx}px`;
    panel.style.top = `${ny}px`;
  };
  window.addEventListener("resize", onResize);
  ui.tokenInput.addEventListener("input", updateButtons);
  ui.themeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = panel.dataset.theme === "dark" ? "light" : "dark";
    setTheme(next);
  });
  ui.pickBtn.addEventListener("click", pickFolder);
  ui.testBtn.addEventListener("click", testToken);
  ui.startBtn.addEventListener("click", startExport);
  ui.stopBtn.addEventListener("click", stopExport);
  ui.selectAllBtn.addEventListener("click", () => {
    state.folders.forEach((f) => state.selectedFolders.add(f.id));
    refreshFolderChecks();
  });
  ui.deselectAllBtn.addEventListener("click", () => {
    state.selectedFolders.clear();
    refreshFolderChecks();
  });
  ui.subCb.addEventListener("change", () => {
    state.includeSubfolders = ui.subCb.checked;
  });
  ui.sortBtn.addEventListener("click", () => {
    state.sortByCount = !state.sortByCount;
    ui.sortBtn.textContent = state.sortByCount ? "\u2193" : "\xD7";
    ui.sortBtn.title = state.sortByCount ? "Sort by count (highest first)" : "Default order";
    renderFolderCheckboxes();
  });
  requestCachedToken().then(async (response) => {
    if (response?.token) {
      ui.setToken(response.token, true);
      log("Token auto-detected from Outlook network requests.");
      updateButtons();
      try {
        const backend = await resolveBackend(response.token);
        await fetchAndShowFolders(response.token, backend);
      } catch (e) {
        log(
          "Auto-load folders failed (try Test token):",
          /** @type {Error} */
          e.message || String(e)
        );
      }
    } else {
      log("Open Outlook mail to auto-detect token, or paste one manually below.");
    }
  }).catch((err) => {
    log("Token initialization failed:", err?.message || String(err));
  });
  updateButtons();
  async function pickFolder() {
    if (!/** @type {any} */
    window.showDirectoryPicker) {
      log("ERROR: showDirectoryPicker not available. Use a Chromium-based browser.");
      return;
    }
    try {
      state.rootDir = await /** @type {any} */
      window.showDirectoryPicker({ mode: "readwrite" });
      setStatus(
        `Folder selected: ${/** @type {FileSystemDirectoryHandle} */
        state.rootDir.name || "(unnamed)"}`
      );
    } catch (e) {
      if (
        /** @type {DOMException} */
        e.name !== "AbortError"
      )
        log(
          "ERROR:",
          /** @type {Error} */
          e.message || String(e)
        );
    }
    updateButtons();
  }
  async function testToken() {
    ui.logBox.textContent = "";
    try {
      const token = extractBearerToken(ui.getToken());
      ui.setToken(token, false);
      updateButtons();
      const jwt = inspectJwt(token);
      if (jwt) {
        const exp = jwt.payload.exp ? new Date(jwt.payload.exp * 1e3).toISOString() : "(none)";
        log(`JWT exp: ${exp}`);
        if (jwt.payload.preferred_username || jwt.payload.upn) {
          log(`JWT user: ${jwt.payload.preferred_username || jwt.payload.upn}`);
        }
      }
      const backend = await resolveBackend(token);
      log(`Backend: ${backend.kind} @ ${backend.base}`);
      const me = await apiRequest(
        token,
        backend,
        backend.kind === "graph" ? `${backend.base}/me?$select=id,displayName,userPrincipalName,mail` : `${backend.base}/me`,
        "json"
      );
      log(`Identity probe OK: ${summarizeMe(me, backend)}`);
      const folderProbe = await apiRequest(
        token,
        backend,
        backend.kind === "graph" ? `${backend.base}/me/mailFolders?$top=1&$select=id,displayName` : `${backend.base}/me/mailfolders?$top=1&$select=Id,DisplayName`,
        "json"
      );
      log(`Mail probe OK: ${folderProbe.value?.length ?? 0} item(s) returned in probe`);
      log("Token test PASSED.");
      ui.setToken(token, true);
      await fetchAndShowFolders(token, backend);
    } catch (err) {
      log(
        "ERROR:",
        /** @type {Error} */
        err.message || String(err)
      );
    }
  }
})();
