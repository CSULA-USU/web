// The fields /api/instagram returns per post, and the only ones it returns. Adding a field here
// is not enough to expose it: the route copies each one explicitly.
export interface InstagramPost {
  id: string;
  username: string;
  caption?: string;
  // Absent on some posts (e.g. a video Instagram withholds media for); the card falls back to
  // thumbnail_url for videos and to an empty tile otherwise.
  media_url?: string;
  permalink: string;
  media_type: string;
  thumbnail_url?: string;
}

// Kept in the `{ data: { data } }` shape the feed already reads.
export interface InstagramFeedResponse {
  data: { data: InstagramPost[] };
}
