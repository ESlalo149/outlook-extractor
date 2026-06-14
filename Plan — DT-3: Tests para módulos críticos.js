Plan — DT - 3: Tests para módulos críticos
Estrategia
Usar el mismo patrón existente: extractExports carga el archivo fuente y lo ejecuta en ámbito global(new Function).Los módulos dependen de globales implícitas(no hay imports reales), así que antes de cada suite cargamos las dependencias como globalThis.*.
Archivo a crear: tests / helpers.mjs → agregar setupGlobals
/**
 * Load multiple source files as globals (like script tags).
 * @param {string[]} filePaths
 */
export function setupGlobals(filePaths) {
    for (const fp of filePaths) {
        const exports = extractExports(fp);
        Object.assign(globalThis, exports);
    }
}
Esto centraliza la carga de dependencias sin duplicar en cada test.
1. tests / api.test.mjs — Pruebas para api.js
Setup
import { describe, it, expect, beforeAll } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const api = extractExports('src/api.js');

beforeAll(() => {
    setupGlobals(['src/jwt.js', 'src/constants.js']);
    // Mock de log silencioso
    globalThis.log = () => { };
});
Tests
Grupo	Funciones	Casos
field	field(backend, gv, rv)	Graph → gv, REST → rv
foldersSegment	foldersSegment(backend)	Graph → 'mailFolders', REST → 'mailfolders'
normalizeFolder	normalizeFolder(raw, backend)	Graph shape, REST shape, missing fields
normalizeMessage	normalizeMessage(raw, backend)	Graph shape, REST shape(LastModifiedDateTime → CreatedDateTime ya corregido), missing fields, null from
summarizeMe	summarizeMe(me, backend)	Graph(UPN > mail > displayName), REST(EmailAddress > Name), empty
topFoldersUrl	URL building	Graph URL, REST URL
childFoldersUrl	URL building	Graph, REST, folderId encoding
messagesUrl	URL building	Graph, REST, select fields correctos
mimeUrl	URL building	messageId encoding
authHeaders	authHeaders(token, backend)	Graph(solo Authorization + Accept), REST(con X - AnchorMailbox, X - PreferServerAffinity), bytes kind
buildErrorHints	Hints generation	Wrong audience Graph→REST, wrong audience REST→Graph, missing Mail scopes, malformed token, expired, no match
buildApiError	Error from Response	JSON error body, plain text body, empty body, hints appended
Ejemplo concreto normalizeMessage:
describe('normalizeMessage', () => {
    const backendGraph = { kind: 'graph', base: '', aud: '' };
    const backendRest = { kind: 'outlook-rest', base: '', aud: '' };

    it('maps Graph fields correctly', () => {
        const raw = {
            id: 'g1', subject: 'Test',
            receivedDateTime: '2024-01-01T00:00:00Z',
            sentDateTime: '2024-01-01T00:00:00Z',
            createdDateTime: '2024-01-01T00:00:00Z',
            from: { emailAddress: { address: 'a@b.com' } },
        };
        const result = api.normalizeMessage(raw, backendGraph);
        expect(result.id).toBe('g1');
        expect(result.fromAddress).toBe('a@b.com');
        // etc
    });

    it('maps REST fields correctly', () => {
        const raw = {
            Id: 'r1', Subject: 'Test',
            ReceivedDateTime: '2024-01-01T00:00:00Z',
            SentDateTime: '2024-01-01T00:00:00Z',
            CreatedDateTime: '2024-01-01T00:00:00Z',
            From: { EmailAddress: { Address: 'a@b.com' } },
        };
        const result = api.normalizeMessage(raw, backendRest);
        expect(result.id).toBe('r1');
        expect(result.createdDateTime).toBe('2024-01-01T00:00:00Z');
        expect(result.fromAddress).toBe('a@b.com');
    });

    it('handles missing from', () => {
        expect(api.normalizeMessage({}, backendGraph).fromAddress).toBe('unknown');
    });
});
2. tests / filesystem.test.mjs — Agregar buildMessageFilename
    (Extender el archivo existente o crear nuevo)
Setup
import { describe, it, expect, beforeAll } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const fsys = extractExports('src/filesystem.js');

