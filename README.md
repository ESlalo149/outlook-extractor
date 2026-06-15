# Outlook EML Exporter - Chrome Web Store Development Guide

## Overview

The Outlook EML Exporter is a Chrome extension that enables users to export Outlook Web mail to `.eml` files with embedded attachments. The extension intercepts authentication tokens from Outlook network requests and uses them to access the Outlook REST API or Microsoft Graph API to download emails and save them locally.

## Architecture

### Host Permissions & Support

Supported Outlook domains:

- `https://outlook.office.com/*`
- `https://outlook.office365.com/*`
- `https://outlook.live.com/*`
- `https://outlook.cloud.microsoft/*`
- `https://graph.microsoft.com/*`

### Core Components

1. **Background Service Worker** ([background.js](background.js))
   - Intercepts and caches `Authorization: Bearer` tokens from headers via `chrome.webRequest`.
   - Caches token temporarily in `chrome.storage.session`.
   - Listens to internal runtime messages (`GET_TOKEN`) from the content script.

2. **Content Script Bundle** ([dist/content.js](dist/content.js))
   - Compiled production bundle containing the UI and execution scripts.
   - Built from [src/main.js](src/main.js) using esbuild.
   - Runs in the context of matching Outlook tabs.

3. **Modules (Under [src/](src))**
   - [main.js](src/main.js): Orchestrates UI, event listeners, token testing, and layout resize events.
   - [panel.js](src/panel.js): Builds UI DOM elements (buttons, logs, settings, dark/light theme, toggle collapse, and pointer-based dragging).
   - [folders.js](src/folders.js): Fetches top-level folders, renders checkbox items, and handles sorting.
   - [export.js](src/export.js): Orchestrates the download pipeline (iterates folders, normalizes data, and handles Abort Signals).
   - [api.js](src/api.js): Backend resolution, HTTP fetching, paging helpers, and error categorization.
   - [filesystem.js](src/filesystem.js): Saves messages via File System Access API, scanning existing items to prevent duplicates.
   - [token.js](src/token.js): RegEx-based token extraction from raw HTTP/curl headers and messages.
   - [jwt.js](src/jwt.js): Decodes Base64Url JWT payloads to extract expiration metadata and user info.
   - [utils.js](src/utils.js): Core functions for FNV-1a-64 hashing, UTF-8 truncation, and path sanitization.
   - [globals.js](src/globals.js): Proxy-backed reactive UI state and settings.
   - [log.js](src/log.js): Contextual logger and safe error parser.
   - [types.js](src/types.js): JSDoc Type Definitions.
   - [constants.js](src/constants.js): Limits, thresholds, delays, and backoff constants.

---

### Core Mechanics & Execution Flow

```mermaid
sequenceDiagram
    autonumber
    participant Outlook as Outlook Web Client
    participant BG as background.js
    participant UI as dist/content.js
    participant API as MS APIs (Graph/REST)
    participant FS as File System Access API

    Outlook->>API: Network Request (with Authorization Header)
    Note over BG: chrome.webRequest intercept
    BG->>BG: Extract Bearer Token & cache in session storage
    UI->>BG: sendMessage({ type: 'GET_TOKEN' })
    BG-->>UI: Return Cached Token
    UI->>UI: Parse JWT (resolve API kind via 'aud')
    UI->>API: Fetch Folders & Messages
    API-->>UI: JSON / ArrayBuffer Data
    UI->>FS: Scan existing files (prevent duplicates via FNV-1a-64)
    UI->>FS: Write files safely as .eml (with embedded attachments)
```

#### Dual-Backend Resolution

On token capture, `resolveBackend` inspects the JWT `aud` claim:

- `graph.microsoft.com` / `00000003-0000-0000-c000-000000000000` -> Resolves to **Microsoft Graph API v1.0**.
- `https://outlook.office.com` -> Probes endpoints to resolve to **Outlook REST API (v2.0 / beta)**.

#### Rate Limiting & Backoff

- When encountering HTTP `429 Too Many Requests`, the API client parses `Retry-After`.
- If missing, it applies an adaptive exponential backoff (`BACKOFF_BASE_MS` cap `2000ms`) using a 10-sample RTT (Round Trip Time) moving average plus jitter.

#### Deduplicación

- During initialization, the destination directories are scanned for files matching `__m-[0-9a-f]{16}.eml` or `__([A-Za-z0-9_-]{24}).eml`.
- The extracted keys (`stableKey` based on FNV-1a-64 of the Message ID or `legacyKey`) are indexed to prevent re-downloading files on subsequent runs.

---

## Development Setup

### Prerequisites

- Node.js 18+
- pnpm package manager (v11+)

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd outlook-extractor

# Install dependencies
pnpm install
```

### Development Scripts

| Script            | Command                                                              | Description                       |
| ----------------- | -------------------------------------------------------------------- | --------------------------------- |
| `pnpm build`      | `esbuild src/main.js --bundle --outfile=dist/content.js --sourcemap` | Bundles content script            |
| `pnpm typecheck`  | `tsc --noEmit`                                                       | Run TypeScript compilation checks |
| `pnpm lint`       | `eslint src/`                                                        | Lint codebase configurations      |
| `pnpm format`     | `prettier --write src/`                                              | Auto-format source code           |
| `pnpm test`       | `vitest run`                                                         | Run automated test suite          |
| `pnpm test:watch` | `vitest`                                                             | Interactive test watch            |

---

## Testing & Security

### Automated Tests

The repository features unit tests written in Vitest using `happy-dom` to mock window, chrome-apis, and filesystem interfaces:

- `tests/api.test.mjs`: Tests endpoint probing, JWT evaluation, and parameters.
- `tests/folders.test.mjs` & `tests/export.test.mjs`: Tests DOM interaction and paging generators.
- `tests/filesystem.test.mjs`: Verifies deduplication key generation and UTF-8 filename safety limits.

### Security

- **No external code execution:** The extension does not pull external scripts.
- **Session-only tokens:** Access tokens are temporarily saved in `chrome.storage.session`. No disk writes are performed.
- **HTTPS Enforcement:** All Microsoft API connections enforce SSL validation.

---

## License

MIT License.

---

_Last updated: 2026-06-14_
_Version: 1.0.0_
_Credits: This project is based on Outlook-EML-Exporter by DlfnAntx and modified by ESlalo149_

DlfnAntx Github: https://github.com/DlfnAntx
ESlalo149 Github: https://github.com/ESlalo149
