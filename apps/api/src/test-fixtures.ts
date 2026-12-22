// Test-only builders for learners, students and finished tests, written straight into a store.
import type { Settings, Store, User } from '@linkedit/store';

export const REPO_HEADER = [
  'Question',
  'Option A',
  'Option B',
  'Option C',
  'Option D',
  'Correct Answer',
  'Subject',
  'Explanation',
  'Topic',
  'QuestionID',
  'Status',
];
const row = (subject: string, n: number) => [
  `${subject} question ${n}`,
  'w',
  'x',
  'y',
  'z',
  'x',
  subject,
  'Because x.',
  `${subject} basics`,
  `${subject}-${n}`,
  'Active',
];
/** 60 active questions each in Mathematics, Physics and Chemistry; ids like "Mathematics-1". */
export const REPO = [REPO_HEADER, ...['Mathematics', 'Physics', 'Chemistry'].flatMap((s) => Array.from({ length: 60 }, (_, i) => row(s, i + 1)))];

export function addUser(store: Store, name: string, extra: Partial<User> = {}): User {
  const id = store.newId();
  const user: User = {
    id,
    googleId: `g-${id}`,
    email: `${name.split(' ')[0]!.toLowerCase()}@example.test`,
    name,
    pictureUrl: null,
    role: 'learner',
    ageBand: 'adult',
    onboardedAt: new Date('2026-12-01T08:00:00Z'),
    createdAt: new Date('2026-12-01T08:00:00Z'),
    dateOfBirth: null,
    sessionEpoch: 0,
    lastSignInAt: null,
    lastSeenAt: null,
    ...extra,
  };
  store.users.insert(user);
  return user;
}

export function addSettings(store: Store, userId: string, extra: Partial<Settings> = {}): Settings {
  const settings: Settings = {
    userId,
    subjectIds: ['mathematics', 'physics', 'chemistry'],
    questionsPerDay: 60,
    morningReminder: true,
    eveningNudge: true,
    timeZone: 'Africa/Lagos',
    theme: 'ember',
    mode: 'light',
    focusSubjectIds: [],
    testDays: 'every',
    ...extra,
  };
  store.settings.insert(settings);
  return settings;
}

/** An approved student with a parent, signed up 1 December. */
export function addStudent(
  store: Store,
  name = 'Tobi Okafor',
  { parentEmail = 'ngozi@example.test' as string | null, approved = true, settings = {} as Partial<Settings>, user = {} as Partial<User> } = {},
): User {
  const u = addUser(store, name, { ageBand: 'student', ...user });
  addSettings(store, u.id, settings);
  store.students.insert({
    userId: u.id,
    firstName: name.split(' ')[0]!,
    country: 'Nigeria',
    examIds: ['waec', 'jamb'],
    parentName: parentEmail ? 'Ngozi Okafor' : null,
    parentEmail,
    parentPhone: null,
    consentNeeded: parentEmail !== null,
    consentNonce: null,
    consentSentAt: null,
    consentSends: 0,
    approvedAt: approved ? (u.onboardedAt ?? new Date('2026-12-01T08:00:00Z')) : null,
    createdAt: u.createdAt,
    tutorId: null,
    region: null,
    classId: null,
  });
  return u;
}

/**
 * A finished, final test for `forDate` (noon Lagos that day): `right` of `total` correct, its questions
 * taken from `subject` (a Repo subject name such as "Mathematics"), the first `right` answered correctly.
 */
export function addTest(
  store: Store,
  userId: string,
  forDate: string,
  right: number,
  total = 10,
  { subject = 'Mathematics', kind = 'daily' as 'daily' | 'extra', from = 1 } = {},
) {
  const at = new Date(`${forDate}T11:00:00Z`);
  const id = store.newId();
  store.quizzes.insert({
    id,
    userId,
    kind,
    forDate,
    durationSeconds: total * 60,
    total,
    createdAt: at,
    startedAt: at,
    submittedAt: at,
    correct: right,
    finalAt: at,
  });
  store.answers.insertMany(
    Array.from({ length: total }, (_, i) => ({
      quizId: id,
      userId,
      position: i + 1,
      questionId: `${subject}-${from + i}`,
      chosenKey: i < right ? 'x' : 'w',
      answerKey: 'x',
      correct: i < right,
      answeredAt: at,
    })),
  );
  return id;
}
