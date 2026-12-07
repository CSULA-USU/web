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

const TOKEN_NAMES = [
  'IG_TOKEN_USU',
  'IG_TOKEN_GRAFFIX',
  'IG_TOKEN_CSI',
  'IG_TOKEN_RECREATION',
  'IG_TOKEN_CCC',
  'IG_TOKEN_APISRC',
  'IG_TOKEN_CLSRC',
  'IG_TOKEN_PASRC',
  'IG_TOKEN_GSRC',
];

const ORGS = [
  'apisrc',
  'ccc',
  'clsrc',
  'csi',
  'graffix',
  'gsrc',
  'pasrc',
  'recreation',
  'usu',
];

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
      owner: { id: '17841400000000000' },
      access_token: 'token-IG_TOKEN_USU',
    },
    {
      ...VIDEO_POST,
      caption: { text: 'not a string' },
      children: { data: [{ id: '9' }] },
    },
  ],
  paging: {
    cursors: { before: 'QVFIUmJ', after: 'QVFIUnZA' },
    next: 'https://graph.instagram.com/v21.0/123/media?access_token=token-IG_TOKEN_USU&limit=25&after=QVFIUnZA',
    previous:
      'https://graph.instagram.com/v21.0/123/media?access_token=token-IG_TOKEN_USU&limit=25&before=QVFIUmJ',
  },
  access_token: 'token-IG_TOKEN_USU',
  debug: { request: 'token-IG_TOKEN_USU' },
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

const mockTokens = (names: string[] = TOKEN_NAMES) => {
  mockFrom.mockReturnValue({
    select: jest.fn().mockResolvedValue({
      data: names.map((name) => ({ name, token: `token-${name}` })),
    }),
  });
};

const mockUpstream = (body: unknown) =>
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: true,
    json: async () => body,
  });

const requestedUrl = () => String((global.fetch as jest.Mock).mock.calls[0][0]);

const invoke = async (
  query: Record<string, unknown> = {},
  method: 'GET' | 'POST' = 'GET',
) => {
  const req = createRequest<NextApiRequest>({ method, query });
  const res = createResponse<NextApiResponse>();
  await handler(req, res);
  return res;
};

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  jest.resetAllMocks();
});

describe('GET /api/instagram', () => {
  it('returns the feed for the requested org', async () => {
    mockTokens();
    mockUpstream({ data: [IMAGE_POST] });

    const res = await invoke({ org: 'gsrc' });

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ data: { data: [EXPECTED_IMAGE] } });
    expect(requestedUrl()).toContain('token-IG_TOKEN_GSRC');
  });

  it('defaults to the usu org', async () => {
    mockTokens();
    mockUpstream({ data: [IMAGE_POST] });

    await invoke();

    expect(requestedUrl()).toContain('token-IG_TOKEN_USU');
  });

  it.each(ORGS)('serves the %s org', async (org) => {
    mockTokens();
    mockUpstream({ data: [] });

    const res = await invoke({ org });

    expect(res._getStatusCode()).toBe(200);
    expect(requestedUrl()).toContain(`token-IG_TOKEN_${org.toUpperCase()}`);
  });

  it('returns only the allowlisted fields of each post', async () => {
    mockTokens();
    mockUpstream(UPSTREAM_PAGE);

    const res = await invoke();

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toStrictEqual({
      data: { data: [EXPECTED_IMAGE, EXPECTED_VIDEO] },
    });
  });

  it('keeps every server-side token value out of the response body', async () => {
    mockTokens();
    mockUpstream(UPSTREAM_PAGE);

    const res = await invoke();

    expect(res._getData()).not.toContain('token-IG_TOKEN_');
    expect(res._getData()).not.toContain('access_token');
  });

  it('returns an empty feed as an empty list', async () => {
    mockTokens();
    mockUpstream({ data: [] });

    const res = await invoke();

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ data: { data: [] } });
  });

  it('drops posts missing a field the card needs, or with a non-https link', async () => {
    mockTokens();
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
    mockTokens();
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
    mockTokens();
    mockUpstream({ data: [IMAGE_POST] });

    const res = await invoke();
    const cacheControl = String(res.getHeader('Cache-Control'));

    expect(cacheControl).toContain('s-maxage=3600');
    expect(cacheControl).toContain('stale-while-revalidate=3600');
    expect(cacheControl).toContain('max-age=0');
  });

  it('does not cache an upstream failure', async () => {
    mockTokens();
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'token-IG_TOKEN_USU' } }),
    });

    const res = await invoke();

    expect(res._getStatusCode()).toBe(429);
    expect(res._getJSONData()).toEqual({
      error: 'Failed to fetch from Instagram',
    });
    expect(res.getHeader('Cache-Control')).toBeUndefined();
  });

  it.each([
    ['a body without a post list', { paging: { next: 'x' } }],
    ['a post list that is not an array', { data: { id: '1' } }],
    ['a non-object body', 'token-IG_TOKEN_USU'],
    ['a null body', null],
  ])('answers 502 for %s, uncached', async (_label, body) => {
    mockTokens();
    mockUpstream(body);

    const res = await invoke();

    expect(res._getStatusCode()).toBe(502);
    expect(res._getJSONData()).toEqual({
      error: 'Failed to fetch from Instagram',
    });
    expect(res.getHeader('Cache-Control')).toBeUndefined();
  });

  it('answers 502 when the upstream body is not JSON', async () => {
    mockTokens();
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
    mockTokens();
    (global.fetch as jest.Mock).mockRejectedValue(
      new TypeError('fetch failed: token-IG_TOKEN_USU'),
    );

    const res = await invoke();

    expect(res._getStatusCode()).toBe(502);
    expect(res._getData()).not.toContain('token-IG_TOKEN_');
    expect(res.getHeader('Cache-Control')).toBeUndefined();
  });

  it('throws when an Instagram token is missing', async () => {
    mockTokens(TOKEN_NAMES.filter((name) => name !== 'IG_TOKEN_PASRC'));

    await expect(invoke()).rejects.toThrow(
      'One or more Instagram auth tokens may be missing',
    );
    expect(global.fetch).not.toHaveBeenCalled();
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

describe('instagram token access', () => {
  it('reads only token names and values, through the server client', async () => {
    mockTokens();
    mockUpstream({ data: [IMAGE_POST] });

    await invoke();

    expect(mockFrom).toHaveBeenCalledWith('instagram_tokens');
    expect(mockFrom.mock.results[0].value.select).toHaveBeenCalledWith(
      'name, token',
    );
  });
});
