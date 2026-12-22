import { ageOn } from './age.js';
import { testWeekdays, weekdayOf } from './schedule.js';

// Tutors and changes to a student's daily test (S9, S10, T1 to T3, P3).

/** Tutors must be 18 or over. */
export const TUTOR_MIN_AGE = 18;

export function oldEnoughToTutor(dateOfBirth: Date, today: Date): boolean {
  return ageOn(dateOfBirth, today) >= TUTOR_MIN_AGE;
}

/** Sizes of the daily test a student, tutor or parent can choose; one minute a question. */
export const DAILY_SIZES = [30, 40, 60, 90] as const;

/** Subjects a student can ask for more practice in. */
export const MAX_FOCUS = 3;

/** A student's change request applies on its own if the tutor hasn't answered within this many hours. */
export const AUTO_APPLY_HOURS = 48;

/** For this many days after a parent's change, the tutor can't change the test: the parent's choice stands. */
export const PARENT_CHOICE_DAYS = 7;

/** The preset test days: every day, or Monday to Friday only. Chosen weekdays are stored as a list, such as 'mon,wed,fri,sat'. */
export const TEST_DAYS = ['every', 'school'] as const;
export type TestDays = (typeof TEST_DAYS)[number] | (string & {});

/** Whether a day ('YYYY-MM-DD') has a daily test. */
export function isTestDay(key: string, days: TestDays): boolean {
  return days === 'every' || testWeekdays(days).includes(weekdayOf(key));
}

/** Tutor codes: six letters and digits, leaving out ones easily mixed up (0 and O, 1 and I). */
export const TUTOR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TUTOR_CODE_LENGTH = 6;

export function isTutorCode(code: string): boolean {
  return code.length === TUTOR_CODE_LENGTH && [...code].every((c) => TUTOR_CODE_ALPHABET.includes(c));
}

/** "eb7k2q " as typed, as a code: upper case, spaces and dashes dropped. */
export function normaliseTutorCode(typed: string): string {
  return typed.toUpperCase().replace(/[\s-]/g, '');
}

/** A code from random bytes (crypto's, given by the caller so this stays free of Node). */
export function tutorCodeFrom(bytes: Uint8Array): string {
  if (bytes.length < TUTOR_CODE_LENGTH) throw new RangeError('Not enough bytes');
  return [...bytes.slice(0, TUTOR_CODE_LENGTH)].map((b) => TUTOR_CODE_ALPHABET[b % TUTOR_CODE_ALPHABET.length]).join('');
}
