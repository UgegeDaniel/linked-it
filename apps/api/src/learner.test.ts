import { MemorySheetClient, Store } from '@linkedit/store';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

// The whole learner journey, against an in-memory copy of the sheet.

const REPO_HEADER = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Subject', 'Explanation', 'Topic', 'QuestionID', 'Status'];
const question = (n: number, status = 'Active') => [
  `Question ${n}`,
  'Option A',
  'Option B',
  'Option C',
  'Option D',
  'Option B',
  'Data Analysis',
  'Because B.',
  'SQL',
  `q${n}`,
  status,
];

describe('learner journey', () => {
  let sheet: MemorySheetClient;
  let store: Store;
  let app: ReturnType<typeof buildApp>;

  const config = loadConfig({
    NODE_ENV: 'test',
    SHEET_ID: 'test-sheet',
    SESSION_SECRET: 'x'.repeat(32),
    GOOGLE_CLIENT_ID: 'test-client',
    GOOGLE_CLIENT_SECRET: 'test-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
  });

  function newUser(email: string) {
    const id = store.newId();
    store.users.insert({ id, googleId: `g-${email}`, email, name: 'Test Learner', pictureUrl: null, role: 'learner', ageBand: null, onboardedAt: null, createdAt: new Date(), dateOfBirth: null, sessionEpoch: 0, lastSignInAt: null, lastSeenAt: null });
    const cookie = `sid=${app.signCookie(id)}`;
    const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, payload?: object) =>
      app.inject({ method, url: path, headers: { cookie }, ...(payload ? { payload } : {}) });
    return { id, call };
  }

  async function onboarded(email: string, questionsPerDay = 3) {
    const u = newUser(email);
    expect((await u.call('POST', '/api/onboarding/age', { dateOfBirth: '1990-05-01' })).json()).toEqual({ route: 'adult' });
    const setup = await u.call('POST', '/api/onboarding/setup', {
      subjectIds: ['data-analysis'],
      questionsPerDay,
      morningReminder: true,
      eveningNudge: false,
      timeZone: 'Africa/Lagos',
    });
    expect(setup.statusCode).toBe(200);
    return u;
  }

  const quizRow = (id: string) => store.quizzes.rows.find((q) => q.id === id)!;

  beforeAll(async () => {
    sheet = new MemorySheetClient({
      Repo: [REPO_HEADER, ...[1, 2, 3, 4, 5].map((n) => question(n)), question(6, 'Draft')],
      'Study Notes': [['Question', 'Study Note'], ['Question 1', 'WHERE filters rows.']],
      Projects: [
        ['ProjectID', 'Subject', 'Title', 'Brief', 'Milestones', 'Rubric', 'Source', 'Status'],
        [
          'LAB-D1',
          'Data Analysis',
          'Lab D1: SQL on a public dataset',
          'Goal: answer three questions with SQL.',
          'Set up the repo | docs: add README | Pushed\nLoad the data | feat: load data | Rows counted\nSpice: a window function | feat: add ranking | Top 3 per year',
          '60 | Milestones done | From your ticks.\n10 | Commit habits | Small commits.\n10 | README | How to run it.\n10 | Spice step | It works.\n10 | Working result | A link.',
          'Labs',
          'Active',
        ],
      ],
    });
    store = new Store(sheet, { minWriteGapMs: 0 });
    await store.open();
    app = buildApp(config, store);
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('refuses under 13s and removes their account', async () => {
    const u = newUser('young@example.test');
    const res = await u.call('POST', '/api/onboarding/age', { dateOfBirth: '2020-01-01' });
    expect(res.statusCode).toBe(403);
    expect(store.users.rows.find((x) => x.id === u.id)).toBeUndefined();
  });

  it('sends 13 to 20 year olds to the student sign-up without finishing set-up', async () => {
    const u = newUser('student@example.test');
    const dob = new Date();
    dob.setUTCFullYear(dob.getUTCFullYear() - 16);
    expect((await u.call('POST', '/api/onboarding/age', { dateOfBirth: dob.toISOString().slice(0, 10) })).json()).toEqual({ route: 'student' });
    const setup = await u.call('POST', '/api/onboarding/setup', {
      subjectIds: ['data-analysis'],
      questionsPerDay: 3,
      morningReminder: true,
      eveningNudge: true,
      timeZone: 'Africa/Lagos',
    });
    expect(setup.statusCode).toBe(403);
  });

  it('runs a daily quiz from start to results, then a practice round and progress', async () => {
    const u = await onboarded('adult@example.test');

    const today = (await u.call('GET', '/api/today')).json();
    expect(today.quiz).toMatchObject({ status: 'ready', total: 3, durationSeconds: 180, split: [{ subjectId: 'data-analysis', count: 3 }] });
    expect((await u.call('GET', '/api/today')).json().quiz.id).toBe(today.quiz.id); // one daily quiz per day

    const started = (await u.call('POST', `/api/quizzes/${today.quiz.id}/start`)).json();
    expect(started.questions).toHaveLength(3);
    expect(JSON.stringify(started)).not.toContain('answerKey');
    expect(JSON.stringify(started)).not.toContain('Question 6'); // drafts never reach learners

    expect((await u.call('PUT', `/api/quizzes/${today.quiz.id}/answers/1`, { key: 'B' })).statusCode).toBe(200);
    expect((await u.call('PUT', `/api/quizzes/${today.quiz.id}/answers/2`, { key: 'Z' })).statusCode).toBe(400);
    expect((await u.call('POST', `/api/quizzes/${today.quiz.id}/submit`, { answers: [{ position: 2, key: 'C' }] })).statusCode).toBe(200);

    const results = (await u.call('GET', `/api/quizzes/${today.quiz.id}/results`)).json();
    expect(results).toMatchObject({ correct: 1, total: 3, percent: 33 });
    expect(results.review[1]).toMatchObject({ correct: false, chosenKey: 'C', answerKey: 'B', explanation: 'Because B.' });
    expect(results.review[2]).toMatchObject({ correct: false, chosenKey: null });

    expect((await u.call('PUT', `/api/quizzes/${today.quiz.id}/answers/3`, { key: 'B' })).statusCode).toBe(409);
    expect((await u.call('POST', `/api/quizzes/${today.quiz.id}/practice`)).json()).toMatchObject({ kind: 'practice', total: 2 });

    const p = (await u.call('GET', '/api/progress')).json();
    expect(p).toMatchObject({ streak: 1, quizzesDone: 1, accuracy: 33 });
    expect(p.trend).toHaveLength(1);
  });

  it('writes the quiz and answers to the sheet, tagged with the learner', async () => {
    const u = await onboarded('sheet@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await store.flush();
    const quizzes = sheet.data.get('App Quizzes')!;
    expect(quizzes.find((r) => r[0] === quiz.id)?.[1]).toBe(u.id);
    expect(sheet.data.get('App Answers')!.filter((r) => r[0] === quiz.id && r[1] === u.id)).toHaveLength(3);
  });

  it('submits a quiz on its own once its time has run out', async () => {
    const u = await onboarded('slow@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    quizRow(quiz.id).startedAt = new Date(Date.now() - 60 * 60 * 1000);
    expect((await u.call('GET', `/api/quizzes/${quiz.id}`)).json().status).toBe('done');
  });

  it('refuses to start a daily quiz left untaken on an earlier day', async () => {
    const u = await onboarded('late@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    quizRow(quiz.id).forDate = '2020-01-01';
    const res = await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('expired');
  });

  it('counts a quiz started and abandoned on an earlier day once its time is up', async () => {
    const u = await onboarded('abandoned@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    Object.assign(quizRow(quiz.id), { forDate: '2020-01-01', startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
    expect((await u.call('GET', '/api/progress')).json().quizzesDone).toBe(1);
  });

  it('keeps an answer sent after submission out of the results', async () => {
    const u = await onboarded('afterwards@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    await u.call('POST', `/api/quizzes/${quiz.id}/submit`, { answers: [{ position: 1, key: 'A' }] });
    expect((await u.call('PUT', `/api/quizzes/${quiz.id}/answers/1`, { key: 'B' })).statusCode).toBe(409);
    const results = (await u.call('GET', `/api/quizzes/${quiz.id}/results`)).json();
    expect(results.review[0]).toMatchObject({ chosenKey: 'A', correct: false, answerKey: 'B' });
  });

  it('marks a quiz against the answer keys it started with, even if the Repo tab changes', async () => {
    const u = await onboarded('edited@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    const started = (await u.call('POST', `/api/quizzes/${quiz.id}/start`)).json();
    const first = store.content.questions.find((q) => q.prompt === started.questions[0].prompt)!;
    const original = first.answerKey;
    first.answerKey = 'D'; // an editor changes the Correct Answer mid-quiz
    try {
      await u.call('POST', `/api/quizzes/${quiz.id}/submit`, { answers: [{ position: 1, key: 'B' }] });
      expect((await u.call('GET', `/api/quizzes/${quiz.id}/results`)).json().review[0]).toMatchObject({ correct: true, answerKey: 'B' });
    } finally {
      first.answerKey = original;
    }
  });

  it('runs the weekly project from Today to hand-in and a post draft', async () => {
    const u = await onboarded('builder@example.test');
    const today = (await u.call('GET', '/api/today')).json();
    expect(today.project).toMatchObject({ title: 'Lab D1: SQL on a public dataset', subjectName: 'Data Analysis', doneCount: 0, total: 3 });
    expect(today.project.days).toHaveLength(6);

    const { project } = (await u.call('GET', '/api/project')).json();
    expect(project.id).toBe(today.project.id); // one project per week
    expect(project.milestones.map((m: { day: number }) => m.day)).toEqual([0, 2, 4]);
    expect(project.milestones[2].spice).toBe(true);

    expect((await u.call('PUT', `/api/project/${project.id}/milestones/0`, { done: true })).json().doneCount).toBe(1);
    expect((await u.call('PUT', `/api/project/${project.id}/milestones/2`, { done: true })).json().doneCount).toBe(2);
    expect((await u.call('PUT', `/api/project/${project.id}/milestones/9`, { done: true })).statusCode).toBe(400);

    expect((await u.call('GET', `/api/project/${project.id}/post`)).statusCode).toBe(409); // nothing to share before hand-in
    expect((await u.call('POST', `/api/project/${project.id}/hand-in`, { link: 'javascript:alert(1)', ticked: [] })).statusCode).toBe(400);
    const handed = await u.call('POST', `/api/project/${project.id}/hand-in`, {
      link: 'https://github.com/someone/lab-d1-sql',
      ticked: ['README', 'Spice step', 'Milestones done', 'Made up'],
    });
    expect(handed.statusCode).toBe(200);
    // 60 x 2/3 = 40, plus README and Spice step; ticking "Milestones done" or unknown items earns nothing.
    expect(handed.json().project).toMatchObject({ score: 60, grade: 'Pass', link: 'https://github.com/someone/lab-d1-sql' });
    expect(handed.json().post).toContain('github.com/someone/lab-d1-sql');
    expect(handed.json().post).toContain('#LearningInPublic');

    expect((await u.call('PUT', `/api/project/${project.id}/milestones/1`, { done: true })).statusCode).toBe(409);
    expect((await u.call('POST', `/api/project/${project.id}/hand-in`, { link: 'https://x.test', ticked: [] })).statusCode).toBe(409);
    expect((await u.call('GET', `/api/project/${project.id}/post`)).json().project.score).toBe(60);
    expect((await u.call('GET', '/api/progress')).json().projectsHandedIn).toBe(1);

    const other = await onboarded('nosy@example.test');
    expect((await other.call('PUT', `/api/project/${project.id}/milestones/1`, { done: true })).statusCode).toBe(404);
    expect((await other.call('GET', `/api/project/${project.id}/post`)).statusCode).toBe(404);
  });

  it('keeps one learner’s quiz private from another', async () => {
    const a = await onboarded('a@example.test');
    const b = await onboarded('b@example.test');
    const { quiz } = (await a.call('GET', '/api/today')).json();
    expect((await b.call('GET', `/api/quizzes/${quiz.id}`)).statusCode).toBe(404);
    expect((await b.call('POST', `/api/quizzes/${quiz.id}/start`)).statusCode).toBe(404);
  });

  it('saves the theme and mode to the account and returns them with the signed-in user', async () => {
    const u = await onboarded('look@example.test');
    expect((await u.call('GET', '/api/me')).json().appearance).toEqual({ theme: 'ember', mode: 'light' });
    expect((await u.call('PATCH', '/api/settings', { theme: 'royal', mode: 'system' })).statusCode).toBe(200);
    expect((await u.call('GET', '/api/settings')).json()).toMatchObject({ theme: 'royal', mode: 'system' });
    expect((await u.call('GET', '/api/me')).json().appearance).toEqual({ theme: 'royal', mode: 'system' });
    expect((await u.call('PATCH', '/api/settings', { theme: 'neon' })).statusCode).toBe(400);
    expect((await u.call('PATCH', '/api/settings', { mode: 'dim' })).statusCode).toBe(400);
  });

  it('keeps the look chosen before set-up', async () => {
    const u = newUser('device-look@example.test');
    await u.call('POST', '/api/onboarding/age', { dateOfBirth: '1990-05-01' });
    const setup = await u.call('POST', '/api/onboarding/setup', {
      subjectIds: ['data-analysis'],
      questionsPerDay: 3,
      morningReminder: true,
      eveningNudge: true,
      timeZone: 'Africa/Lagos',
      theme: 'forest',
      mode: 'dark',
    });
    expect(setup.statusCode).toBe(200);
    expect((await u.call('GET', '/api/me')).json().appearance).toEqual({ theme: 'forest', mode: 'dark' });
    // The newer themes are accepted too.
    expect((await u.call('PATCH', '/api/settings', { theme: 'contrast' })).statusCode).toBe(200);
    expect((await u.call('GET', '/api/me')).json().appearance).toEqual({ theme: 'contrast', mode: 'dark' });
  });

  it('notes when a signed-in person last used the app', async () => {
    const u = newUser('seen@example.test');
    const row = () => store.users.rows.find((x) => x.id === u.id)!;
    expect(row().lastSeenAt).toBeNull();
    await u.call('GET', '/api/me');
    expect(row().lastSeenAt).toBeInstanceOf(Date);
  });

  it('includes their sign-ins in the data they can download', async () => {
    const u = newUser('mine@example.test');
    store.signIns.insert({ id: 's1', userId: u.id, at: new Date('2026-12-21T09:00:00Z'), device: 'iPhone, Safari', place: 'Lagos, Nigeria' });
    store.signIns.insert({ id: 's2', userId: 'someone-else', at: new Date('2026-12-21T09:00:00Z'), device: 'Mac, Chrome', place: 'Abuja, Nigeria' });
    const exported = (await u.call('GET', '/api/me/export')).json();
    expect(exported.signIns).toEqual([{ at: '2026-12-21T09:00:00.000Z', device: 'iPhone, Safari', place: 'Lagos, Nigeria' }]);
  });

  it('keeps the date of birth, shows the age, and lets a later date replace an earlier one', async () => {
    const u = await onboarded('age@example.test');
    expect(store.users.rows.find((x) => x.id === u.id)!.dateOfBirth).toBe('1990-05-01');
    const today = new Date();
    const expected = today.getUTCFullYear() - 1990 - (today.getUTCMonth() < 4 ? 1 : 0);
    expect(Math.abs((await u.call('GET', '/api/me')).json().age - expected)).toBeLessThanOrEqual(1);
    expect((await u.call('GET', '/api/me/export')).json().account.dateOfBirth).toBe('1990-05-01');

    const teen = newUser('teen-dob@example.test');
    const dob = new Date();
    dob.setUTCFullYear(dob.getUTCFullYear() - 16);
    await teen.call('POST', '/api/onboarding/age', { dateOfBirth: dob.toISOString().slice(0, 10) });
    expect(store.users.rows.find((x) => x.id === teen.id)).toMatchObject({ dateOfBirth: dob.toISOString().slice(0, 10), ageBand: 'student' });

    const changed = newUser('changed-dob@example.test');
    await changed.call('POST', '/api/onboarding/age', { dateOfBirth: '1990-05-01' });
    await changed.call('POST', '/api/onboarding/age', { dateOfBirth: dob.toISOString().slice(0, 10) });
    expect(store.users.rows.find((x) => x.id === changed.id)).toMatchObject({ dateOfBirth: dob.toISOString().slice(0, 10), ageBand: 'student' });

    for (const bad of ['2000-02-31', '0001-01-01']) {
      expect((await changed.call('POST', '/api/onboarding/age', { dateOfBirth: bad })).statusCode).toBe(400);
    }
  });

  it('updates settings, exports data and deletes the account and its rows', async () => {
    const u = await onboarded('leaver@example.test');
    await u.call('GET', '/api/today');
    expect(store.projects.rows.some((p) => p.userId === u.id)).toBe(true);
    expect((await u.call('PATCH', '/api/settings', { questionsPerDay: 5 })).statusCode).toBe(200);
    expect((await u.call('GET', '/api/settings')).json().questionsPerDay).toBe(5);
    expect((await u.call('PATCH', '/api/settings', { questionsPerDay: 500 })).statusCode).toBe(400);
    expect((await u.call('PATCH', '/api/settings', { timeZone: 'Pacific/Kiritimati' })).statusCode).toBe(400);

    const exported = await u.call('GET', '/api/me/export');
    expect(exported.headers['content-disposition']).toContain('attachment');
    expect(exported.json().account.email).toBe('leaver@example.test');
    expect(exported.json().account.googleId).toBeUndefined();
    const unmarked = exported.json().quizzes.find((q: { submittedAt: string | null }) => !q.submittedAt);
    expect(unmarked.answers.every((x: { answerKey: string | null }) => x.answerKey === null)).toBe(true);

    expect((await u.call('DELETE', '/api/me')).statusCode).toBe(200);
    await store.flush();
    for (const tab of ['App Users', 'App Settings', 'App Quizzes', 'App Answers', 'App Projects']) {
      expect(sheet.data.get(tab)!.some((r) => r.includes(u.id)), tab).toBe(false);
    }
  });
});
