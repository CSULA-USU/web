import type { NextApiRequest, NextApiResponse } from 'next';
import { createRequest, createResponse } from 'node-mocks-http';

jest.mock('lib/supabaseAdmin', () => ({
  supabaseAdmin: { from: jest.fn() },
}));

import handler from 'pages/api/pages';
import { supabaseAdmin } from 'lib/supabaseAdmin';

const mockFrom = supabaseAdmin.from as jest.Mock;

const invoke = async (method = 'GET') => {
  const req = createRequest<NextApiRequest>({ method: method as 'GET' });
  const res = createResponse<NextApiResponse>();
  await handler(req, res);
  return res;
};

describe('GET /api/pages', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists pages with an explicit column list, never *', async () => {
    const select = jest
      .fn()
      .mockResolvedValue({ data: [{ id: 1, slug: 'about' }], error: null });
    mockFrom.mockReturnValue({ select });

    const res = await invoke();

    expect(res.statusCode).toBe(200);
    expect(select).toHaveBeenCalledWith(
      'id, title, slug, created_at, deleted_at, updated_at',
    );
  });

  it('answers a failed query with 500 instead of leaving the request hanging', async () => {
    mockFrom.mockReturnValue({
      select: jest
        .fn()
        .mockResolvedValue({ data: null, error: { message: 'boom' } }),
    });

    const res = await invoke();

    expect(res.statusCode).toBe(500);
    expect(res._isEndCalled()).toBe(true);
  });

  it('refuses writes', async () => {
    const res = await invoke('POST');
    expect(res.statusCode).toBe(405);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
