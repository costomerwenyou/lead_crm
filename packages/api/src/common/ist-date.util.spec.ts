import { getISTDateRange, formatISTDate, IST_OFFSET_MS } from './ist-date.util';

describe('IST Date Utility', () => {
  it('correctly formats date in IST (UTC+05:30)', () => {
    // 2026-10-11 19:00:00 UTC -> 2026-10-12 00:30:00 IST
    const date = new Date('2026-10-11T19:00:00.000Z');
    expect(formatISTDate(date)).toBe('2026-10-12');

    // 2026-10-11 18:00:00 UTC -> 2026-10-11 23:30:00 IST
    const date2 = new Date('2026-10-11T18:00:00.000Z');
    expect(formatISTDate(date2)).toBe('2026-10-11');
  });

  describe('getISTDateRange("today")', () => {
    it('covers exact 24 hours of the IST calendar day', () => {
      const ref = new Date('2026-10-11T12:00:00.000Z');
      const { start, end } = getISTDateRange('today', ref);

      // Start must be 00:00:00.000 IST -> in UTC: previous day 18:30:00.000Z
      expect(start.toISOString()).toBe('2026-10-10T18:30:00.000Z');
      // End must be 23:59:59.999 IST -> in UTC: same day 18:29:59.999Z
      expect(end.toISOString()).toBe('2026-10-11T18:29:59.999Z');

      // Duration must be 24h - 1ms
      expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000 - 1);
    });

    it('handles calls near midnight correctly', () => {
      // Midnight in IST on 2026-10-12:
      // Just before midnight: 2026-10-11 23:59:59 IST = 2026-10-11T18:29:59.000Z
      const justBeforeMidnight = new Date('2026-10-11T18:29:59.000Z');
      const rangeBefore = getISTDateRange('today', justBeforeMidnight);
      expect(rangeBefore.start.toISOString()).toBe('2026-10-10T18:30:00.000Z');

      // Just after midnight: 2026-10-12 00:00:01 IST = 2026-10-11T18:30:01.000Z
      const justAfterMidnight = new Date('2026-10-11T18:30:01.000Z');
      const rangeAfter = getISTDateRange('today', justAfterMidnight);
      expect(rangeAfter.start.toISOString()).toBe('2026-10-11T18:30:00.000Z');
    });
  });

  describe('getISTDateRange("week")', () => {
    it('starts on Monday 00:00:00 IST and ends on Sunday 23:59:59.999 IST', () => {
      // 2026-10-14 is a Wednesday
      const ref = new Date('2026-10-14T06:00:00.000Z');
      const { start, end } = getISTDateRange('week', ref);

      // Monday of that week is 2026-10-12 in IST
      // 2026-10-12 00:00:00 IST in UTC is 2026-10-11T18:30:00.000Z
      expect(start.toISOString()).toBe('2026-10-11T18:30:00.000Z');

      // Sunday of that week is 2026-10-18 in IST
      // 2026-10-18 23:59:59.999 IST in UTC is 2026-10-18T18:29:59.999Z
      expect(end.toISOString()).toBe('2026-10-18T18:29:59.999Z');

      // Duration is exactly 7 days - 1ms
      expect(end.getTime() - start.getTime()).toBe(7 * 24 * 60 * 60 * 1000 - 1);
    });

    it('works when current day is Sunday', () => {
      // 2026-10-18 10:00:00 UTC (Sunday afternoon in IST)
      const sundayRef = new Date('2026-10-18T10:00:00.000Z');
      const { start, end } = getISTDateRange('week', sundayRef);

      expect(start.toISOString()).toBe('2026-10-11T18:30:00.000Z');
      expect(end.toISOString()).toBe('2026-10-18T18:29:59.999Z');
    });
  });

  describe('getISTDateRange("month")', () => {
    it('spans 1st of month 00:00:00 IST to last day of month 23:59:59.999 IST', () => {
      // Oct 2026 has 31 days
      const ref = new Date('2026-10-15T10:00:00.000Z');
      const { start, end } = getISTDateRange('month', ref);

      // Oct 1 00:00:00 IST = Sep 30 18:30:00 UTC
      expect(start.toISOString()).toBe('2026-09-30T18:30:00.000Z');
      // Oct 31 23:59:59.999 IST = Oct 31 18:29:59.999 UTC
      expect(end.toISOString()).toBe('2026-10-31T18:29:59.999Z');
    });
  });
});
