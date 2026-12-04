import { PACIFIC_TIME_ZONE } from 'utils/pacificTime';

/**
 * Event dates and times, always in campus time (Pacific), never the viewer's own zone.
 *
 * Every event happens in Los Angeles. A visitor planning from out of state needs the time it will
 * be when they are here, so a 6 PM event reads 6 PM everywhere, not 9 PM in New York. The locale
 * is pinned to en-US for the same reason the zone is: these render on the server and again in the
 * browser, and any difference between the two is a hydration mismatch.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

type DateParts = Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

// An unparseable feed value gives empty parts rather than a throw: Intl throws on an invalid
// Date, and one malformed row should blank its own date, not take down the events list.
const pacificParts = (
  utc: string,
  options: Intl.DateTimeFormatOptions,
): DateParts => {
  const date = new Date(utc);
  if (Number.isNaN(date.getTime())) return {};
  const key = JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      ...options,
      timeZone: PACIFIC_TIME_ZONE,
    });
    formatters.set(key, formatter);
  }
  return Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value]),
  ) as DateParts;
};

/** "6:00 PM". Assembled from parts: some ICU builds put a narrow no-break space before PM. */
export const getTime = (utc: string) => {
  const { hour, minute, dayPeriod } = pacificParts(utc, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return hour ? `${hour}:${minute} ${dayPeriod}` : '';
};

export const getMonth = (
  utc: string,
  format: 'numeric' | '2-digit' | 'long' | 'short' | 'narrow' = 'long',
) => pacificParts(utc, { month: format }).month ?? '';

/** Day of the month, "5". A string, so an unparseable date renders blank rather than "NaN". */
export const getDay = (utc: string) =>
  pacificParts(utc, { day: 'numeric' }).day ?? '';

export const getWeekday = (
  utc: string,
  format: 'long' | 'short' | 'narrow' = 'long',
) => pacificParts(utc, { weekday: format }).weekday ?? '';

export const getYear = (
  utc: string,
  format: 'numeric' | '2-digit' = 'numeric',
) => pacificParts(utc, { year: format }).year ?? '';

/**
 * The current year on campus. Use this rather than `new Date().getFullYear()`, which reads the
 * server's clock (UTC on Vercel) and then the visitor's: on New Year's Eve the two disagree for
 * hours, and the page hydrates with a mismatch.
 */
export const getCurrentPacificYear = () =>
  Number(getPacificDateKey(Date.now()).slice(0, 4));

/** "2026-12-05": the Pacific calendar day an instant falls on, for same-day comparisons. */
export const getPacificDateKey = (instant: number) => {
  const { year, month, day } = pacificParts(new Date(instant).toISOString(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return `${year}-${month}-${day}`;
};
