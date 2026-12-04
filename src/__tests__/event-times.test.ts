import {
  getCurrentPacificYear,
  getDay,
  getMonth,
  getPacificDateKey,
  getTime,
  getWeekday,
  getYear,
} from 'utils/timehelpers';

// The suite runs in New York time (src/jest.global-setup.js), so every expectation below is
// campus time as an East Coast visitor sees it.

describe('event times are campus (Pacific) time for every viewer', () => {
  it('shows a 6 PM event as 6 PM, not the viewer’s 9 PM', () => {
    expect(getTime('2026-12-05T18:00:00-08:00')).toBe('6:00 PM');
  });

  it('keeps a late-night event on its campus date', () => {
    // 11:30 PM on Dec 5 in Los Angeles is already Dec 6 in UTC and New York.
    const lateShow = '2026-12-06T07:30:00Z';
    expect(getTime(lateShow)).toBe('11:30 PM');
    expect(getDay(lateShow)).toBe('5');
    expect(getWeekday(lateShow)).toBe('Saturday');
    expect(getWeekday(lateShow, 'short')).toBe('Sat');
    expect(getMonth(lateShow)).toBe('December');
    expect(getMonth(lateShow, 'short')).toBe('Dec');
  });

  it('keeps New Year’s Eve in the old year', () => {
    const newYearsEve = '2027-01-01T05:00:00Z'; // 9 PM Dec 31 in Los Angeles
    expect(getYear(newYearsEve)).toBe('2026');
    expect(getMonth(newYearsEve, 'numeric')).toBe('12');
  });

  it('follows daylight saving', () => {
    expect(getTime('2026-07-04T02:00:00Z')).toBe('7:00 PM'); // PDT, UTC-7
    expect(getTime('2026-12-05T02:00:00Z')).toBe('6:00 PM'); // PST, UTC-8
  });

  it('gives the campus calendar day for same-day checks', () => {
    expect(getPacificDateKey(Date.parse('2026-12-06T07:30:00Z'))).toBe(
      '2026-12-05',
    );
  });

  it('blanks an unparseable feed value instead of throwing', () => {
    expect(getTime('')).toBe('');
    expect(getMonth('not a date')).toBe('');
    expect(getYear('not a date')).toBe('');
    expect(getDay('not a date')).toBe('');
    expect(getWeekday('not a date')).toBe('');
  });
});

describe('getCurrentPacificYear', () => {
  afterEach(() => jest.useRealTimers());

  it('is still the old year on campus at 9 PM on New Year’s Eve', () => {
    // Already 2027 in UTC (the server's clock) and in New York (the test's).
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T05:00:00Z'));
    expect(getCurrentPacificYear()).toBe(2026);
  });

  it('turns over at midnight in Los Angeles', () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T08:00:00Z'));
    expect(getCurrentPacificYear()).toBe(2027);
  });
});
