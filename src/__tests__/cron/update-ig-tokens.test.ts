import type { NextApiRequest, NextApiResponse } from 'next';
import { createRequest, createResponse } from 'node-mocks-http';

jest.mock('lib/supabaseAdmin', () => ({
  supabaseAdmin: { from: jest.fn() },
}));
// The tokens are credentials with no anon policy. Fail loudly if the route reaches for the public
// client, which runs as anon and must never be able to read them.
jest.mock('lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      throw new Error('public client used for instagram_tokens');
    }),
  },
}));

import handler from 'pages/api/cron/update-ig-tokens';
import { supabaseAdmin } from 'lib/supabaseAdmin';

const mockFrom = supabaseAdmin.from as jest.Mock;
const CRON_SECRET = 'test-cron-secret';

const invoke = async (
  options: { method?: string; authorization?: string } = {},
) => {
  const req = createRequest<NextApiRequest>({
    method: (options.method ?? 'GET') as 'GET',
    headers: options.authorization
      ? { authorization: options.authorization }
      : {},
  });
  const res = createResponse<NextApiResponse>();
  await handler(req, res);
  return res;
};

describe('GET /api/cron/update-ig-tokens', () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CRON_SECRET = CRON_SECRET;
    global.fetch = jest.fn();
  });

  afterAll(() => {
    process.env.CRON_SECRET = originalSecret;
  });

  it('rejects a request without the cron secret, before touching the database', async () => {
    const res = await invoke();
    expect(res.statusCode).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects a wrong cron secret', async () => {
    const res = await invoke({ authorization: 'Bearer wrong' });
    expect(res.statusCode).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects other methods', async () => {
    const res = await invoke({
      method: 'POST',
      authorization: `Bearer ${CRON_SECRET}`,
    });
    expect(res.statusCode).toBe(405);
  });

  it('reads and rewrites tokens with the server client', async () => {
    const update = jest.fn().mockReturnValue({
      eq: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue({ data: [{ name: 'x' }] }),
      }),
    });
    const select = jest.fn().mockReturnValue({
      eq: jest.fn((_column: string, name: string) =>
        Promise.resolve({ data: [{ name, token: `old-${name}` }] }),
      ),
    });
    mockFrom.mockReturnValue({ select, update });
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'fresh-token' }),
    });

    const res = await invoke({ authorization: `Bearer ${CRON_SECRET}` });

    expect(res.statusCode).toBe(200);
    expect(mockFrom).toHaveBeenCalledWith('instagram_tokens');
    expect(select).toHaveBeenCalledWith('name, token');
    expect(update).toHaveBeenCalledTimes(9);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'fresh-token' }),
    );
  });

  it('leaves a token alone when Instagram refuses to refresh it', async () => {
    const update = jest.fn();
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ data: [{ token: 'old' }] }),
      }),
      update,
    });
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false });

    const res = await invoke({ authorization: `Bearer ${CRON_SECRET}` });

    expect(res.statusCode).toBe(200);
    expect(update).not.toHaveBeenCalled();
  });
});
