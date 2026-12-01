import { supabase } from 'lib/supabase';
import type { AnnouncementBannerType } from 'types/AnnouncementBanner';

/**
 * The live banner, read in the browser as `anon`; the table's RLS policy returns only a live row.
 *
 * Nothing else belongs in this module: it ships to every visitor. The admin page reads with the
 * server client in its getServerSideProps, and writes go through /api/announcementBanner/update.
 */
export const getVisibleAnnouncementBanner =
  async (): Promise<AnnouncementBannerType | null> => {
    const { data, error } = await supabase
      .from('announcement_banners')
      .select('id, text, is_visible, link_text, href')
      .eq('is_visible', true)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return (data ?? null) as AnnouncementBannerType | null;
  };
