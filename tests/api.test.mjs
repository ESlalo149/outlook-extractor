import { describe, it, expect, beforeAll, vi } from 'vitest';
import { extractExports, setupGlobals } from './helpers.mjs';

const api = extractExports('src/api.js');

beforeAll(() => {
  setupGlobals(['src/jwt.js', 'src/constants.js']);
  // Silence logs
  globalThis.log = Object.assign(
    () => {},
    { info: () => {}, warn: () => {}, error: () => {} },
  );
});

describe('field', () => {
  const backendGraph = { kind: 'graph', base: '', aud: '' };
  const backendRest = { kind: 'outlook-rest', base: '', aud: '' };

  it('selects Graph field on graph backend', () => {
    expect(api.field(backendGraph, 'graphValue', 'restValue')).toBe('graphValue');
  });

  it('selects REST field on rest backend', () => {
    expect(api.field(backendRest, 'graphValue', 'restValue')).toBe('restValue');
  });
});

describe('foldersSegment', () => {
  const backendGraph = { kind: 'graph', base: '', aud: '' };
  const backendRest = { kind: 'outlook-rest', base: '', aud: '' };

  it('returns graph folder segment', () => {
    expect(api.foldersSegment(backendGraph)).toBe('mailFolders');
  });

  it('returns rest folder segment', () => {
    expect(api.foldersSegment(backendRest)).toBe('mailfolders');
  });
});

describe('normalizeFolder', () => {
  const backendGraph = { kind: 'graph', base: '', aud: '' };
  const backendRest = { kind: 'outlook-rest', base: '', aud: '' };

  it('normalizes Graph folder', () => {
    const raw = { id: 'f1', displayName: 'Inbox', totalItemCount: 42 };
    expect(api.normalizeFolder(raw, backendGraph)).toEqual({
      id: 'f1',
      displayName: 'Inbox',
      totalItemCount: 42,
    });
  });

  it('normalizes REST folder', () => {
    const raw = { Id: 'f2', DisplayName: 'Sent', TotalItemCount: 10 };
    expect(api.normalizeFolder(raw, backendRest)).toEqual({
      id: 'f2',
      displayName: 'Sent',
      totalItemCount: 10,
    });
  });
});

describe('normalizeMessage', () => {
  const backendGraph = { kind: 'graph', base: '', aud: '' };
  const backendRest = { kind: 'outlook-rest', base: '', aud: '' };

  it('maps Graph message fields correctly', () => {
    const raw = {
      id: 'g1',
      subject: 'Test Subject',
      receivedDateTime: '2024-01-01T00:00:00Z',
      sentDateTime: '2024-01-01T00:01:00Z',
      createdDateTime: '2024-01-01T00:02:00Z',
      from: { emailAddress: { address: 'a@b.com' } },
    };
    expect(api.normalizeMessage(raw, backendGraph)).toEqual({
      id: 'g1',
      subject: 'Test Subject',
      receivedDateTime: '2024-01-01T00:00:00Z',
      sentDateTime: '2024-01-01T00:01:00Z',
      createdDateTime: '2024-01-01T00:02:00Z',
      fromAddress: 'a@b.com',
    });
  });

  it('maps REST message fields correctly', () => {
    const raw = {
      Id: 'r1',
      Subject: 'REST Subject',
      ReceivedDateTime: '2024-02-01T00:00:00Z',
      SentDateTime: '2024-02-01T00:01:00Z',
      CreatedDateTime: '2024-02-01T00:02:00Z',
      From: { EmailAddress: { Address: 'c@d.com' } },
    };
    expect(api.normalizeMessage(raw, backendRest)).toEqual({
      id: 'r1',
      subject: 'REST Subject',
      receivedDateTime: '2024-02-01T00:00:00Z',
      sentDateTime: '2024-02-01T00:01:00Z',
      createdDateTime: '2024-02-01T00:02:00Z',
      fromAddress: 'c@d.com',
    });
  });

  it('handles missing from address gracefully', () => {
    expect(api.normalizeMessage({}, backendGraph).fromAddress).toBe('unknown');
  });
});

