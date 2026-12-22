import {
  addDays,
  daysFrom,
  examShortName,
  needsProfileUpdate,
  isTestDay,
  localDateKey,
  MAX_STUDENT_SUBJECTS,
  pickExtraQuestions,
  STUDENT_QUESTIONS_PER_DAY,
  streakDays,
  weekdayName,
  weekStart,
  type ExtraSource,
  type TopicCandidate,
} from '@linkedit/core';
import type { Quiz, Store, User } from '@linkedit/store';
import {
  createQuiz,
  DEFAULT_TZ,
  finalizeAbandoned,
  getOrCreateDaily,
  isFinal,
  learnerSettings,
  logsByQuestion,
  percentOf,
  QuizError,
  quizSummary,
  shuffledQuestions,
  type QuizSummary,
} from './quiz-service.js';

// The student's daily test (S6 to S8), overdue tests, extra tests (S12) and history (S11).

/** A student's daily and extra tests both count towards repeats and weak topics. */
const STUDENT_LOG: Quiz['kind'][] = ['daily', 'extra'];

/** Steps of the extra test's per-subject counts, and its limit in all (60 questions in 60 minutes). */
export const EXTRA_STEP = 5;
export const EXTRA_MAX = STUDENT_QUESTIONS_PER_DAY;
/** Extra tests a student may make in a day: each adds rows to the sheet. */
export const EXTRAS_PER_DAY = 10;

/** The average score of these tests, counting only those whose score can be shown. */
function averageOf(tests: Quiz[], now: Date) {
  const shown = tests.filter((q) => isFinal(q, now));
  return shown.length ? Math.round(shown.reduce((sum, q) => sum + percentOf(q), 0) / shown.length) : null;
}

function zone(store: Store, userId: string) {
  return learnerSettings(store, userId).settings?.timeZone ?? DEFAULT_TZ;
}

/** Whether a day has a daily test: every day, or Monday to Friday when the tutor or parent chose school days. */
function testDayRule(store: Store, userId: string) {
  const days = learnerSettings(store, userId).settings?.testDays ?? 'every';
  return (day: string) => isTestDay(day, days);
}

function finished(store: Store, userId: string, kinds: Quiz['kind'][]) {
  return store.quizzes.rows.filter((q) => q.userId === userId && kinds.includes(q.kind) && q.submittedAt);
}

/**
 * Days this week, before today and since the account opened, with no finished daily test, oldest first.
 * They can still be taken (late); the parent's Saturday report shows them as overdue.
 */
export function overdueDays(store: Store, user: User, now: Date): string[] {
  const tz = zone(store, user.id);
  const today = localDateKey(now, tz);
  const opened = user.onboardedAt ? localDateKey(user.onboardedAt, tz) : today;
  const from = opened > weekStart(today) ? opened : weekStart(today);
  const done = new Set(finished(store, user.id, ['daily']).map((q) => q.forDate));
  const testDay = testDayRule(store, user.id);
  return daysFrom(from, addDays(today, -1)).filter((d) => testDay(d) && !done.has(d));
}

/** A daily quiz from an earlier day may be taken late only while that day is overdue. */
export function mayStartLate(store: Store, user: User, now: Date) {
  const overdue = new Set(overdueDays(store, user, now));
  return (quiz: Quiz) => quiz.kind === 'daily' && overdue.has(quiz.forDate);
}

/** S6: today's test, overdue tests, this week's count and average, and the streak. */
export function studentToday(store: Store, user: User, now: Date) {
  finalizeAbandoned(store, user.id, now);
  const tz = zone(store, user.id);
  const today = localDateKey(now, tz);
  const monday = weekStart(today);
  const testDay = testDayRule(store, user.id);
  // No test on a day off (a weekend, on school days only), unless one was already made that day.
  const made = store.quizzes.rows.find((q) => q.userId === user.id && q.kind === 'daily' && q.forDate === today);
  const dayOff = !testDay(today) && !made;
  let test: QuizSummary | null = null;
  try {
    if (!dayOff) test = getOrCreateDaily(store, user.id, now, { logKinds: STUDENT_LOG });
  } catch (err) {
    if (!(err instanceof QuizError && err.code === 'no_questions')) throw err;
  }
  // An overdue day's test already made (opened, or started and not finished) is carried on, not made again.
  const overdue = overdueDays(store, user, now).map((date) => {
    const quiz = store.quizzes.rows.find((q) => q.userId === user.id && q.kind === 'daily' && q.forDate === date);
    return { date, weekday: weekdayName(date), quiz: quiz ? quizSummary(store, quiz) : null };
  });
  const daily = finished(store, user.id, ['daily']);
  const student = store.students.rows.find((s) => s.userId === user.id);
  return {
    firstName: student?.firstName || user.name.split(' ')[0] || '',
    exams: (student?.examIds ?? []).map(examShortName),
    /** What the student still has to add to their profile (region, class, or an exact exam), or null. */
    profileUpdate: student ? needsProfileUpdate(student) : null,
    streak: streakDays(
      daily.map((q) => q.forDate),
      today,
      testDay,
    ),
    test,
    dayOff,
    overdue,
    week: { done: daily.filter((q) => q.forDate >= monday && q.forDate <= today && testDay(q.forDate)).length, of: daysFrom(monday, addDays(monday, 6)).filter(testDay).length },
    // Daily tests only: short extra tests on just-reviewed questions would inflate it.
    average: averageOf(
      daily.filter((q) => q.forDate >= monday),
      now,
    ),
  };
}

