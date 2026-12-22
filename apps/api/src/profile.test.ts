import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';
import { addStudent, addUser, REPO } from './test-fixtures.js';

// A student's country, region, class and exams: the prompt for students who signed up before classes,
// and the profile they edit in Settings. A profile save never changes subjects.

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});
const NOW = new Date('2026-12-17T09:00:00Z');

describe('a student’s profile', () => {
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
  const rowOf = (id: string) => store.students.rows.find((s) => s.userId === id)!;

  it('asks a student who signed up before classes for their class, on Today and in the profile', async () => {
    const s = addStudent(store);
    expect((await as(s.id)('GET', '/api/student/today')).json().profileUpdate).toBe('class');
    expect((await as(s.id)('GET', '/api/student/profile')).json()).toEqual({
      country: 'Nigeria',
      region: null,
      classId: null,
      examIds: ['waec', 'jamb'],
      profileUpdate: 'class',
      missingRequired: ['english-language'],
    });
  });

  it('saves a profile without touching subjects, and names the required subjects still missing', async () => {
    const s = addStudent(store);
    const subjects = [...store.settings.rows.find((x) => x.userId === s.id)!.subjectIds];
    const res = await as(s.id)('PUT', '/api/student/profile', { country: 'Nigeria', region: null, classId: 'ss3', examIds: ['waec', 'nabteb'] });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ classId: 'ss3', examIds: ['waec', 'nabteb'], profileUpdate: null, missingRequired: ['english-language'] });
    expect(rowOf(s.id)).toMatchObject({ classId: 'ss3', region: null, examIds: ['waec', 'nabteb'] });
    expect(store.settings.rows.find((x) => x.userId === s.id)!.subjectIds).toEqual(subjects);
    expect((await as(s.id)('GET', '/api/student/today')).json().profileUpdate).toBeNull();
  });

  it('refuses an exam or class that doesn’t fit, and leaves the profile as it was', async () => {
    const s = addStudent(store);
    const put = (body: object) => as(s.id)('PUT', '/api/student/profile', body);
    expect((await put({ country: 'United Kingdom', region: 'England', classId: 'year-11', examIds: ['gcse'] })).json()).toEqual({ error: 'retired_exam' });
    expect((await put({ country: 'Nigeria', region: null, classId: 'year-11', examIds: ['waec'] })).json()).toEqual({ error: 'unknown_class' });
    expect((await put({ country: 'Nigeria', region: null, classId: 'ss3', examIds: ['gcse-aqa'] })).json()).toEqual({ error: 'unknown_exam' });
    expect((await put({ country: 'Nigeria', region: 'Alberta', classId: 'ss3', examIds: ['waec'] })).statusCode).toBe(400);
    expect(rowOf(s.id)).toMatchObject({ country: 'Nigeria', classId: null, examIds: ['waec', 'jamb'] });
  });

  it('asks a student on a retired exam to choose the exact one', async () => {
    const s = addStudent(store);
    Object.assign(rowOf(s.id), { country: 'United Kingdom', region: 'England', classId: 'year-11', examIds: ['gcse'] });
    expect((await as(s.id)('GET', '/api/student/profile')).json().profileUpdate).toBe('exam');
    expect((await as(s.id)('GET', '/api/student/today')).json().profileUpdate).toBe('exam');
  });

  it('is for approved students only', async () => {
    const adult = addUser(store, 'Ada Obi', { dateOfBirth: '1990-01-01' });
    const waiting = addStudent(store, 'Kemi Bello', { approved: false });
    for (const u of [adult, waiting]) {
      expect((await as(u.id)('GET', '/api/student/profile')).statusCode).toBe(404);
      expect((await as(u.id)('PUT', '/api/student/profile', { country: 'Nigeria', region: null, classId: 'ss3', examIds: ['waec'] })).statusCode).toBe(404);
    }
  });
});
