import type { NextApiRequest, NextApiResponse } from 'next';
import { createRequest, createResponse } from 'node-mocks-http';

// Tokens are credentials with no anon policy: the route must read them with the server client.
// The public client is mocked to fail loudly if the route ever reaches for it again.
jest.mock('lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: jest.fn(),
  },
}));
jest.mock('lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      throw new Error('public client used for instagram_tokens');
    }),
  },
}));

import handler from 'pages/api/instagram';
import { supabaseAdmin } from 'lib/supabaseAdmin';

const mockFrom = supabaseAdmin.from as jest.Mock;

// Obviously fake values, never real ones. The token is searched for in responses and logs below.
const USU_TOKEN = 'synthetic-usu-system-user-token';
const USU_ACCOUNT_ID = '1234567890';

const LEGACY_TOKEN_NAMES = [
  'IG_TOKEN_APISRC',
  'IG_TOKEN_CCC',
  'IG_TOKEN_CLSRC',
  'IG_TOKEN_CSI',
  'IG_TOKEN_GRAFFIX',
  'IG_TOKEN_GSRC',
  'IG_TOKEN_PASRC',
  'IG_TOKEN_RECREATION',
];

const LEGACY_ORGS = [
  'apisrc',
  'ccc',
  'clsrc',
  'csi',
  'graffix',
  'gsrc',
  'pasrc',
  'recreation',
];

const MEDIA_FIELDS =
  'id,caption,media_type,media_url,username,thumbnail_url,permalink';

const IMAGE_POST = {
  id: '1',
  caption: 'Welcome week',
  media_type: 'IMAGE',
  media_url: 'https://scontent-lax3-1.cdninstagram.com/v/photo.jpg?oh=abc',
  permalink: 'https://www.instagram.com/p/image1/',
  username: 'usucalstatela',
};

// No caption, and a video's card paints thumbnail_url rather than media_url.
const VIDEO_POST = {
  id: '2',
  media_type: 'VIDEO',
  media_url: 'https://scontent-lax3-1.cdninstagram.com/v/clip.mp4?oh=def',
  thumbnail_url: 'https://scontent-lax3-1.cdninstagram.com/v/thumb.jpg?oh=ghi',
  permalink: 'https://www.instagram.com/reel/video2/',
  username: 'usucalstatela',
};

/* A full Graph API page: paging links, extra envelope keys, extra per-post keys, and
   non-string values in string fields. Only the allowlisted post fields may come back. */
const UPSTREAM_PAGE = {
  data: [
    {
      ...IMAGE_POST,
      timestamp: '2026-12-01T18:00:00+0000',
      owner: { id: USU_ACCOUNT_ID },
      access_token: USU_TOKEN,
    },
    {
      ...VIDEO_POST,
      caption: { text: 'not a string' },
      children: { data: [{ id: '9' }] },
    },
  ],
  paging: {
    cursors: { before: 'QVFIUmJ', after: 'QVFIUnZA' },
    next: `https://graph.facebook.com/v27.0/${USU_ACCOUNT_ID}/media?access_token=${USU_TOKEN}&limit=25&after=QVFIUnZA`,
    previous: `https://graph.facebook.com/v27.0/${USU_ACCOUNT_ID}/media?access_token=${USU_TOKEN}&limit=25&before=QVFIUmJ`,
  },
  access_token: USU_TOKEN,
  debug: { request: USU_TOKEN },
};

const EXPECTED_IMAGE = {
  id: '1',
  username: 'usucalstatela',
  caption: 'Welcome week',
  media_type: 'IMAGE',
  media_url: 'https://scontent-lax3-1.cdninstagram.com/v/photo.jpg?oh=abc',
  permalink: 'https://www.instagram.com/p/image1/',
};

const EXPECTED_VIDEO = {
  id: '2',
  username: 'usucalstatela',
  media_type: 'VIDEO',
  media_url: 'https://scontent-lax3-1.cdninstagram.com/v/clip.mp4?oh=def',
  thumbnail_url: 'https://scontent-lax3-1.cdninstagram.com/v/thumb.jpg?oh=ghi',
  permalink: 'https://www.instagram.com/reel/video2/',
};

