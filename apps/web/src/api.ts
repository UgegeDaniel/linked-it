import type { EmailSchedule, Rating } from '@linkedit/core';
import type { Mode, ThemeId } from './theme';

export interface Me {
  id: string;
  email: string;
  name: string;
  pictureUrl: string | null;
  /** An admin is also the default tutor. */
  role: 'learner' | 'admin' | 'tutor';
  ageBand: 'under13' | 'student' | 'adult' | null;
  onboarded: boolean;
  /** When the account was made, ISO time. */
  joinedAt: string;
  /** Years, from the saved date of birth; null when none was saved. */
  age: number | null;
  /** 'YYYY-MM-DD', when one was saved. */
  dateOfBirth: string | null;
  /** For 13 to 20 year olds: where their sign-up is. */
  student: { stage: 'details' | 'waiting' | 'open' } | null;
  /** The look saved to the account; null before set-up. */
  appearance: { theme: ThemeId; mode: Mode } | null;
}

export interface ParentDetails {
  name: string;
  email: string;
  phone?: string;
}

/** A student's sign-up as the server has it (S5). The approval link itself is never sent here. */
export interface StudentSignup {
  firstName: string;
  country: string;
  region: string | null;
  classId: string | null;
  examIds: string[];
  subjectIds: string[];
  parent: { name: string; email: string; phone: string | null } | null;
  consentNeeded: boolean;
  sentAt: string | null;
  expiresAt: string | null;
  approved: boolean;
  emailPreview: { to: string; subject: string; text: string } | null;
}

export interface ConsentRequest {
  status: 'pending' | 'approved';
  firstName: string;
  dateOfBirth: string | null;
  parentName: string | null;
  exams: string[];
  subjects: string[];
  questionsPerDay: number;
}

export interface Subject {
  id: string;
  name: string;
  shortName: string;
  blurb: string;
}

export interface QuizSummary {
  id: string;
  kind: 'daily' | 'practice' | 'extra';
  forDate: string;
  status: 'ready' | 'in_progress' | 'done';
  total: number;
  durationSeconds: number;
  percent: number | null;
  split: { subjectId: string; shortName: string; count: number }[];
  notes: { subjectId: string; subjectName: string; topicName: string; notes: string }[];
}

export interface TopicScore {
  topicId: string;
  topicName: string;
  percent: number;
  answered: number;
}

export type Grade = 'Distinction' | 'Merit' | 'Pass' | 'Not yet';

/** This week's project as the Today card shows it. Days run 0 = Monday to 5 = Saturday; Sunday is hand-in. */
export interface ProjectSummary {
  id: string;
  title: string;
  subjectName: string;
  /** 0 = Monday ... 6 = Sunday. */
  today: number;
  days: { planned: number; done: number }[];
  doneCount: number;
  total: number;
  behind: number;
  handedIn: boolean;
  score: number;
  grade: Grade;
}

export interface ProjectMilestone {
  index: number;
  task: string;
  commit: string;
  doneWhen: string;
  /** The day it's planned for, 0 = Monday ... 5 = Saturday. */
  day: number;
  done: boolean;
  spice: boolean;
}

export interface Project {
  id: string;
  title: string;
  subjectName: string;
  brief: string;
  weekStart: string;
  weekEnd: string;
  today: number;
  milestones: ProjectMilestone[];
  doneCount: number;
  total: number;
  behind: number;
  rubric: { points: number; name: string; description: string; auto: boolean; ticked: boolean }[];
  link: string | null;
  score: number;
  maxScore: number;
  grade: Grade;
  handedInAt: string | null;
  canHandIn: boolean;
}

export interface ProjectPage {
  project: Project | null;
  past: { id: string; title: string; subjectName: string; weekStart: string; handedIn: boolean; score: number; grade: Grade }[];
}

export interface Today {
  quiz: QuizSummary | null;
  streak: number;
  focus: TopicScore[];
  project: ProjectSummary | null;
  /** Not a test day: the learner chose their test days. */
  restDay: boolean;
}

