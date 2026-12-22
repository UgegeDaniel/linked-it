import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

// The student's daily test (S6–S8), overdue and extra tests (S12) and history (S11).

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});

const REPO_HEADER = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Subject', 'Explanation', 'Topic', 'QuestionID', 'Status'];
const row = (subject: string, topic: string, n: number) => [`${subject} question ${n}`, 'w', 'x', 'y', 'z', 'x', subject, 'Because x.', topic, `${subject}-${n}`, 'Active'];
const REPO = [
  REPO_HEADER,
  ...Array.from({ length: 12 }, (_, i) => row('Mathematics', i < 6 ? 'Algebra' : 'Geometry', i + 1)),
  ...Array.from({ length: 12 }, (_, i) => row('Physics', 'Motion', i + 1)),
  ...Array.from({ length: 3 }, (_, i) => row('Data Analysis', 'SQL', i + 1)),
];

// Thursday 17 December 2026, 10:00 in Lagos; the week began on Monday the 14th.
const THURSDAY = new Date('2026-12-17T09:00:00Z');

describe('student daily test', () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(THURSDAY);
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    app = buildApp(config, store);
    await app.ready();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function user(ageBand: 'student' | 'adult', openedOn = '2026-12-14T08:00:00Z', questionsPerDay = 10) {
    const id = store.newId();
    store.users.insert({
      id,
      googleId: `g-${id}`,
      email: `${id}@example.test`,
      name: 'Tobi Okafor',
      pictureUrl: null,
      role: 'learner',
      ageBand,
      onboardedAt: new Date(openedOn),
      createdAt: new Date(openedOn),
      dateOfBirth: null,
      sessionEpoch: 0,
      lastSignInAt: null,
      lastSeenAt: null,
    });
    store.settings.insert({
      userId: id,
      subjectIds: ageBand === 'student' ? ['mathematics', 'physics'] : ['data-analysis'],
      questionsPerDay,
      morningReminder: false,
      eveningNudge: false,
      timeZone: 'Africa/Lagos',
      theme: 'ember',
      mode: 'light',
      focusSubjectIds: [],
      testDays: 'every',
    });
    if (ageBand === 'student')
      store.students.insert({
        userId: id,
        firstName: 'Tobi',
        country: 'Nigeria',
        examIds: ['waec', 'jamb'],
        parentName: null,
        parentEmail: null,
        parentPhone: null,
        consentNeeded: false,
        consentNonce: null,
        consentSentAt: null,
        consentSends: 0,
        tutorId: null,
        region: null,
        classId: null,
        approvedAt: new Date(openedOn),
        createdAt: new Date(openedOn),
      });
    const cookie = `sid=${app.signCookie(`${id}:0`)}`;
    const call = (method: 'GET' | 'POST' | 'PUT', path: string, payload?: object) => app.inject({ method, url: path, headers: { cookie }, ...(payload ? { payload } : {}) });
    return { id, call };
  }

  /** Starts a test and answers every question `x` (right) or `w` (wrong), then submits it. */
  async function takeTest(u: ReturnType<typeof user>, quizId: string, right: (position: number) => boolean = () => true) {
    const started = (await u.call('POST', `/api/quizzes/${quizId}/start`)).json();
    const answers = started.questions.map((q: { position: number }) => ({ position: q.position, key: right(q.position) ? 'B' : 'A' }));
    expect((await u.call('POST', `/api/quizzes/${quizId}/submit`, { answers })).statusCode).toBe(200);
    return started;
  }

  it('keeps exam subjects out of the adult subject list and student screens away from adults', async () => {
    const adult = user('adult');
    const subjects = (await adult.call('GET', '/api/subjects')).json().map((s: { id: string }) => s.id);
    expect(subjects).toEqual(['data-analysis']);
    expect((await adult.call('GET', '/api/student/today')).statusCode).toBe(403);
    const student = user('student');
    expect((await student.call('GET', '/api/today')).statusCode).toBe(403);
  });

  it("makes today's test from the student's subjects, marks it and lists it in history", async () => {
    const u = user('student');
    const today = (await u.call('GET', '/api/student/today')).json();
    expect(today.firstName).toBe('Tobi');
    expect(today.exams).toEqual(['WAEC', 'JAMB']);
    expect(today.test).toMatchObject({ kind: 'daily', forDate: '2026-12-17', total: 10, status: 'ready' });
    expect(today.test.split.map((s: { shortName: string; count: number }) => [s.shortName, s.count])).toEqual([
      ['Maths', 5],
      ['Physics', 5],
    ]);
    // Monday to Wednesday were missed since the account opened on Monday.
    expect(today.overdue.map((d: { date: string }) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
    expect(today.overdue[0].weekday).toBe('Monday');

    await takeTest(u, today.test.id, (p) => p !== 1);
    const results = (await u.call('GET', `/api/quizzes/${today.test.id}/results`)).json();
    expect(results).toMatchObject({ correct: 9, total: 10, late: false, lastWeekPercent: null });
    expect(results.review[0].topicName).toBeTruthy();

    const after = (await u.call('GET', '/api/student/today')).json();
    expect(after.week).toEqual({ done: 1, of: 7 });
    expect(after.average).toBe(90);
    expect(after.streak).toBe(1);

    const history = (await u.call('GET', '/api/student/history')).json();
    expect(history).toMatchObject({ month: 'December', testsThisMonth: 1, average: 90, extrasThisMonth: 0 });
    expect(history.rows[0]).toMatchObject({ type: 'daily', date: '2026-12-17', what: '10 questions, Maths and Physics', percent: 90 });
  });

  it('lets a student take an overdue test from earlier this week, and only then', async () => {
    const u = user('student');
    expect((await u.call('POST', '/api/student/overdue/2026-12-13')).json()).toEqual({ error: 'expired' }); // last week
    expect((await u.call('POST', '/api/student/overdue/2026-12-17')).statusCode).toBe(409); // today is not overdue
    const quiz = (await u.call('POST', '/api/student/overdue/2026-12-15')).json();
    expect(quiz).toMatchObject({ kind: 'daily', forDate: '2026-12-15', total: 10 });
    // Opening it again gives the same test.
    expect((await u.call('POST', '/api/student/overdue/2026-12-15')).json().id).toBe(quiz.id);

    await takeTest(u, quiz.id);
    expect((await u.call('GET', `/api/quizzes/${quiz.id}/results`)).json().late).toBe(true);
    const today = (await u.call('GET', '/api/student/today')).json();
    expect(today.overdue.map((d: { date: string }) => d.date)).toEqual(['2026-12-14', '2026-12-16']);
    const history = (await u.call('GET', '/api/student/history')).json();
    expect(history.rows[0]).toMatchObject({ type: 'overdue', date: '2026-12-17', what: 'Tuesday’s test, done late' });
  });

  it('does not count days before the account opened as overdue', async () => {
    const u = user('student', '2026-12-16T15:00:00Z');
    expect((await u.call('GET', '/api/student/today')).json().overdue.map((d: { date: string }) => d.date)).toEqual(['2026-12-16']);
  });

  it('still keeps an adult from taking a missed day late', async () => {
    const adult = user('adult', '2026-12-14T08:00:00Z', 3);
    const wednesday = (await adult.call('GET', '/api/today')).json().quiz.id as string;
    store.quizzes.rows.find((q) => q.id === wednesday)!.forDate = '2026-12-16';
    expect((await adult.call('POST', `/api/quizzes/${wednesday}/start`)).json()).toEqual({ error: 'expired' });
  });

  it('makes extra tests to the chosen counts and kind', async () => {
    const u = user('student');
    const extra = (await u.call('POST', '/api/student/extra', { counts: { mathematics: 5, physics: 0 }, from: 'new' })).json();
    expect(extra).toMatchObject({ kind: 'extra', total: 5, durationSeconds: 300 });
    expect(extra.split).toEqual([{ subjectId: 'mathematics', shortName: 'Maths', count: 5 }]);

    expect((await u.call('POST', '/api/student/extra', { counts: { mathematics: 7 }, from: 'new' })).json()).toEqual({ error: 'bad_count' });
    expect((await u.call('POST', '/api/student/extra', { counts: { mathematics: 35, physics: 30 }, from: 'new' })).json()).toEqual({ error: 'bad_count' });
    expect((await u.call('POST', '/api/student/extra', { counts: { 'data-analysis': 5 }, from: 'new' })).json()).toEqual({ error: 'unknown_subject' });
    expect((await u.call('POST', '/api/student/extra', { counts: {}, from: 'mixed' })).json()).toEqual({ error: 'bad_count' });
    expect((await u.call('POST', '/api/student/extra', { counts: { physics: 5 }, from: 'missed' })).json()).toEqual({ error: 'nothing_missed' });

    // Get two maths questions wrong in the extra test: "missed" then picks exactly those.
    const started = await takeTest(u, extra.id, (p) => p > 2);
    const wrong = started.questions.filter((q: { position: number }) => q.position <= 2).map((q: { prompt: string }) => q.prompt);
    const missed = (await u.call('POST', '/api/student/extra', { counts: { mathematics: 10 }, from: 'missed' })).json();
    expect(missed.total).toBe(2);
    const again = (await u.call('POST', `/api/quizzes/${missed.id}/start`)).json();
    expect(again.questions.map((q: { prompt: string }) => q.prompt).sort()).toEqual(wrong.sort());

    const history = (await u.call('GET', '/api/student/history')).json();
    expect(history.extrasThisMonth).toBe(1);
    expect(history.rows[0]).toMatchObject({ type: 'extra', what: '5 questions, Maths', percent: 60 });
  });

  /** An extra test started now, with five physics questions; returns its id and start time. */
  async function startedExtra(u: ReturnType<typeof user>) {
    const quiz = (await u.call('POST', '/api/student/extra', { counts: { physics: 5 }, from: 'mixed' })).json();
    const started = (await u.call('POST', `/api/quizzes/${quiz.id}/start`)).json();
    return { id: quiz.id as string, startedAt: new Date(started.startedAt).getTime() };
  }

  it('takes answers made offline once, for a test the server closed at its deadline, and hides the score until then', async () => {
    const u = user('student');
    const { id, startedAt } = await startedExtra(u);
    const inTime = new Date(startedAt + 60_000).toISOString();

    // The timer runs out with no signal: the server closes the test, but its score isn't shown yet.
    vi.setSystemTime(new Date(startedAt + 6 * 60_000));
    expect((await u.call('GET', `/api/quizzes/${id}`)).json()).toMatchObject({ status: 'done', percent: null });
    expect((await u.call('GET', '/api/student/history')).json().rows[0].percent).toBeNull();
    // Nor are its answer keys, which would let the late answers be copied in.
    const exported = (await u.call('GET', '/api/me/export')).json();
    const keys = exported.quizzes.find((q: { id: string }) => q.id === id).answers.map((a: { answerKey: string | null }) => a.answerKey);
    expect(keys.every((k: string | null) => k === null)).toBe(true);

    // Back online half an hour later: answers chosen in time count; one stamped after the deadline doesn't.
    vi.setSystemTime(new Date(startedAt + 35 * 60_000));
    const answers = [
      { position: 1, key: 'B', at: inTime },
      { position: 2, key: 'B', at: inTime },
      { position: 3, key: 'B', at: new Date(startedAt + 10 * 60_000).toISOString() },
    ];
    expect((await u.call('POST', `/api/quizzes/${id}/submit`, { answers })).statusCode).toBe(200);
    expect((await u.call('GET', `/api/quizzes/${id}`)).json().percent).toBe(40);

    // Once taken, nothing more is: the score can't be used to try answers out.
    await u.call('POST', `/api/quizzes/${id}/submit`, { answers: [{ position: 4, key: 'B', at: inTime }] });
    expect((await u.call('GET', `/api/quizzes/${id}/results`)).json().correct).toBe(2);
  });

  it('ignores answers sent after a test was submitted', async () => {
    const u = user('student');
    const { id, startedAt } = await startedExtra(u);
    await u.call('POST', `/api/quizzes/${id}/submit`, { answers: [{ position: 1, key: 'B' }] });
    await u.call('POST', `/api/quizzes/${id}/submit`, { answers: [{ position: 2, key: 'B', at: new Date(startedAt + 1000).toISOString() }] });
    expect((await u.call('GET', `/api/quizzes/${id}`)).json().percent).toBe(20);
  });

  it('ignores late answers more than an hour after the deadline', async () => {
    const u = user('student');
    const { id, startedAt } = await startedExtra(u);
    vi.setSystemTime(new Date(startedAt + 2 * 60 * 60_000));
    expect((await u.call('GET', `/api/quizzes/${id}`)).json().percent).toBe(0); // final: the window has passed
    await u.call('POST', `/api/quizzes/${id}/submit`, { answers: [{ position: 1, key: 'B', at: new Date(startedAt + 60_000).toISOString() }] });
    expect((await u.call('GET', `/api/quizzes/${id}/results`)).json().correct).toBe(0);
  });

  it('keeps the old rule for adults: no answers after the deadline', async () => {
    const adult = user('adult', '2026-12-14T08:00:00Z', 3);
    const id = (await adult.call('GET', '/api/today')).json().quiz.id as string;
    const startedAt = new Date((await adult.call('POST', `/api/quizzes/${id}/start`)).json().startedAt).getTime();
    vi.setSystemTime(new Date(startedAt + 10 * 60_000));
    expect((await adult.call('GET', `/api/quizzes/${id}`)).json()).toMatchObject({ status: 'done', percent: 0 });
    await adult.call('POST', `/api/quizzes/${id}/submit`, { answers: [{ position: 1, key: 'B', at: new Date(startedAt + 1000).toISOString() }] });
    expect((await adult.call('GET', `/api/quizzes/${id}/results`)).json().correct).toBe(0);
  });

  it('caps extra tests at 10 a day', async () => {
    const u = user('student');
    for (let i = 0; i < 10; i++) expect((await u.call('POST', '/api/student/extra', { counts: { physics: 5 }, from: 'mixed' })).statusCode).toBe(200);
    const eleventh = await u.call('POST', '/api/student/extra', { counts: { physics: 5 }, from: 'mixed' });
    expect(eleventh.statusCode).toBe(429);
    expect(eleventh.json()).toEqual({ error: 'too_many_extra' });
  });
});