// The legacy table as a name → row lookup: `.select('token').eq('name', name)`.
const mockLegacyTokens = (names: string[] = LEGACY_TOKEN_NAMES) => {
  const eq = jest.fn((_column: string, name: string) =>
    Promise.resolve({
      data: names.includes(name) ? [{ token: `token-${name}` }] : [],
      error: null,
    }),
  );
  const select = jest.fn(() => ({ eq }));
  mockFrom.mockReturnValue({ select });
  return { select, eq };
};

const mockUpstream = (body: unknown) =>
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: true,
    json: async () => body,
  });

const fetchCall = () => {
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  return { url: new URL(String(url)), init: init as RequestInit | undefined };
};

const invoke = async (
  query: Record<string, unknown> = {},
  method: 'GET' | 'POST' = 'GET',
) => {
  const req = createRequest<NextApiRequest>({ method, query });
  const res = createResponse<NextApiResponse>();
  await handler(req, res);
  return res;
};

// Everything written to the console during a test, flattened to one string.
const loggedText = () =>
  [consoleError, consoleWarn, consoleLog]
    .flatMap((spy) => spy.mock.calls.flat())
    .map((arg) =>
      arg instanceof Error ? `${arg.message} ${arg.stack}` : String(arg),
    )
    .join('\n');

let consoleError: jest.SpyInstance;
let consoleWarn: jest.SpyInstance;
let consoleLog: jest.SpyInstance;
const originalEnv = {
  USU_IG_SECRET: process.env.USU_IG_SECRET,
  IG_ACCOUNT_ID_USU: process.env.IG_ACCOUNT_ID_USU,
};

const restoreEnv = (name: keyof typeof originalEnv) => {
  if (originalEnv[name] === undefined) delete process.env[name];
  else process.env[name] = originalEnv[name];
};

beforeEach(() => {
  global.fetch = jest.fn();
  process.env.USU_IG_SECRET = USU_TOKEN;
  process.env.IG_ACCOUNT_ID_USU = USU_ACCOUNT_ID;
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  consoleLog = jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.resetAllMocks();
  jest.restoreAllMocks();
  restoreEnv('USU_IG_SECRET');
  restoreEnv('IG_ACCOUNT_ID_USU');
});

describe('GET /api/instagram — usu', () => {
  it('defaults to usu and reads its media by account ID on graph.facebook.com', async () => {
    mockUpstream({ data: [IMAGE_POST] });

    const res = await invoke();

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ data: { data: [EXPECTED_IMAGE] } });
    const { url } = fetchCall();
    expect(url.origin).toBe('https://graph.facebook.com');
    expect(url.pathname).toBe(`/v27.0/${USU_ACCOUNT_ID}/media`);
    expect(url.searchParams.get('fields')).toBe(MEDIA_FIELDS);
  });

  it('sends the token in a header, never in the URL', async () => {
    mockUpstream({ data: [] });

    await invoke({ org: 'usu' });

    const { url, init } = fetchCall();
    expect(init?.headers).toEqual({ Authorization: `OAuth ${USU_TOKEN}` });
    expect(url.toString()).not.toContain(USU_TOKEN);
    expect(url.searchParams.has('access_token')).toBe(false);
  });

  it('never sends the usu token to graph.instagram.com', async () => {
    mockUpstream({ data: [] });

    await invoke({ org: 'usu' });

    expect(fetchCall().url.hostname).not.toBe('graph.instagram.com');
  });

  it('does not read the Supabase token table', async () => {
    mockLegacyTokens();
    mockUpstream({ data: [IMAGE_POST] });

    await invoke({ org: 'usu' });

    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('is unaffected by missing department tokens', async () => {
    mockLegacyTokens([]);
    mockUpstream({ data: [IMAGE_POST] });

    const res = await invoke({ org: 'usu' });

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ data: { data: [EXPECTED_IMAGE] } });
  });

  it.each([
    ['the token is unset', { USU_IG_SECRET: undefined }],
    ['the token is blank', { USU_IG_SECRET: '   ' }],
    ['the account ID is unset', { IG_ACCOUNT_ID_USU: undefined }],
    ['the account ID is not numeric', { IG_ACCOUNT_ID_USU: 'usucalstatela' }],
    ['the account ID is a path', { IG_ACCOUNT_ID_USU: '1/../me' }],
  ])(
    'answers 503, uncached and without a fallback, when %s',
    async (_label, overrides: Record<string, string | undefined>) => {
      mockLegacyTokens();
      for (const [name, value] of Object.entries(overrides)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }

      const res = await invoke();

      expect(res._getStatusCode()).toBe(503);
      expect(res._getJSONData()).toEqual({
        error: 'Instagram feed unavailable',
      });
      expect(res.getHeader('Cache-Control')).toBeUndefined();
      expect(global.fetch).not.toHaveBeenCalled();
      expect(mockFrom).not.toHaveBeenCalled();
      expect(loggedText()).not.toContain(USU_TOKEN);
    },
  );
});

