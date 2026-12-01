// Next.js API route support: https://nextjs.org/docs/api-routes/introduction
import type { NextApiRequest, NextApiResponse } from 'next';
import { supabaseAdmin } from 'lib/supabaseAdmin';

/**
 * Public read of a page's sections.
 *
 * Writes are deliberately disabled. POST (save/reorder/delete) and DELETE had no authorization
 * check, and the public client cannot write these tables under RLS anyway. No backoffice
 * permission covers page content (see lib/backoffice/permissionRegistry.ts), and the
 * editor's only save call is commented out (modules/EditDrawer), so rather than guess at who should
 * be allowed, nobody is. Re-enabling means registering a permission and checking it here with
 * requireBackofficePolicyV2 before touching supabaseAdmin.
 *
 * Reads go through the server client because `pages` and `sections` have no anon policy; the
 * column list is explicit so a future private column is not published by default.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<any>,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { data: sections, error: getError } = await supabaseAdmin
    .from('pages')
    .select('id, slug, sections(id, page_id, name, order, data)')
    .eq('slug', req.query.slug)
    .order('order', { foreignTable: 'sections', ascending: true });

  if (getError) {
    return res.status(500).json({ error: 'Failed to load sections' });
  }
  return res.status(200).json(sections?.[0]);
}
