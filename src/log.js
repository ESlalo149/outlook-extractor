import { ui } from './globals.js';

let logScrollScheduled = false;

/**
 * @param {...any} args
 */
export function log(...args) {
  const line = args
    .map((x) => {
      if (typeof x === 'string') return x;
      try {
        return JSON.stringify(x);
      } catch {
        return String(x);
      }
    })
    .join(' ');

  console.log('[oeml]', ...args);
  ui.logBox.insertAdjacentText('beforeend', line + '\n');

  if (!logScrollScheduled) {
    logScrollScheduled = true;
    requestAnimationFrame(() => {
      ui.logBox.scrollTop = ui.logBox.scrollHeight;
      logScrollScheduled = false;
    });
  }
}

/** @param {...any} args */
log.info = (...args) => log(...args);
/** @param {...any} args */
log.warn = (...args) => log('[WARN]', ...args);
/** @param {...any} args */
log.error = (...args) => log('[ERROR]', ...args);

/**
 * Safely extract a human-readable error message from any thrown value.
 * Handles null, undefined, Error objects, and anything else.
 * @param {unknown} err
 * @returns {string}
 */
/**
 * @param {unknown} err
 * @returns {string}
 */
export function safeErrorMessage(err) {
  if (err && typeof err === 'object' && /** @type {Error} */ (err).message) {
    return /** @type {Error} */ (err).message;
  }
  return String(err);
}
