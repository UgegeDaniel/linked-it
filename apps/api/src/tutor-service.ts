import {
  addDays,
  AUTO_APPLY_HOURS,
  DAILY_SIZES,
  daysFrom,
  describeTestDays,
  examShortName,
  examSubject,
  isTestDay,
  localDateKey,
  MAX_FOCUS,
  PARENT_CHOICE_DAYS,
  splitWeighted,
  tutorCodeFrom,
  weekStart,
  type TestDays,
} from '@linkedit/core';
import type { ChangeRequest, Settings, Store, Tutor, User } from '@linkedit/store';
import { randomBytes } from 'node:crypto';
import { answerLog, DEFAULT_TZ, isFinal, learnerSettings, percentOf } from './quiz-service.js';
import { chooseTestDays } from './schedule-service.js';

// Tutors (T1 to T3), the student's own tutor (S10), and changes to a student's daily test asked for by
// the student (S9) or made by their parent (P3).

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export class TutorError extends Error {
  constructor(
    readonly code:
      | 'not_found'
      | 'bad_change'
      | 'parent_choice_stands'
      | 'already_decided'
      | 'no_tutor'
      | 'too_many_requests'
      | 'not_your_student'
      | 'no_subjects'
      | 'too_few_test_days'
      | 'student_sets_own',
    readonly status: number,
  ) {
    super(code);
  }
}

/**
 * The default tutor: an admin, who tutors every student without their own. With several, the first one
 * made admin in the sheet by hand, so granting admin from the admin view never changes whose name
 * students see or who gets their parents' emails.
 */
export function defaultTutor(store: Store): User | null {
  const admins = store.users.rows.filter((u) => u.role === 'admin');
  const granted = new Set(store.adminLog.rows.filter((e) => e.action === 'edit' && e.details.includes('"role":')).map((e) => e.userId));
  return admins.find((u) => !granted.has(u.id)) ?? admins[0] ?? null;
}

export function tutorRow(store: Store, userId: string): Tutor | undefined {
  return store.tutors.rows.find((t) => t.userId === userId);
}

/** Who tutors this student: the tutor they added, or the default tutor. */
export function tutorOf(store: Store, studentId: string): { user: User | null; tutor: Tutor | null; isDefault: boolean } {
  const tutorId = store.students.rows.find((s) => s.userId === studentId)?.tutorId;
  const user = tutorId ? store.users.rows.find((u) => u.id === tutorId) : undefined;
  const tutor = user ? tutorRow(store, user.id) : undefined;
  if (user && tutor) return { user, tutor, isDefault: false };
  return { user: defaultTutor(store), tutor: null, isDefault: true };
}

/** "Mr Emeka Bello" as they gave it at sign-up; the default tutor by their Google name, or the app's. */
export function tutorName(t: { user: User | null; tutor: Tutor | null }): string {
  return t.tutor?.fullName ?? t.user?.name ?? 'linkedIt';
}

/** Whether this signed-in person acts as a tutor: a tutor, or an admin (the default tutor). */
export function isTutor(user: User): boolean {
  return user.role === 'admin' || (user.role === 'tutor' && user.onboardedAt !== null);
}

/** The open student accounts this tutor looks after. */
export function studentsOf(store: Store, tutor: User): User[] {
  const mine = new Set(
    store.students.rows
      // Their own students, and for an admin also every student with no tutor of their own.
      .filter((s) => s.tutorId === tutor.id || (tutor.role === 'admin' && (s.tutorId === null || !tutorRow(store, s.tutorId))))
      .map((s) => s.userId),
  );
  return store.users.rows.filter((u) => mine.has(u.id) && u.ageBand === 'student' && u.onboardedAt);
}

export function ownStudent(store: Store, tutor: User, studentId: string): User {
  const student = studentsOf(store, tutor).find((u) => u.id === studentId);
  if (!student) throw new TutorError('not_your_student', 404);
  return student;
}

// --- The daily test's set-up ---

export interface TestSetup {
  questionsPerDay: number;
  focusSubjectIds: string[];
  testDays: TestDays;
  /** How the test is shared across subjects, in the order the test asks them. */
  split: { subjectId: string; shortName: string; count: number }[];
}

export interface Change {
  questionsPerDay: number;
  focusSubjectIds: string[];
  testDays: TestDays;
}

