import { randomUUID } from 'node:crypto';
import type { RowBlock, SheetClient } from './sheet-client.js';

// The app's data lives in a Google Sheet. The store loads it into memory, answers every read from
// memory, and writes each change through to the sheet in order. Changes to memory are synchronous,
// so a check-then-change in one tick cannot interleave with another request (one server only).

export type AgeBand = 'under13' | 'student' | 'adult';

export interface User {
  id: string;
  googleId: string;
  email: string;
  name: string;
  pictureUrl: string | null;
  /** An admin is also the default tutor: the tutor of every student who hasn't added their own. */
  role: 'learner' | 'admin' | 'tutor';
  ageBand: AgeBand | null;
  onboardedAt: Date | null;
  createdAt: Date;
  /** 'YYYY-MM-DD'. Kept for adults and students who signed up after it began being saved. */
  dateOfBirth: string | null;
  /** Raised at sign-out: session cookies carry the number they were made with, so older ones stop working. */
  sessionEpoch: number;
  /** The last Google sign-in. Not known for sign-ins before it began being kept. */
  lastSignInAt: Date | null;
  /** The last signed-in call to the app, kept to the hour. */
  lastSeenAt: Date | null;
}

/**
 * A scheduled email that went out (report, morning reminder, evening nudge), recorded once Gmail took it,
 * so a restart never sends it twice; or a parent's choice to stop the report (`report-stopped`).
 * `forDate` is the learner's local date. `key` is empty, except for `report-stopped`: a keyed hash of the
 * parent email it was stopped for, so a new parent starts getting the report again.
 */
export interface SendRecord {
  kind: 'report' | 'morning' | 'evening' | 'report-stopped';
  userId: string;
  forDate: string;
  key: string;
  at: Date;
}

/**
 * When someone's scheduled emails go out, once they (or their tutor, or the admin) changed the defaults.
 * Hours are local, 0 to 23. Days are 'every' or weekdays such as 'mon,tue'; `reportDay` is one weekday.
 */
export interface EmailTimes {
  userId: string;
  morningHour: number;
  morningDays: string;
  eveningHour: number;
  eveningDays: string;
  reportDay: string;
  reportHour: number;
  /** Who last changed them: the person's own user ID, their tutor's or an admin's. */
  setBy: string;
  setAt: Date;
}

/**
 * A student's pass mark, in percent, set by their tutor or an admin: for one subject, or for all
 * subjects when `subjectId` is ''. Without one, the admin's default applies.
 */
export interface PassMarkRow {
  studentId: string;
  subjectId: string;
  passMark: number;
  setBy: string;
  setAt: Date;
}

/** An app-wide setting the admin can change, such as `MinTestDays`. */
export interface ConfigRow {
  key: string;
  value: string;
}

/** A tutor changed a student's test directly (not through a request), for the Saturday report. */
export interface TestChange {
  id: string;
  studentId: string;
  /** The tutor's user id. */
  by: string;
  /** e.g. "40 questions on school days". */
  summary: string;
  at: Date;
}

/** One Google sign-in, for the admin view. Kept 90 days; never the IP address or raw browser text. */
export interface SignIn {
  id: string;
  userId: string;
  at: Date;
  /** e.g. "iPhone, Safari" or "Infinix X6833B, Chrome". */
  device: string;
  /** Approximate, from the network: e.g. "Lagos, Nigeria", or "Unknown". */
  place: string;
}

/** An admin's change to an account. Written only; not shown in the app. */
export interface AdminLogEntry {
  id: string;
  at: Date;
  adminId: string;
  userId: string;
  action: 'edit' | 'delete';
  /** JSON: for an edit, { field: [old, new] }; for a delete, { name, email }. */
  details: string;
}

export interface Settings {
  userId: string;
  questionsPerDay: number;
  subjectIds: string[];
  morningReminder: boolean;
  eveningNudge: boolean;
  timeZone: string;
  theme: ThemeId;
  mode: ThemeMode;
  /** Students: subjects with twice the share of the daily test ("more practice in"). */
  focusSubjectIds: string[];
  /** Students: a test every day, or on school days (Monday to Friday) only. */
  /** 'every', 'school' (Monday to Friday), or chosen weekdays such as 'mon,wed,fri,sat'. */
  testDays: string;
}

