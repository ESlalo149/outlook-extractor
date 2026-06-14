import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Extract all top-level named declarations from source code.
 * @param {string} filePath - relative to project root
 * @returns {Record<string, any>}
 */
export function extractExports(filePath) {
  const code = readFileSync(resolve(__dirname, '..', filePath), 'utf-8');
  const clean = code
    .replace(/^['"]use strict['"];?\s*/m, '')
    .replace(/^export\s+/gm, '')
    .replace(/^import\s+[\s\S]*?;\s*/gm, '');
  const names = collectNames(clean);
  const body = `${clean}\nreturn { ${names.join(', ')} };`;
  const fn = new Function(body);
  return fn();
}

/**
 * @param {string} code
 * @returns {string[]}
 */
function collectNames(code) {
  const names = new Set();
  const re = /^(?:async\s+)?function\s+\*?\s*(\w+)|^(?:const|let|var)\s+(\w+)\s*=/gm;
  let m;
  while ((m = re.exec(code)) !== null) {
    names.add(m[1] || m[2]);
  }
  return [...names];
}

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
