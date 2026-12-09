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
const UNAVAILABLE_ERROR = { error: 'Instagram feed unavailable' };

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

const MEDIA_FIELDS =
  'id,caption,media_type,media_url,username,thumbnail_url,permalink';

/* Pinned rather than left to the app's default version, so a dashboard change cannot alter the
   response shape under us. Move it forward before Meta retires it (see the Graph API changelog). */
const GRAPH_API_VERSION = 'v27.0';

/* usu reads its own media with a System User token from the environment, through the Unified
   Login API on graph.facebook.com. That token must never go to graph.instagram.com, and the
   account ID has to be set explicitly: with this token `/me` is the system user, not the
   Instagram account. The other orgs keep their per-org Instagram Login tokens in Supabase
   until each has replacement access of its own; move an org over only once it does. */
const LEGACY_TOKEN_ROWS: Record<Exclude<InstagramOrg, 'usu'>, string> = {
  apisrc: 'IG_TOKEN_APISRC',
  ccc: 'IG_TOKEN_CCC',
  clsrc: 'IG_TOKEN_CLSRC',
  csi: 'IG_TOKEN_CSI',
  graffix: 'IG_TOKEN_GRAFFIX',
  gsrc: 'IG_TOKEN_GSRC',
  pasrc: 'IG_TOKEN_PASRC',
  recreation: 'IG_TOKEN_RECREATION',
};

type FeedRequest = { url: URL; headers?: Record<string, string> };

// Instagram account IDs are numeric, and the ID is interpolated into the request path.
const INSTAGRAM_ACCOUNT_ID = /^\d+$/;

// Configuration errors name the setting, never its value.
const usuFeedRequest = (): FeedRequest | null => {
  const token = process.env.USU_IG_SECRET?.trim();
  const accountId = process.env.USU_IG_ACCOUNT_ID?.trim();
  if (!token || !accountId || !INSTAGRAM_ACCOUNT_ID.test(accountId)) {
    console.error(
      'Instagram feed: USU_IG_SECRET and a numeric USU_IG_ACCOUNT_ID must both be set',
    );
    return null;
  }

  const url = new URL(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${accountId}/media`,
  );
  url.searchParams.set('fields', MEDIA_FIELDS);
  // A header rather than a query parameter, so the token is never part of a URL.
  return { url, headers: { Authorization: `OAuth ${token}` } };
};

const legacyFeedRequest = async (
  org: Exclude<InstagramOrg, 'usu'>,
): Promise<FeedRequest | null> => {
  // Server client: instagram_tokens has no anon policy, and must not get one; the tokens are
  // account credentials. Only the requested org's row is read, so one missing row cannot take
  // down another org's feed. Tokens are used here and never returned.
  const { data, error } = await supabaseAdmin
    .from('instagram_tokens')
    .select('token')
    .eq('name', LEGACY_TOKEN_ROWS[org]);
  const token = error ? undefined : asString(data?.[0]?.token);
  if (!token) {
    console.error(`Instagram feed: no stored token for ${org}`);
    return null;
  }

  const url = new URL('https://graph.instagram.com/me/media');
  url.searchParams.set('fields', MEDIA_FIELDS);
  url.searchParams.set('access_token', token);
  return { url };
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<InstagramFeedResponse | { error: string }>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Checked against the list itself, not as a key lookup on a credential map, so `toString`,
  // `__proto__` or a repeated `?org=` never selects anything. Rejected before any credential lookup.
  const { org = 'usu' } = req.query;
  if (!isInstagramOrg(org)) {
    return res.status(400).json({ error: 'Unknown org' });
  }

  const feedRequest =
    org === 'usu' ? usuFeedRequest() : await legacyFeedRequest(org);
  if (!feedRequest) {
    return res.status(503).json(UNAVAILABLE_ERROR);
  }

  /* Every failure answers with the same fixed body, and errors are swallowed rather than
     rethrown: their text describes the request and the upstream reply, and neither belongs
     in a response or the server log. Only the org and status are logged, so a token Meta has
     invalidated still shows up in the logs. A rate limit passes through as 429; any other
     refusal, a rejected token included, is the server's failure rather than the visitor's. */
  let upstreamBody: unknown;
  try {
    const resFetch = await fetch(feedRequest.url, {
      headers: feedRequest.headers,
    });
    if (!resFetch.ok) {
      console.error(`Instagram feed: upstream ${resFetch.status} for ${org}`);
      return res
        .status(resFetch.status === 429 ? 429 : 502)
        .json(UPSTREAM_ERROR);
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