function settingsOf(store: Store, studentId: string): Settings {
  const settings = store.settings.rows.find((s) => s.userId === studentId);
  if (!settings) throw new TutorError('no_subjects', 409);
  return settings;
}

/** The student's subjects that have questions, as the daily test uses them. */
export function testSubjects(store: Store, studentId: string) {
  return learnerSettings(store, studentId).subjects.map((s) => ({ id: s.id, shortName: examSubject(s.id)?.shortName ?? s.shortName }));
}

/** What a set-up would make of the student's subjects. */
export function setupFor(store: Store, studentId: string, change: Change): TestSetup {
  const subjects = testSubjects(store, studentId);
  const name = new Map(subjects.map((s) => [s.id, s.shortName]));
  const split = splitWeighted(
    change.questionsPerDay,
    subjects.map((s) => s.id),
    change.focusSubjectIds,
  ).map((s) => ({ ...s, shortName: name.get(s.subjectId) ?? s.subjectId }));
  return { ...change, split };
}

export function currentSetup(store: Store, studentId: string): TestSetup {
  const s = settingsOf(store, studentId);
  return setupFor(store, studentId, { questionsPerDay: s.questionsPerDay, focusSubjectIds: s.focusSubjectIds, testDays: s.testDays });
}

/** Checks a change: a size on offer, at most 3 of the student's own subjects for more practice, and test days (at least the minimum). */
export function checkChange(store: Store, studentId: string, change: Change): Change {
  const settings = settingsOf(store, studentId);
  const subjects = new Set(settings.subjectIds);
  const focus = [...new Set(change.focusSubjectIds)];
  if (!(DAILY_SIZES as readonly number[]).includes(change.questionsPerDay) || focus.length > MAX_FOCUS || focus.some((id) => !subjects.has(id)))
    throw new TutorError('bad_change', 400);
  const days = chooseTestDays(store, change.testDays, settings.testDays);
  if ('error' in days) throw new TutorError(days.error === 'too_few_test_days' ? 'too_few_test_days' : 'bad_change', 400);
  return { ...change, focusSubjectIds: focus, testDays: days.days };
}

/** Puts a change into the student's settings. Today's test, if already made, stays as it is. */
function apply(store: Store, studentId: string, change: Change) {
  const settings = settingsOf(store, studentId);
  settings.questionsPerDay = change.questionsPerDay;
  settings.focusSubjectIds = change.focusSubjectIds;
  settings.testDays = change.testDays;
  store.settings.save(settings);
}

// --- Requests ---

export function requestsOf(store: Store, studentId: string): ChangeRequest[] {
  return store.requests.rows.filter((r) => r.studentId === studentId);
}

export function pendingRequest(store: Store, studentId: string): ChangeRequest | undefined {
  return requestsOf(store, studentId).find((r) => r.status === 'pending');
}

/** A parent's change made in the last 7 days: until then the tutor can't change the test, and the student can't ask. */
export function parentChoiceUntil(store: Store, studentId: string, now: Date): Date | null {
  const last = requestsOf(store, studentId)
    .filter((r) => r.from === 'parent' && r.status === 'applied')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (!last) return null;
  const until = new Date(last.createdAt.getTime() + PARENT_CHOICE_DAYS * DAY_MS);
  return until > now ? until : null;
}

/** When a pending request applies on its own. */
export function autoApplyAt(request: ChangeRequest): Date {
  return new Date(request.createdAt.getTime() + AUTO_APPLY_HOURS * HOUR_MS);
}

/**
 * Student requests unanswered for 48 hours apply as asked, keeping the current test days. Called before
 * each API request rather than on a timer, so it works however long the server has been asleep.
 */
export function applyDueRequests(store: Store, now: Date) {
  for (const r of store.requests.rows) {
    if (r.status !== 'pending' || autoApplyAt(r) > now) continue;
    const settings = store.settings.rows.find((s) => s.userId === r.studentId);
    if (!settings) continue;
    const change = {
      questionsPerDay: r.questionsPerDay,
      focusSubjectIds: r.focusSubjectIds.filter((id) => settings.subjectIds.includes(id)),
      testDays: settings.testDays,
    };
    apply(store, r.studentId, change);
    Object.assign(r, { status: 'auto', decidedAt: autoApplyAt(r), decidedBy: null, applied: change });
    store.requests.save(r);
  }
}

/** Requests a student may send in a day: each adds a row to the sheet. */
export const REQUESTS_PER_DAY = 5;

