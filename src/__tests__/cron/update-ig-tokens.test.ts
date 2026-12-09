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
    expect(update).toHaveBeenCalledTimes(8);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'fresh-token' }),
    );
  });

  /* usu's feed runs on a System User token from the environment. Its old row may still exist,
     but it must not be refreshed, and the environment token must never reach this endpoint. */
  it('refreshes every unmigrated department and skips usu', async () => {
    const originalUsuToken = process.env.USU_IG_SECRET;
    process.env.USU_IG_SECRET = 'synthetic-usu-system-user-token';
    const eq = jest.fn((_column: string, name: string) =>
      Promise.resolve({ data: [{ name, token: `old-${name}` }] }),
    );
    const updateEq = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ data: [{ name: 'x' }] }),
    });
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({ eq }),
      update: jest.fn().mockReturnValue({ eq: updateEq }),
    });
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'fresh-token' }),
    });

    try {
      await invoke({ authorization: `Bearer ${CRON_SECRET}` });
    } finally {
      if (originalUsuToken === undefined) delete process.env.USU_IG_SECRET;
      else process.env.USU_IG_SECRET = originalUsuToken;
    }

    const readNames = eq.mock.calls.map(([, name]) => name).sort();
    expect(readNames).toEqual([
      'IG_TOKEN_APISRC',
      'IG_TOKEN_CCC',
      'IG_TOKEN_CLSRC',
      'IG_TOKEN_CSI',
      'IG_TOKEN_GRAFFIX',
      'IG_TOKEN_GSRC',
      'IG_TOKEN_PASRC',
      'IG_TOKEN_RECREATION',
    ]);
    expect(updateEq).not.toHaveBeenCalledWith('name', 'IG_TOKEN_USU');
    const refreshUrls = (global.fetch as jest.Mock).mock.calls.map(([url]) =>
      String(url),
    );
    expect(refreshUrls).toHaveLength(8);
    expect(refreshUrls.join('\n')).not.toContain('old-IG_TOKEN_USU');
    expect(refreshUrls.join('\n')).not.toContain(
      'synthetic-usu-system-user-token',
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
