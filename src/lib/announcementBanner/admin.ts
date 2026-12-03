import { supabaseAdmin } from 'lib/supabaseAdmin';
import type { AnnouncementBannerType } from 'types/AnnouncementBanner';

export const ANNOUNCEMENT_BANNER_ADMIN_COLUMNS =
  'id, text, is_visible, link_text, href, starts_at, ends_at, schedule_paused';

/**
 * The banner the admin page edits, whether or not it is live.
 *
 * Service-role on purpose: the anon client only sees rows the public RLS policy calls live, which
 * made a hidden, scheduled or expired banner vanish from its own editor. Server-only; import it
 * from `getServerSideProps` or an API route, never from a component.
 */
export const getLatestAnnouncementBannerForAdmin =
  async (): Promise<AnnouncementBannerType | null> => {
    const { data, error } = await supabaseAdmin
      .from('announcement_banners')
      .select(ANNOUNCEMENT_BANNER_ADMIN_COLUMNS)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return (data ?? null) as AnnouncementBannerType | null;
  };
