import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';
import { addSettings, addTest, addUser, REPO } from './test-fixtures.js';

// What the admin sees behind each overview card: the people, the tests (down to the answers) and the emails.

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});
// Thursday 17 December 2026, 10:00 in Lagos (UTC+1).
const NOW = new Date('2026-12-17T09:00:00Z');

describe('admin drill-down', () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    app = buildApp(config, store, new MemoryMailer());
    await app.ready();
  });

  afterEach(() => vi.useRealTimers());

  const as = (id: string) => (url: string) => app.inject({ method: 'GET', url, headers: { cookie: `sid=${app.signCookie(`${id}:0`)}` } });
  const admin = () => as(addUser(store, 'Ada Admin', { role: 'admin' }).id);

  function adult(name: string, extra = {}) {
    const u = addUser(store, name, { dateOfBirth: '1990-01-01', ...extra });
    addSettings(store, u.id);
    return u;
  }

  it('puts people in the same groups the overview counts', async () => {
    const get = admin();
    adult('Bola Ade', { lastSeenAt: new Date('2026-12-16T23:30:00Z') }); // 00:30 today in Lagos
    adult('Chi Eze', { lastSeenAt: new Date('2026-12-16T22:30:00Z') }); // 23:30 yesterday in Lagos
    adult('Dayo Ola', { createdAt: new Date('2026-12-15T08:00:00Z'), lastSeenAt: new Date('2026-12-01T08:00:00Z') });
    const users = (await get('/api/admin/users')).json().users as { name: string; groups: string[] }[];
    const groupsOf = (name: string) => users.find((u) => u.name === name)!.groups;
    expect(groupsOf('Bola Ade')).toEqual(['active-today', 'active-7d']);
    expect(groupsOf('Chi Eze')).toEqual(['active-7d']);
    expect(groupsOf('Dayo Ola')).toEqual(['new']);
    const o = (await get('/api/admin/overview')).json();
    const count = (g: string) => users.filter((u) => u.groups.includes(g)).length;
    expect([o.activeToday, o.active7d, o.signUps7d]).toEqual([count('active-today'), count('active-7d'), count('new')]);
  });

  it('lists finished tests only, newest first, with each person’s count', async () => {
    const get = admin();
    const bola = adult('Bola Ade');
    const old = addTest(store, bola.id, '2026-12-01', 5);
    const recent = addTest(store, bola.id, '2026-12-16', 8);
    // Made today and not started yet: not finished, so not listed.
    store.quizzes.insert({
      ...store.quizzes.rows.find((q) => q.id === recent)!,
      id: 'open-quiz',
      forDate: '2026-12-17',
      startedAt: null,
      submittedAt: null,
      correct: null,
      finalAt: null,
    });

    const users = (await get('/api/admin/users')).json().users as { name: string; testsTaken: number }[];
    expect(users.find((u) => u.name === 'Bola Ade')!.testsTaken).toBe(2);

    const all = (await get('/api/admin/tests?range=all')).json();
    expect(all.tests.map((t: { id: string }) => t.id)).toEqual([recent, old]);
    expect(all.tests[0]).toMatchObject({
      userId: bola.id,
      name: 'Bola Ade',
      kind: 'daily',
      forDate: '2026-12-16',
      correct: 8,
      total: 10,
      percent: 80,
      subjects: ['Maths'],
    });

    const week = (await get('/api/admin/tests?range=week')).json();
    expect(week.tests.map((t: { id: string }) => t.id)).toEqual([recent]);
    expect(week.average).toBe((await get('/api/admin/overview')).json().averageScore7d);

    const detail = (await get(`/api/admin/users/${bola.id}`)).json();
    expect(detail.tests.map((t: { id: string }) => t.id)).toEqual([recent, old]);
  });

  it('opens a finished test with every answer, and never touches an unfinished one', async () => {
    const get = admin();
    const bola = adult('Bola Ade');
    const id = addTest(store, bola.id, '2026-12-16', 1, 2);
    const t = (await get(`/api/admin/tests/${id}`)).json();
    expect(t).toMatchObject({ id, name: 'Bola Ade', correct: 1, total: 2 });
    expect(t.review).toHaveLength(2);
    expect(t.review[0]).toMatchObject({ position: 1, prompt: 'Mathematics question 1', correct: true });
    expect(t.review[1]).toMatchObject({ position: 2, correct: false });
    expect(t.review[1].answerText).toBeTruthy();

    // A question taken out of the bank still shows.
    store.answers.rows.find((a) => a.quizId === id && a.position === 2)!.questionId = 'gone';
    expect((await get(`/api/admin/tests/${id}`)).json().review[1].prompt).toBe('This question has been removed from the bank.');

    // An open test is not the admin's to see, and looking must not close it.
    const open = {
      ...store.quizzes.rows.find((q) => q.id === id)!,
      id: 'open-quiz',
      submittedAt: null,
      correct: null,
      finalAt: null,
      startedAt: new Date('2026-12-01T08:00:00Z'),
    };
    store.quizzes.insert(open);
    expect((await get('/api/admin/tests/open-quiz')).statusCode).toBe(404);
    expect(store.quizzes.rows.find((q) => q.id === 'open-quiz')).toMatchObject({ submittedAt: null, correct: null, finalAt: null });
    expect((await get('/api/admin/tests/nope')).statusCode).toBe(404);
  });

  it('lists who each email went for in the last 7 days, by name only', async () => {
    const get = admin();
    const bola = adult('Bola Ade');
    store.sends.insert({ kind: 'morning', userId: bola.id, forDate: '2026-12-16', key: '', at: new Date('2026-12-16T06:05:00Z') });
    store.sends.insert({ kind: 'morning', userId: bola.id, forDate: '2026-12-01', key: '', at: new Date('2026-12-01T06:05:00Z') });
    store.sends.insert({ kind: 'report-stopped', userId: bola.id, forDate: '2026-12-16', key: 'k', at: new Date('2026-12-16T06:05:00Z') });
    const res = (await get('/api/admin/emails/morning')).json();
    expect(res.sends).toEqual([{ userId: bola.id, name: 'Bola Ade', forDate: '2026-12-16', at: '2026-12-16T06:05:00.000Z' }]);
    expect((await get('/api/admin/emails/report')).json().sends).toEqual([]);
    expect((await get('/api/admin/emails/report-stopped')).statusCode).toBe(400);
  });

  it('says how many tests there are when the list stops at the newest 500', async () => {
    const get = admin();
    const bola = adult('Bola Ade');
    for (let i = 0; i < 501; i++) addTest(store, bola.id, '2026-12-01', 5);
    const all = (await get('/api/admin/tests?range=all')).json();
    expect([all.tests.length, all.total]).toEqual([500, 501]);
    expect(all.total).toBe((await get('/api/admin/overview')).json().testsAll);
    // One person's page lists all their tests.
    expect((await get(`/api/admin/users/${bola.id}`)).json().tests).toHaveLength(501);
  });

  it('counts a person’s tests the same way at the top of their page and in their list', async () => {
    const get = admin();
    const bola = adult('Bola Ade', { onboardedAt: new Date('2026-12-01T08:00:00Z') });
    addTest(store, bola.id, '2026-12-01', 5);
    // Started long ago and left: closing it on sight makes it a finished test.
    store.quizzes.insert({
      ...store.quizzes.rows[0]!,
      id: 'left',
      forDate: '2026-12-02',
      startedAt: new Date('2026-12-02T08:00:00Z'),
      submittedAt: null,
      correct: null,
      finalAt: null,
    });
    const page = (await get(`/api/admin/users/${bola.id}`)).json();
    expect(page.testsTaken).toBe(page.tests.length);
  });

  it('is for admins only', async () => {
    const learner = as(adult('Bola Ade').id);
    const tutor = as(addUser(store, 'Tunde Tutor', { role: 'tutor' }).id);
    for (const url of ['/api/admin/tests?range=all', '/api/admin/tests/x', '/api/admin/emails/morning']) {
      expect((await learner(url)).statusCode).toBe(403);
      expect((await tutor(url)).statusCode).toBe(403);
    }
  });
});
