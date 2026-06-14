# Completado

| Item | Archivo                         | Status                                                    |
| ---- | ------------------------------- | --------------------------------------------------------- |
| A3   | `src/export.js`                 | ✅ Guard contra `startExport` concurrente                 |
| M1   | `src/globals.js`                | ✅ Proxy protector en `ui`                                |
| B2   | `src/main.js`                   | ✅ Listener leak corregido                                |
| A2   | `src/api.js`                    | ✅ `rttSamples` privatizado                               |
| B3   | `src/filesystem.js`             | ✅ `keyRegex` como constante de módulo                    |
| A1   | 6 archivos                      | ✅ Directivas `('use strict')` eliminadas                 |
| M3   | `src/folders.js`                | ✅ Error handling hardening                               |
| B1   | `src/panel.js`, `src/panel.css` | ✅ Colores a CSS variables (`--btn-*`)                    |
| C3   | `src/panel.js`                  | ✅ `help.innerHTML` reemplazado por nodos DOM             |
| B4   | `tests/panel.test.mjs`          | ✅ 9 tests (setStatus, setRunState, toggle, buttons, log) |
| B4   | `tests/export.test.mjs`         | ✅ 4 tests (stop, guards)                                 |
| B4   | `tests/main.test.mjs`           | ✅ 5 tests (setTheme, pickFolder)                         |

**82 tests — 0 errores — 0 lint — 0 typecheck — build 41kb**
