import {
  describeBannerState,
  isBannerStateLive,
  nextBannerBoundary,
  resolveBannerState,
} from 'utils/announcementBannerSchedule';

const START = '2026-12-05T17:00:00.000Z'; // Dec 5, 9:00 AM PST
const END = '2026-12-10T17:00:00.000Z'; // Dec 10, 9:00 AM PST

const banner = (
  overrides: Partial<{
    is_visible: boolean;
    schedule_paused: boolean;
    starts_at: string | null;
    ends_at: string | null;
  }> = {},
) => ({
  is_visible: false,
  schedule_paused: false,
  starts_at: null,
  ends_at: null,
  ...overrides,
});

const at = (iso: string) => new Date(iso);
const statusOf = (b: ReturnType<typeof banner>, when: string) => {
  const state = resolveBannerState(b, at(when));
  return { live: isBannerStateLive(state), label: describeBannerState(state) };
};

describe('manual mode (no schedule)', () => {
  it('follows is_visible and never expires', () => {
    expect(
      statusOf(banner({ is_visible: true }), '2099-01-01T00:00:00Z'),
    ).toEqual({ live: true, label: 'Live until manually hidden' });
    expect(statusOf(banner({ is_visible: false }), START)).toEqual({
      live: false,
      label: 'Hidden',
    });
  });
});

describe('schedule mode', () => {
  it('start only: waits, then stays up', () => {
    const b = banner({ starts_at: START });
    expect(statusOf(b, '2026-12-05T16:59:59.999Z')).toEqual({
      live: false,
      label: 'Scheduled for Dec 5, 2026, 9:00 AM PST',
    });
    expect(statusOf(b, '2099-01-01T00:00:00Z')).toEqual({
      live: true,
      label: 'Live until manually hidden',
    });
  });

  it('end only: live immediately, gone at the end', () => {
    const b = banner({ ends_at: END });
    expect(statusOf(b, '2026-01-01T00:00:00Z')).toEqual({
      live: true,
      label: 'Live until Dec 10, 2026, 9:00 AM PST',
    });
    expect(statusOf(b, END)).toEqual({ live: false, label: 'Expired' });
  });

  it('start is inclusive and end is exclusive', () => {
    const b = banner({ starts_at: START, ends_at: END });
    expect(statusOf(b, START).live).toBe(true);
    expect(statusOf(b, '2026-12-10T16:59:59.999Z').live).toBe(true);
    expect(statusOf(b, END).live).toBe(false);
  });

  it('ignores is_visible while the schedule is in charge', () => {
    const b = banner({ is_visible: true, starts_at: START, ends_at: END });
    expect(statusOf(b, '2026-12-01T00:00:00Z').live).toBe(false);
    expect(statusOf(b, '2026-12-11T00:00:00Z').label).toBe('Expired');
  });
});

describe('manual override', () => {
  it('Show now keeps the banner up past its scheduled end', () => {
    const b = banner({
      is_visible: true,
      schedule_paused: true,
      starts_at: START,
      ends_at: END,
    });
    expect(statusOf(b, '2027-06-01T00:00:00Z')).toEqual({
      live: true,
      label: 'Manually shown · Schedule paused',
    });
  });

  it('Hide now keeps the banner down through its scheduled window', () => {
    const b = banner({
      is_visible: false,
      schedule_paused: true,
      starts_at: START,
      ends_at: END,
    });
    expect(statusOf(b, '2026-12-07T00:00:00Z')).toEqual({
      live: false,
      label: 'Manually hidden · Schedule paused',
    });
  });
});

describe('nextBannerBoundary', () => {
  const b = banner({ starts_at: START, ends_at: END });

  it('returns the next start or end still ahead', () => {
    expect(nextBannerBoundary(b, at('2026-12-01T00:00:00Z'))).toEqual(
      at(START),
    );
    expect(nextBannerBoundary(b, at(START))).toEqual(at(END));
    expect(nextBannerBoundary(b, at(END))).toBeNull();
  });

  it('has nothing to wait for when paused or manual', () => {
    expect(
      nextBannerBoundary(
        { ...b, schedule_paused: true },
        at('2026-12-01T00:00:00Z'),
      ),
    ).toBeNull();
    expect(nextBannerBoundary(banner(), at(START))).toBeNull();
  });
});