export interface StartedQuiz {
  id: string;
  startedAt: string;
  durationSeconds: number;
  serverNow: string;
  questions: {
    position: number;
    chosenKey: string | null;
    subjectName: string;
    topicName: string;
    /** Where it comes from, as "WASSCE, 2009" or "LinkedIt, 2026" for our own; '' when the sheet doesn't say. */
    source: string;
    prompt: string;
    options: { key: string; text: string }[];
  }[];
}

export interface Results {
  id: string;
  kind: 'daily' | 'practice' | 'extra';
  forDate: string;
  /** A daily test taken after its day. */
  late: boolean;
  correct: number;
  total: number;
  percent: number;
  secondsTaken: number;
  durationSeconds: number;
  /** The average of the daily tests in the week before, or null. */
  lastWeekPercent: number | null;
  practiseNext: { shortName: string; topicName: string; correct: number; total: number }[];
  bySubject: { subjectId: string; shortName: string; correct: number; total: number }[];
  review: {
    position: number;
    shortName: string;
    topicName: string;
    prompt: string;
    correct: boolean;
    chosenKey: string | null;
    chosenText: string | null;
    answerKey: string;
    answerText: string;
    explanation: string;
  }[];
}

export type ProfileUpdate = 'class' | 'region' | 'exam';

/** A student's country, region, class and exams, as Settings › Profile edits them. */
export interface StudentProfile {
  country: string;
  region: string | null;
  classId: string | null;
  examIds: string[];
  /** What they must still add, or null. */
  profileUpdate: ProfileUpdate | null;
  /** Required subjects of their exams that they don't take. */
  missingRequired: string[];
}

export interface StudentToday {
  firstName: string;
  exams: string[];
  profileUpdate: ProfileUpdate | null;
  streak: number;
  test: QuizSummary | null;
  /** No test today: a weekend, when the test is on school days only. */
  dayOff: boolean;
  overdue: { date: string; weekday: string; quiz: QuizSummary | null }[];
  week: { done: number; of: number };
  average: number | null;
}

export type ExtraSource = 'weak' | 'new' | 'missed' | 'mixed';

// --- Tutors and changes to the daily test (S9, S10, T1 to T3, P3) ---

/** 'every', 'school' (Monday to Friday), or chosen weekdays such as 'mon,wed,fri,sat'. */
export type TestDays = string;

export interface TestSetup {
  questionsPerDay: number;
  focusSubjectIds: string[];
  testDays: TestDays;
  split: { subjectId: string; shortName: string; count: number }[];
}

export interface TestSubject {
  id: string;
  shortName: string;
}

export interface ChangeRequest {
  id: string;
  from: 'student' | 'parent';
  status: 'pending' | 'approved' | 'declined' | 'auto' | 'applied' | 'cancelled' | 'superseded';
  studentId: string;
  studentName: string;
  firstName: string;
  questionsPerDay: number;
  focus: TestSubject[];
  reason: string;
  createdAt: string;
  decidedAt: string | null;
  autoApplyAt: string | null;
  applied: { questionsPerDay: number; focusSubjectIds: string[]; testDays: TestDays; focus: TestSubject[] } | null;
}

export interface StudentTutor {
  tutor: { name: string; isDefault: boolean; verified: boolean; subjects: string[] };
  test: TestSetup;
  subjects: TestSubject[];
  request: ChangeRequest | null;
  parentChoiceUntil: string | null;
}

export interface TutorWeek {
  done: number;
  of: number;
  average: number | null;
}

export interface TutorHome {
  name: string;
  isDefault: boolean;
  verified: boolean;
  code: string | null;
  pending: ChangeRequest[];
  students: { id: string; name: string; pictureUrl: string | null; exams: string[]; week: TutorWeek; request: boolean; rating: Rating | null }[];
}