describe('GET /api/instagram — departments not yet migrated', () => {
  it.each(LEGACY_ORGS)(
    'serves %s from its own stored token on graph.instagram.com',
    async (org) => {
      const tokenName = `IG_TOKEN_${org.toUpperCase()}`;
      const { select, eq } = mockLegacyTokens();
      mockUpstream({ data: [IMAGE_POST] });

      const res = await invoke({ org });

      expect(res._getStatusCode()).toBe(200);
      expect(res._getJSONData()).toEqual({ data: { data: [EXPECTED_IMAGE] } });
      expect(mockFrom).toHaveBeenCalledWith('instagram_tokens');
      expect(select).toHaveBeenCalledWith('token');
      expect(eq).toHaveBeenCalledWith('name', tokenName);
      const { url } = fetchCall();
      expect(url.origin + url.pathname).toBe(
        'https://graph.instagram.com/me/media',
      );
      expect(url.searchParams.get('fields')).toBe(MEDIA_FIELDS);
      expect(url.searchParams.get('access_token')).toBe(`token-${tokenName}`);
      expect(url.toString()).not.toContain(USU_TOKEN);
    },
  );

  it('needs only the requested department token', async () => {
    mockLegacyTokens(['IG_TOKEN_GSRC']);
    mockUpstream({ data: [IMAGE_POST] });

    const res = await invoke({ org: 'gsrc' });

    expect(res._getStatusCode()).toBe(200);
  });

  it('answers 503, uncached, when the requested department token is missing', async () => {
    mockLegacyTokens(
      LEGACY_TOKEN_NAMES.filter((name) => name !== 'IG_TOKEN_PASRC'),
    );

    const res = await invoke({ org: 'pasrc' });

    expect(res._getStatusCode()).toBe(503);
    expect(res._getJSONData()).toEqual({ error: 'Instagram feed unavailable' });
    expect(res.getHeader('Cache-Control')).toBeUndefined();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('answers 503 when the token lookup fails', async () => {
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () =>
          Promise.resolve({ data: null, error: { message: 'lookup failed' } }),
      }),
    });

    const res = await invoke({ org: 'csi' });

    expect(res._getStatusCode()).toBe(503);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('public response', () => {
  it('returns only the allowlisted fields of each post', async () => {
    mockUpstream(UPSTREAM_PAGE);

    const res = await invoke();

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toStrictEqual({
      data: { data: [EXPECTED_IMAGE, EXPECTED_VIDEO] },
    });
  });

  it('keeps tokens, paging and upstream metadata out of the body and the logs', async () => {
    mockUpstream(UPSTREAM_PAGE);

    const res = await invoke();

    expect(res._getData()).not.toContain(USU_TOKEN);
    expect(res._getData()).not.toContain('access_token');
    expect(res._getData()).not.toContain('paging');
    expect(res._getData()).not.toContain('debug');
    expect(loggedText()).not.toContain(USU_TOKEN);
  });

  it('keeps a department token out of the body and the logs', async () => {
    mockLegacyTokens();
    mockUpstream({
      ...UPSTREAM_PAGE,
      access_token: 'token-IG_TOKEN_CSI',
      paging: {
        next: 'https://graph.instagram.com/me/media?access_token=token-IG_TOKEN_CSI',
      },
    });

    const res = await invoke({ org: 'csi' });

    expect(res._getStatusCode()).toBe(200);
    expect(res._getData()).not.toContain('token-IG_TOKEN_');
    expect(loggedText()).not.toContain('token-IG_TOKEN_');
  });

  it('returns an empty feed as an empty list', async () => {
    mockUpstream({ data: [] });

    const res = await invoke();

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ data: { data: [] } });
  });

  it('drops posts missing a field the card needs, or with a non-https link', async () => {
    mockUpstream({
      data: [
        IMAGE_POST,
        { ...IMAGE_POST, id: undefined },
        { ...IMAGE_POST, id: '3', permalink: 'javascript:alert(1)' },
        { ...IMAGE_POST, id: '4', username: { name: 'x' } },
        null,
        'post',
      ],
    });

    const res = await invoke();

    expect(res._getJSONData()).toEqual({ data: { data: [EXPECTED_IMAGE] } });
  });

  it('omits optional media fields that are absent or not https', async () => {
    mockUpstream({
      data: [
        {
          ...VIDEO_POST,
          media_url: undefined,
          thumbnail_url: 'http://example.com/thumb.jpg',
        },
      ],
    });

    const res = await invoke();

    expect(res._getJSONData()).toStrictEqual({
      data: {
        data: [
          {
            id: '2',
            username: 'usucalstatela',
            media_type: 'VIDEO',
            permalink: 'https://www.instagram.com/reel/video2/',
          },
        ],
      },
    });
  });

  /* The proxy at /api/instagram-image keys its cache on the signed URLs this
     route hands out, and Instagram re-signs them per call — so this header is
     what makes the whole image path cacheable. Losing it silently restores the
     per-pageview refetch, which is why it is asserted rather than assumed. */
  it('caches a successful response in shared caches', async () => {
    mockUpstream({ data: [IMAGE_POST] });

    const res = await invoke();
    const cacheControl = String(res.getHeader('Cache-Control'));

    expect(cacheControl).toContain('s-maxage=3600');
    expect(cacheControl).toContain('stale-while-revalidate=3600');
    expect(cacheControl).toContain('max-age=0');
  });
});

