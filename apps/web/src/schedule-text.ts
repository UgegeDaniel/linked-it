import { WEEKDAYS, type Weekday } from '@linkedit/core';

// Words and small rules for test days and email times, shared by the settings, tutor and admin pages.

export const DAY_LETTER: Record<Weekday, string> = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' };
export const DAY_SHORT: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
export const DAY_LONG: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

/** How many test days a TestDays value has: 'every' 7, 'school' 5, a list its length, nothing 0. */
export function countTestDays(value: string): number {
  if (value === 'every') return 7;
  if (value === 'school') return 5;
  return value ? value.split(',').length : 0;
}

/** "7:00 am", as the rest of the app writes times. */
export function hourLabel(hour: number): string {
  return `${hour % 12 || 12}:00 ${hour < 12 ? 'am' : 'pm'}`;
}

/** "every day", "Monday to Friday", or "Mon and Wed". */
export function daysText(days: readonly Weekday[]): string {
  const list = WEEKDAYS.filter((d) => days.includes(d));
  if (list.length === 7) return 'every day';
  if (list.join() === 'mon,tue,wed,thu,fri') return 'Monday to Friday';
  const names = list.map((d) => DAY_SHORT[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? 'no days');
}

/** Adds or removes a day, keeping week order. */
export function toggleDay(days: readonly Weekday[], day: Weekday): Weekday[] {
  const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
  return WEEKDAYS.filter((d) => next.includes(d));
}

/** The server's rule: test days that weren't changed always pass, even below a raised minimum. */
export function testDaysAllowed(value: string, original: string, min: number): boolean {
  return value === original || countTestDays(value) >= min;
}