export interface TutorStudent {
  id: string;
  name: string;
  pictureUrl: string | null;
  exams: string[];
  week: TutorWeek;
  test: TestSetup;
  subjects: TestSubject[];
  hardTopics: { name: string; subject: string; percent: number; answered: number }[];
  request: ChangeRequest | null;
  parentChoiceUntil: string | null;
  minTestDays: number;
  emails: EmailSchedule;
  /** Under 18: the tutor sets their email times. */
  emailsEditable: boolean;
  hasParent: boolean;
}

export interface TestChange {
  questionsPerDay: number;
  focusSubjectIds: string[];
  testDays: TestDays;
}

export interface StudentHistory {
  month: string;
  testsThisMonth: number;
  average: number | null;
  extrasThisMonth: number;
  /** percent is null while a test closed at its deadline may still take answers made offline. */
  rows: { id: string; date: string; type: 'daily' | 'extra' | 'overdue'; what: string; percent: number | null; minutes: number }[];
}

/** An answer to send; `at` (server time) marks one chosen offline. */
export interface SentAnswer {
  position: number;
  key: string;
  at?: string;
}

export interface Progress {
  streak: number;
  accuracy: number | null;
  quizzesDone: number;
  projectsHandedIn: number;
  subjects: { id: string; shortName: string }[];
  trend: { date: string; percent: number; bySubject: Record<string, number> }[];
  focus: TopicScore[];
}

export interface Settings {
  questionsPerDay: number;
  morningReminder: boolean;
  eveningNudge: boolean;
  timeZone: string;
  theme: ThemeId;
  mode: Mode;
  subjects: { id: string; name: string; shortName: string }[];
  testDays: TestDays;
  minTestDays: number;
  emails: EmailSchedule;
  /** Who last set the email times: null while they're the defaults. */
  emailsSetBy: 'you' | 'tutor' | 'admin' | null;
  canEditTestDays: boolean;
  canEditEmails: boolean;
  /** A parent gets the weekly report. */
  parentReport: boolean;
}

export type AdminUserType = 'adult' | 'student' | 'tutor' | 'admin' | 'not set up';

export interface AdminOverview {
  users: Record<AdminUserType, number>;
  signUps7d: number;
  activeToday: number;
  active7d: number;
  tests7d: number;
  testsAll: number;
  averageScore7d: number | null;
  emails7d: { report: number; morning: number; evening: number };
}

export interface ReportDay {
  date: string;
  letter: string;
  score: number | null;
  state: 'done' | 'missed' | 'rest' | 'before';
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
  subjects: { name: string; percent: number | null; change: number | null }[];
  practise: { topic: string; subject: string } | null;
  tutorUpdates: string[];
}

export interface ReportWeek {
  from: string;
  done: number;
  of: number;
  average: number | null;
  subjects: { name: string; percent: number | null }[];
}

export interface StopInfo {
  kind: 'report' | 'morning' | 'evening';
  firstName: string;
  stopped: boolean;
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  type: AdminUserType;
  createdAt: string;
  lastSignInAt: string | null;
  lastSeenAt: string | null;
  lastDevice: string | null;
  lastPlace: string | null;
  groups: ('new' | 'active-today' | 'active-7d')[];
  testsTaken: number;
  /** Students only: their overall rating over the last 30 days. */
  rating: Rating | null;
}

export type ResultsRange = '30d' | 'all';

/** A student's results overall and by subject and topic, weakest first, against their pass marks. */
export interface SubjectResultsData {
  passMark: number;
  overall: { percent: number | null; answered: number; rating: Rating | null; testsPassed: number; testsTaken: number };
  subjects: {
    id: string;
    name: string;
    passMark: number;
    percent: number | null;
    answered: number;
    rating: Rating | null;
    topics: { name: string; percent: number | null; answered: number; passed: boolean }[];
  }[];
}

/** The pass marks set for a student; null where none is set, so the next one up applies. */
export interface PassMarksData {
  default: number;
  all: number | null;
  subjects: { id: string; name: string; passMark: number | null }[];
}

export interface PassMarksChange {
  all?: number | null;
  subjects?: Record<string, number | null>;
}

export interface AppConfig {
  minTestDays: number;
  passMark: number;
}

