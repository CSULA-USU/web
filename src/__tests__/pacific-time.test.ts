import {
  EMPTY_WALL_TIME_FIELDS,
  formatPacific,
  fromPacificWallTime,
  fromWallTimeFields,
  toPacificWallTime,
  toWallTimeFields,
} from 'utils/pacificTime';

// 2026 transitions in Los Angeles: spring forward Sun Mar 8 at 2:00 AM, fall back Sun Nov 1 at 2:00 AM.
describe('fromPacificWallTime', () => {
  it('reads winter wall times as PST (UTC-8)', () => {
    expect(fromPacificWallTime('2026-12-05T09:00')).toBe(
      '2026-12-05T17:00:00.000Z',
    );
  });

  it('reads summer wall times as PDT (UTC-7)', () => {
    expect(fromPacificWallTime('2026-07-04T09:00')).toBe(
      '2026-07-04T16:00:00.000Z',
    );
  });

  it('switches offset exactly at the spring-forward transition', () => {
    expect(fromPacificWallTime('2026-03-08T01:59')).toBe(
      '2026-03-08T09:59:00.000Z',
    );
    expect(fromPacificWallTime('2026-03-08T03:00')).toBe(
      '2026-03-08T10:00:00.000Z',
    );
  });

  it('returns null for a wall time daylight saving skips', () => {
    expect(fromPacificWallTime('2026-03-08T02:30')).toBeNull();
  });

  it('resolves the repeated fall-back hour to its first (PDT) occurrence', () => {
    expect(fromPacificWallTime('2026-11-01T01:30')).toBe(
      '2026-11-01T08:30:00.000Z',
    );
  });

  it('crosses midnight and year boundaries', () => {
    expect(fromPacificWallTime('2026-12-31T23:30')).toBe(
      '2027-01-01T07:30:00.000Z',
    );
    expect(fromPacificWallTime('2027-01-01T00:00')).toBe(
      '2027-01-01T08:00:00.000Z',
    );
  });

  it('rejects anything that is not a datetime-local value', () => {
    expect(fromPacificWallTime('')).toBeNull();
    expect(fromPacificWallTime('2026-12-05')).toBeNull();
    expect(fromPacificWallTime('2026-12-05T09:00Z')).toBeNull();
  });
});

describe('toPacificWallTime', () => {
  it('round-trips every wall time that exists', () => {
    for (const wall of [
      '2026-01-15T00:00',
      '2026-03-08T01:59',
      '2026-03-08T03:00',
      '2026-07-04T12:34',
      '2026-11-01T00:59',
      '2026-11-01T02:00',
      '2026-12-31T23:59',
    ]) {
      expect(toPacificWallTime(fromPacificWallTime(wall)!)).toBe(wall);
    }
  });

  it('shows the second fall-back 1:30 AM as 1:30 too', () => {
    expect(toPacificWallTime('2026-11-01T09:30:00.000Z')).toBe(
      '2026-11-01T01:30',
    );
  });

  it('renders midnight as 00, not 24', () => {
    expect(toPacificWallTime('2026-12-05T08:00:00.000Z')).toBe(
      '2026-12-05T00:00',
    );
  });
});

describe('formatPacific', () => {
  it('labels standard and daylight time', () => {
    expect(formatPacific('2026-12-05T17:00:00.000Z')).toBe(
      'Dec 5, 2026, 9:00 AM PST',
    );
    expect(formatPacific('2026-07-04T23:05:00.000Z')).toBe(
      'Jul 4, 2026, 4:05 PM PDT',
    );
  });

  it('tells the two fall-back 1:30 AMs apart', () => {
    expect(formatPacific('2026-11-01T08:30:00.000Z')).toBe(
      'Nov 1, 2026, 1:30 AM PDT',
    );
    expect(formatPacific('2026-11-01T09:30:00.000Z')).toBe(
      'Nov 1, 2026, 1:30 AM PST',
    );
  });
});

describe('toWallTimeFields', () => {
  it.each([
    ['2026-12-05T00:00', '12', '00', 'AM'],
    ['2026-12-05T09:05', '9', '05', 'AM'],
    ['2026-12-05T12:00', '12', '00', 'PM'],
    ['2026-12-05T23:59', '11', '59', 'PM'],
  ])('splits %s into a 12-hour time', (wallTime, hour, minute, period) => {
    expect(toWallTimeFields(wallTime)).toEqual({
      date: '2026-12-05',
      hour,
      minute,
      period,
    });
  });

  it('gives empty fields for an unset bound', () => {
    expect(toWallTimeFields('')).toEqual(EMPTY_WALL_TIME_FIELDS);
  });
});

describe('fromWallTimeFields', () => {
  const fields = (hour: string, minute: string, period: 'AM' | 'PM') => ({
    date: '2026-12-05',
    hour,
    minute,
    period,
  });

  it.each([
    [fields('12', '00', 'AM'), '2026-12-05T00:00'],
    [fields('12', '30', 'PM'), '2026-12-05T12:30'],
    [fields('9', '5', 'AM'), '2026-12-05T09:05'],
    [fields('11', '59', 'PM'), '2026-12-05T23:59'],
  ])('joins %o into a 24-hour wall time', (input, wallTime) => {
    expect(fromWallTimeFields(input)).toBe(wallTime);
  });

  it('reads an empty minute as on the hour', () => {
    expect(fromWallTimeFields(fields('9', '', 'PM'))).toBe('2026-12-05T21:00');
  });

  it('treats a row with only AM/PM set as no bound', () => {
    expect(
      fromWallTimeFields({ ...EMPTY_WALL_TIME_FIELDS, period: 'PM' }),
    ).toBe('');
  });

  it.each([
    ['no date', { ...fields('9', '00', 'AM'), date: '' }],
    ['no hour', fields('', '30', 'AM')],
    ['hour 0', fields('0', '00', 'AM')],
    ['hour 13', fields('13', '00', 'PM')],
    ['minute 60', fields('9', '60', 'AM')],
  ])('rejects a partial or out-of-range time (%s)', (_, input) => {
    expect(fromWallTimeFields(input)).toBeNull();
  });

  it('round-trips with toWallTimeFields', () => {
    for (const wallTime of ['2026-03-08T01:59', '2026-11-01T13:30']) {
      expect(fromWallTimeFields(toWallTimeFields(wallTime))).toBe(wallTime);
    }
  });
});
