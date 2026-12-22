import { ageOn, checkTestDays, DEFAULT_MIN_TEST_DAYS, DEFAULT_SCHEDULE, testWeekdays, WEEKDAYS, type EmailSchedule, type Weekday } from '@linkedit/core';
import type { Store, User } from '@linkedit/store';
import { z } from 'zod';

// Each person's email days and times, and the app-wide minimum of test days.

const MIN_TEST_DAYS_KEY = 'MinTestDays';

/** Weekdays as stored: 'every' for all seven, else the list in week order. */
function daysCell(days: readonly Weekday[]): string {
  const list = WEEKDAYS.filter((d) => days.includes(d));
  return list.length === 7 ? 'every' : list.join(',');
}

/** When this person's scheduled emails go out, and who last changed that (null while it's the defaults). */
export function emailSchedule(store: Store, userId: string): EmailSchedule & { setBy: string | null } {
  const row = store.emailTimes.rows.find((t) => t.userId === userId);
  if (!row) return { ...structuredClone(DEFAULT_SCHEDULE), setBy: null };
  return {
    morning: { hour: row.morningHour, days: testWeekdays(row.morningDays) },
    evening: { hour: row.eveningHour, days: testWeekdays(row.eveningDays) },
    report: { hour: row.reportHour, day: (WEEKDAYS as readonly string[]).includes(row.reportDay) ? (row.reportDay as Weekday) : 'sat' },
    setBy: row.setBy || null,
  };
}

export function setEmailSchedule(store: Store, userId: string, schedule: EmailSchedule, by: string, now: Date) {
  const values = {
    morningHour: schedule.morning.hour,
    morningDays: daysCell(schedule.morning.days),
    eveningHour: schedule.evening.hour,
    eveningDays: daysCell(schedule.evening.days),
    reportDay: schedule.report.day,
    reportHour: schedule.report.hour,
    setBy: by,
    setAt: now,
  };
  const row = store.emailTimes.rows.find((t) => t.userId === userId);
  if (row) {
    Object.assign(row, values);
    store.emailTimes.save(row);
  } else store.emailTimes.insert({ userId, ...values });
}

/** The fewest test days a week anyone may choose. */
export function minTestDays(store: Store): number {
  const n = Number(store.config.rows.find((r) => r.key === MIN_TEST_DAYS_KEY)?.value);
  return Number.isInteger(n) && n >= 1 && n <= 7 ? n : DEFAULT_MIN_TEST_DAYS;
}

export function setMinTestDays(store: Store, n: number) {
  const row = store.config.rows.find((r) => r.key === MIN_TEST_DAYS_KEY);
  if (row) {
    row.value = String(n);
    store.config.save(row);
  } else store.config.insert({ key: MIN_TEST_DAYS_KEY, value: String(n) });
}

/** A student under 18, or one whose age isn't known. Adults never are. */
export function isUnder18(user: User, now: Date): boolean {
  if (user.ageBand !== 'student') return false;
  return !user.dateOfBirth || ageOn(new Date(`${user.dateOfBirth}T00:00:00Z`), now) < 18;
}

/** Adults and students of 18 or more set their own email days and times; younger students' are set by their tutor or the admin. */
export const canEditOwnEmails = (user: User, now: Date) => !isUnder18(user, now);

/** A schedule as a page shows it, without who set it. */
export function withoutSetBy({ setBy: _, ...schedule }: EmailSchedule & { setBy: string | null }): EmailSchedule {
  return schedule;
}

/** Who last set someone's email times, as they see it: themselves, their tutor, the admin, or nobody (the defaults). */
export function emailsSetBy(store: Store, user: User, setBy: string | null): 'you' | 'tutor' | 'admin' | null {
  if (!setBy) return null;
  if (setBy === user.id) return 'you';
  return store.users.rows.find((u) => u.id === setBy)?.role === 'admin' ? 'admin' : 'tutor';
}

/**
 * Checks chosen test days. Unchanged days always pass, so a schedule from before the admin raised the
 * minimum keeps working until someone changes it.
 */
export function chooseTestDays(store: Store, value: string, current?: string): { days: string } | { error: 'bad_test_days' | 'too_few_test_days' } {
  const days = checkTestDays(value, 1);
  if (!days) return { error: 'bad_test_days' };
  if (days === current || checkTestDays(value, minTestDays(store))) return { days };
  return { error: 'too_few_test_days' };
}

const weekday = z.enum(WEEKDAYS);
const hour = z.number().int().min(0).max(23);
const reminder = z.object({ hour, days: z.array(weekday).min(1).max(7) });
/** An email schedule as the settings, tutor and admin pages send it. */
export const scheduleBody = z.object({ morning: reminder, evening: reminder, report: z.object({ hour, day: weekday }) }).strict();
export const testDaysBody = z.string().trim().min(1).max(40);