/** A finished test as the admin lists it. */
export interface AdminTestRow {
  id: string;
  userId: string;
  name: string;
  kind: 'daily' | 'practice' | 'extra';
  forDate: string;
  submittedAt: string;
  correct: number;
  total: number;
  percent: number;
  minutes: number;
  subjects: string[];
}

export interface AdminTest extends AdminTestRow {
  review: {
    position: number;
    shortName: string;
    topicName: string;
    prompt: string;
    correct: boolean;
    chosenKey: string | null;
    chosenText: string | null;
    answerText: string;
    explanation: string;
  }[];
}

export type AdminEmailKind = 'report' | 'morning' | 'evening';

export interface AdminUser extends AdminUserRow {
  role: 'learner' | 'admin' | 'tutor';
  ageBand: 'under13' | 'student' | 'adult' | null;
  dateOfBirth: string | null;
  onboardedAt: string | null;
  isSelf: boolean;
  hasTutorRow: boolean;
  student: {
    firstName: string;
    parentEmail: string | null;
    consentNeeded: boolean;
    approved: boolean;
    waitingForApproval: boolean;
    exams: string[];
    tutorName: string;
    tutorIsDefault: boolean;
  } | null;
  settings: { questionsPerDay: number; subjectIds: string[] } | null;
  testDays: TestDays | null;
  emails: EmailSchedule | null;
  minTestDays: number;
  /** Adults: their progress. Students: their test history. */
  progress: Progress | StudentHistory | null;
  signIns: { at: string; device: string; place: string }[];
  /** Their finished tests, newest first. */
  tests: AdminTestRow[];
}

export type AdminEdit = Partial<{
  admin: boolean;
  name: string;
  firstName: string;
  dateOfBirth: string;
  parentEmail: string;
  questionsPerDay: number;
  subjectIds: string[];
  testDays: TestDays;
  emails: EmailSchedule;
}>;

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos';
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function call<T>(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'request_failed');
  return data as T;
}

