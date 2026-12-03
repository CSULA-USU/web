// The services module pulls in the public Supabase client for its read helpers. Make any write
// through it fail, so a regression back to direct browser writes cannot pass these tests.
jest.mock('lib/supabase', () => {
  const refuse = () => {
    throw new Error('board document written through the public client');
  };
  return {
    supabase: {
      from: jest.fn(() => ({
        insert: refuse,
        update: refuse,
        delete: refuse,
        upsert: refuse,
      })),
    },
  };
});

import {
  archiveMeetingDocument,
  createMeetingDocument,
  deleteMeetingDocument,
  updateMeetingDocument,
} from 'services';
import type { Document } from 'types/Backoffice';

const doc: Document = {
  id: 'doc-1',
  title: 'Minutes — October',
  url: 'https://www.dropbox.com/s/abc/minutes.pdf?raw=1',
  category: 'Minutes' as Document['category'],
  date: '2026-10-15',
  fy: '2026-2027',
  is_archived: false,
  is_download_all: false,
};

const mockFetch = (status: number, body: unknown) => {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  global.fetch = fetchMock;
  return fetchMock;
};

const lastRequest = (fetchMock: jest.Mock) => {
  const [url, init] = fetchMock.mock.calls[0];
  return { url, method: init.method, body: JSON.parse(init.body) };
};

describe('board document mutations go through the protected /api/bod routes', () => {
  it('create POSTs the document and returns the saved row', async () => {
    const fetchMock = mockFetch(200, doc);
    const { id: _id, ...newDoc } = doc;

    await expect(createMeetingDocument(newDoc)).resolves.toEqual(doc);
    expect(lastRequest(fetchMock)).toEqual({
      url: '/api/bod/create',
      method: 'POST',
      body: { doc: newDoc },
    });
  });

  it('update PATCHes id and changes and returns the saved row', async () => {
    const fetchMock = mockFetch(200, { ...doc, title: 'Renamed' });

    await expect(
      updateMeetingDocument('doc-1', { title: 'Renamed' }),
    ).resolves.toEqual({ ...doc, title: 'Renamed' });
    expect(lastRequest(fetchMock)).toEqual({
      url: '/api/bod/update',
      method: 'PATCH',
      body: { id: 'doc-1', updates: { title: 'Renamed' } },
    });
  });

  it('archive PATCHes the category and still returns the archived rows', async () => {
    const archived = [{ ...doc, is_archived: true }];
    const fetchMock = mockFetch(200, { archived: 1, documents: archived });

    await expect(
      archiveMeetingDocument('Minutes' as Document['category']),
    ).resolves.toEqual(archived);
    expect(lastRequest(fetchMock)).toEqual({
      url: '/api/bod/archive',
      method: 'PATCH',
      body: { category: 'Minutes' },
    });
  });

  it('delete sends DELETE with the id and resolves to nothing', async () => {
    const fetchMock = mockFetch(200, { ok: true });

    await expect(deleteMeetingDocument('doc-1')).resolves.toBeUndefined();
    expect(lastRequest(fetchMock)).toEqual({
      url: '/api/bod/delete',
      method: 'DELETE',
      body: { id: 'doc-1' },
    });
  });

  it.each([
    ['create', () => createMeetingDocument(doc)],
    ['update', () => updateMeetingDocument('doc-1', {})],
    [
      'archive',
      () => archiveMeetingDocument('Minutes' as Document['category']),
    ],
    ['delete', () => deleteMeetingDocument('doc-1')],
  ])(
    '%s rejects with the server message when the policy check fails',
    async (_name, run) => {
      mockFetch(403, { error: 'Forbidden' });
      await expect(run()).rejects.toThrow('Forbidden');
    },
  );

  it('still rejects when the error response is not JSON', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(deleteMeetingDocument('doc-1')).rejects.toThrow(/502/);
  });
});