export const THEME_IDS = ['ember', 'royal', 'bordeaux', 'graphite', 'forest', 'midnight', 'sky', 'coastal', 'coffee', 'lavender', 'adire', 'contrast', 'paper'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export interface Quiz {
  id: string;
  userId: string;
  /** daily: the day's test; practice: an adult's missed questions again; extra: a student's own extra test. */
  kind: 'daily' | 'practice' | 'extra';
  /** The learner's calendar day, 'YYYY-MM-DD'. */
  forDate: string;
  durationSeconds: number;
  total: number;
  createdAt: Date;
  startedAt: Date | null;
  submittedAt: Date | null;
  correct: number | null;
  /**
   * When the quiz became final: no more answers are taken and its score can be shown. Set when the
   * learner submits it, or for one the server closed at its deadline, when answers made offline arrive,
   * the results are opened or the offline window ends.
   */
  finalAt: Date | null;
}

export interface Answer {
  quizId: string;
  userId: string;
  position: number;
  questionId: string;
  chosenKey: string | null;
  /** The right answer as it was when the quiz was marked. */
  answerKey: string | null;
  correct: boolean | null;
  answeredAt: Date | null;
}

/** A student's sign-up (S2–S5): exams, and the parent who approves under-18s. One per student. */
export interface Student {
  userId: string;
  firstName: string;
  country: string;
  examIds: string[];
  parentName: string | null;
  parentEmail: string | null;
  parentPhone: string | null;
  /** True for under-18s: the account stays closed until the parent approves. */
  consentNeeded: boolean;
  /** Changes with every approval email, so only the latest link works. */
  consentNonce: string | null;
  consentSentAt: Date | null;
  /** Approval emails sent, to limit resends. */
  consentSends: number;
  approvedAt: Date | null;
  createdAt: Date;
  /** UK nation, US state or Canadian province; null where the country has none, or not yet given. */
  region: string | null;
  /** Their class, as a catalogue class ID ("ss2", "year-11"); null until they give it. */
  classId: string | null;
  /** The tutor they added with a code; null means the default tutor (an admin). */
  tutorId: string | null;
}

/** A tutor's sign-up (T1). Verification is not checked yet: every tutor is verified at sign-up. */
export interface Tutor {
  userId: string;
  fullName: string;
  phone: string | null;
  subjectIds: string[];
  examIds: string[];
  /** What students type to add this tutor (S10). Unique. */
  code: string;
  verifiedAt: Date | null;
  createdAt: Date;
}

/**
 * A change to a student's daily test, asked for by the student (S9: their tutor decides, or it applies
 * on its own after 48 hours) or made by their parent (P3: it applies at once).
 */
export interface ChangeRequest {
  id: string;
  studentId: string;
  from: 'student' | 'parent';
  questionsPerDay: number;
  focusSubjectIds: string[];
  /** The student's "why" or the parent's note to the tutor. */
  reason: string;
  status: 'pending' | 'approved' | 'declined' | 'auto' | 'applied' | 'cancelled' | 'superseded';
  createdAt: Date;
  decidedAt: Date | null;
  /** Who decided: the tutor's user ID; empty when it applied on its own or came from a parent. */
  decidedBy: string | null;
  /** What was applied, which a tutor may have adjusted. */
  applied: { questionsPerDay: number; focusSubjectIds: string[]; testDays: string } | null;
}

/**
 * Approval emails sent and refused, kept apart from accounts so deleting one doesn't reset the limits.
 * `key` is a keyed hash of the address or Google account, never the address itself.
 */
export interface EmailLogEntry {
  /** tutor-added: the parent was told about a new tutor (keyed by the student), at most once a day. */
  kind: 'sent-to' | 'sent-by' | 'declined' | 'tutor-added';
  key: string;
  at: Date;
}

export interface WaitlistEntry {
  email: string;
  joinedOn: string;
}

export interface Subject {
  id: string;
  name: string;
  shortName: string;
  blurb: string;
  sortOrder: number;
}

export interface Question {
  id: string;
  subjectId: string;
  topicId: string;
  topicName: string;
  prompt: string;
  options: { key: string; text: string }[];
  answerKey: string;
  explanation: string;
  /** The study note for this question, from the Study Notes tab ('' if none). */
  note: string;
  /**
   * Where it comes from, as "WASSCE, 2009", from the Repo tab's optional Exam and Year columns: a real past
   * paper, or "LinkedIt, 2026" for questions we wrote. '' when either is missing or the year isn't a year.
   */
  source: string;
}

/** A project from the Projects tab. */
export interface ProjectSpec {
  id: string;
  subjectId: string;
  subjectName: string;
  title: string;
  brief: string;
  milestones: { task: string; commit: string; doneWhen: string }[];
  rubric: { points: number; name: string; description: string }[];
}

/** A learner's project for one week. `spec` is a copy taken when the week began, so edits to the sheet don't move ticks. */
export interface LearnerProject {
  id: string;
  userId: string;
  projectId: string;
  /** The Monday of the week, 'YYYY-MM-DD' in the learner's time zone. */
  weekStart: string;
  spec: ProjectSpec;
  /** Indexes of the milestones ticked done. */
  done: number[];
  /** Rubric items the learner ticked at hand-in. */
  ticked: string[];
  link: string | null;
  score: number | null;
  handedInAt: Date | null;
  createdAt: Date;
}

// --- Cell conversions ---

const str = (v: string | null | undefined) => v ?? '';
const date = (d: Date | null) => (d ? d.toISOString() : '');
const parseDate = (s: string) => (s ? new Date(s) : null);
const bool = (b: boolean | null) => (b === null ? '' : b ? 'TRUE' : 'FALSE');
const parseBool = (s: string) => (s === '' ? null : /^(true|yes|1)$/i.test(s));
const int = (n: number | null) => (n === null ? '' : String(n));
const parseInt10 = (s: string) => (s === '' ? null : Number.parseInt(s, 10));
function parseJson<T>(s: string, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

const WEEKDAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** A TestDays cell: a preset, or weekdays in week order; anything else (a hand edit, say) reads as every day. */
function testDaysCell(value: string): string {
  if (value === 'every' || value === 'school') return value;
  const days = value.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
  if (!days.length || days.some((d) => !WEEKDAY_ORDER.includes(d))) return 'every';
  return WEEKDAY_ORDER.filter((d) => days.includes(d)).join(',');
}

/** An hour written as 'HH:00'. */
const hourCell = (h: number) => `${String(h).padStart(2, '0')}:00`;
function parseHour(value: string, fallback: number): number {
  const h = Number(value.split(':')[0]);
  return Number.isInteger(h) && h >= 0 && h <= 23 && value.trim() !== '' ? h : fallback;
}

function oneOf<T extends string>(allowed: readonly T[], value: string, fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

interface TableSpec<T> {
  name: string;
  header: string[];
  toRow: (r: T) => string[];
  fromRow: (cell: (h: string) => string) => T;
}

export const APP_TABS = {
  users: {
    name: 'App Users',
    header: ['UserID', 'GoogleID', 'Email', 'Name', 'PictureURL', 'Role', 'AgeBand', 'OnboardedAt', 'CreatedAt', 'DateOfBirth', 'SessionEpoch', 'LastSignInAt', 'LastSeenAt'],
    toRow: (u) => [
      u.id,
      u.googleId,
      u.email,
      u.name,
      str(u.pictureUrl),
      u.role,
      str(u.ageBand),
      date(u.onboardedAt),
      date(u.createdAt),
      str(u.dateOfBirth),
      String(u.sessionEpoch),
      date(u.lastSignInAt),
      date(u.lastSeenAt),
    ],
    fromRow: (c) => ({
      id: c('UserID'),
      googleId: c('GoogleID'),
      email: c('Email'),
      name: c('Name'),
      pictureUrl: c('PictureURL') || null,
      role: oneOf(['learner', 'admin', 'tutor'] as const, c('Role'), 'learner'),
      ageBand: (c('AgeBand') || null) as AgeBand | null,
      onboardedAt: parseDate(c('OnboardedAt')),
      createdAt: parseDate(c('CreatedAt')) ?? new Date(0),
      dateOfBirth: /^\d{4}-\d{2}-\d{2}$/.test(c('DateOfBirth')) ? c('DateOfBirth') : null,
      sessionEpoch: parseInt10(c('SessionEpoch')) ?? 0,
      lastSignInAt: parseDate(c('LastSignInAt')),
      lastSeenAt: parseDate(c('LastSeenAt')),
    }),
  } satisfies TableSpec<User>,
  settings: {
    name: 'App Settings',
    header: ['UserID', 'QuestionsPerDay', 'SubjectIDs', 'MorningReminder', 'EveningNudge', 'TimeZone', 'Theme', 'Mode', 'FocusSubjectIDs', 'TestDays'],
    toRow: (s) => [
      s.userId,
      String(s.questionsPerDay),
      s.subjectIds.join(','),
      bool(s.morningReminder),
      bool(s.eveningNudge),
      s.timeZone,
      s.theme,
      s.mode,
      s.focusSubjectIds.join(','),
      s.testDays,
    ],
    fromRow: (c) => ({
      userId: c('UserID'),
      questionsPerDay: parseInt10(c('QuestionsPerDay')) ?? 10,
      subjectIds: c('SubjectIDs').split(',').filter(Boolean),
      morningReminder: parseBool(c('MorningReminder')) ?? true,
      eveningNudge: parseBool(c('EveningNudge')) ?? true,
      timeZone: c('TimeZone') || 'Africa/Lagos',
      theme: oneOf(THEME_IDS, c('Theme'), 'ember'),
      mode: oneOf(THEME_MODES, c('Mode'), 'light'),
      focusSubjectIds: c('FocusSubjectIDs').split(',').filter(Boolean),
      testDays: testDaysCell(c('TestDays')),
    }),
  } satisfies TableSpec<Settings>,
  quizzes: {
    name: 'App Quizzes',
    header: ['QuizID', 'UserID', 'Kind', 'ForDate', 'DurationSeconds', 'Total', 'CreatedAt', 'StartedAt', 'SubmittedAt', 'Correct', 'FinalAt'],
    toRow: (q) => [
      q.id,
      q.userId,
      q.kind,
      q.forDate,
      String(q.durationSeconds),
      String(q.total),
      date(q.createdAt),
      date(q.startedAt),
      date(q.submittedAt),
      int(q.correct),
      date(q.finalAt),
    ],
    fromRow: (c) => ({
      id: c('QuizID'),
      userId: c('UserID'),
      kind: oneOf(['daily', 'practice', 'extra'] as const, c('Kind'), 'daily'),
      forDate: c('ForDate'),
      durationSeconds: parseInt10(c('DurationSeconds')) ?? 0,
      total: parseInt10(c('Total')) ?? 0,
      createdAt: parseDate(c('CreatedAt')) ?? new Date(0),
      startedAt: parseDate(c('StartedAt')),
      submittedAt: parseDate(c('SubmittedAt')),
      correct: parseInt10(c('Correct')),
      finalAt: parseDate(c('FinalAt')),
    }),
  } satisfies TableSpec<Quiz>,
  answers: {
    name: 'App Answers',
    header: ['QuizID', 'UserID', 'Position', 'QuestionID', 'ChosenKey', 'AnswerKey', 'Correct', 'AnsweredAt'],
    toRow: (a) => [a.quizId, a.userId, String(a.position), a.questionId, str(a.chosenKey), str(a.answerKey), bool(a.correct), date(a.answeredAt)],
    fromRow: (c) => ({
      quizId: c('QuizID'),
      userId: c('UserID'),
      position: parseInt10(c('Position')) ?? 0,
      questionId: c('QuestionID'),
      chosenKey: c('ChosenKey') || null,
      answerKey: c('AnswerKey') || null,
      correct: parseBool(c('Correct')),
      answeredAt: parseDate(c('AnsweredAt')),
    }),
  } satisfies TableSpec<Answer>,
  projects: {
    name: 'App Projects',
    header: ['ID', 'UserID', 'ProjectID', 'WeekStart', 'Project', 'Done', 'Ticked', 'Link', 'Score', 'HandedInAt', 'CreatedAt'],
    toRow: (p) => [
      p.id,
      p.userId,
      p.projectId,
      p.weekStart,
      JSON.stringify(p.spec),
      p.done.join(','),
      JSON.stringify(p.ticked),
      str(p.link),
      int(p.score),
      date(p.handedInAt),
      date(p.createdAt),
    ],
    fromRow: (c) => ({
      id: c('ID'),
      userId: c('UserID'),
      projectId: c('ProjectID'),
      weekStart: c('WeekStart'),
      spec: parseJson<ProjectSpec>(c('Project'), { id: c('ProjectID'), subjectId: '', subjectName: '', title: c('ProjectID'), brief: '', milestones: [], rubric: [] }),
      done: c('Done') ? c('Done').split(',').map(Number).filter(Number.isInteger) : [],
      ticked: parseJson<string[]>(c('Ticked'), []),
      link: c('Link') || null,
      score: parseInt10(c('Score')),
      handedInAt: parseDate(c('HandedInAt')),
      createdAt: parseDate(c('CreatedAt')) ?? new Date(0),
    }),
  } satisfies TableSpec<LearnerProject>,
  students: {
    name: 'App Students',
    header: [
      'UserID',
      'FirstName',
      'Country',
      'Exams',
      'ParentName',
      'ParentEmail',
      'ParentPhone',
      'ConsentNeeded',
      'ConsentNonce',
      'ConsentSentAt',
      'ConsentSends',
      'ApprovedAt',
      'CreatedAt',
      'TutorID',
      'Region',
      'Class',
    ],
    toRow: (s) => [
      s.userId,
      s.firstName,
      s.country,
      s.examIds.join(','),
      str(s.parentName),
      str(s.parentEmail),
      str(s.parentPhone),
      bool(s.consentNeeded),
      str(s.consentNonce),
      date(s.consentSentAt),
      String(s.consentSends),
      date(s.approvedAt),
      date(s.createdAt),
      str(s.tutorId),
      str(s.region),
      str(s.classId),
    ],
    fromRow: (c) => ({
      userId: c('UserID'),
      firstName: c('FirstName'),
      country: c('Country'),
      examIds: c('Exams').split(',').filter(Boolean),
      parentName: c('ParentName') || null,
      parentEmail: c('ParentEmail') || null,
      parentPhone: c('ParentPhone') || null,
      consentNeeded: parseBool(c('ConsentNeeded')) ?? true,
      consentNonce: c('ConsentNonce') || null,
      consentSentAt: parseDate(c('ConsentSentAt')),
      consentSends: parseInt10(c('ConsentSends')) ?? 0,
      approvedAt: parseDate(c('ApprovedAt')),
      createdAt: parseDate(c('CreatedAt')) ?? new Date(0),
      tutorId: c('TutorID') || null,
      region: c('Region') || null,
      classId: c('Class') || null,
    }),
  } satisfies TableSpec<Student>,
  tutors: {
    name: 'App Tutors',
    header: ['UserID', 'FullName', 'Phone', 'SubjectIDs', 'ExamIDs', 'Code', 'VerifiedAt', 'CreatedAt'],
    toRow: (t) => [t.userId, t.fullName, str(t.phone), t.subjectIds.join(','), t.examIds.join(','), t.code, date(t.verifiedAt), date(t.createdAt)],
    fromRow: (c) => ({
      userId: c('UserID'),
      fullName: c('FullName'),
      phone: c('Phone') || null,
      subjectIds: c('SubjectIDs').split(',').filter(Boolean),
      examIds: c('ExamIDs').split(',').filter(Boolean),
      code: c('Code'),
      verifiedAt: parseDate(c('VerifiedAt')),
      createdAt: parseDate(c('CreatedAt')) ?? new Date(0),
    }),
  } satisfies TableSpec<Tutor>,
  requests: {
    name: 'App Requests',
    header: ['ID', 'StudentID', 'From', 'QuestionsPerDay', 'FocusSubjectIDs', 'Reason', 'Status', 'CreatedAt', 'DecidedAt', 'DecidedBy', 'Applied'],
    toRow: (r) => [
      r.id,
      r.studentId,
      r.from,
      String(r.questionsPerDay),
      r.focusSubjectIds.join(','),
      r.reason,
      r.status,
      date(r.createdAt),
      date(r.decidedAt),
      str(r.decidedBy),
      r.applied ? JSON.stringify(r.applied) : '',
    ],
    fromRow: (c) => ({
      id: c('ID'),
      studentId: c('StudentID'),
      from: oneOf(['student', 'parent'] as const, c('From'), 'student'),
      questionsPerDay: parseInt10(c('QuestionsPerDay')) ?? 0,
      focusSubjectIds: c('FocusSubjectIDs').split(',').filter(Boolean),
      reason: c('Reason'),
      status: oneOf(['pending', 'approved', 'declined', 'auto', 'applied', 'cancelled', 'superseded'] as const, c('Status'), 'cancelled'),
      createdAt: parseDate(c('CreatedAt')) ?? new Date(0),
      decidedAt: parseDate(c('DecidedAt')),
      decidedBy: c('DecidedBy') || null,
      applied: parseJson<ChangeRequest['applied']>(c('Applied'), null),
    }),
  } satisfies TableSpec<ChangeRequest>,
  emailLog: {
    name: 'App Email Log',
    header: ['Kind', 'Key', 'At'],
    toRow: (e) => [e.kind, e.key, date(e.at)],
    fromRow: (c) => ({ kind: c('Kind') as EmailLogEntry['kind'], key: c('Key'), at: parseDate(c('At')) ?? new Date(0) }),
  } satisfies TableSpec<EmailLogEntry>,
  waitlist: {
    name: 'App Waitlist',
    header: ['Email', 'JoinedOn'],
    toRow: (w) => [w.email, w.joinedOn],
    fromRow: (c) => ({ email: c('Email'), joinedOn: c('JoinedOn') }),
  } satisfies TableSpec<WaitlistEntry>,
  signIns: {
    name: 'App Sign-ins',
    header: ['ID', 'UserID', 'At', 'Device', 'Place'],
    toRow: (s) => [s.id, s.userId, date(s.at), s.device, s.place],
    fromRow: (c) => ({ id: c('ID'), userId: c('UserID'), at: parseDate(c('At')) ?? new Date(0), device: c('Device'), place: c('Place') }),
  } satisfies TableSpec<SignIn>,
  adminLog: {
    name: 'App Admin Log',
    header: ['ID', 'At', 'AdminID', 'UserID', 'Action', 'Details'],
    toRow: (e) => [e.id, date(e.at), e.adminId, e.userId, e.action, e.details],
    fromRow: (c) => ({
      id: c('ID'),
      at: parseDate(c('At')) ?? new Date(0),
      adminId: c('AdminID'),
      userId: c('UserID'),
      action: oneOf(['edit', 'delete'] as const, c('Action'), 'edit'),
      details: c('Details'),
    }),
  } satisfies TableSpec<AdminLogEntry>,
  sends: {
    name: 'App Sends',
    header: ['Kind', 'UserID', 'ForDate', 'Key', 'At'],
    toRow: (s) => [s.kind, s.userId, s.forDate, s.key, date(s.at)],
    fromRow: (c) => ({
      kind: oneOf(['report', 'morning', 'evening', 'report-stopped'] as const, c('Kind'), 'morning'),
      userId: c('UserID'),
      forDate: c('ForDate'),
      key: c('Key'),
      at: parseDate(c('At')) ?? new Date(0),
    }),
  } satisfies TableSpec<SendRecord>,
  testChanges: {
    name: 'App Test Changes',
    header: ['ID', 'StudentID', 'By', 'Summary', 'At'],
    toRow: (t) => [t.id, t.studentId, t.by, t.summary, date(t.at)],
    fromRow: (c) => ({ id: c('ID'), studentId: c('StudentID'), by: c('By'), summary: c('Summary'), at: parseDate(c('At')) ?? new Date(0) }),
  } satisfies TableSpec<TestChange>,
  emailTimes: {
    name: 'App Email Times',
    header: ['UserID', 'MorningTime', 'MorningDays', 'EveningTime', 'EveningDays', 'ReportDay', 'ReportTime', 'SetBy', 'SetAt'],
    toRow: (t) => [t.userId, hourCell(t.morningHour), t.morningDays, hourCell(t.eveningHour), t.eveningDays, t.reportDay, hourCell(t.reportHour), t.setBy, date(t.setAt)],
    fromRow: (c) => ({
      userId: c('UserID'),
      morningHour: parseHour(c('MorningTime'), 7),
      morningDays: testDaysCell(c('MorningDays')),
      eveningHour: parseHour(c('EveningTime'), 19),
      eveningDays: testDaysCell(c('EveningDays')),
      reportDay: WEEKDAY_ORDER.includes(c('ReportDay')) ? c('ReportDay') : 'sat',
      reportHour: parseHour(c('ReportTime'), 9),
      setBy: c('SetBy'),
      setAt: parseDate(c('SetAt')) ?? new Date(0),
    }),
  } satisfies TableSpec<EmailTimes>,
  passMarks: {
    name: 'App Pass Marks',
    header: ['StudentID', 'SubjectID', 'PassMark', 'SetBy', 'SetAt'],
    toRow: (m) => [m.studentId, m.subjectId, String(m.passMark), m.setBy, date(m.setAt)],
    fromRow: (c) => {
      const mark = Number.parseInt(c('PassMark'), 10);
      return {
        studentId: c('StudentID'),
        subjectId: c('SubjectID'),
        // A hand edit outside 1 to 100 reads as the default.
        passMark: mark >= 1 && mark <= 100 ? mark : 50,
        setBy: c('SetBy'),
        setAt: parseDate(c('SetAt')) ?? new Date(0),
      };
    },
  } satisfies TableSpec<PassMarkRow>,
  config: {
    name: 'App Config',
    header: ['Key', 'Value'],
    toRow: (r) => [r.key, r.value],
    fromRow: (c) => ({ key: c('Key'), value: c('Value') }),
  } satisfies TableSpec<ConfigRow>,
};

/**
 * One app tab. Memory is the source of truth: changes land in `rows` at once, and `sync` brings the
 * sheet in line with memory as it is when the sync runs. Row numbers are never worked out ahead of
 * time, and nothing is ever reloaded from the sheet after start-up.
 */
class Table<T> {
  rows: T[] = [];
  /** How many body rows the sheet may hold, blanks included: everything up to here is ours to overwrite. */
  private sheetRows = 0;
  /** The first `synced` records of `rows` are in the sheet at rows 2.. in this order. */
  private synced = 0;
  private changed = new Set<T>();
  /** Rewrite the whole body: after a removal, a failed write, or blank rows found at start-up. */
  private rewrite = false;

  constructor(
    private readonly spec: TableSpec<T>,
    private readonly client: SheetClient,
    private readonly schedule: () => void,
  ) {}

  get name() {
    return this.spec.name;
  }

  get inSync() {
    return !this.rewrite && this.changed.size === 0 && this.synced === this.rows.length;
  }

  load(raw: string[][]) {
    const [header = [], ...body] = raw;
    const idx = new Map(header.map((h, i) => [h.trim(), i]));
    const filled = body.filter((r) => r.some((c) => c !== ''));
    this.rows = filled.map((r) => this.spec.fromRow((h) => r[idx.get(h) ?? -1] ?? ''));
    this.sheetRows = body.length;
    this.synced = this.rows.length;
    this.changed.clear();
    // A blank row in the middle would shift positions; close the gap with one rewrite.
    this.rewrite = filled.length !== body.length;
    if (this.rewrite) this.schedule();
  }

  insert(rec: T) {
    this.rows.push(rec);
    this.schedule();
  }

  insertMany(recs: T[]) {
    if (!recs.length) return;
    this.rows.push(...recs);
    this.schedule();
  }

  /** Call after changing `rec` in place. */
  save(rec: T) {
    if (!this.rows.includes(rec)) throw new Error(`Not in ${this.spec.name}`);
    this.changed.add(rec);
    this.schedule();
  }

  remove(pred: (r: T) => boolean) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !pred(r));
    if (this.rows.length === before) return;
    this.rewrite = true;
    this.schedule();
  }

  /**
   * Writes what changed since the last sync in one request, which Google applies whole or not at all,
   * so a failure leaves the sheet as it was and the same changes are sent again. A full rewrite is one
   * request too: in parts, an interrupted rewrite would leave rows duplicated across the parts. Google
   * caps a request at about 10 MB, roughly 75,000 answer rows; well before then, move off the sheet.
   */
  async sync() {
    if (this.inSync) return;
    const width = this.spec.header.length;
    const rows = [...this.rows];
    const blocks: RowBlock[] = [];
    const wasRewrite = this.rewrite;
    const changed = [...this.changed];
    if (this.rewrite) {
      const body = rows.map(this.spec.toRow);
      // Old rows past the end are blanked over, never cleared first, so a failure can't empty the tab.
      while (body.length < this.sheetRows) body.push(Array<string>(width).fill(''));
      if (body.length) blocks.push({ row: 2, rows: body });
    } else {
      for (const rec of this.changed) {
        const i = rows.indexOf(rec);
        if (i !== -1 && i < this.synced) blocks.push({ row: i + 2, rows: [this.spec.toRow(rec)] });
      }
      if (rows.length > this.synced) blocks.push({ row: this.synced + 2, rows: rows.slice(this.synced).map(this.spec.toRow) });
    }
    // Changes made while the request is in flight are picked up by the next sync.
    this.changed.clear();
    this.rewrite = false;
    const reach = Math.max(this.sheetRows, rows.length);
    try {
      await this.client.write(this.spec.name, blocks);
      this.sheetRows = reach;
      this.synced = rows.length;
      // A removal during the request moved rows: `rows` is no longer what the sheet holds.
      if (this.rows.length < rows.length || this.rows.some((r, i) => i < rows.length && r !== rows[i])) this.rewrite = true;
    } catch (err) {
      // Send the same changes again next time. Rows past the end may have landed, so later rewrites
      // blank up to `reach`; a removal made meanwhile has already set `rewrite`.
      this.sheetRows = reach;
      for (const rec of changed) this.changed.add(rec);
      if (wasRewrite) this.rewrite = true;
      throw err;
    }
  }
}

// --- Content: the Repo and Study Notes tabs, which people edit by hand ---

const SHORT_NAMES: Record<string, string> = {
  'data analysis': 'Data',
  'web development': 'Web Dev',
  'full stack web development': 'Web Dev',
  'credit risk analysis': 'Credit Risk',
  'credit risk': 'Credit Risk',
  // Students' exam subjects: the same short names as EXAM_SUBJECTS in @linkedit/core.
  'english language': 'English',
  mathematics: 'Maths',
  'literature in english': 'Literature',
  'further mathematics': 'Further Maths',
  'civic education': 'Civic Ed',
  'agricultural science': 'Agric Science',
  'english literature': 'Literature',
  'computer science': 'Computing',
};

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export interface Content {
  subjects: Subject[];
  questions: Question[];
  /** Active rows of the Projects tab whose subject matches a question subject. */
  projects: ProjectSpec[];
  /** Rows skipped, with the reason, so a person can fix the sheet. */
  skipped: { row: number; reason: string }[];
}

/**
 * Reads the Projects tab. Milestones are lines of "task | commit message | done when"; rubric lines are
 * "points | name | description". A project's subject is matched to a question subject by name, or by
 * short name ("Full Stack Web Development" and "Web Development" are both Web Dev).
 */
export function parseProjects(rows: string[][], subjects: Subject[], skipped: Content['skipped'] = []): ProjectSpec[] {
  const [header = [], ...body] = rows;
  const col = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]));
  const get = (r: string[], h: string) => (r[col.get(h.toLowerCase()) ?? -1] ?? '').trim();
  const cells = (line: string) => line.split('|').map((c) => c.trim());
  const out: ProjectSpec[] = [];
  body.forEach((r, i) => {
    const row = i + 2;
    if (!/^active$/i.test(get(r, 'Status'))) return;
    const id = get(r, 'ProjectID');
    const subjectName = get(r, 'Subject');
    const subject =
      subjects.find((s) => s.id === slug(subjectName)) ??
      subjects.find((s) => s.shortName === (SHORT_NAMES[subjectName.toLowerCase()] ?? subjectName));
    if (!id || !subject) return skipped.push({ row, reason: `Projects: ${id || 'a project'} has no matching question subject` });
    const milestones = get(r, 'Milestones')
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => {
        const [task = '', commit = '', doneWhen = ''] = cells(l);
        return { task, commit, doneWhen };
      });
    const rubric = get(r, 'Rubric')
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => {
        const [points = '0', name = '', description = ''] = cells(l);
        return { points: Number.parseInt(points, 10) || 0, name, description };
      })
      .filter((x) => x.name && x.points > 0);
    if (!milestones.length || !rubric.length) return skipped.push({ row, reason: `Projects: ${id} has no milestones or rubric` });
    out.push({ id, subjectId: subject.id, subjectName: subject.name, title: get(r, 'Title') || id, brief: get(r, 'Brief'), milestones, rubric });
  });
  return out;
}