describe('upstream failures', () => {
  it('passes a rate limit through as 429, uncached', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: USU_TOKEN } }),
    });

    const res = await invoke();

    expect(res._getStatusCode()).toBe(429);
    expect(res._getJSONData()).toEqual({
      error: 'Failed to fetch from Instagram',
    });
    expect(res.getHeader('Cache-Control')).toBeUndefined();
  });

  it.each([400, 401, 403, 500])(
    'answers a %s (such as a rejected token) with a fixed 502, uncached',
    async (status) => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status,
        json: async () => ({
          error: {
            message: `Error validating access token: ${USU_TOKEN}`,
            type: 'OAuthException',
            code: 190,
          },
        }),
      });

      const res = await invoke();

      expect(res._getStatusCode()).toBe(502);
      expect(res._getJSONData()).toEqual({
        error: 'Failed to fetch from Instagram',
      });
      expect(res.getHeader('Cache-Control')).toBeUndefined();
      expect(loggedText()).not.toContain(USU_TOKEN);
      expect(loggedText()).not.toContain('OAuthException');
    },
  );

  it.each([
    ['a body without a post list', { paging: { next: 'x' } }],
    ['a post list that is not an array', { data: { id: '1' } }],
    ['a non-object body', USU_TOKEN],
    ['a null body', null],
  ])('answers 502 for %s, uncached', async (_label, body) => {
    mockUpstream(body);

    const res = await invoke();

    expect(res._getStatusCode()).toBe(502);
    expect(res._getJSONData()).toEqual({
      error: 'Failed to fetch from Instagram',
    });
    expect(res.getHeader('Cache-Control')).toBeUndefined();
  });

  it('answers 502 when the upstream body is not JSON', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    });

    const res = await invoke();

    expect(res._getStatusCode()).toBe(502);
    expect(res.getHeader('Cache-Control')).toBeUndefined();
  });

  it('answers 502 without the error text when the request itself fails', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(
      new TypeError(`fetch failed: ${USU_TOKEN}`),
    );

    const res = await invoke();

    expect(res._getStatusCode()).toBe(502);
    expect(res._getData()).not.toContain(USU_TOKEN);
    expect(res.getHeader('Cache-Control')).toBeUndefined();
    expect(loggedText()).not.toContain(USU_TOKEN);
  });
});

describe('request guards', () => {
  it('rejects methods other than GET before any lookup', async () => {
    const res = await invoke({}, 'POST');

    expect(res._getStatusCode()).toBe(405);
    expect(res.getHeader('Allow')).toBe('GET');
    expect(mockFrom).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown org', 'notanorg'],
    ['a repeated org', ['usu', 'csi']],
    ['an inherited property name', 'toString'],
    ['__proto__', '__proto__'],
    ['constructor', 'constructor'],
    ['an empty org', ''],
  ])('rejects %s before any lookup', async (_label, org) => {
    const res = await invoke({ org });

    expect(res._getStatusCode()).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
