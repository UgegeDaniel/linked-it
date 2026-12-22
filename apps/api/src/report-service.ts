import { addDays, daysFrom, examSubject, isTestDay, localDateKey, weekdayName, weekdayOf, WEEKDAYS } from '@linkedit/core';
import type { Store, User } from '@linkedit/store';
import { DEFAULT_TZ, isFinal, learnerSettings, percentOf } from './quiz-service.js';
import { emailSchedule } from './schedule-service.js';
import { overdueDays } from './student-test-service.js';
import { describeSetup, hardTopics, tutorRow } from './tutor-service.js';

// The weekly report (P2) and the parent's full report page: the seven days before the report day
// (Saturday to Friday by default), against the seven days before that.

export interface ReportDay {
  date: string;
  letter: string;
  score: number | null;
  /** done: a daily test was finished; missed: a test day without one; rest: not a test day; before: before they joined. */
  state: 'done' | 'missed' | 'rest' | 'before';
}

export interface ReportSubject {
  name: string;
  percent: number | null;
  /** This week's percent less last week's; null when either week had no answers. */
  change: number | null;
}

export interface WeeklyReport {
  firstName: string;
  from: string;
  to: string;
  done: number;
  of: number;
  average: number | null;
  lastWeekAverage: number | null;
  firstScore: { day: string; score: number } | null;
  lastScore: { day: string; score: number } | null;
  days: ReportDay[];
  overdue: string[];
  subjects: ReportSubject[];
  practise: { topic: string; subject: string } | null;
  tutorUpdates: string[];
}

interface WeekStats {
  from: string;
  done: number;
  of: number;
  average: number | null;
  days: ReportDay[];
  percents: Map<string, number | null>;
}

const subjectName = (store: Store, id: string) => examSubject(id)?.shortName ?? store.subject(id)?.name ?? id;

function weekStats(store: Store, student: User, from: string, now: Date): WeekStats {
  const settings = learnerSettings(store, student.id).settings;
  const tz = settings?.timeZone ?? DEFAULT_TZ;
  const testDays = settings?.testDays ?? 'every';
  const joined = student.onboardedAt ? localDateKey(student.onboardedAt, tz) : from;
  const dates = daysFrom(from, addDays(from, 6));
  const quizzes = store.quizzes.rows.filter((q) => q.userId === student.id && dates.includes(q.forDate) && q.submittedAt);
  const daily = quizzes.filter((q) => q.kind === 'daily');
  const days = dates.map((date): ReportDay => {
    const letter = weekdayName(date)[0]!;
    if (!isTestDay(date, testDays)) return { date, letter, score: null, state: 'rest' };
    if (date < joined) return { date, letter, score: null, state: 'before' };
    const test = daily.find((q) => q.forDate === date);
    if (!test) return { date, letter, score: null, state: 'missed' };
    return { date, letter, score: isFinal(test, now) ? percentOf(test) : null, state: 'done' };
  });
  const shown = daily.filter((q) => isFinal(q, now));
  // Each subject's share right, from the daily and extra tests of the week.
  const counted = new Map(quizzes.filter((q) => q.kind !== 'practice' && isFinal(q, now)).map((q) => [q.id, q]));
  const tally = new Map<string, { right: number; total: number }>();
  for (const a of store.answers.rows) {
    if (a.userId !== student.id || !counted.has(a.quizId) || a.correct === null) continue;
    const subjectId = store.question(a.questionId)?.subjectId;
    if (!subjectId) continue;
    const t = tally.get(subjectId) ?? { right: 0, total: 0 };
    t.total += 1;
    if (a.correct) t.right += 1;
    tally.set(subjectId, t);
  }
  const percents = new Map<string, number | null>();
  for (const id of settings?.subjectIds ?? []) {
    const t = tally.get(id);
    percents.set(id, t ? Math.round((100 * t.right) / t.total) : null);
  }
  return {
    from,
    done: days.filter((d) => d.state === 'done').length,
    of: days.filter((d) => d.state === 'done' || d.state === 'missed').length,
    average: shown.length ? Math.round(shown.reduce((n, q) => n + percentOf(q), 0) / shown.length) : null,
    days,
    percents,
  };
}

