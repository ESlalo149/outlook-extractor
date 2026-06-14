'use strict';

/**
 * @typedef {'graph' | 'outlook-rest'} BackendKind
 *
 * @typedef {Object} Backend
 * @property {BackendKind} kind
 * @property {string} base
 * @property {string} aud
 *
 * @typedef {Object} NormalizedFolder
 * @property {string} id
 * @property {string} displayName
 * @property {number} totalItemCount
 *
 * @typedef {Object} NormalizedMessage
 * @property {string} id
 * @property {string} subject
 * @property {string} receivedDateTime
 * @property {string} sentDateTime
 * @property {string} createdDateTime
 * @property {string} fromAddress
 *
 * @typedef {Object} JwtPayload
 * @property {string} [aud]
 * @property {string} [scp]
 * @property {number} [exp]
 * @property {string} [preferred_username]
 * @property {string} [upn]
 * @property {string} [unique_name]
 * @property {string} [email]
 *
 * @typedef {Object} JwtResult
 * @property {Object} header
 * @property {JwtPayload} payload
 *
 * @typedef {Object} UIRefs
 * @property {HTMLDivElement} panel
 * @property {HTMLDivElement} header
 * @property {HTMLSpanElement} toggle
 * @property {HTMLSpanElement} stateBadge
 * @property {HTMLTextAreaElement} tokenInput
 * @property {HTMLDivElement} folderSection
 * @property {HTMLDivElement} folderList
 * @property {HTMLButtonElement} pickBtn
 * @property {HTMLButtonElement} testBtn
 * @property {HTMLButtonElement} startBtn
 * @property {HTMLButtonElement} stopBtn
 * @property {HTMLDivElement} status
 * @property {HTMLPreElement} logBox
 * @property {HTMLButtonElement} selectAllBtn
 * @property {HTMLButtonElement} deselectAllBtn
 * @property {HTMLInputElement} subCb
 * @property {HTMLButtonElement} sortBtn
 * @property {HTMLButtonElement} themeBtn
 * @property {() => string} getToken
 * @property {(token: string, masked: boolean) => void} setToken
 *
 * @typedef {Object} AppState
 * @property {FileSystemDirectoryHandle|null} rootDir
 * @property {boolean} exporting

 * @property {import('./types').NormalizedFolder[]} folders
 * @property {Set<string>} selectedFolders
 * @property {boolean} includeSubfolders
 * @property {boolean} sortByCount
 */

/**
 * @global
 * @interface Window
 * @property {((this: Window, ev: UIEvent) => any) | null} [__oeml_onResize]
 */

export {};
