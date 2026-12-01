import { supabase } from 'lib/supabase';
import type { Document, Category, GetDocsOptions } from 'types/Backoffice';

/**
 * Fetch meeting documents with optional filters.
 * Defaults to newest first (date desc). Runs in the browser as `anon`, so it depends on the
 * "Public can read meeting documents" policy in
 * supabase/migrations/20261201012241_meeting_documents_public_read.sql.
 * Writes are not here: they go through the protected /api/bod/* routes (see services).
 */
export const getMeetingDocuments = async (
  opts: GetDocsOptions = {},
): Promise<Document[]> => {
  const {
    category,
    fy,
    isArchived,
    isDownloadAll,
    limit,
    order = 'desc',
  } = opts;

  let query = supabase
    .from('meeting_documents')
    .select('id, title, url, date, category, fy, is_archived, is_download_all')
    .order('date', { ascending: order === 'asc' });

  if (category) query = query.eq('category', category);
  if (fy !== undefined) {
    if (fy === null) query = query.is('fy', null);
    else query = query.eq('fy', fy);
  }
  if (typeof isArchived === 'boolean')
    query = query.eq('is_archived', isArchived);
  if (typeof isDownloadAll === 'boolean')
    query = query.eq('is_download_all', isDownloadAll);
  if (typeof limit === 'number') query = query.limit(limit);

  const { data, error } = await query;

  if (error) {
    console.error('Failed to fetch meeting documents:', error);
    throw error;
  }

  return (data ?? []) as Document[];
};

export const getDownloadAllDoc = async (
  category: Category,
  opts?: { isArchived?: boolean },
): Promise<Document | null> => {
  const isArchived = opts?.isArchived ?? false;
  const { data, error } = await supabase
    .from('meeting_documents')
    .select('id, title, url, category, is_download_all, is_archived')
    .eq('category', category)
    .eq('is_download_all', true)
    .eq('is_archived', isArchived)
    .maybeSingle();

  if (error) {
    console.error('Failed to fetch download all document:', error);
    throw error;
  }

  return data as Document | null;
};
