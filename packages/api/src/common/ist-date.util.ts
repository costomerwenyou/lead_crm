// IST offset is UTC + 5:30 (19,800,000 ms). India does not observe Daylight Saving Time.
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export interface DateRange {
  start: Date;
  end: Date;
}

export type ReportPeriod =
  'today' | 'yesterday' | 'week' | 'last7days' | 'month' | 'last30days' | 'prev_month';

/**
 * Returns UTC Date objects for the start (00:00:00.000 IST) and end (23:59:59.999 IST)
 * of the requested period in Asia/Kolkata timezone.
 *
 * - today: single IST calendar day
 * - yesterday: previous IST calendar day
 * - week: Monday through Sunday in IST
 * - last7days: trailing 7 IST calendar days up to end of today
 * - month: first day to last day of IST calendar month
 * - last30days: trailing 30 IST calendar days up to end of today
 * - prev_month: first day to last day of previous IST calendar month
 */
export function getISTDateRange(period: ReportPeriod, refDate: Date = new Date()): DateRange {
  const istTime = new Date(refDate.getTime() + IST_OFFSET_MS);
  const year = istTime.getUTCFullYear();
  const month = istTime.getUTCMonth();
  const date = istTime.getUTCDate();
  const day = istTime.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat

  let startUtcMs: number;
  let endUtcMs: number;

  if (period === 'today') {
    startUtcMs = Date.UTC(year, month, date, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month, date, 23, 59, 59, 999) - IST_OFFSET_MS;
  } else if (period === 'yesterday') {
    startUtcMs = Date.UTC(year, month, date - 1, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month, date - 1, 23, 59, 59, 999) - IST_OFFSET_MS;
  } else if (period === 'week') {
    // Monday (day 1) through Sunday (day 0)
    const diffToMonday = day === 0 ? 6 : day - 1;
    startUtcMs = Date.UTC(year, month, date - diffToMonday, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month, date - diffToMonday + 6, 23, 59, 59, 999) - IST_OFFSET_MS;
  } else if (period === 'last7days') {
    startUtcMs = Date.UTC(year, month, date - 6, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month, date, 23, 59, 59, 999) - IST_OFFSET_MS;
  } else if (period === 'last30days') {
    startUtcMs = Date.UTC(year, month, date - 29, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month, date, 23, 59, 59, 999) - IST_OFFSET_MS;
  } else if (period === 'prev_month') {
    // first day of previous month to last day of previous month
    startUtcMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month, 0, 23, 59, 59, 999) - IST_OFFSET_MS;
  } else {
    // month
    startUtcMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
    endUtcMs = Date.UTC(year, month + 1, 0, 23, 59, 59, 999) - IST_OFFSET_MS;
  }

  return {
    start: new Date(startUtcMs),
    end: new Date(endUtcMs),
  };
}

/**
 * Converts a date into 'YYYY-MM-DD' formatted string in IST (+05:30).
 */
export function formatISTDate(date: Date): string {
  const istTime = new Date(date.getTime() + IST_OFFSET_MS);
  const year = istTime.getUTCFullYear();
  const month = String(istTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