export async function getMe(): Promise<Me | null> {
  try {
    return await call<Me>('GET', '/api/me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export const api = {
  checkAge: (dateOfBirth: string) =>
    call<{ route: 'adult' | 'student' }>('POST', '/api/onboarding/age', { dateOfBirth, timeZone: localTimeZone() }),
  student: () => call<{ student: StudentSignup | null }>('GET', '/api/student'),
  studentDetails: (body: { country: string; region: string | null; classId: string; examIds: string[]; subjectIds: string[]; firstName: string; parent: ParentDetails | null; timeZone: string; theme?: ThemeId; mode?: Mode }) =>
    call<{ status: 'open' | 'waiting'; student?: StudentSignup }>('POST', '/api/student/details', body),
  resendConsent: (parent?: ParentDetails) => call<{ student: StudentSignup }>('POST', '/api/student/resend', parent ? { parent } : {}),
  restartStudent: () => call<{ ok: true }>('POST', '/api/student/restart', {}),
  consent: (token: string) => call<ConsentRequest>('GET', `/api/consent/${encodeURIComponent(token)}`),
  decide: (token: string, decision: 'approve' | 'reject') =>
    call<{ status: 'approved' | 'rejected' }>('POST', `/api/consent/${encodeURIComponent(token)}`, { decision }),
  subjects: () => call<Subject[]>('GET', '/api/subjects'),
  setup: (body: { subjectIds: string[]; questionsPerDay: number; morningReminder: boolean; eveningNudge: boolean; timeZone: string; theme?: ThemeId; mode?: Mode }) =>
    call<{ ok: true }>('POST', '/api/onboarding/setup', body),
  today: () => call<Today>('GET', '/api/today'),
  quiz: (id: string) => call<QuizSummary>('GET', `/api/quizzes/${id}`),
  start: (id: string) => call<StartedQuiz>('POST', `/api/quizzes/${id}/start`, {}),
  answer: (id: string, position: number, key: string) => call<{ ok: true }>('PUT', `/api/quizzes/${id}/answers/${position}`, { key }),
  submit: (id: string, answers: SentAnswer[], keepalive = false) => call<{ ok: true }>('POST', `/api/quizzes/${id}/submit`, { answers }, { keepalive }),
  results: (id: string) => call<Results>('GET', `/api/quizzes/${id}/results`),
  practice: (id: string) => call<QuizSummary>('POST', `/api/quizzes/${id}/practice`, {}),
  progress: () => call<Progress>('GET', '/api/progress'),
  studentToday: () => call<StudentToday>('GET', '/api/student/today'),
  studentProfile: () => call<StudentProfile>('GET', '/api/student/profile'),
  setStudentProfile: (body: { country: string; region: string | null; classId: string; examIds: string[] }) => call<StudentProfile>('PUT', '/api/student/profile', body),
  openOverdue: (date: string) => call<QuizSummary>('POST', `/api/student/overdue/${date}`, {}),
  extraTest: (counts: Record<string, number>, from: ExtraSource) => call<QuizSummary>('POST', '/api/student/extra', { counts, from }),
  studentHistory: () => call<StudentHistory>('GET', '/api/student/history'),
  project: () => call<ProjectPage>('GET', '/api/project'),
  setMilestone: (id: string, index: number, done: boolean) => call<Project>('PUT', `/api/project/${id}/milestones/${index}`, { done }),
  handIn: (id: string, link: string, ticked: string[]) => call<{ project: Project; post: string }>('POST', `/api/project/${id}/hand-in`, { link, ticked }),
  projectPost: (id: string) => call<{ project: Project; post: string }>('GET', `/api/project/${id}/post`),
  settings: () => call<Settings>('GET', '/api/settings'),
  updateSettings: (
    body: Partial<{
      subjectIds: string[];
      questionsPerDay: number;
      morningReminder: boolean;
      eveningNudge: boolean;
      theme: ThemeId;
      mode: Mode;
      testDays: TestDays;
      emails: EmailSchedule;
    }>,
  ) =>
    call<{ ok: true }>('PATCH', '/api/settings', body),
  deleteAccount: () => call<{ ok: true }>('DELETE', '/api/me'),
  adminOverview: () => call<AdminOverview>('GET', '/api/admin/overview'),
  adminUsers: () => call<{ users: AdminUserRow[] }>('GET', '/api/admin/users'),
  adminUser: (id: string) => call<AdminUser>('GET', `/api/admin/users/${encodeURIComponent(id)}`),
  adminTests: (range: 'week' | 'all') => call<{ tests: AdminTestRow[]; total: number; average: number | null }>('GET', `/api/admin/tests?range=${range}`),
  adminTest: (id: string) => call<AdminTest>('GET', `/api/admin/tests/${encodeURIComponent(id)}`),
  adminEmails: (kind: AdminEmailKind) =>
    call<{ sends: { userId: string; name: string; forDate: string; at: string }[] }>('GET', `/api/admin/emails/${kind}`),
  adminEditUser: (id: string, body: AdminEdit) => call<AdminUser>('PATCH', `/api/admin/users/${encodeURIComponent(id)}`, body),
  adminDeleteUser: (id: string) => call<{ ok: true }>('DELETE', `/api/admin/users/${encodeURIComponent(id)}`),
  tutorSignup: (body: { dateOfBirth: string; timeZone: string; fullName: string; phone: string; subjectIds: string[]; examIds: string[]; theme?: ThemeId; mode?: Mode }) =>
    call<{ ok: true }>('POST', '/api/tutor/signup', body),
  tutorHome: () => call<TutorHome>('GET', '/api/tutor/home'),
  tutorRequests: () => call<{ pending: ChangeRequest[]; recent: ChangeRequest[] }>('GET', '/api/tutor/requests'),
  tutorRequest: (id: string) =>
    call<{ request: ChangeRequest; now: TestSetup; subjects: TestSubject[]; parentChoiceUntil: string | null; minTestDays: number }>(
      'GET',
      `/api/tutor/requests/${encodeURIComponent(id)}`,
    ),
  decideRequest: (id: string, body: ({ decision: 'approve' } & TestChange) | { decision: 'decline' }) =>
    call<{ request: ChangeRequest }>('POST', `/api/tutor/requests/${encodeURIComponent(id)}`, body),
  tutorStudent: (id: string) => call<TutorStudent>('GET', `/api/tutor/students/${encodeURIComponent(id)}`),
  setStudentTest: (id: string, change: TestChange) => call<{ test: TestSetup }>('PUT', `/api/tutor/students/${encodeURIComponent(id)}/test`, change),
  myTutor: () => call<StudentTutor>('GET', '/api/student/tutor'),
  findTutor: (code: string) =>
    call<{ name: string; subjects: string[]; exams: string[]; verified: boolean }>('GET', `/api/tutors/${encodeURIComponent(code)}`),
  addTutor: (code: string) => call<StudentTutor>('POST', '/api/student/tutor', { code }),
  removeTutor: () => call<StudentTutor>('DELETE', '/api/student/tutor'),
  askForChange: (body: { questionsPerDay: number; focusSubjectIds: string[]; reason: string }) => call<StudentTutor>('POST', '/api/student/requests', body),
  cancelRequest: (id: string) => call<StudentTutor>('DELETE', `/api/student/requests/${encodeURIComponent(id)}`),
  parentPage: (token: string) =>
    call<{ firstName: string; tutorName: string; test: TestSetup; subjects: TestSubject[]; minTestDays: number }>('GET', `/api/parent/${encodeURIComponent(token)}`),
  parentChange: (token: string, body: { questionsPerDay: number; focusSubjectIds: string[]; note: string; testDays: TestDays }) =>
    call<{ test: TestSetup; tutorName: string }>('POST', `/api/parent/${encodeURIComponent(token)}`, body),
  report: (token: string) => call<{ report: WeeklyReport | null; history: ReportWeek[] }>('GET', `/api/report/${encodeURIComponent(token)}`),
  stopInfo: (token: string) => call<StopInfo>('GET', `/api/stop/${encodeURIComponent(token)}`),
  tutorSetEmails: (studentId: string, emails: EmailSchedule) =>
    call<{ emails: EmailSchedule }>('PUT', `/api/tutor/students/${encodeURIComponent(studentId)}/emails`, emails),
  adminConfig: () => call<AppConfig>('GET', '/api/admin/config'),
  adminSetConfig: (body: Partial<AppConfig>) => call<AppConfig>('PUT', '/api/admin/config', body),
  studentResults: (range: ResultsRange) => call<SubjectResultsData>('GET', `/api/student/results?range=${range}`),
  tutorStudentResults: (id: string, range: ResultsRange) =>
    call<SubjectResultsData>('GET', `/api/tutor/students/${encodeURIComponent(id)}/results?range=${range}`),
  tutorPassMarks: (id: string) => call<PassMarksData>('GET', `/api/tutor/students/${encodeURIComponent(id)}/pass-marks`),
  tutorSetPassMarks: (id: string, change: PassMarksChange) => call<PassMarksData>('PUT', `/api/tutor/students/${encodeURIComponent(id)}/pass-marks`, change),
  adminUserResults: (id: string, range: ResultsRange) => call<SubjectResultsData>('GET', `/api/admin/users/${encodeURIComponent(id)}/results?range=${range}`),
  adminPassMarks: (id: string) => call<PassMarksData>('GET', `/api/admin/users/${encodeURIComponent(id)}/pass-marks`),
  adminSetPassMarks: (id: string, change: PassMarksChange) => call<PassMarksData>('PUT', `/api/admin/users/${encodeURIComponent(id)}/pass-marks`, change),
  runDueEmails: () => call<{ sent: number; failed: number }>('POST', '/api/admin/emails/run', {}),
  stop: (token: string) => call<{ ok: true }>('POST', `/api/stop/${encodeURIComponent(token)}`, {}),
  logout: () => fetch('/auth/logout', { method: 'POST', credentials: 'include' }),
};