/** S9: the student asks. An earlier pending request is withdrawn: only the latest is decided. */
export function askForChange(
  store: Store,
  student: User,
  ask: { questionsPerDay: number; focusSubjectIds: string[]; reason: string },
  now: Date,
): ChangeRequest {
  if (parentChoiceUntil(store, student.id, now)) throw new TutorError('parent_choice_stands', 409);
  const testDays = settingsOf(store, student.id).testDays;
  const change = checkChange(store, student.id, { ...ask, testDays });
  if (requestsOf(store, student.id).filter((r) => r.from === 'student' && now.getTime() - r.createdAt.getTime() < DAY_MS).length >= REQUESTS_PER_DAY)
    throw new TutorError('too_many_requests', 429);
  const earlier = pendingRequest(store, student.id);
  if (earlier) {
    Object.assign(earlier, { status: 'cancelled', decidedAt: now });
    store.requests.save(earlier);
  }
  const request: ChangeRequest = {
    id: store.newId(),
    studentId: student.id,
    from: 'student',
    questionsPerDay: change.questionsPerDay,
    focusSubjectIds: change.focusSubjectIds,
    reason: ask.reason,
    status: 'pending',
    createdAt: now,
    decidedAt: null,
    decidedBy: null,
    applied: null,
  };
  store.requests.insert(request);
  return request;
}

export function cancelRequest(store: Store, student: User, requestId: string, now: Date) {
  const r = requestsOf(store, student.id).find((x) => x.id === requestId);
  if (!r) throw new TutorError('not_found', 404);
  if (r.status !== 'pending') throw new TutorError('already_decided', 409);
  Object.assign(r, { status: 'cancelled', decidedAt: now });
  store.requests.save(r);
}

/** T3: the tutor approves (as asked, or adjusted) or declines. */
export function decideRequest(
  store: Store,
  tutor: User,
  requestId: string,
  decision: { approve: false } | { approve: true; change: Change },
  now: Date,
): ChangeRequest {
  const r = store.requests.rows.find((x) => x.id === requestId);
  if (!r) throw new TutorError('not_found', 404);
  ownStudent(store, tutor, r.studentId);
  if (r.status !== 'pending') throw new TutorError('already_decided', 409);
  if (decision.approve) {
    if (parentChoiceUntil(store, r.studentId, now)) throw new TutorError('parent_choice_stands', 409);
    const change = checkChange(store, r.studentId, decision.change);
    apply(store, r.studentId, change);
    Object.assign(r, { status: 'approved', decidedAt: now, decidedBy: tutor.id, applied: change });
  } else Object.assign(r, { status: 'declined', decidedAt: now, decidedBy: tutor.id });
  store.requests.save(r);
  return r;
}

/** A test in a few words, for the Saturday report: "40 questions on school days, more Chemistry". */
export function describeSetup(setup: { questionsPerDay: number; focusSubjectIds: string[]; testDays: TestDays }): string {
  const focus = setup.focusSubjectIds.map((id) => examSubject(id)?.shortName ?? id);
  const more = focus.length ? `, more ${focus.length > 1 ? `${focus.slice(0, -1).join(', ')} and ${focus.at(-1)}` : focus[0]}` : '';
  return `${setup.questionsPerDay} questions ${setup.testDays === 'every' ? 'every day' : `on ${describeTestDays(setup.testDays)}`}${more}`;
}

/** The tutor changes a student's test without a request. */
export function tutorChange(store: Store, tutor: User, studentId: string, change: Change, now: Date) {
  ownStudent(store, tutor, studentId);
  if (parentChoiceUntil(store, studentId, now)) throw new TutorError('parent_choice_stands', 409);
  const checked = checkChange(store, studentId, change);
  apply(store, studentId, checked);
  store.testChanges.insert({ id: store.newId(), studentId, by: tutor.id, summary: describeSetup(checked), at: now });
  // A pending request is answered by this change.
  const pending = pendingRequest(store, studentId);
  if (pending) {
    Object.assign(pending, { status: 'superseded', decidedAt: now, decidedBy: tutor.id });
    store.requests.save(pending);
  }
}

/** Changes a parent may make in a day through their link. */
export const PARENT_CHANGES_PER_DAY = 5;

