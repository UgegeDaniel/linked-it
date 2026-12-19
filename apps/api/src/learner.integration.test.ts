// Runs against a real Postgres when TEST_DATABASE_URL is set (it wipes that database's tables):
//   TEST_DATABASE_URL=postgres://linkedit:linkedit@localhost:5432/linkedit_test pnpm --filter @linkedit/api test
import { fileURLToPath } from 'node:url';
import { createDb, questions, quizzes, subjects, topics, users, type Db } from '@linkedit/db';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('learner journey against Postgres', () => {
  let db: Db;
  let close: () => Promise<void>;
  let app: ReturnType<typeof buildApp>;

  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: url ?? 'unused',
    SESSION_SECRET: 'x'.repeat(32),
    GOOGLE_CLIENT_ID: 'test-client',
    GOOGLE_CLIENT_SECRET: 'test-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
  });

  async function newUser(email: string) {
    const [u] = await db.insert(users).values({ googleId: `g-${email}`, email, name: 'Test Learner' }).returning();
    const cookie = `sid=${app.signCookie(u!.id)}`;
    const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, payload?: object) =>
      app.inject({ method, url: path, headers: { cookie }, ...(payload ? { payload } : {}) });
    return { id: u!.id, call };
  }

  async function onboarded(email: string, questionsPerDay = 3) {
    const u = await newUser(email);
    expect((await u.call('POST', '/api/onboarding/age', { dateOfBirth: '1990-05-01' })).json()).toEqual({ route: 'adult' });
    const setup = await u.call('POST', '/api/onboarding/setup', {
      subjectIds: ['t-data'],
      questionsPerDay,
      morningReminder: true,
      eveningNudge: false,
      timeZone: 'Africa/Lagos',
    });
    expect(setup.statusCode).toBe(200);
    return u;
  }

  beforeAll(async () => {
    ({ db, close } = createDb(url!));
    await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../../packages/db/migrations', import.meta.url)) });
    await db.execute(sql`truncate quiz_items, quizzes, user_subjects, user_settings, questions, topics, subjects, users, waitlist cascade`);
    await db.insert(subjects).values({ id: 't-data', name: 'Data Analysis', shortName: 'Data', audience: 'adult' });
    await db.insert(topics).values({ id: 't-sql', subjectId: 't-data', name: 'SQL', notes: 'WHERE filters rows.' });
    await db.insert(questions).values(
      Array.from({ length: 5 }, (_, i) => ({
        subjectId: 't-data',
        topicId: 't-sql',
        prompt: `Question ${i + 1}`,
        options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Option ${key}` })),
        answerKey: 'B',
        explanation: 'Because B.',
        status: 'approved' as const,
      })),
    );
    await db.insert(questions).values({
      subjectId: 't-data',
      topicId: 't-sql',
      prompt: 'A draft that learners must never see',
      options: [{ key: 'A', text: 'x' }],
      answerKey: 'A',
      explanation: 'x',
    });
    app = buildApp(config, db);
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    await close?.();
  });

  it('refuses under 13s and removes their account', async () => {
    const u = await newUser('young@example.test');
    const res = await u.call('POST', '/api/onboarding/age', { dateOfBirth: '2020-01-01' });
    expect(res.statusCode).toBe(403);
    expect(await db.query.users.findFirst({ where: eq(users.id, u.id) })).toBeUndefined();
  });

  it('sends 13 to 20 year olds to the student sign-up without finishing set-up', async () => {
    const u = await newUser('student@example.test');
    const dob = new Date();
    dob.setUTCFullYear(dob.getUTCFullYear() - 16);
    const res = await u.call('POST', '/api/onboarding/age', { dateOfBirth: dob.toISOString().slice(0, 10) });
    expect(res.json()).toEqual({ route: 'student' });
    const setup = await u.call('POST', '/api/onboarding/setup', {
      subjectIds: ['t-data'],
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
    expect(today.quiz).toMatchObject({ status: 'ready', total: 3, durationSeconds: 180, split: [{ subjectId: 't-data', count: 3 }] });
    expect(today.quiz.notes[0].notes).toBe('WHERE filters rows.');
    expect((await u.call('GET', '/api/today')).json().quiz.id).toBe(today.quiz.id); // one daily quiz per day

    const started = (await u.call('POST', `/api/quizzes/${today.quiz.id}/start`)).json();
    expect(started.questions).toHaveLength(3);
    expect(JSON.stringify(started)).not.toContain('answerKey');
    expect(JSON.stringify(started)).not.toContain('A draft');

    expect((await u.call('PUT', `/api/quizzes/${today.quiz.id}/answers/1`, { key: 'B' })).statusCode).toBe(200);
    expect((await u.call('PUT', `/api/quizzes/${today.quiz.id}/answers/2`, { key: 'Z' })).statusCode).toBe(400);
    const submit = await u.call('POST', `/api/quizzes/${today.quiz.id}/submit`, { answers: [{ position: 2, key: 'C' }] });
    expect(submit.statusCode).toBe(200);

    const results = (await u.call('GET', `/api/quizzes/${today.quiz.id}/results`)).json();
    expect(results).toMatchObject({ correct: 1, total: 3, percent: 33 });
    expect(results.review[1]).toMatchObject({ correct: false, chosenKey: 'C', answerKey: 'B', explanation: 'Because B.' });
    expect(results.review[2]).toMatchObject({ correct: false, chosenKey: null });

    expect((await u.call('PUT', `/api/quizzes/${today.quiz.id}/answers/3`, { key: 'B' })).statusCode).toBe(409);

    const practice = (await u.call('POST', `/api/quizzes/${today.quiz.id}/practice`)).json();
    expect(practice).toMatchObject({ kind: 'practice', total: 2 });

    const p = (await u.call('GET', '/api/progress')).json();
    expect(p).toMatchObject({ streak: 1, quizzesDone: 1, accuracy: 33 });
    expect(p.trend).toHaveLength(1);
  });

  it('submits a quiz on its own once its time has run out', async () => {
    const u = await onboarded('slow@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    await db.update(quizzes).set({ startedAt: new Date(Date.now() - 60 * 60 * 1000) }).where(eq(quizzes.id, quiz.id));
    expect((await u.call('GET', `/api/quizzes/${quiz.id}`)).json().status).toBe('done');
  });

  it('refuses to start a daily quiz left untaken on an earlier day', async () => {
    const u = await onboarded('late@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await db.update(quizzes).set({ forDate: '2020-01-01' }).where(eq(quizzes.id, quiz.id));
    const res = await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('expired');
  });

  it('counts a quiz started and abandoned on an earlier day once its time is up', async () => {
    const u = await onboarded('abandoned@example.test');
    const { quiz } = (await u.call('GET', '/api/today')).json();
    await u.call('POST', `/api/quizzes/${quiz.id}/start`);
    await db
      .update(quizzes)
      .set({ forDate: '2020-01-01', startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) })
      .where(eq(quizzes.id, quiz.id));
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

  it('keeps one learner’s quiz private from another', async () => {
    const a = await onboarded('a@example.test');
    const b = await onboarded('b@example.test');
    const { quiz } = (await a.call('GET', '/api/today')).json();
    expect((await b.call('GET', `/api/quizzes/${quiz.id}`)).statusCode).toBe(404);
    expect((await b.call('POST', `/api/quizzes/${quiz.id}/start`)).statusCode).toBe(404);
  });

  it('updates settings, exports data and deletes the account', async () => {
    const u = await onboarded('leaver@example.test');
    expect((await u.call('PATCH', '/api/settings', { questionsPerDay: 5 })).statusCode).toBe(200);
    expect((await u.call('GET', '/api/settings')).json().questionsPerDay).toBe(5);
    expect((await u.call('PATCH', '/api/settings', { questionsPerDay: 500 })).statusCode).toBe(400);
    expect((await u.call('PATCH', '/api/settings', { timeZone: 'Pacific/Kiritimati' })).statusCode).toBe(400);

    const exported = await u.call('GET', '/api/me/export');
    expect(exported.headers['content-disposition']).toContain('attachment');
    expect(exported.json().account.email).toBe('leaver@example.test');
    expect(exported.json().account.googleId).toBeUndefined();

    expect((await u.call('DELETE', '/api/me')).statusCode).toBe(200);
    expect(await db.query.users.findFirst({ where: eq(users.id, u.id) })).toBeUndefined();
  });
});