describe('summarizeMe', () => {
  const backendGraph = { kind: 'graph', base: '', aud: '' };
  const backendRest = { kind: 'outlook-rest', base: '', aud: '' };

  it('summarizes Graph user prioritizing UPN', () => {
    const me = { userPrincipalName: 'upn@test.com', mail: 'mail@test.com', displayName: 'User' };
    expect(api.summarizeMe(me, backendGraph)).toBe('upn@test.com');
  });

  it('summarizes REST user prioritizing EmailAddress', () => {
    const me = { EmailAddress: 'rest@test.com', DisplayName: 'Rest User' };
    expect(api.summarizeMe(me, backendRest)).toBe('rest@test.com');
  });
});

describe('URL building functions', () => {
  const backendGraph = { kind: 'graph', base: 'https://graph.microsoft.com/v1.0', aud: '' };
  const backendRest = { kind: 'outlook-rest', base: 'https://outlook.office.com/api/v2.0', aud: '' };

  it('topFoldersUrl', () => {
    expect(api.topFoldersUrl(backendGraph)).toContain('mailFolders');
    expect(api.topFoldersUrl(backendRest)).toContain('mailfolders');
  });

  it('childFoldersUrl', () => {
    expect(api.childFoldersUrl(backendGraph, 'f/1')).toContain('f%2F1');
    expect(api.childFoldersUrl(backendRest, 'f/1')).toContain('f%2F1');
  });

  it('messagesUrl', () => {
    expect(api.messagesUrl(backendGraph, 'f1')).toContain('f1/messages');
    expect(api.messagesUrl(backendRest, 'f1')).toContain('f1/messages');
  });

  it('mimeUrl', () => {
    expect(api.mimeUrl(backendGraph, 'm1')).toContain('m1/$value');
    expect(api.mimeUrl(backendRest, 'm1')).toContain('m1/$value');
  });
});

describe('authHeaders', () => {
  const backendGraph = { kind: 'graph', base: '', aud: 'graph_aud' };
  const backendRest = { kind: 'outlook-rest', base: '', aud: 'rest_aud' };

  it('returns graph auth headers', () => {
    const headers = api.authHeaders('tok123', backendGraph, 'json');
    expect(headers.Authorization).toBe('Bearer tok123');
    expect(headers.Accept).toBe('application/json');
    expect(headers['X-AnchorMailbox']).toBeUndefined();
  });

  it('returns rest auth headers', () => {
    const headers = api.authHeaders('tok123', backendRest, 'json');
    expect(headers.Authorization).toBe('Bearer tok123');
    expect(headers['X-PreferServerAffinity']).toBe('true');
  });
});

describe('apiRequest with mock fetch', () => {
  beforeAll(() => {
    globalThis.fetch = vi.fn();
    globalThis.sleep = vi.fn().mockResolvedValue(undefined);
    globalThis.buildApiError = (res, body) => new Error(`${res.status}: ${body}`);
  });

  it('resolves standard JSON request successfully', async () => {
    const mockRes = {
      ok: true,
      status: 200,
      json: async () => ({ value: 'test' }),
    };
    vi.mocked(globalThis.fetch).mockResolvedValue(mockRes);

    const result = await api.apiRequest('tok', { kind: 'graph' }, 'url');
    expect(result).toEqual({ value: 'test' });
  });

  it('retries on 429 and eventually succeeds', async () => {
    const mockRes429 = {
      ok: false,
      status: 429,
      headers: { get: () => '1' },
    };
    const mockResOk = {
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    };

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockRes429)
      .mockResolvedValueOnce(mockResOk);

    const result = await api.apiRequest('tok', { kind: 'graph' }, 'url');
    expect(result).toEqual({ success: true });
    expect(globalThis.sleep).toHaveBeenCalled();
  });
});
