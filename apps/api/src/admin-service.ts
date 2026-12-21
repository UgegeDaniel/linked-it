import { localDateKey } from '@linkedit/core';
import type { Store, User } from '@linkedit/store';
import { progress } from './quiz-service.js';
import { studentHistory } from './student-test-service.js';
import { examsOf, tutorName, tutorOf, tutorRow } from './tutor-service.js';

const DAY_MS = 86_400_000;
const ZONE = 'Africa/Lagos';
const USER_TYPES = ['adult', 'student', 'tutor', 'admin', 'not set up'] as const;
export type UserType = (typeof USER_TYPES)[number];

/** What kind of account this is, as the admin view shows it. */
export function userType(store: Store, user: User): UserType {
  if (user.role === 'admin') return 'admin';
  if (user.role === 'tutor' && tutorRow(store, user.id)) return 'tutor';
  if (user.ageBand === 'adult') return 'adult';
  if (user.ageBand === 'student') return 'student';
  return 'not set up';
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Sign-ins newest first. */
function signInsOf(store: Store, userId: string) {
  return store.signIns.rows.filter((s) => s.userId === userId).sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** One row of the users list. */
export function userRow(store: Store, user: User) {
  const last = signInsOf(store, user.id)[0];
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    type: userType(store, user),
    createdAt: user.createdAt.toISOString(),
    lastSignInAt: iso(user.lastSignInAt),
    lastSeenAt: iso(user.lastSeenAt),
    lastDevice: last?.device ?? null,
    lastPlace: last?.place ?? null,
  };
}

export function usersList(store: Store) {
  return [...store.users.rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((u) => userRow(store, u));
}

/** Totals across the app: who, how many came and stayed, and how tests went this week. */
export function overview(store: Store, now: Date) {
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const today = localDateKey(now, ZONE);
  const users = Object.fromEntries(USER_TYPES.map((t) => [t, 0])) as Record<UserType, number>;
  for (const u of store.users.rows) users[userType(store, u)] += 1;
  const tests = store.quizzes.rows.filter((q) => q.submittedAt && q.correct !== null);
  const week = tests.filter((q) => q.submittedAt!.getTime() >= weekAgo);
  const total = week.reduce((n, q) => n + q.total, 0);
  return {
    users,
    signUps7d: store.users.rows.filter((u) => u.createdAt.getTime() >= weekAgo).length,
    activeToday: store.users.rows.filter((u) => u.lastSeenAt && localDateKey(u.lastSeenAt, ZONE) === today).length,
    active7d: store.users.rows.filter((u) => u.lastSeenAt && u.lastSeenAt.getTime() >= weekAgo).length,
    tests7d: week.length,
    testsAll: tests.length,
    averageScore7d: total ? Math.round((100 * week.reduce((n, q) => n + q.correct!, 0)) / total) : null,
  };
}

/** Everything the admin's page for one person shows. */
export function userDetail(store: Store, admin: User, user: User, now: Date) {
  const student = user.ageBand === 'student' ? store.students.rows.find((s) => s.userId === user.id) : undefined;
  const settings = store.settings.rows.find((s) => s.userId === user.id);
  const type = userType(store, user);
  const tutor = student ? tutorOf(store, user.id) : null;
  return {
    ...userRow(store, user),
    role: user.role,
    ageBand: user.ageBand,
    dateOfBirth: user.dateOfBirth,
    onboardedAt: iso(user.onboardedAt),
    isSelf: user.id === admin.id,
    hasTutorRow: Boolean(tutorRow(store, user.id)),
    student: student
      ? {
          firstName: student.firstName,
          parentEmail: student.parentEmail,
          consentNeeded: student.consentNeeded,
          approved: student.approvedAt !== null,
          waitingForApproval: student.consentNeeded && student.approvedAt === null,
          exams: examsOf(store, user.id),
          tutorName: tutorName(tutor!),
          // The admin can open the student's tutor screen only when they are the student's tutor.
          tutorIsDefault: tutor!.isDefault,
        }
      : null,
    settings: settings ? { questionsPerDay: settings.questionsPerDay, subjectIds: settings.subjectIds } : null,
    progress:
      user.onboardedAt && settings && (type === 'adult' || (type === 'admin' && user.ageBand === 'adult'))
        ? progress(store, user.id, now)
        : user.onboardedAt && type === 'student'
          ? studentHistory(store, user, now)
          : null,
    signIns: signInsOf(store, user.id)
      .slice(0, 20)
      .map((s) => ({ at: s.at.toISOString(), device: s.device, place: s.place })),
  };
}
