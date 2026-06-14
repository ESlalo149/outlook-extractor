import { describe, it, expect, beforeAll } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const fsys = extractExports('src/filesystem.js');

beforeAll(() => {
  setupGlobals(['src/utils.js', 'src/constants.js']);
});

describe('buildMessageFilename', () => {
  it('builds filename with all fields', () => {
    const msg = {
      id: 'AAMkAD1234',
      subject: 'Hello',
      fromAddress: 'alice@example.com',
      receivedDateTime: '2024-06-15T10:30:00Z',
      sentDateTime: '',
      createdDateTime: '',
    };
    const result = fsys.buildMessageFilename(msg);
    expect(result.filename).toMatch(/^2024-06-15_10-30-00Z__alice@example\.com__Hello__m-[0-9a-f]{16}\.eml$/);
    expect(result.stableKey).toMatch(/^m-[0-9a-f]{16}$/);
    expect(result.legacyKey).toBe('AAMkAD1234'.slice(-24).replace(/[^A-Za-z0-9_-]/g, '_'));
  });

  it('falls back to default unknown sender', () => {
    const msg = {
      id: 'AAMkAD1234',
      subject: 'Hello',
      fromAddress: '',
      receivedDateTime: '2024-06-15T10:30:00Z',
    };
    const result = fsys.buildMessageFilename(msg);
    expect(result.filename).toContain('__unknown__');
  });

  it('falls back to default no-subject', () => {
    const msg = {
      id: 'AAMkAD1234',
      subject: '',
      fromAddress: 'alice@example.com',
      receivedDateTime: '2024-06-15T10:30:00Z',
    };
    const result = fsys.buildMessageFilename(msg);
    expect(result.filename).toContain('__(no subject)__');
  });
});
