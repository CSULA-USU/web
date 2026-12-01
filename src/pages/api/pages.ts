// Next.js API route support: https://nextjs.org/docs/api-routes/introduction
import type { NextApiRequest, NextApiResponse } from 'next';
import { supabaseAdmin } from 'lib/supabaseAdmin';

// Server client: `pages` has no anon policy. Columns are listed rather than `*` so a column added
// later is private until someone decides otherwise.
const PUBLIC_PAGE_COLUMNS =
  'id, title, slug, created_at, deleted_at, updated_at';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<any>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { data: pages, error } = await supabaseAdmin
    .from('pages')
    .select(PUBLIC_PAGE_COLUMNS);

  // This used to send nothing on error, leaving the request hanging until the platform timed out.
  if (error) return res.status(500).json({ error: 'Failed to load pages' });
  return res.status(200).json(pages);
}