/** "WASSCE, 2009" from the Exam and Year cells, or '' unless both are there and the year is four digits. */
function sourceOf(exam: string, year: string): string {
  const e = exam.trim();
  const y = year.trim();
  return e && /^\d{4}$/.test(y) ? `${e}, ${y}` : '';
}

/** Reads the question bank. Only rows with Status 'Active' and a Correct Answer matching an option are used. */
export function parseContent(repo: string[][], notes: string[][]): Content {
  const [header = [], ...body] = repo;
  const col = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]));
  const get = (r: string[], h: string) => (r[col.get(h.toLowerCase()) ?? -1] ?? '').trim();

  const noteByPrompt = new Map<string, string>();
  for (const r of notes.slice(1)) if (r[0]?.trim() && r[1]?.trim()) noteByPrompt.set(r[0].trim(), r[1].trim());

  const subjects = new Map<string, Subject & { topics: Set<string> }>();
  const questions: Question[] = [];
  const skipped: Content['skipped'] = [];
  const seen = new Set<string>();

  body.forEach((r, i) => {
    const row = i + 2;
    const prompt = get(r, 'Question');
    if (!prompt) return;
    if (!/^active$/i.test(get(r, 'Status'))) return;
    const subjectName = get(r, 'Subject');
    const id = get(r, 'QuestionID');
    if (!subjectName || !id) return skipped.push({ row, reason: 'missing Subject or QuestionID' });
    if (seen.has(id)) return skipped.push({ row, reason: `QuestionID ${id} is used twice` });
    const options = ['A', 'B', 'C', 'D'].map((key) => ({ key, text: get(r, `Option ${key}`) })).filter((o) => o.text);
    const correct = get(r, 'Correct Answer');
    const answer = options.find((o) => o.text === correct) ?? options.find((o) => o.key === correct.toUpperCase());
    if (options.length < 2 || !answer) return skipped.push({ row, reason: 'Correct Answer does not match any option' });

    const subjectId = slug(subjectName);
    const topicName = get(r, 'Topic') || 'General';
    if (!subjects.has(subjectId)) {
      subjects.set(subjectId, {
        id: subjectId,
        name: subjectName,
        shortName: SHORT_NAMES[subjectName.toLowerCase()] ?? subjectName,
        blurb: '',
        sortOrder: subjects.size,
        topics: new Set(),
      });
    }
    subjects.get(subjectId)!.topics.add(topicName);
    seen.add(id);
    questions.push({
      id,
      subjectId,
      topicId: `${subjectId}/${slug(topicName)}`,
      topicName,
      prompt,
      options,
      answerKey: answer.key,
      explanation: get(r, 'Explanation'),
      note: noteByPrompt.get(prompt) ?? '',
      source: sourceOf(get(r, 'Exam'), get(r, 'Year')),
    });
  });

  return {
    subjects: [...subjects.values()].map(({ topics, ...s }) => ({ ...s, blurb: [...topics].slice(0, 4).join(', ') })),
    questions,
    projects: [],
    skipped,
  };
}