/**
 * The first day of the report's week, in the student's time zone: a week before the latest report day
 * (Saturday unless changed). On the report day that is seven days back; a link opened later in the week
 * still shows the same week.
 */
function reportFrom(store: Store, student: User, now: Date): string {
  const tz = learnerSettings(store, student.id).settings?.timeZone ?? DEFAULT_TZ;
  const today = localDateKey(now, tz);
  const day = emailSchedule(store, student.id).report.day;
  const sinceReportDay = (WEEKDAYS.indexOf(weekdayOf(today)) - WEEKDAYS.indexOf(day) + 7) % 7;
  return addDays(today, -sinceReportDay - 7);
}

/** What changed in the student's test this week, oldest first: applied requests and the tutor's own changes. */
function tutorUpdates(store: Store, student: User, firstName: string, from: string, to: string): string[] {
  const tz = learnerSettings(store, student.id).settings?.timeZone ?? DEFAULT_TZ;
  const inWeek = (at: Date) => {
    const day = localDateKey(at, tz);
    return day >= from && day <= to;
  };
  const updates: { at: Date; text: string }[] = [];
  for (const r of store.requests.rows) {
    if (r.studentId !== student.id || !r.applied || !r.decidedAt || !inWeek(r.decidedAt)) continue;
    const what = describeSetup(r.applied);
    updates.push({ at: r.decidedAt, text: r.from === 'parent' ? `Your change applied: ${what}` : `${firstName}’s request applied: ${what}` });
  }
  for (const c of store.testChanges.rows) {
    if (c.studentId !== student.id || !inWeek(c.at)) continue;
    const by = tutorRow(store, c.by)?.fullName ?? store.users.rows.find((u) => u.id === c.by)?.name ?? 'The tutor';
    updates.push({ at: c.at, text: `${by} changed ${firstName}’s test to ${c.summary}` });
  }
  return updates.sort((a, b) => a.at.getTime() - b.at.getTime()).map((u) => u.text);
}

/** When the report for this week went out: now on the report day itself, else midday that day (UTC; only the date matters). */
function sentAt(from: string, now: Date): Date {
  const reportDay = new Date(`${addDays(from, 7)}T12:00:00Z`);
  return now < reportDay ? now : reportDay;
}

/** The week's report, or null when the week had no test day for this student. */
export function weeklyReport(store: Store, student: User, now: Date): WeeklyReport | null {
  const from = reportFrom(store, student, now);
  const to = addDays(from, 6);
  const week = weekStats(store, student, from, now);
  if (week.of === 0) return null;
  const before = weekStats(store, student, addDays(from, -7), now);
  const firstName = store.students.rows.find((s) => s.userId === student.id)?.firstName ?? student.name.split(' ')[0]!;
  const scored = week.days.filter((d) => d.score !== null);
  const scoreOf = (d: ReportDay | undefined) => (d ? { day: weekdayName(d.date), score: d.score! } : null);
  const hard = hardTopics(store, student.id, 1)[0];
  return {
    firstName,
    from,
    to,
    done: week.done,
    of: week.of,
    average: week.average,
    lastWeekAverage: before.average,
    firstScore: scoreOf(scored[0]),
    lastScore: scoreOf(scored.at(-1)),
    days: week.days,
    overdue: overdueDays(store, student, sentAt(from, now))
      .filter((d) => d <= to)
      .map(weekdayName),
    subjects: [...week.percents].map(([id, percent]) => {
      const last = before.percents.get(id) ?? null;
      return { name: subjectName(store, id), percent, change: percent !== null && last !== null ? percent - last : null };
    }),
    practise: hard ? { topic: hard.name, subject: hard.subject } : null,
    tutorUpdates: tutorUpdates(store, student, firstName, from, to),
  };
}

/** The last `weeks` report weeks, newest first, for the full report page. */
export function reportHistory(store: Store, student: User, now: Date, weeks = 4) {
  const from = reportFrom(store, student, now);
  return Array.from({ length: weeks }, (_, i) => {
    const w = weekStats(store, student, addDays(from, -7 * i), now);
    return {
      from: w.from,
      done: w.done,
      of: w.of,
      average: w.average,
      subjects: [...w.percents].map(([id, percent]) => ({ name: subjectName(store, id), percent })),
    };
  });
}
