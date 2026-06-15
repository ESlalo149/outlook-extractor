# Privacy Policy for Outlook EML Exporter

**Last updated:** June 14, 2026

## Overview

Outlook EML Exporter is a Chrome extension that allows users to export their Outlook Web mail messages to `.eml` files with embedded attachments. This privacy policy explains what data the extension accesses, how it is used, and what protections are in place.

## Data Collected

### Authentication Tokens

The extension intercepts **OAuth Bearer tokens** from Outlook network requests via the `chrome.webRequest` API. These tokens are required to authenticate API calls to Microsoft Graph and Outlook REST APIs on behalf of the user.

### Email Metadata and Content

The extension accesses **email messages** (headers, body, attachments, sender, subject, dates) from the user's Outlook mailbox through Microsoft's official APIs.

## How Data Is Used

All data access is **strictly local** and serves a single purpose:

- **Token**: Temporarily cached in `chrome.storage.session` (memory-only, cleared when the browser is closed) and used solely to authenticate API requests.
- **Email data**: Downloaded exclusively to the user's local machine as `.eml` files using the File System Access API. The user chooses the destination directory.

## What We Do NOT Do

- ❌ No data is sent to any external server beyond Microsoft's official APIs (Graph/REST).
- ❌ No data is shared with third parties.
- ❌ No analytics, tracking, or telemetry is collected.
- ❌ No personal information is stored, sold, or transmitted.
- ❌ No remote code is executed.

## Data Retention

- **Tokens**: Stored only in `chrome.storage.session` — automatically cleared when the browser session ends.
- **Downloaded emails**: Saved only to the user's chosen local directory. The extension does not maintain a copy.
- **No data persists** on any server or cloud storage controlled by the extension author.

## Permissions Justification

| Permission                                                           | Purpose                                                                                                                      |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `webRequest`                                                         | Required to capture the OAuth Bearer token from Outlook/Graph API requests. Without this, the extension cannot authenticate. |
| `storage`                                                            | Used exclusively for session-scoped token caching (`chrome.storage.session`).                                                |
| Host permissions (`outlook.office.com`, `graph.microsoft.com`, etc.) | Required to access Outlook Web and Microsoft Graph APIs for fetching folder listings and email data.                         |

## Third-Party Services

The extension communicates exclusively with:

- **Microsoft Graph API** (`graph.microsoft.com`)
- **Outlook REST API** (`outlook.office.com`, `outlook.office365.com`, `outlook.live.com`, `outlook.cloud.microsoft`)

No other third-party services are contacted.

## Changes to This Policy

If this privacy policy is updated, the version date at the top of this document will be revised. Continued use of the extension constitutes acceptance of any changes.

## Contact

For questions or concerns about this privacy policy, please open an issue on GitHub:
https://github.com/ESlalo149/outlook-extractor

---

© 2026 ESlalo149. MIT License.