export interface StoreOptions {
  /** How often to re-read the Repo and Study Notes tabs. */
  contentRefreshMs?: number;
  /** Least time between two writes to the sheet (default 1000), to stay inside Google's quota of 60 writes a minute. */
  minWriteGapMs?: number;
  log?: { info: (msg: string) => void; error: (msg: string) => void };
}

export class Store {
  readonly users: Table<User>;
  readonly settings: Table<Settings>;
  readonly quizzes: Table<Quiz>;
  readonly answers: Table<Answer>;
  readonly projects: Table<LearnerProject>;
  readonly students: Table<Student>;
  readonly tutors: Table<Tutor>;
  readonly requests: Table<ChangeRequest>;
  readonly emailLog: Table<EmailLogEntry>;
  readonly waitlist: Table<WaitlistEntry>;
  readonly signIns: Table<SignIn>;
  readonly adminLog: Table<AdminLogEntry>;
  readonly sends: Table<SendRecord>;
  readonly testChanges: Table<TestChange>;
  readonly emailTimes: Table<EmailTimes>;
  readonly passMarks: Table<PassMarkRow>;
  readonly config: Table<ConfigRow>;
  content: Content = { subjects: [], questions: [], projects: [], skipped: [] };

  private queue: Promise<void> = Promise.resolve();
  private queued = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;
  private readonly log: NonNullable<StoreOptions['log']>;
  private readonly tables: Table<unknown>[];

