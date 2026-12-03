import { supabase } from 'lib/supabase';
import type { PublicAnnouncementBannerType } from 'types/AnnouncementBanner';

export interface PublicAnnouncementBannerResult {
  banner: PublicAnnouncementBannerType | null;
  /** Delay until a scheduled start or end changes what the public sees; null when none is pending. */
  nextChangeInMs: number | null;
}

/**
 * The live banner, decided in Postgres against the database clock, so a wrong clock in the
 * browser can neither show a banner early nor keep it up late. A banner scheduled for later never
 * reaches the browser before its start; only the delay until then does.
 *
 * The admin page reads through `lib/announcementBanner/admin` instead. This module ships to every
 * visitor and must not import the service-role client.
 */
export const getPublicAnnouncementBanner =
  async (): Promise<PublicAnnouncementBannerResult> => {
    const { data, error } = await supabase.rpc(
      'get_public_announcement_banner',
    );

    if (error) throw new Error(error.message);
    const result = (data ?? {}) as {
      banner?: PublicAnnouncementBannerType | null;
      next_change_in_ms?: number | null;
    };
    return {
      banner: result.banner ?? null,
      nextChangeInMs: result.next_change_in_ms ?? null,
    };
  };