/** P3: the parent's change applies at once and wins over the student's pending request. */
export function parentChange(
  store: Store,
  studentId: string,
  ask: { questionsPerDay: number; focusSubjectIds: string[]; note: string; testDays?: string },
  now: Date,
): ChangeRequest {
  const testDays = ask.testDays ?? settingsOf(store, studentId).testDays;
  const change = checkChange(store, studentId, { questionsPerDay: ask.questionsPerDay, focusSubjectIds: ask.focusSubjectIds, testDays });
  if (requestsOf(store, studentId).filter((r) => r.from === 'parent' && now.getTime() - r.createdAt.getTime() < DAY_MS).length >= PARENT_CHANGES_PER_DAY)
    throw new TutorError('too_many_requests', 429);
  apply(store, studentId, change);
  const pending = pendingRequest(store, studentId);
  if (pending) {
    Object.assign(pending, { status: 'superseded', decidedAt: now });
    store.requests.save(pending);
  }
  const request: ChangeRequest = {
    id: store.newId(),
    studentId,
    from: 'parent',
    questionsPerDay: change.questionsPerDay,
    focusSubjectIds: change.focusSubjectIds,
    reason: ask.note,
    status: 'applied',
    createdAt: now,
    decidedAt: now,
    decidedBy: null,
    applied: change,
  };
  store.requests.insert(request);
  return request;
}

// --- Tutor sign-up ---

/** A code no other tutor has. */
export function newTutorCode(store: Store): string {
  for (;;) {
    const code = tutorCodeFrom(randomBytes(6));
    if (!store.tutors.rows.some((t) => t.code === code)) return code;
  }
}

// --- What a tutor sees of a student ---

/** Daily tests done this week (of the days with a test) and their average, counting only final scores. */
export function weekOf(store: Store, student: User, now: Date) {
  const settings = learnerSettings(store, student.id).settings;
  const today = localDateKey(now, settings?.timeZone ?? DEFAULT_TZ);
  const monday = weekStart(today);
  const days = daysFrom(monday, addDays(monday, 6)).filter((d) => isTestDay(d, settings?.testDays ?? 'every'));
  const daily = store.quizzes.rows.filter(
    (q) => q.userId === student.id && q.kind === 'daily' && q.submittedAt && days.includes(q.forDate) && q.forDate <= today,
  );
  const shown = daily.filter((q) => isFinal(q, now));
  return {
    done: daily.length,
    of: days.length,
    average: shown.length ? Math.round(shown.reduce((sum, q) => sum + percentOf(q), 0) / shown.length) : null,
  };
}

/** Topics the student finds hard: the lowest share right, among topics with at least 3 answers. */
export function hardTopics(store: Store, studentId: string, limit = 3) {
  const topics = new Map<string, { name: string; subject: string; correct: number; total: number }>();
  for (const { answer, question } of answerLog(store, studentId, ['daily', 'extra'])) {
    if (!question || answer.correct === null) continue;
    const t = topics.get(question.topicId) ?? {
      name: question.topicName,
      subject: examSubject(question.subjectId)?.shortName ?? question.subjectId,
      correct: 0,
      total: 0,
    };
    t.total += 1;
    if (answer.correct) t.correct += 1;
    topics.set(question.topicId, t);
  }
  return [...topics.values()]
    .filter((t) => t.total >= 3 && t.correct < t.total)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)
    .slice(0, limit)
    .map((t) => ({ name: t.name, subject: t.subject, percent: Math.round((100 * t.correct) / t.total), answered: t.total }));
}

export function examsOf(store: Store, studentId: string): string[] {
  return (store.students.rows.find((s) => s.userId === studentId)?.examIds ?? []).map(examShortName);
}

/** A request as screens show it. */
export function requestView(store: Store, r: ChangeRequest) {
  const user = store.users.rows.find((u) => u.id === r.studentId);
  const student = store.students.rows.find((s) => s.userId === r.studentId);
  const short = (id: string) => examSubject(id)?.shortName ?? id;
  return {
    id: r.id,
    from: r.from,
    status: r.status,
    studentId: r.studentId,
    studentName: user?.name ?? '',
    firstName: student?.firstName || user?.name.split(' ')[0] || '',
    questionsPerDay: r.questionsPerDay,
    focus: r.focusSubjectIds.map((id) => ({ id, shortName: short(id) })),
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
    autoApplyAt: r.status === 'pending' ? autoApplyAt(r).toISOString() : null,
    applied: r.applied ? { ...r.applied, focus: r.applied.focusSubjectIds.map((id) => ({ id, shortName: short(id) })) } : null,
  };
}
