import { DEFAULT_SCHEDULE } from '@linkedit/core';
import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';
import { parentLinkToken } from './parent-link.js';
import { addSettings, addStudent, addUser, REPO } from './test-fixtures.js';

// Who sets test days and email times: adults themselves; students' test days by tutor, parent and admin;
// students' emails by themselves from 18, else by their tutor and the admin.

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});
const NOW = new Date('2026-12-17T09:00:00Z');
const EMAILS = { morning: { hour: 6, days: ['mon', 'wed', 'fri'] }, evening: { hour: 20, days: ['mon'] }, report: { hour: 10, day: 'wed' } };

describe('test days and email times', () => {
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

  type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
  const as = (id: string) => (method: Method, url: string, payload?: object) =>
    app.inject({ method, url, headers: { cookie: `sid=${app.signCookie(`${id}:0`)}` }, ...(payload ? { payload } : {}) });
  const testDaysOf = (id: string) => store.settings.rows.find((s) => s.userId === id)!.testDays;

  function adult() {
    const u = addUser(store, 'Ada Obi', { dateOfBirth: '1990-01-01' });
    addSettings(store, u.id);
    return u;
  }
  const student = (name: string, dateOfBirth: string) => addStudent(store, name, { user: { dateOfBirth } });

  async function tutorOf(...studentIds: string[]) {
    const t = addUser(store, 'Emeka Bello', { ageBand: null, onboardedAt: null, dateOfBirth: null });
    const res = await as(t.id)('POST', '/api/tutor/signup', {
      dateOfBirth: '1985-04-02',
      timeZone: 'Africa/Lagos',
      fullName: 'Mr Emeka Bello',
      phone: '+234 801 234 5678',
      subjectIds: ['mathematics', 'physics', 'chemistry'],
      examIds: ['waec', 'jamb'],
    });
    expect(res.statusCode).toBe(200);
    for (const id of studentIds) {
      const row = store.students.rows.find((s) => s.userId === id)!;
      row.tutorId = t.id;
    }
    return t;
  }

  describe('an adult', () => {
    it('sees and sets their own test days, at least 4', async () => {
      const a = adult();
      const s = (await as(a.id)('GET', '/api/settings')).json();
      expect(s).toMatchObject({ testDays: 'every', canEditTestDays: true, canEditEmails: true, minTestDays: 4, emailsSetBy: null, parentReport: false });
      expect(s.emails).toEqual(DEFAULT_SCHEDULE);
      expect((await as(a.id)('PATCH', '/api/settings', { testDays: 'mon,tue' })).json()).toEqual({ error: 'too_few_test_days' });
      expect((await as(a.id)('PATCH', '/api/settings', { testDays: 'thu,mon,tue,wed' })).statusCode).toBe(200);
      expect(testDaysOf(a.id)).toBe('mon,tue,wed,thu');
    });

    it('sets their own email times', async () => {
      const a = adult();
      expect((await as(a.id)('PATCH', '/api/settings', { emails: EMAILS })).statusCode).toBe(200);
      const s = (await as(a.id)('GET', '/api/settings')).json();
      expect(s.emails).toEqual(EMAILS);
      expect(s.emailsSetBy).toBe('you');
      expect((await as(a.id)('PATCH', '/api/settings', { emails: { ...EMAILS, report: { hour: 24, day: 'wed' } } })).statusCode).toBe(400);
    });
  });

  describe('a student', () => {
    it('of 18 or more sets their email times but not their test days', async () => {
      const s = student('Bola Ade', '2007-06-01');
      expect((await as(s.id)('GET', '/api/settings')).json()).toMatchObject({ canEditTestDays: false, canEditEmails: true, parentReport: true });
      expect((await as(s.id)('PATCH', '/api/settings', { emails: EMAILS })).statusCode).toBe(200);
      expect((await as(s.id)('PATCH', '/api/settings', { testDays: 'mon,tue,wed,thu' })).json()).toEqual({ error: 'ask_your_tutor' });
    });

    it('under 18 sets neither', async () => {
      const s = student('Tobi Okafor', '2010-06-01');
      expect((await as(s.id)('GET', '/api/settings')).json()).toMatchObject({ canEditTestDays: false, canEditEmails: false });
      expect((await as(s.id)('PATCH', '/api/settings', { emails: EMAILS })).json()).toEqual({ error: 'ask_your_tutor' });
      expect(store.emailTimes.rows).toEqual([]);
    });
  });

  describe('a tutor', () => {
    it('sets chosen test days, at least the minimum', async () => {
      const s = student('Tobi Okafor', '2010-06-01');
      const t = await tutorOf(s.id);
      const put = (testDays: string) => as(t.id)('PUT', `/api/tutor/students/${s.id}/test`, { questionsPerDay: 40, focusSubjectIds: [], testDays });
      expect((await put('mon,tue')).json()).toEqual({ error: 'too_few_test_days' });
      expect((await put('mon,wed,fri,sat')).statusCode).toBe(200);
      expect(testDaysOf(s.id)).toBe('mon,wed,fri,sat');
      expect(store.testChanges.rows.at(-1)!.summary).toBe('40 questions on Mon, Wed, Fri and Sat');
    });

    it('sets the email times of their students under 18 only', async () => {
      const young = student('Tobi Okafor', '2010-06-01');
      const older = student('Bola Ade', '2007-06-01');
      const other = student('Chidi Eze', '2010-06-01');
      const t = await tutorOf(young.id, older.id);
      expect((await as(t.id)('PUT', `/api/tutor/students/${young.id}/emails`, EMAILS)).statusCode).toBe(200);
      expect((await as(young.id)('GET', '/api/settings')).json()).toMatchObject({ emails: EMAILS, emailsSetBy: 'tutor' });
      expect((await as(t.id)('PUT', `/api/tutor/students/${older.id}/emails`, EMAILS)).json()).toEqual({ error: 'student_sets_own' });
      expect((await as(t.id)('PUT', `/api/tutor/students/${other.id}/emails`, EMAILS)).statusCode).toBe(404);
      expect((await as(t.id)('GET', `/api/tutor/students/${young.id}`)).json()).toMatchObject({ emails: EMAILS, emailsEditable: true, minTestDays: 4 });
    });
  });

  it('lets a parent choose their child’s test days', async () => {
    const s = student('Tobi Okafor', '2010-06-01');
    const token = parentLinkToken(config.SESSION_SECRET, s.id, 'ngozi@example.test', NOW);
    expect((await app.inject({ method: 'GET', url: `/api/parent/${token}` })).json()).toMatchObject({ minTestDays: 4 });
    const res = await app.inject({
      method: 'POST',
      url: `/api/parent/${token}`,
      payload: { questionsPerDay: 40, focusSubjectIds: [], note: '', testDays: 'school' },
    });
    expect(res.statusCode).toBe(200);
    expect(testDaysOf(s.id)).toBe('school');
  });

  describe('the admin', () => {
    it('sets anyone’s test days and email times', async () => {
      const admin = addUser(store, 'Dan Admin', { role: 'admin' });
      const s = student('Tobi Okafor', '2010-06-01');
      const res = await as(admin.id)('PATCH', `/api/admin/users/${s.id}`, { testDays: 'mon,tue,wed,thu,fri,sat', emails: EMAILS });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ testDays: 'mon,tue,wed,thu,fri,sat', emails: EMAILS, minTestDays: 4 });
      expect((await as(s.id)('GET', '/api/settings')).json()).toMatchObject({ emailsSetBy: 'admin' });
      expect((await as(admin.id)('PATCH', `/api/admin/users/${s.id}`, { testDays: 'mon' })).json()).toEqual({ error: 'too_few_test_days' });
    });

    it('sets the minimum number of test days, and nobody else can', async () => {
      const admin = addUser(store, 'Dan Admin', { role: 'admin' });
      const a = adult();
      expect((await as(admin.id)('GET', '/api/admin/config')).json()).toEqual({ minTestDays: 4, passMark: 50 });
      expect((await as(a.id)('PUT', '/api/admin/config', { minTestDays: 2 })).statusCode).toBe(403);
      expect((await as(admin.id)('PUT', '/api/admin/config', { minTestDays: 8 })).statusCode).toBe(400);
      expect((await as(admin.id)('PUT', '/api/admin/config', { minTestDays: 5 })).json()).toEqual({ minTestDays: 5, passMark: 50 });
      expect((await as(a.id)('PATCH', '/api/settings', { testDays: 'mon,tue,wed,thu' })).json()).toEqual({ error: 'too_few_test_days' });
      // A schedule saved before the minimum went up keeps working: saving other settings doesn't trip it.
      expect((await as(a.id)('PATCH', '/api/settings', { testDays: 'every', theme: 'ember' })).statusCode).toBe(200);
    });
  });
});