  constructor(
    private readonly client: SheetClient,
    private readonly options: StoreOptions = {},
  ) {
    this.log = options.log ?? { info: () => {}, error: (m) => console.error(m) };
    const schedule = () => this.schedule();
    this.users = new Table(APP_TABS.users, client, schedule);
    this.settings = new Table(APP_TABS.settings, client, schedule);
    this.quizzes = new Table(APP_TABS.quizzes, client, schedule);
    this.answers = new Table(APP_TABS.answers, client, schedule);
    this.projects = new Table(APP_TABS.projects, client, schedule);
    this.students = new Table(APP_TABS.students, client, schedule);
    this.tutors = new Table(APP_TABS.tutors, client, schedule);
    this.requests = new Table(APP_TABS.requests, client, schedule);
    this.emailLog = new Table(APP_TABS.emailLog, client, schedule);
    this.waitlist = new Table(APP_TABS.waitlist, client, schedule);
    this.signIns = new Table(APP_TABS.signIns, client, schedule);
    this.adminLog = new Table(APP_TABS.adminLog, client, schedule);
    this.sends = new Table(APP_TABS.sends, client, schedule);
    this.testChanges = new Table(APP_TABS.testChanges, client, schedule);
    this.emailTimes = new Table(APP_TABS.emailTimes, client, schedule);
    this.passMarks = new Table(APP_TABS.passMarks, client, schedule);
    this.config = new Table(APP_TABS.config, client, schedule);
    this.tables = [
      this.users,
      this.settings,
      this.quizzes,
      this.answers,
      this.projects,
      this.students,
      this.tutors,
      this.requests,
      this.emailLog,
      this.waitlist,
      this.signIns,
      this.adminLog,
      this.sends,
      this.testChanges,
      this.emailTimes,
      this.passMarks,
      this.config,
    ] as Table<unknown>[];
  }

