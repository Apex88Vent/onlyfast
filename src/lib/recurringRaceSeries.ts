const DAY_MS = 24 * 60 * 60 * 1000;

function parseCalendarDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? date.getTime()
    : null;
}

export function getRecurringRaceDates(startDate: string, endDate: string, repeatWeeks: number) {
  const start = parseCalendarDate(startDate);
  const end = parseCalendarDate(endDate);
  if (start === null) return { error: 'Choose a valid series start date.' };
  if (end === null) return { error: 'Choose a valid series end date.' };
  if (end < start) return { error: 'The series end date cannot be before the start date.' };
  if (!Number.isInteger(repeatWeeks) || repeatWeeks < 1 || repeatWeeks > 12) {
    return { error: 'Choose a repeat interval from 1 to 12 weeks.' };
  }

  // UTC midnights serve as calendar-day numbers, independent of local clock changes.
  const step = repeatWeeks * 7 * DAY_MS;
  return {
    count: Math.floor((end - start) / step) + 1,
    dateAt: (index: number) => new Date(start + index * step).toISOString().slice(0, 10),
  };
}
