import { describe, it, expect } from 'vitest';
import { extractExports } from './helpers.mjs';

const utils = extractExports('src/utils.js');

describe('utf8Len', () => {
  it('returns byte length of ASCII string', () => {
    expect(utils.utf8Len('hello')).toBe(5);
  });

  it('returns byte length of UTF-8 string', () => {
    expect(utils.utf8Len('héllo')).toBe(6);
  });

  it('returns byte length of emoji', () => {
    expect(utils.utf8Len('😀')).toBe(4);
  });

  it('handles null/undefined', () => {
    expect(utils.utf8Len(null)).toBe(0);
    expect(utils.utf8Len(undefined)).toBe(0);
  });

  it('handles empty string', () => {
    expect(utils.utf8Len('')).toBe(0);
  });
});

describe('truncateUtf8', () => {
  it('returns string unchanged if within limit', () => {
    expect(utils.truncateUtf8('hello', 10)).toBe('hello');
  });

  it('truncates at byte boundary', () => {
    // h(1) + é(2) + l(1) + l(1) = 5 bytes
    expect(utils.truncateUtf8('héllo', 5)).toBe('héll');
  });

  it('does not break multi-byte chars', () => {
    // a(1) + 😀(4) = 5 bytes, within limit of 5
    const result = utils.truncateUtf8('a😀b', 5);
    expect(result).toBe('a😀');
  });
});

describe('sanitizePartRaw', () => {
  it('removes reserved filename chars', () => {
    expect(utils.sanitizePartRaw('a<b>c:d')).toBe('a_b_c_d');
  });

  it('normalizes unicode', () => {
    expect(utils.sanitizePartRaw('café')).toBe('cafe');
  });

  it('trims trailing dots and spaces', () => {
    expect(utils.sanitizePartRaw('hello. ')).toBe('hello');
  });

  it('collapses whitespace', () => {
    expect(utils.sanitizePartRaw('a  b   c')).toBe('a b c');
  });

  it('handles null/undefined', () => {
    expect(utils.sanitizePartRaw(null)).toBe('');
    expect(utils.sanitizePartRaw(undefined)).toBe('');
  });
});

describe('safePart', () => {
  it('falls back to default name', () => {
    expect(utils.safePart('', 'fallback', 100)).toBe('fallback');
  });

  it('truncates to maxBytes', () => {
    const long = 'a'.repeat(200);
    expect(utils.utf8Len(utils.safePart(long, 'x', 50))).toBeLessThanOrEqual(50);
  });

  it('prefixes reserved Windows names', () => {
    expect(utils.safePart('con', 'x', 100)).toBe('_con');
    expect(utils.safePart('nul.txt', 'x', 100)).toBe('_nul.txt');
  });
});

describe('sanitizeWholeFilename', () => {
  it('sanitizes and ensures .eml extension', () => {
    expect(utils.sanitizeWholeFilename('test.eml')).toBe('test.eml');
  });

  it('does not add .eml if no extension', () => {
    expect(utils.sanitizeWholeFilename('hello')).toBe('hello');
  });

  it('handles Windows reserved names', () => {
    expect(utils.sanitizeWholeFilename('con.eml')).toBe('_con.eml');
  });
});

describe('fnv1a64', () => {
  it('produces 16-char hex hash', () => {
    const hash = utils.fnv1a64('hello');
    expect(hash).toHaveLength(16);
    expect(/^[0-9a-f]+$/.test(hash)).toBe(true);
  });

  it('is deterministic', () => {
    expect(utils.fnv1a64('test')).toBe(utils.fnv1a64('test'));
  });

  it('differs for different inputs', () => {
    expect(utils.fnv1a64('a')).not.toBe(utils.fnv1a64('b'));
  });
});

describe('messageKey', () => {
  it('prefixes with m-', () => {
    expect(utils.messageKey('123')).toMatch(/^m-[0-9a-f]{16}$/);
  });
});

describe('stamp', () => {
  it('formats ISO date', () => {
    expect(utils.stamp('2024-01-15T10:30:00Z')).toMatch(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}Z$/);
  });

  it('returns unknown-date for falsy input', () => {
    expect(utils.stamp(null)).toBe('unknown-date');
    expect(utils.stamp(undefined)).toBe('unknown-date');
  });
});

describe('truncateFilenamePreserveExt', () => {
  it('preserves .eml extension', () => {
    const result = utils.truncateFilenamePreserveExt('a'.repeat(200) + '.eml', 50);
    expect(result).toMatch(/\.eml$/);
    expect(utils.utf8Len(result)).toBeLessThanOrEqual(50);
  });
});
