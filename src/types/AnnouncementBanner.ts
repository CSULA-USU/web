export interface AnnouncementBannerType {
  id: string;
  text: string;
  /** Manual switch: decides only when there is no schedule or the schedule is paused. */
  is_visible: boolean;
  link_text?: string | null;
  href?: string | null;
  /** UTC ISO instants. Either, both or neither may be set. */
  starts_at: string | null;
  ends_at: string | null;
  schedule_paused: boolean;
}

/** What the public site receives: content only, and only while the banner is live. */
export type PublicAnnouncementBannerType = Pick<
  AnnouncementBannerType,
  'id' | 'text' | 'link_text' | 'href'
>;
