import type { NextApiRequest, NextApiResponse } from 'next';
import { Departments, InstagramFeedResponse, InstagramPost } from 'types';
import { supabaseAdmin } from 'lib/supabaseAdmin';

const INSTAGRAM_ORGS = [
  'apisrc',
  'ccc',
  'clsrc',
  'csi',
  'graffix',
  'gsrc',
  'pasrc',
  'recreation',
  'usu',
] as const satisfies readonly Departments[];

type InstagramOrg = (typeof INSTAGRAM_ORGS)[number];

const isInstagramOrg = (value: unknown): value is InstagramOrg =>
  typeof value === 'string' &&
  (INSTAGRAM_ORGS as readonly string[]).includes(value);

const UPSTREAM_ERROR = { error: 'Failed to fetch from Instagram' };

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

// Every URL here ends up as an href or a proxied image source, so anything that is not plain
// https (javascript:, data:, protocol-relative) is dropped rather than rendered.
const asHttpsUrl = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  try {
    return new URL(value).protocol === 'https:' ? value : undefined;
  } catch {
    return undefined;
  }
};

/* The public payload is built field by field from what InstagramFeed renders, never forwarded
   or spread from the Graph API body. Whatever else Instagram includes — now or in a later API
   version — stays on the server, and a field only reaches visitors once it is added here and
   to InstagramPost on purpose. A post missing a field the card cannot render without is
   dropped rather than shown broken. */
const toPublicPost = (upstreamPost: unknown): InstagramPost | null => {
  if (typeof upstreamPost !== 'object' || upstreamPost === null) return null;
  const fields = upstreamPost as Record<string, unknown>;

  const id = asString(fields.id);
  const username = asString(fields.username);
  const mediaType = asString(fields.media_type);
  const permalink = asHttpsUrl(fields.permalink);
  if (!id || !username || !mediaType || !permalink) return null;

  const post: InstagramPost = {
    id,
    username,
    media_type: mediaType,
    permalink,
  };
  const caption = asString(fields.caption);
  const mediaUrl = asHttpsUrl(fields.media_url);
  const thumbnailUrl = asHttpsUrl(fields.thumbnail_url);
  if (caption !== undefined) post.caption = caption;
  if (mediaUrl !== undefined) post.media_url = mediaUrl;
  if (thumbnailUrl !== undefined) post.thumbnail_url = thumbnailUrl;
  return post;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<InstagramFeedResponse | { error: string }>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Checked against the list itself, not as a key lookup on `tokens`, so `toString`,
  // `__proto__` or a repeated `?org=` never selects anything. Rejected before any database read.
  const { org = 'usu' } = req.query;
  if (!isInstagramOrg(org)) {
    return res.status(400).json({ error: 'Unknown org' });
  }

  let IG_TOKEN_USU = '';
  let IG_TOKEN_GRAFFIX = '';
  let IG_TOKEN_CSI = '';
  let IG_TOKEN_RECREATION = '';
  let IG_TOKEN_CCC = '';
  let IG_TOKEN_APISRC = '';
  let IG_TOKEN_CLSRC = '';
  let IG_TOKEN_PASRC = '';
  let IG_TOKEN_GSRC = '';
  // Server client: instagram_tokens has no anon policy, and must not get one; the tokens are
  // account credentials. They are used here and never returned.
  let { data } = await supabaseAdmin
    .from('instagram_tokens')
    .select('name, token');

  data?.map((item: any) => {
    switch (item.name) {
      case 'IG_TOKEN_USU':
        IG_TOKEN_USU = item.token;
        break;
      case 'IG_TOKEN_GRAFFIX':
        IG_TOKEN_GRAFFIX = item.token;
        break;
      case 'IG_TOKEN_CSI':
        IG_TOKEN_CSI = item.token;
        break;
      case 'IG_TOKEN_RECREATION':
        IG_TOKEN_RECREATION = item.token;
        break;
      case 'IG_TOKEN_CCC':
        IG_TOKEN_CCC = item.token;
        break;
      case 'IG_TOKEN_APISRC':
        IG_TOKEN_APISRC = item.token;
        break;
      case 'IG_TOKEN_CLSRC':
        IG_TOKEN_CLSRC = item.token;
        break;
      case 'IG_TOKEN_PASRC':
        IG_TOKEN_PASRC = item.token;
        break;
      case 'IG_TOKEN_GSRC':
        IG_TOKEN_GSRC = item.token;
        break;
    }
  });

  if (
    !IG_TOKEN_USU ||
    !IG_TOKEN_GRAFFIX ||
    !IG_TOKEN_CSI ||
    !IG_TOKEN_RECREATION ||
    !IG_TOKEN_CCC ||
    !IG_TOKEN_APISRC ||
    !IG_TOKEN_CLSRC ||
    !IG_TOKEN_PASRC ||
    !IG_TOKEN_GSRC
  ) {
    throw new Error('One or more Instagram auth tokens may be missing');
  }

  const tokens: Record<InstagramOrg, string> = {
    usu: IG_TOKEN_USU,
    graffix: IG_TOKEN_GRAFFIX,
    csi: IG_TOKEN_CSI,
    recreation: IG_TOKEN_RECREATION,
    ccc: IG_TOKEN_CCC,
    apisrc: IG_TOKEN_APISRC,
    clsrc: IG_TOKEN_CLSRC,
    pasrc: IG_TOKEN_PASRC,
    gsrc: IG_TOKEN_GSRC,
  };
  const graphUrl = new URL('https://graph.instagram.com/me/media');
  graphUrl.searchParams.set(
    'fields',
    'id,caption,media_type,media_url,username,thumbnail_url,permalink',
  );
  graphUrl.searchParams.set('access_token', tokens[org]);

  /* Every failure answers with the same fixed body, and errors are swallowed rather than
     rethrown: their text describes the request and the upstream reply, and neither belongs
     in a response or the server log. */
  let upstreamBody: unknown;
  try {
    const resFetch = await fetch(graphUrl);
    if (!resFetch.ok) {
      return res.status(resFetch.status).json(UPSTREAM_ERROR);
    }
    upstreamBody = await resFetch.json();
  } catch {
    return res.status(502).json(UPSTREAM_ERROR);
  }

  const upstreamPosts =
    typeof upstreamBody === 'object' && upstreamBody !== null
      ? (upstreamBody as Record<string, unknown>).data
      : undefined;
  if (!Array.isArray(upstreamPosts)) {
    return res.status(502).json(UPSTREAM_ERROR);
  }
  const posts = upstreamPosts
    .map(toPublicPost)
    .filter((post): post is InstagramPost => post !== null);

  /* Instagram re-signs every `media_url` on each Graph API call, so an uncached
     response hands every visitor a different set of URLs for the same photos.
     That defeats the cache on /api/instagram-image, which necessarily keys on
     those URLs — without this header every pageview re-fetches the whole feed's
     images through the proxy. Holding one set of URLs steady for everyone in
     the window is what makes the proxy cacheable at all.

     The window stays well inside the signature's own expiry, which runs to
     days: serving a stale body for longer than that would hand out URLs that
     have since expired, and the images would break. `max-age=0` keeps the
     browser revalidating so a long-lived tab cannot pin an old feed — the
     shared cache is what does the work here.

     Set on the success path only. An error must not be cached, or one failed
     Graph API call would blank the feed for everyone until the window rolled. */
  res.setHeader(
    'Cache-Control',
    'public, max-age=0, s-maxage=3600, stale-while-revalidate=3600',
  );
  res.status(200).json({ data: { data: posts } });
}
