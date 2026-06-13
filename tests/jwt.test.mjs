import { describe, it, expect } from 'vitest';
import { extractExports } from './helpers.mjs';

const jwt = extractExports('src/jwt.js');

describe('b64urlDecode', () => {
  it('decodes standard base64url', () => {
    const input = Buffer.from('{"alg":"RS256"}').toString('base64url');
    expect(jwt.b64urlDecode(input)).toBe('{"alg":"RS256"}');
  });
});

describe('inspectJwt', () => {
  it('parses a valid JWT', () => {
    const header = { alg: 'RS256', typ: 'JWT' };
    const payload = { aud: 'api://test', exp: 9999999999, scp: 'Mail.Read' };
    const h = Buffer.from(JSON.stringify(header)).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const token = `${h}.${p}.signature`;

    const result = jwt.inspectJwt(token);
    expect(result).not.toBeNull();
    expect(result.header.alg).toBe('RS256');
    expect(result.payload.aud).toBe('api://test');
    expect(result.payload.scp).toBe('Mail.Read');
    expect(result.payload.exp).toBe(9999999999);
  });

  it('returns null for malformed token', () => {
    expect(jwt.inspectJwt('not-a-jwt')).toBeNull();
    expect(jwt.inspectJwt('a.b')).toBeNull();
    expect(jwt.inspectJwt('')).toBeNull();
    expect(jwt.inspectJwt(null)).toBeNull();
  });

  it('returns null for unparseable JSON in payload', () => {
    const h = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    expect(jwt.inspectJwt(`${h}.invalid-json.sig`)).toBeNull();
  });
});

describe('tokenSummary', () => {
  it('returns short tokens as-is', () => {
    expect(jwt.tokenSummary('short')).toBe('short');
  });

  it('truncates long tokens', () => {
    const long = 'a'.repeat(100);
    const result = jwt.tokenSummary(long);
    expect(result).toContain('…');
    expect(result).toContain('(len 100)');
  });

  it('handles null/undefined', () => {
    expect(jwt.tokenSummary(null)).toBe('');
    expect(jwt.tokenSummary(undefined)).toBe('');
  });
});