  /** Queues one sync of every table. Changes made in the same tick share it. */
  private schedule() {
    if (this.queued) return;
    this.queued = true;
    this.queue = this.queue.then(() => {
      this.queued = false;
      return this.syncAll();
    });
  }

  /**
   * Brings each tab in line with memory: a few passes per tab, so a busy tab can't hold up the others.
   * Passes are spaced out to stay inside Google's write quota. After 3 failures in a row a tab waits 30 seconds.
   */
  private async syncAll() {
    for (const table of this.tables) {
      let failures = 0;
      for (let pass = 0; pass < 3 && !table.inSync; pass++) {
        await this.spaceOut();
        try {
          await table.sync();
          failures = 0;
        } catch (err) {
          failures += 1;
          if (failures >= 3) {
            this.log.error(`Sheet write to ${table.name} failed: ${(err as Error).message}. Will try again in 30s.`);
            this.retryLater();
            break;
          }
          await new Promise((r) => setTimeout(r, 250 * 2 ** failures));
        }
      }
    }
    if (!this.inSync && !this.retryTimer) this.schedule();
  }

  private lastWrite = 0;

  private async spaceOut() {
    const wait = this.lastWrite + (this.options.minWriteGapMs ?? 1000) - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.lastWrite = Date.now();
  }

