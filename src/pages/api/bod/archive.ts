import type { NextApiRequest, NextApiResponse } from 'next';
import { supabaseAdmin } from 'lib/supabaseAdmin';
import { requireBackofficePolicyV2 } from 'lib/backoffice';
import type { Category } from 'types/Backoffice';

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH')
    return res.status(405).json({ error: 'Method not allowed' });

  const auth = await requireBackofficePolicyV2(req, res, {
    pageKey: 'boardDocuments',
    action: 'edit',
    scope: '*',
  });
  if (!auth.ok) return;

  const { category } = req.body as { category?: Category };
  if (!category) return res.status(400).json({ error: 'Missing category' });

  const { data, error } = await supabaseAdmin
    .from('meeting_documents')
    .update({ is_archived: true })
    .eq('category', category)
    .neq('is_download_all', true)
    .select('id, title, url, date, category, fy, is_archived, is_download_all');

  if (error) return res.status(500).json({ error: error.message });
  // `documents` is what archiveMeetingDocument in services returned back when it wrote directly;
  // `archived` stays for anything that only wants the count.
  return res
    .status(200)
    .json({ archived: data?.length ?? 0, documents: data ?? [] });
}

export default handler;
