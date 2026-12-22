// When tests happen and when the scheduled emails go out.

/** Days of the week, Monday first: the order chosen test days are stored in. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const SCHOOL_DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** Fewer test days a week than this is refused, unless the admin changes it. */
export const DEFAULT_MIN_TEST_DAYS = 4;

/** The weekday of a date key ('YYYY-MM-DD'). */
export function weekdayOf(key: string): Weekday {
  return WEEKDAYS[(new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7]!;
}

function weekdayList(value: string): Weekday[] | null {
  const parts = value
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length || parts.some((p) => !(WEEKDAYS as readonly string[]).includes(p))) return null;
  return parts as Weekday[];
}

/** The weekdays with a test: 'every', 'school' (Monday to Friday), or a list such as 'mon,wed,fri,sat'. */
export function testWeekdays(days: string): Weekday[] {
  if (days === 'every') return [...WEEKDAYS];
  if (days === 'school') return [...SCHOOL_DAYS];
  return weekdayList(days) ?? [...WEEKDAYS];
}

/** The stored form of a set of days: a preset when it matches one, else the list in week order. */
function stored(days: Set<Weekday>): string {
  const list = WEEKDAYS.filter((d) => days.has(d));
  if (list.length === 7) return 'every';
  if (list.join() === SCHOOL_DAYS.join()) return 'school';
  return list.join(',');
}

/** A TestDays cell as written, or 'every' for anything not understood (a hand edit, say). */
export function parseTestDays(value: string): string {
  if (value === 'every' || value === 'school') return value;
  const list = weekdayList(value);
  return list ? stored(new Set(list)) : 'every';
}

/** Chosen test days in their stored form, or null when they aren't days or are fewer than `min`. */
export function checkTestDays(value: string, min: number): string | null {
  const list = value === 'every' || value === 'school' ? testWeekdays(value) : weekdayList(value);
  if (!list || new Set(list).size !== list.length || list.length < min) return null;
  return stored(new Set(list));
}

export interface EmailSchedule {
  morning: { hour: number; days: Weekday[] };
  evening: { hour: number; days: Weekday[] };
  report: { hour: number; day: Weekday };
}

export const DEFAULT_SCHEDULE: EmailSchedule = {
  morning: { hour: 7, days: [...WEEKDAYS] },
  evening: { hour: 19, days: [...WEEKDAYS] },
  report: { hour: 9, day: 'sat' },
};

const SHORT: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/** Test days in words: "every day", "school days", or "Mon, Wed, Fri and Sat". */
export function describeTestDays(days: string): string {
  if (days === 'every') return 'every day';
  if (days === 'school') return 'school days';
  const names = testWeekdays(days).map((d) => SHORT[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
}