  private retryLater() {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.schedule();
    }, 30_000);
    this.retryTimer.unref();
  }

  /** True when every change in memory is in the sheet. */
  get inSync() {
    return this.tables.every((t) => t.inSync);
  }

  /** Creates any missing app tab, then loads everything. */
  async open() {
    const existing = new Set(await this.client.tabs());
    for (const spec of Object.values(APP_TABS)) {
      if (!existing.has(spec.name)) await this.client.addTab(spec.name, spec.header);
    }
    await this.loadAppTabs();
    await this.refreshContent();
    if (this.options.contentRefreshMs) {
      this.timer = setInterval(() => void this.refreshContent().catch((e) => this.log.error(`Content refresh failed: ${e.message}`)), this.options.contentRefreshMs);
      this.timer.unref();
    }
  }

  private async loadAppTabs() {
    const specs = [
      APP_TABS.users,
      APP_TABS.settings,
      APP_TABS.quizzes,
      APP_TABS.answers,
      APP_TABS.projects,
      APP_TABS.students,
      APP_TABS.tutors,
      APP_TABS.requests,
      APP_TABS.emailLog,
      APP_TABS.waitlist,
      APP_TABS.signIns,
      APP_TABS.adminLog,
      APP_TABS.sends,
      APP_TABS.testChanges,
      APP_TABS.emailTimes,
      APP_TABS.passMarks,
      APP_TABS.config,
    ];
    const raws = await Promise.all(specs.map((t) => this.client.read(t.name)));
    for (const [i, spec] of specs.entries()) await this.upgradeHeader(spec, raws[i]!);
    const [u, s, q, a, p, st, tu, rq, e, w, si, al, se, tc, et, pm, cf] = raws;
    this.users.load(u!);
    this.settings.load(s!);
    this.quizzes.load(q!);
    this.answers.load(a!);
    this.projects.load(p!);
    this.students.load(st!);
    this.tutors.load(tu!);
    this.requests.load(rq!);
    this.emailLog.load(e!);
    this.waitlist.load(w!);
    this.signIns.load(si!);
    this.adminLog.load(al!);
    this.sends.load(se!);
    this.testChanges.load(tc!);
    this.emailTimes.load(et!);
    this.passMarks.load(pm!);
    this.config.load(cf!);
  }

  /**
   * Rows are written by column position, so a tab's header must match ours. A tab made by an older
   * version may lack columns added since at the end: add them (the rows' cells there are blank, which
   * read as the defaults). Anything else would put values under the wrong headings, so refuse to start.
   */
  private async upgradeHeader(spec: { name: string; header: string[] }, raw: string[][]) {
    const have = (raw[0] ?? []).map((h) => h.trim());
    while (have.length && have[have.length - 1] === '') have.pop();
    if (have.length === spec.header.length && have.every((h, i) => h === spec.header[i])) return;
    if (have.length < spec.header.length && have.every((h, i) => h === spec.header[i])) {
      await this.client.write(spec.name, [{ row: 1, rows: [spec.header] }]);
      raw[0] = [...spec.header];
      this.log.info(`${spec.name}: added columns ${spec.header.slice(have.length).join(', ')}`);
      return;
    }
    throw new Error(`The ${spec.name} tab's header doesn't match: expected ${spec.header.join(', ')}`);
  }

  async refreshContent() {
    const tabs = new Set(await this.client.tabs());
    const repo = tabs.has('Repo') ? await this.client.read('Repo') : [];
    const notes = tabs.has('Study Notes') ? await this.client.read('Study Notes') : [];
    const projects = tabs.has('Projects') ? await this.client.read('Projects') : [];
    const content = parseContent(repo, notes);
    content.projects = parseProjects(projects, content.subjects, content.skipped);
    this.content = content;
    for (const s of this.content.skipped) this.log.info(`Repo row ${s.row} skipped: ${s.reason}`);
  }

  /** Resolves when the writes queued so far have run (check `inSync` to know they all succeeded). */
  async flush(): Promise<void> {
    let q;
    do {
      q = this.queue;
      await q;
    } while (q !== this.queue);
  }

  /** Stops timers and tries once more to write anything not yet in the sheet. */
  async close() {
    if (this.timer) clearInterval(this.timer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.schedule();
    await this.flush();
    if (!this.inSync) this.log.error('Some changes could not be written to the sheet before shutting down.');
  }

  newId(): string {
    return randomUUID();
  }

  question(id: string): Question | undefined {
    return this.content.questions.find((q) => q.id === id);
  }

  subject(id: string): Subject | undefined {
    return this.content.subjects.find((s) => s.id === id);
  }
}