/** The day a test was taken (started); the server may close an abandoned one days later. */
function dayTaken(quiz: Quiz, tz: string) {
  return localDateKey(quiz.startedAt ?? quiz.submittedAt ?? quiz.createdAt, tz);
}

/** Opens an overdue day's test, made on first request. */
export function openOverdue(store: Store, user: User, date: string, now: Date) {
  if (!overdueDays(store, user, now).includes(date)) throw new QuizError('expired', 409);
  return getOrCreateDaily(store, user.id, now, { forDate: date, logKinds: STUDENT_LOG });
}

export class ExtraError extends Error {
  constructor(readonly code: 'unknown_subject' | 'bad_count' | 'too_many_extra') {
    super(code);
  }
}

/** S12: an extra test with the chosen number of questions per subject, from the chosen source. */
export function createExtra(store: Store, user: User, counts: Record<string, number>, from: ExtraSource, now: Date) {
  const { subjects } = learnerSettings(store, user.id);
  const mine = new Set(subjects.map((s) => s.id));
  const chosen = Object.entries(counts).filter(([, n]) => n > 0);
  if (chosen.some(([id]) => !mine.has(id))) throw new ExtraError('unknown_subject');
  const total = chosen.reduce((sum, [, n]) => sum + n, 0);
  if (chosen.length === 0 || chosen.length > MAX_STUDENT_SUBJECTS || total > EXTRA_MAX || chosen.some(([, n]) => n % EXTRA_STEP !== 0)) throw new ExtraError('bad_count');

  const tz = zone(store, user.id);
  const today = localDateKey(now, tz);
  // Each extra test adds up to 60 rows to the sheet, started or not, so a day's are capped.
  if (store.quizzes.rows.filter((q) => q.userId === user.id && q.kind === 'extra' && q.forDate === today).length >= EXTRAS_PER_DAY) throw new ExtraError('too_many_extra');
  const ids = chosen.map(([id]) => id);
  const logs = logsByQuestion(store, user.id, STUDENT_LOG);
  const candidates: TopicCandidate[] = shuffledQuestions(store, ids).map((q) => ({ id: q.id, subjectId: q.subjectId, topicId: q.topicId, log: logs.get(q.id) ?? [] }));
  const picked = pickExtraQuestions(
    chosen.map(([subjectId, count]) => ({ subjectId, count })),
    candidates,
    from,
    now,
    (d) => localDateKey(d, tz),
  );
  if (picked.length === 0) throw new QuizError(from === 'missed' ? 'nothing_missed' : 'no_questions', 409);
  return quizSummary(store, createQuiz(store, user.id, 'extra', today, picked, now));
}

/** S11: every finished test, newest first, with this month's count, average and extra tests. */
export function studentHistory(store: Store, user: User, now: Date) {
  finalizeAbandoned(store, user.id, now);
  const tz = zone(store, user.id);
  const month = localDateKey(now, tz).slice(0, 7);
  const tests = finished(store, user.id, STUDENT_LOG).sort((a, b) => b.submittedAt!.getTime() - a.submittedAt!.getTime());
  const rows = tests.map((q) => {
    const summary = quizSummary(store, q);
    const late = q.kind === 'daily' && q.startedAt !== null && localDateKey(q.startedAt, tz) > q.forDate;
    const subjects = summary.split.map((s) => s.shortName);
    const what =
      q.kind === 'daily' && late
        ? `${weekdayName(q.forDate)}’s test, done late`
        : `${q.total} question${q.total === 1 ? '' : 's'}, ${subjects.length <= 2 ? subjects.join(' and ') : `${subjects.length} subjects`}`;
    return {
      id: q.id,
      // A daily test is listed on its own day; an overdue or extra one on the day it was done.
      date: q.kind === 'daily' && !late ? q.forDate : dayTaken(q, tz),
      type: q.kind === 'extra' ? ('extra' as const) : late ? ('overdue' as const) : ('daily' as const),
      what,
      quiz: q,
      minutes: Math.max(1, Math.round(Math.min(q.durationSeconds, (q.submittedAt!.getTime() - (q.startedAt ?? q.submittedAt!).getTime()) / 1000) / 60)),
    };
  });
  const inMonth = rows.filter((r) => r.date.startsWith(month));
  return {
    month: new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }),
    testsThisMonth: inMonth.length,
    // Daily tests only, as on Today.
    average: averageOf(
      inMonth.filter((r) => r.type !== 'extra').map((r) => r.quiz),
      now,
    ),
    extrasThisMonth: inMonth.filter((r) => r.type === 'extra').length,
    // A score still open to answers made offline shows once it is final.
    rows: rows.slice(0, 200).map(({ quiz, ...r }) => ({ ...r, percent: isFinal(quiz, now) ? percentOf(quiz) : null })),
  };
}
