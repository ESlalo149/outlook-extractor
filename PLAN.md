# Plan de Correcciones — Outlook EML Extractor

## Items a implementar

| #   | Archivo                                                                                             | Descripción                            | Estrategia                                                                      |
| --- | --------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------- | --- | ------------ |
| A3  | `src/export.js`                                                                                     | Guard contra `startExport` concurrente | Early return si `state.exporting` al inicio                                     |
| M1  | `src/globals.js`, `src/main.js`                                                                     | Singleton `ui` robusto                 | Proxy con error claro en acceso pre-init, o inicialización explícita con `null` |
| B2  | `src/main.js`                                                                                       | Listener leak en re-inyección          | Guardar handler en `window.__oeml_onResize` para removerlo correctamente        |
| A2  | `src/api.js`                                                                                        | `rttSamples` exportado como mutable    | Remover `export`, mantener como variable privada de módulo                      |
| B3  | `src/filesystem.js`                                                                                 | `keyRegex` recreado en cada llamada    | Elevar a constante de módulo                                                    |
| A1  | `src/api.js`, `src/panel.js`, `src/main.js`, `src/export.js`, `src/filesystem.js`, `src/folders.js` | Directivas `('use strict')` obsoletas  | Eliminar (ES modules ya son strict mode)                                        |
| M3  | `src/folders.js`                                                                                    | Error handling para `null`/`undefined` | Asegurar con `(err && err.message)                                              |     | String(err)` |

## No incluidos (desestimados tras revisión)

- **C1/C2**: Manejo de token correcto para MV3. `chrome.storage.session` es per-extension.
- **M2**: 8 frames recursivos es irrelevante en V8.
- **B1**: Inline styles — cosmético, diferible.
- **B4**: Tests para `export.js`, `panel.js`, `main.js` — requiere plan propio.

## Orden de aplicación

A3 → M1 → B2 → A2 → B3 → A1 → M3
