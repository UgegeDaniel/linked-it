import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';
import { addSettings, addStudent, addTest, addUser, REPO } from './test-fixtures.js';

// Pass marks set by tutors and admins, ratings against them, and results by subject and topic.

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});
const NOW = new Date('2026-12-17T09:00:00Z');

describe('pass marks and results', () => {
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

  type Method = 'GET' | 'PUT';
  const as = (id: string) => (method: Method, url: string, payload?: object) =>
    app.inject({ method, url, headers: { cookie: `sid=${app.signCookie(`${id}:0`)}` }, ...(payload ? { payload } : {}) });

  async function tutorOf(...studentIds: string[]) {
    const t = addUser(store, 'Emeka Bello', { ageBand: null, onboardedAt: null, dateOfBirth: null });
    const signup = await app.inject({
      method: 'POST',
      url: '/api/tutor/signup',
      headers: { cookie: `sid=${app.signCookie(`${t.id}:0`)}` },
      payload: {
        dateOfBirth: '1985-04-02',
        timeZone: 'Africa/Lagos',
        fullName: 'Mr Emeka Bello',
        phone: '+234 801 234 5678',
        subjectIds: ['mathematics', 'physics', 'chemistry'],
        examIds: ['waec', 'jamb'],
      },
    });
    expect(signup.statusCode).toBe(200);
    for (const id of studentIds) store.students.rows.find((s) => s.userId === id)!.tutorId = t.id;
    return t;
  }

  /** Tobi: Maths 7/10 and Physics 3/10 this month; Chemistry 9/10 in October. */
  function tobi() {
    const s = addStudent(store, 'Tobi Okafor', { user: { dateOfBirth: '2010-06-01' } });
    addTest(store, s.id, '2026-12-10', 7, 10, { subject: 'Mathematics' });
    addTest(store, s.id, '2026-12-12', 3, 10, { subject: 'Physics' });
    addTest(store, s.id, '2026-10-01', 9, 10, { subject: 'Chemistry' });
    return s;
  }

  it('shows each subject and topic against the default pass mark of 50, weakest first', async () => {
    const s = tobi();
    const r = (await as(s.id)('GET', '/api/student/results')).json();
    expect(r.passMark).toBe(50);
    expect(r.overall).toEqual({ percent: 50, answered: 20, rating: 'passing', testsPassed: 1, testsTaken: 2 });
    expect(r.subjects.map((x: { id: string; percent: number; rating: string; passMark: number }) => [x.id, x.percent, x.rating, x.passMark])).toEqual([
      ['physics', 30, 'failing', 50],
      ['mathematics', 70, 'strong', 50],
    ]);
    expect(r.subjects[0].topics).toEqual([{ name: 'Physics basics', percent: 30, answered: 10, passed: false }]);

    const all = (await as(s.id)('GET', '/api/student/results?range=all')).json();
    expect(all.overall).toEqual({ percent: 63, answered: 30, rating: 'passing', testsPassed: 2, testsTaken: 3 });
    expect(all.subjects).toHaveLength(3);
  });

  it('uses the most specific pass mark, and falls back when one is removed', async () => {
    const s = tobi();
    const t = await tutorOf(s.id);
    const put = (body: object) => as(t.id)('PUT', `/api/tutor/students/${s.id}/pass-marks`, body);
    expect((await put({ all: 60, subjects: { mathematics: 80 } })).statusCode).toBe(200);
    let r = (await as(t.id)('GET', `/api/tutor/students/${s.id}/results`)).json();
    expect(r.overall.rating).toBe('at-risk');
    expect(r.subjects.find((x: { id: string }) => x.id === 'mathematics')).toMatchObject({ passMark: 80, rating: 'at-risk' });
    expect(r.subjects.find((x: { id: string }) => x.id === 'physics')).toMatchObject({ passMark: 60, rating: 'failing' });

    const marks = (await as(t.id)('GET', `/api/tutor/students/${s.id}/pass-marks`)).json();
    expect(marks).toMatchObject({ default: 50, all: 60 });
    expect(marks.subjects.find((x: { id: string }) => x.id === 'mathematics').passMark).toBe(80);

    await put({ subjects: { mathematics: null } });
    r = (await as(t.id)('GET', `/api/tutor/students/${s.id}/results`)).json();
    expect(r.subjects.find((x: { id: string }) => x.id === 'mathematics')).toMatchObject({ passMark: 60, rating: 'passing' });
    expect(store.passMarks.rows.map((m) => m.subjectId)).toEqual(['']);
  });

  it('re-rates students without their own marks when the admin changes the default', async () => {
    const s = tobi();
    const admin = addUser(store, 'Ada Admin', { role: 'admin' });
    expect((await as(admin.id)('PUT', '/api/admin/config', { passMark: 40 })).json()).toEqual({ minTestDays: 4, passMark: 40 });
    const r = (await as(admin.id)('GET', `/api/admin/users/${s.id}/results`)).json();
    expect(r.subjects.find((x: { id: string }) => x.id === 'physics')).toMatchObject({ passMark: 40, rating: 'at-risk' });
    expect((await as(admin.id)('PUT', `/api/admin/users/${s.id}/pass-marks`, { all: 70 })).statusCode).toBe(200);
    expect((await as(admin.id)('GET', `/api/admin/users/${s.id}/results`)).json().overall.rating).toBe('failing');
  });

  it('skips answers to questions taken out of the bank, and has nothing for a student with no tests', async () => {
    const s = tobi();
    for (const a of store.answers.rows.filter((x) => x.questionId.startsWith('Physics'))) a.questionId = 'gone';
    const r = (await as(s.id)('GET', '/api/student/results')).json();
    expect(r.subjects.map((x: { id: string }) => x.id)).toEqual(['mathematics']);
    expect(r.overall.answered).toBe(10);

    const fresh = addStudent(store, 'Bola Ade', { user: { dateOfBirth: '2010-06-01' } });
    expect((await as(fresh.id)('GET', '/api/student/results')).json()).toMatchObject({
      overall: { percent: null, answered: 0, rating: null, testsPassed: 0, testsTaken: 0 },
      subjects: [],
    });
  });

  it('keeps results and marks to the student, their tutor and admins', async () => {
    const s = tobi();
    const other = addStudent(store, 'Chidi Eze', { user: { dateOfBirth: '2010-06-01' } });
    const t = await tutorOf(s.id);
    expect((await as(t.id)('GET', `/api/tutor/students/${other.id}/results`)).statusCode).toBe(404);
    expect((await as(t.id)('PUT', `/api/tutor/students/${other.id}/pass-marks`, { all: 60 })).statusCode).toBe(404);
    expect((await as(s.id)('PUT', `/api/tutor/students/${s.id}/pass-marks`, { all: 99 })).statusCode).toBe(403);
    expect((await as(t.id)('PUT', `/api/tutor/students/${s.id}/pass-marks`, { all: 0 })).statusCode).toBe(400);
    expect((await as(t.id)('PUT', `/api/tutor/students/${s.id}/pass-marks`, { all: 101 })).statusCode).toBe(400);
    expect((await as(t.id)('PUT', `/api/tutor/students/${s.id}/pass-marks`, { subjects: { nonsense: 60 } })).statusCode).toBe(400);

    const admin = addUser(store, 'Ada Admin', { role: 'admin' });
    const adult = addUser(store, 'Amaka Nwosu', { dateOfBirth: '1990-01-01' });
    addSettings(store, adult.id);
    expect((await as(admin.id)('GET', `/api/admin/users/${adult.id}/results`)).statusCode).toBe(404);
    expect((await as(admin.id)('PUT', `/api/admin/users/${adult.id}/pass-marks`, { all: 60 })).statusCode).toBe(404);
    expect((await as(s.id)('GET', `/api/admin/users/${s.id}/results`)).statusCode).toBe(403);
  });

  it('puts each student’s rating on the tutor’s home and the admin’s users list', async () => {
    const s = tobi();
    const t = await tutorOf(s.id);
    const home = (await as(t.id)('GET', '/api/tutor/home')).json();
    expect(home.students.find((x: { id: string }) => x.id === s.id).rating).toBe('passing');
    const admin = addUser(store, 'Ada Admin', { role: 'admin' });
    const users = (await as(admin.id)('GET', '/api/admin/users')).json().users as { id: string; rating: string | null }[];
    expect(users.find((u) => u.id === s.id)!.rating).toBe('passing');
    expect(users.find((u) => u.id === admin.id)!.rating).toBeNull();
  });
});