beforeAll(() => {
    setupGlobals(['src/utils.js', 'src/constants.js']);
});
Tests buildMessageFilename
Grupo	Casos
Nombre completo	Date + sender + subject + __m - { hash }.eml
Sender empty	Fallback 'unknown'
Subject empty	Fallback 'no-subject'
Date empty	Usa createdDateTime, luego 'unknown-date'
Max bytes	Nombres largos se truncan
Stable key	messageKey(msg.id) = m - { fnv1a64 }
Legacy key	shortId(msg.id) = últimos 24 chars
receivedDateTime prio	Usa receivedDateTime > sentDateTime > createdDateTime
Ejemplo:
it('builds filename with all fields', () => {
    const msg = {
        id: 'AAMkAD...',
        subject: 'Hello',
        fromAddress: 'alice@example.com',
        receivedDateTime: '2024-06-15T10:30:00Z',
        sentDateTime: '',
        createdDateTime: '',
    };
    const result = fsys.buildMessageFilename(msg);
    expect(result.filename).toMatch(/^2024-06-15_10-30-00Z__alice@example.com__Hello__m-[0-9a-f]{16}\.eml$/);
    expect(result.stableKey).toMatch(/^m-[0-9a-f]{16}$/);
    expect(result.legacyKey).toBe('AAMkAD...'.slice(-24).replace(/[^A-Za-z0-9_-]/g, '_'));
});
3. tests / folders.test.mjs — Pruebas para folders.js
Setup
Requiere mock del DOM para ui.folderList.Usamos jsdom o un mock manual de replaceChildren, createElement, querySelectorAll.
    import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const folders = extractExports('src/folders.js');

beforeAll(() => {
    setupGlobals(['src/constants.js']);
    globalThis.log = () => { };
    globalThis.updateButtons = () => { };
});

beforeEach(() => {
    // Reset state
    globalThis.state = { folders: [], selectedFolders: new Set(), sortByCount: false };
    // Mock DOM container
    globalThis.ui = {
        folderList: {
            replaceChildren: vi.fn(),
            createElement: (tag) => document.createElement(tag),
            querySelectorAll: () => [],
        },
    };
});
Tests
Grupo	Función	Casos
renderFolderCheckboxes	Render con folders vacíos	Muestra mensaje muted
 	Render con folders	Crea labels, checkboxes, counts
 	Sort by count	Ordena desc por totalItemCount
 	Selected checkboxes	checked = true para folders en selectedFolders
refreshFolderChecks	Sincroniza checkboxes	Actualiza checked según selectedFolders
fetchAndShowFolders	Éxito	Puebla state, renderiza
 	Error	Muestra error, vacía state
4. tests / api - request.test.mjs(o dentro de api.test.mjs)
Setup
Mock de fetch, log, sleep, constantes de backoff.
    beforeAll(() => {
        globalThis.fetch = vi.fn();
        globalThis.log = vi.fn();
        globalThis.sleep = vi.fn().mockResolvedValue();
        globalThis.ADAPTIVE_RTT_WINDOW = 10;
        globalThis.BACKOFF_BASE_MS = 50;
        globalThis.BACKOFF_CAP_MS = 2000;
        globalThis.BACKOFF_JITTER = false; // deterministic
        // Mock authHeaders
        globalThis.authHeaders = vi.fn().mockReturnValue({ Authorization: 'Bearer test' });
        // Mock buildApiError
        globalThis.buildApiError = (res, body) => new Error(`${res.status}: ${body}`);
    });
Tests
Comportamiento	Mock fetch	Assert
200 JSON ok	{ ok: true, status: 200, json: () => ({ data: 'ok' }) }	Returns { data: 'ok' }
200 bytes ok	{ ok: true, status: 200, arrayBuffer: () => new ArrayBuffer(4) }	Returns Uint8Array(4)
429 retry then 200	1st: { ok: false, status: 429, headers: { get: () => '1' } }, 2nd: ok	Llama sleep(1000), retorna json
429 max attempts fail	8× 429, then 429	Sigue hasta attempt 7, luego 429 no ok → throw
401 error	{ ok: false, status: 401, text: () => 'Unauthorized' }	buildApiError called
RTT sampling	Cualquier respuesta	rttSamples contiene 1 elemento por call
Orden de implementación(de menor a mayor riesgo)
#	Archivo	Esfuerzo estimado	Dependencias mock
1	tests / api.test.mjs(pure)	50 líneas	Ninguna(solo globals de jwt + constants)
2	tests / filesystem.test.mjs(buildMessageFilename)	30 líneas	setupGlobals(['src/utils.js', 'src/constants.js'])
3	tests / folders.test.mjs(render)	40 líneas	DOM mock simple
4	tests / api.test.mjs(authHeaders, buildErrorHints)	30 líneas	inspectJwt mock
5	tests / api.test.mjs(apiRequest)	40 líneas	fetch mock + constantes
6	tests / api.test.mjs(resolveBackend)	20 líneas	fetch mock + inspectJwt
Lo que NO testear
    - panel.js: UI pura(DOM creation, drag, events) — probar requeriría jsdom completo, muy caro para el valor
        - main.js: Orchestrador de inicialización — depende de chrome.runtime.sendMessage, File System Access API
            - export.js runExport: Lógica recursiva compleja con nested closures — probar requeriría mockear paged, apiRequest, getOrCreateDir, scanExisting, writeBytesSafe simultáneamente
                - filesystem.js async functions(getOrCreateDir, scanExisting, writeBytesSafe): Requieren FileSystemDirectoryHandle mock que Node no tiene nativamente
La priorización es: pure functions > logic > async with mocks > UI > integración
Verificación final
pnpm test     # 40 + N nuevos tests
pnpm typecheck
pnpm lint