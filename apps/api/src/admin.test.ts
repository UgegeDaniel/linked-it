import { MemorySheetClient, Store, type User } from '@linkedit/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const REPO_HEADER = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Subject', 'Explanation', 'Topic', 'QuestionID', 'Status'];
const question = (n: number) => [`Q${n}?`, 'A', 'B', 'C', 'D', 'A', 'Data Analysis', 'Because.', 'SQL', `q${n}`, 'Active'];

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});

const DAY = 86_400_000;

describe('admin', () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    store = new Store(new MemorySheetClient({ Repo: [REPO_HEADER, ...Array.from({ length: 12 }, (_, i) => question(i + 1))] }), { minWriteGapMs: 0 });
    await store.open();
    app = buildApp(config, store, null);
    await app.ready();
  });

  function person(name: string, over: Partial<User> = {}) {
    const user: User = {
      id: store.newId(),
      googleId: `g-${name}`,
      email: `${name.toLowerCase()}@example.test`,
      name,
      pictureUrl: null,
      role: 'learner',
      ageBand: 'adult',
      onboardedAt: new Date(),
      createdAt: new Date(),
      dateOfBirth: '1990-05-01',
      sessionEpoch: 0,
      lastSignInAt: null,
      lastSeenAt: null,
      ...over,
    };
    store.users.insert(user);
    const cookie = `sid=${app.signCookie(user.id)}`;
    const call = (method: 'GET' | 'PATCH' | 'DELETE', path: string, payload?: object) =>
      app.inject({ method, url: path, headers: { cookie }, ...(payload ? { payload } : {}) });
    return { user, call };
  }

  const admin = () => person('Ada', { role: 'admin' });

  function adultSettings(userId: string) {
    store.settings.insert({
      userId,
      questionsPerDay: 4,
      subjectIds: ['data-analysis'],
      morningReminder: true,
      eveningNudge: false,
      timeZone: 'Africa/Lagos',
      theme: 'ember',
      mode: 'light',
      focusSubjectIds: [],
      testDays: 'every',
    });
  }

  function submitted(userId: string, correct: number, total: number, daysAgo: number) {
    const at = new Date(Date.now() - daysAgo * DAY);
    store.quizzes.insert({
      id: store.newId(),
      userId,
      kind: 'daily',
      forDate: at.toISOString().slice(0, 10),
      durationSeconds: 60 * total,
      total,
      createdAt: at,
      startedAt: at,
      submittedAt: at,
      correct,
      finalAt: at,
    } as never);
  }

  describe('reading', () => {
    it('refuses anyone who is not an admin', async () => {
      const { user, call } = person('Bola');
      for (const path of ['/api/admin/overview', '/api/admin/users', `/api/admin/users/${user.id}`]) {
        const res = await call('GET', path);
        expect(res.statusCode).toBe(403);
        expect(res.json()).toEqual({ error: 'not_an_admin' });
      }
    });

    it('lists users newest first with their type and last sign-in', async () => {
      const a = admin();
      const older = person('Old', { createdAt: new Date(Date.now() - 3 * DAY) });
      const tutor = person('Tutu', { role: 'tutor', ageBand: null, createdAt: new Date(Date.now() - 2 * DAY) });
      store.tutors.insert({
        userId: tutor.user.id,
        fullName: 'Mr Tutu',
        phone: null,
        subjectIds: [],
        examIds: [],
        code: 'ABC123',
        verifiedAt: new Date(),
        createdAt: new Date(),
      });
      person('Kid', { ageBand: 'student', createdAt: new Date(Date.now() - 1 * DAY) });
      person('New', { ageBand: null, onboardedAt: null });
      store.signIns.insert({ id: 's1', userId: older.user.id, at: new Date(Date.now() - DAY), device: 'iPhone, Safari', place: 'Lagos, Nigeria' });
      store.signIns.insert({ id: 's2', userId: older.user.id, at: new Date(Date.now() - 2 * DAY), device: 'Mac, Chrome', place: 'Abuja, Nigeria' });

      a.user.createdAt = new Date(Date.now() - 5 * DAY);

      const { users } = (await a.call('GET', '/api/admin/users')).json();
      expect(users.map((u: { name: string; type: string }) => [u.name, u.type])).toEqual([
        ['New', 'not set up'],
        ['Kid', 'student'],
        ['Tutu', 'tutor'],
        ['Old', 'adult'],
        ['Ada', 'admin'],
      ]);
      expect(users[3]).toMatchObject({ email: 'old@example.test', lastDevice: 'iPhone, Safari', lastPlace: 'Lagos, Nigeria' });
      expect(users[4]).toMatchObject({ lastDevice: null, lastPlace: null });
    });

    it('counts the overview', async () => {
      const a = admin();
      const b = person('Bola', { createdAt: new Date(Date.now() - 10 * DAY), lastSeenAt: new Date() });
      person('Kid', { ageBand: 'student', lastSeenAt: new Date(Date.now() - 3 * DAY) });
      submitted(b.user.id, 3, 4, 1);
      submitted(b.user.id, 1, 4, 2);
      submitted(b.user.id, 4, 4, 20);

      const o = (await a.call('GET', '/api/admin/overview')).json();
      expect(o.users).toEqual({ adult: 1, student: 1, tutor: 0, admin: 1, 'not set up': 0 });
      expect(o.signUps7d).toBe(2);
      expect(o.tests7d).toBe(2);
      expect(o.testsAll).toBe(3);
      expect(o.averageScore7d).toBe(50);
      expect(o.active7d).toBeGreaterThanOrEqual(2);
    });

    it('shows one user with progress and their latest 20 sign-ins', async () => {
      const a = admin();
      const b = person('Bola');
      adultSettings(b.user.id);
      for (let i = 0; i < 25; i++)
        store.signIns.insert({ id: `s${i}`, userId: b.user.id, at: new Date(Date.now() - i * DAY), device: 'iPhone, Safari', place: 'Lagos, Nigeria' });

      const res = await a.call('GET', `/api/admin/users/${b.user.id}`);
      expect(res.statusCode).toBe(200);
      const u = res.json();
      expect(u).toMatchObject({
        name: 'Bola',
        type: 'adult',
        role: 'learner',
        isSelf: false,
        student: null,
        settings: { questionsPerDay: 4, subjectIds: ['data-analysis'] },
      });
      expect(u.progress).not.toBeNull();
      expect(u.signIns).toHaveLength(20);
      expect(u.signIns[0].at > u.signIns[1].at).toBe(true);
      expect((await a.call('GET', `/api/admin/users/${a.user.id}`)).json().isSelf).toBe(true);
      expect((await a.call('GET', '/api/admin/users/00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    });
  });
});
