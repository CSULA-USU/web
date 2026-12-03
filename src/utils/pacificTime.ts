/**
 * Pacific Time (America/Los_Angeles) conversions that ignore the viewer's own timezone.
 *
 * `<input type="datetime-local">` yields a zoneless wall time ("2026-12-05T09:00"). `new Date()`
 * would read that in the browser's zone, so a staff member traveling, or a machine set to UTC,
 * would schedule the wrong instant. Everything here goes through Intl with an explicit zone.
 */

export const PACIFIC_TIME_ZONE = 'America/Los_Angeles';

const WALL_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const wallTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: PACIFIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  // h23, not hour12: false, which some engines render as "24" at midnight.
  hourCycle: 'h23',
});

const displayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: PACIFIC_TIME_ZONE,
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZoneName: 'short',
});

const partsOf = (formatter: Intl.DateTimeFormat, date: Date) =>
  Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value]),
  ) as Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

/** "2026-12-05T09:00": the Pacific wall time of an instant, in datetime-local format. */
export const toPacificWallTime = (iso: string): string => {
  const parts = partsOf(wallTimeFormatter, new Date(iso));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

/**
 * A wall time as the admin form edits it: a date from a calendar field, plus a typed 12-hour time.
 * Typed rather than `datetime-local`, because Safari renders that control's time as segments that
 * only change with arrow keys. Hour and minute stay raw strings so a half-typed value survives
 * re-renders.
 */
export interface WallTimeFields {
  /** "2026-12-05", as `<input type="date">` gives it; '' when unset. */
  date: string;
  hour: string;
  minute: string;
  period: 'AM' | 'PM';
}

export const EMPTY_WALL_TIME_FIELDS: WallTimeFields = {
  date: '',
  hour: '',
  minute: '',
  period: 'AM',
};

/** Splits "2026-12-05T13:05" into the form's fields (1:05 PM). '' gives empty fields. */
export const toWallTimeFields = (wallTime: string): WallTimeFields => {
  const match = wallTime.match(WALL_TIME_PATTERN);
  if (!match) return EMPTY_WALL_TIME_FIELDS;
  const [, y, mo, d, h, mi] = match;
  const hour24 = Number(h);
  return {
    date: `${y}-${mo}-${d}`,
    hour: String(hour24 % 12 || 12),
    minute: mi,
    period: hour24 < 12 ? 'AM' : 'PM',
  };
};

/**
 * Joins the form's fields into a wall time: '' when date, hour and minute are all empty (no bound),
 * null when they are partly filled or out of range. An empty minute reads as :00, so "9 AM" is
 * enough. Period alone never counts as filled, because it always holds a value.
 */
export const fromWallTimeFields = (fields: WallTimeFields): string | null => {
  const { date, hour, minute, period } = fields;
  if (!date && !hour && !minute) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}$/.test(hour)) {
    return null;
  }
  if (minute && !/^\d{1,2}$/.test(minute)) return null;
  const hour12 = Number(hour);
  const minutes = Number(minute || '0');
  if (hour12 < 1 || hour12 > 12 || minutes > 59) return null;
  const hour24 = (hour12 % 12) + (period === 'PM' ? 12 : 0);
  return `${date}T${String(hour24).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0',
  )}`;
};

/** Milliseconds Pacific Time is ahead of UTC at `instant` (negative: -7h or -8h). */
const pacificOffsetAt = (instant: number) => {
  const wall = toPacificWallTime(new Date(instant).toISOString());
  const [, y, mo, d, h, mi] = wall.match(WALL_TIME_PATTERN)!.map(Number);
  const flooredInstant = instant - (instant % 60_000);
  return Date.UTC(y, mo - 1, d, h, mi) - flooredInstant;
};

/**
 * The UTC ISO instant for a Pacific wall time, or null when that time does not exist.
 *
 * Daylight saving makes this many-to-one in both directions: the spring-forward hour (2:00–2:59 AM)
 * never happens, so it returns null and the form asks for another time; the fall-back hour
 * (1:00–1:59 AM) happens twice, so it resolves to the first occurrence (PDT). The PST/PDT suffix
 * on every displayed time is what tells staff which one they got.
 */
export const fromPacificWallTime = (wallTime: string): string | null => {
  const match = wallTime.match(WALL_TIME_PATTERN);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const asIfUtc = Date.UTC(y, mo - 1, d, h, mi);

  // The two offsets in play on either side of any transition near this wall time.
  const offsets = new Set([
    pacificOffsetAt(asIfUtc - 12 * 3_600_000),
    pacificOffsetAt(asIfUtc + 12 * 3_600_000),
  ]);

  const matches = Array.from(offsets)
    .map((offset) => asIfUtc - offset)
    .filter(
      (instant) =>
        toPacificWallTime(new Date(instant).toISOString()) === wallTime,
    )
    .sort((a, b) => a - b);

  return matches.length ? new Date(matches[0]).toISOString() : null;
};

/**
 * "Dec 5, 2026, 9:00 AM PST". Assembled from parts rather than taken from `format()`, whose
 * separators vary by ICU build (some put a narrow no-break space before AM/PM). The admin page
 * renders this on the server and again in the browser, and any difference is a hydration mismatch.
 */
export const formatPacific = (iso: string): string => {
  const parts = partsOf(displayFormatter, new Date(iso));
  return `${parts.month} ${parts.day}, ${parts.year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod} ${parts.timeZoneName}`;
};
