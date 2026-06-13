import { describe, it, expect } from 'vitest';
import { extractExports } from './helpers.mjs';

const token = extractExports('src/token.js');

describe('extractBearerToken', () => {
  it('extracts from Authorization header', () => {
    const input = 'Authorization: Bearer eyJhbGciOiJSUzI1NiJ9.eyJhdWQiOiJ0ZXN0In0.signature';
    expect(token.extractBearerToken(input)).toMatch(/^eyJ/);
  });

  it('extracts from curl -H option', () => {
    const input = `-H 'authorization: Bearer mytoken123'`;
    expect(token.extractBearerToken(input)).toBe('mytoken123');
  });

  it('extracts from --header option', () => {
    const input = `--header "authorization: Bearer tok-abc"`;
    expect(token.extractBearerToken(input)).toBe('tok-abc');
  });

  it('extracts bare token', () => {
    expect(token.extractBearerToken('  eyJtoken.here  ')).toBe('eyJtoken.here');
  });

  it('handles smart quotes', () => {
    const input = 'Authorization: Bearer \u201Ctok-123\u201D';
    expect(token.extractBearerToken(input)).toBe('tok-123');
  });

  it('throws on empty input', () => {
    expect(() => token.extractBearerToken('')).toThrow('Empty token input');
    expect(() => token.extractBearerToken(null)).toThrow('Empty token input');
    expect(() => token.extractBearerToken(undefined)).toThrow('Empty token input');
  });

  it('throws on input with spaces that cannot be parsed', () => {
    expect(() => token.extractBearerToken('some random text')).toThrow('Could not extract');
  });
});
