import { ageBand, localDateKey, needsParentApproval, type EmailSchedule } from '@linkedit/core';
import type { Store, User } from '@linkedit/store';
import { deleteAccount } from './accounts.js';
import { progress } from './quiz-service.js';
import { chooseTestDays, emailSchedule, minTestDays, setEmailSchedule, withoutSetBy } from './schedule-service.js';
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
    emails7d: emailsSince(store, weekAgo),
  };
}

/** Scheduled emails sent since then, by kind (a parent stopping the report is not an email). */
function emailsSince(store: Store, since: number) {
  const counts = { report: 0, morning: 0, evening: 0 };
  for (const r of store.sends.rows) if (r.kind !== 'report-stopped' && r.at.getTime() >= since) counts[r.kind] += 1;
  return counts;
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
    testDays: settings?.testDays ?? null,
    emails: settings ? withoutSetBy(emailSchedule(store, user.id)) : null,
    minTestDays: minTestDays(store),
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

export interface AdminEdit {
  admin?: boolean;
  name?: string;
  firstName?: string;
  dateOfBirth?: string;
  parentEmail?: string;
  questionsPerDay?: number;
  subjectIds?: string[];
  testDays?: string;
  emails?: EmailSchedule;
}

export type AdminEditError =
  'cannot_change_self' | 'not_for_students' | 'unusable_account' | 'age_group_change' | 'invalid_date' | 'adults_only' | 'students_only' | 'unknown_subjects' | 'bad_test_days' | 'too_few_test_days' | 'no_settings';

/**
 * An admin's change to an account. Every field is checked before anything is written, so a refused
 * edit changes nothing; a saved one is logged with each changed field's old and new value.
 */
export function editUser(store: Store, admin: User, user: User, body: AdminEdit, now: Date, knownSubjects: (ids: string[]) => string[]): AdminEditError | null {
  const student = store.students.rows.find((s) => s.userId === user.id);
  const tutor = tutorRow(store, user.id);
  const settings = store.settings.rows.find((s) => s.userId === user.id);
  const isStudent = user.ageBand === 'student' && Boolean(student);
  const isAdult = user.ageBand === 'adult';

  // --- Check everything first ---
  let role = user.role;
  if (body.admin !== undefined) {
    if (user.id === admin.id) return 'cannot_change_self';
    if (body.admin && user.role !== 'admin') {
      if (!isAdult && !tutor) return 'not_for_students';
      role = 'admin';
    } else if (!body.admin && user.role === 'admin') {
      role = tutor ? 'tutor' : 'learner';
      if (role === 'learner' && !user.ageBand) return 'unusable_account';
    }
  }
  if (body.dateOfBirth !== undefined) {
    const dob = new Date(`${body.dateOfBirth}T00:00:00Z`);
    const today = new Date(`${localDateKey(now, ZONE)}T00:00:00Z`);
    if (Number.isNaN(dob.getTime()) || dob.toISOString().slice(0, 10) !== body.dateOfBirth) return 'invalid_date';
    if (dob.getTime() > today.getTime()) return 'age_group_change';
    // Compared with the date on file as of today, so someone who has turned 18 or 21 since signing up
    // can still have a typo fixed. With no date on file: the group they signed up in (tutors as adults).
    const old = user.dateOfBirth ? new Date(`${user.dateOfBirth}T00:00:00Z`) : null;
    const expected = old ? ageBand(old, today) : (user.ageBand ?? (tutor ? 'adult' : null));
    if (!expected || ageBand(dob, today) !== expected) return 'age_group_change';
    const neededApproval = old ? needsParentApproval(old, today) : student?.consentNeeded;
    if (student && needsParentApproval(dob, today) !== neededApproval) return 'age_group_change';
  }
  if ((body.firstName !== undefined || body.parentEmail !== undefined) && !isStudent) return 'students_only';
  if ((body.questionsPerDay !== undefined || body.subjectIds !== undefined) && (!isAdult || !settings)) return 'adults_only';
  const subjectIds = body.subjectIds ? knownSubjects(body.subjectIds) : undefined;
  if (subjectIds && (subjectIds.length === 0 || subjectIds.length !== body.subjectIds!.length)) return 'unknown_subjects';
  if ((body.testDays !== undefined || body.emails !== undefined) && !settings) return 'no_settings';
  const days = body.testDays === undefined ? null : chooseTestDays(store, body.testDays, settings!.testDays);
  if (days && 'error' in days) return days.error;

  // --- Then write, noting what changed ---
  const changes: Record<string, [unknown, unknown]> = {};
  const note = (field: string, before: unknown, after: unknown) => {
    if (JSON.stringify(before) !== JSON.stringify(after)) changes[field] = [before, after];
  };
  note('role', user.role, role);
  user.role = role;
  if (body.name !== undefined) {
    note('name', user.name, body.name);
    user.name = body.name;
    if (tutor && tutor.fullName !== body.name) {
      tutor.fullName = body.name;
      store.tutors.save(tutor);
    }
  }
  if (body.dateOfBirth !== undefined) {
    note('dateOfBirth', user.dateOfBirth, body.dateOfBirth);
    user.dateOfBirth = body.dateOfBirth;
  }
  store.users.save(user);
  if (student && (body.firstName !== undefined || body.parentEmail !== undefined)) {
    if (body.firstName !== undefined) {
      note('firstName', student.firstName, body.firstName);
      student.firstName = body.firstName;
    }
    if (body.parentEmail !== undefined) {
      const email = body.parentEmail.toLowerCase();
      note('parentEmail', student.parentEmail, email);
      // A link sent to the old address must not approve: the student sends a fresh one from their waiting screen.
      if (email !== student.parentEmail && student.consentNeeded && !student.approvedAt) student.consentNonce = null;
      student.parentEmail = email;
    }
    store.students.save(student);
  }
  if (settings && days) {
    note('testDays', settings.testDays, days.days);
    settings.testDays = days.days;
    store.settings.save(settings);
  }
  if (body.emails) {
    note('emails', withoutSetBy(emailSchedule(store, user.id)), body.emails);
    setEmailSchedule(store, user.id, body.emails, admin.id, now);
  }
  if (settings && (body.questionsPerDay !== undefined || subjectIds)) {
    if (body.questionsPerDay !== undefined) {
      note('questionsPerDay', settings.questionsPerDay, body.questionsPerDay);
      settings.questionsPerDay = body.questionsPerDay;
    }
    if (subjectIds) {
      note('subjectIds', settings.subjectIds, subjectIds);
      settings.subjectIds = subjectIds;
    }
    store.settings.save(settings);
  }
  if (Object.keys(changes).length) {
    store.adminLog.insert({ id: store.newId(), at: now, adminId: admin.id, userId: user.id, action: 'edit', details: JSON.stringify(changes) });
  }
  return null;
}

/** Removes an account and everything it owns, keeping a note of who it was. Never the admin's own. */
export function deleteUserAsAdmin(store: Store, admin: User, user: User, now: Date): 'cannot_change_self' | null {
  if (user.id === admin.id) return 'cannot_change_self';
  store.adminLog.insert({
    id: store.newId(),
    at: now,
    adminId: admin.id,
    userId: user.id,
    action: 'delete',
    details: JSON.stringify({ name: user.name, email: user.email }),
  });
  deleteAccount(store, user.id);
  return null;
}
