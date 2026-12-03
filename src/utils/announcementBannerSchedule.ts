import type { AnnouncementBannerType } from 'types/AnnouncementBanner';
import { formatPacific } from './pacificTime';

/**
 * Banner visibility, as the admin page explains it.
 *
 * The public site never runs this. Its banner comes from `get_public_announcement_banner()`, which
 * applies the same rule in Postgres (`announcement_banner_is_live`, in
 * supabase/migrations/20261201002542_announcement_banner_scheduling.sql) against the database
 * clock. The two must agree, so a change to one is a change to both.
 */

type BannerSchedule = Pick<
  AnnouncementBannerType,
  'is_visible' | 'schedule_paused' | 'starts_at' | 'ends_at'
>;

export type BannerState =
  | { kind: 'manualShown' }
  | { kind: 'manualHidden' }
  | { kind: 'overrideShown' }
  | { kind: 'overrideHidden' }
  | { kind: 'scheduled'; startsAt: string }
  | { kind: 'liveUntil'; endsAt: string }
  | { kind: 'liveOpenEnded' }
  | { kind: 'expired' };

export const hasSchedule = (banner: BannerSchedule) =>
  banner.starts_at != null || banner.ends_at != null;

export const resolveBannerState = (
  banner: BannerSchedule,
  at: Date,
): BannerState => {
  if (!hasSchedule(banner)) {
    return { kind: banner.is_visible ? 'manualShown' : 'manualHidden' };
  }
  if (banner.schedule_paused) {
    return { kind: banner.is_visible ? 'overrideShown' : 'overrideHidden' };
  }
  const now = at.getTime();
  // Start inclusive, end exclusive: at exactly ends_at the banner is already gone.
  if (banner.starts_at && now < Date.parse(banner.starts_at)) {
    return { kind: 'scheduled', startsAt: banner.starts_at };
  }
  if (banner.ends_at && now >= Date.parse(banner.ends_at)) {
    return { kind: 'expired' };
  }
  return banner.ends_at
    ? { kind: 'liveUntil', endsAt: banner.ends_at }
    : { kind: 'liveOpenEnded' };
};

export const isBannerStateLive = (state: BannerState) =>
  state.kind === 'manualShown' ||
  state.kind === 'overrideShown' ||
  state.kind === 'liveUntil' ||
  state.kind === 'liveOpenEnded';

export const describeBannerState = (state: BannerState): string => {
  switch (state.kind) {
    case 'manualShown':
    case 'liveOpenEnded':
      return 'Live until manually hidden';
    case 'manualHidden':
      return 'Hidden';
    case 'overrideShown':
      return 'Manually shown · Schedule paused';
    case 'overrideHidden':
      return 'Manually hidden · Schedule paused';
    case 'scheduled':
      return `Scheduled for ${formatPacific(state.startsAt)}`;
    case 'liveUntil':
      return `Live until ${formatPacific(state.endsAt)}`;
    case 'expired':
      return 'Expired';
  }
};

/** The next instant at which the banner's state changes on its own, if any. */
export const nextBannerBoundary = (
  banner: BannerSchedule,
  at: Date,
): Date | null => {
  if (!hasSchedule(banner) || banner.schedule_paused) return null;
  const upcoming = [banner.starts_at, banner.ends_at]
    .filter((iso): iso is string => iso != null)
    .map((iso) => Date.parse(iso))
    .filter((instant) => instant > at.getTime());
  return upcoming.length ? new Date(Math.min(...upcoming)) : null;
};
