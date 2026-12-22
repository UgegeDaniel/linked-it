import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';

// Tutors (T1 to T3), adding a tutor (S10), change requests (S9) and the parent's change (P3).

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});

const REPO_HEADER = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Subject', 'Explanation', 'Topic', 'QuestionID', 'Status'];
const row = (subject: string, n: number) => [`${subject} question ${n}`, 'w', 'x', 'y', 'z', 'x', subject, 'Because x.', 'Basics', `${subject}-${n}`, 'Active'];
const REPO = [REPO_HEADER, ...['Mathematics', 'Physics', 'Chemistry'].flatMap((s) => Array.from({ length: 60 }, (_, i) => row(s, i + 1)))];

// Thursday 17 December 2026, 10:00 in Lagos.
const THURSDAY = new Date('2026-12-17T09:00:00Z');
const HOUR = 60 * 60 * 1000;

describe('tutors and change requests', () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;
  let mailer: MemoryMailer;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(THURSDAY);
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    mailer = new MemoryMailer();
    app = buildApp(config, store, mailer);
    await app.ready();
  });

  afterEach(() => vi.useRealTimers());

  type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
  function signedIn(id: string) {
    const cookie = `sid=${app.signCookie(`${id}:0`)}`;
    return (method: Method, url: string, payload?: object) => app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  }

  function account(name: string, role: 'learner' | 'admin', extra: Partial<Parameters<Store['users']['insert']>[0]> = {}) {
    const id = store.newId();
    store.users.insert({
      id,
      googleId: `g-${id}`,
      email: `${name.split(' ')[0]!.toLowerCase()}@example.test`,
      name,
      pictureUrl: null,
      role,
      ageBand: null,
      onboardedAt: null,
      createdAt: new Date('2026-12-01T08:00:00Z'),
      dateOfBirth: null,
      sessionEpoch: 0,
      lastSignInAt: null,
      lastSeenAt: null,
      ...extra,
    });
    return { id, call: signedIn(id) };
  }

  function student(name = 'Tobi Okafor', parentEmail: string | null = 'ngozi@example.test') {
    const s = account(name, 'learner', { ageBand: 'student', onboardedAt: new Date('2026-12-14T08:00:00Z') });
    store.settings.insert({
      userId: s.id,
      subjectIds: ['mathematics', 'physics', 'chemistry'],
      questionsPerDay: 60,
      morningReminder: false,
      eveningNudge: false,
      timeZone: 'Africa/Lagos',
      theme: 'ember',
      mode: 'light',
      focusSubjectIds: [],
      testDays: 'every',
    });
    store.students.insert({
      userId: s.id,
      firstName: name.split(' ')[0]!,
      country: 'Nigeria',
      examIds: ['waec', 'jamb'],
      parentName: parentEmail ? 'Ngozi Okafor' : null,
      parentEmail,
      parentPhone: null,
      consentNeeded: parentEmail !== null,
      consentNonce: null,
      consentSentAt: null,
      consentSends: 0,
      approvedAt: new Date('2026-12-14T08:00:00Z'),
      createdAt: new Date('2026-12-14T08:00:00Z'),
      tutorId: null,
      region: null,
      classId: null,
    });
    return s;
  }

  async function tutor(name = 'Emeka Bello', dateOfBirth = '1985-04-02') {
    const t = account(name, 'learner');
    const res = await t.call('POST', '/api/tutor/signup', {
      dateOfBirth,
      timeZone: 'Africa/Lagos',
      fullName: `Mr ${name}`,
      phone: '+234 801 234 5678',
      subjectIds: ['mathematics', 'physics', 'chemistry'],
      examIds: ['waec', 'jamb'],
    });
    return { ...t, res, code: store.tutors.rows.find((r) => r.userId === t.id)?.code ?? '' };
  }

  const ask = { questionsPerDay: 40, focusSubjectIds: ['mathematics', 'chemistry'], reason: 'I finish school late on weekdays' };
  const settingsOf = (id: string) => store.settings.rows.find((s) => s.userId === id)!;
  const parentLink = () => /\/parent\/(\S+)/.exec(mailer.sent.at(-1)!.text)?.[1];

  it('signs up tutors who are 18 or over, with a code and verified, and keeps them out of learner screens', async () => {
    const young = await tutor('Ada Young', '2009-01-01');
    expect(young.res.statusCode).toBe(403);
    expect(young.res.json()).toEqual({ error: 'too_young_to_tutor' });

    const t = await tutor();
    expect(t.res.statusCode).toBe(200);
    expect(t.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const me = (await t.call('GET', '/api/me')).json();
    expect(me).toMatchObject({ role: 'tutor', onboarded: true, student: null });
    const home = (await t.call('GET', '/api/tutor/home')).json();
    expect(home).toMatchObject({ name: 'Mr Emeka Bello', isDefault: false, verified: true, code: t.code, students: [], pending: [] });
    expect((await t.call('GET', '/api/today')).statusCode).toBe(403);
    expect((await t.call('GET', '/api/student/today')).statusCode).toBe(403);
    expect((await t.call('POST', '/api/tutor/signup', { dateOfBirth: '1985-04-02' })).statusCode).toBe(409);
  });

  it('gives students without their own tutor to the admin, until they add one by code', async () => {
    const admin = account('Daniel Ugege', 'admin');
    const s = student();
    const t = await tutor();

    let mine = (await s.call('GET', '/api/student/tutor')).json();
    expect(mine.tutor).toMatchObject({ name: 'Daniel Ugege', isDefault: true });
    expect((await admin.call('GET', '/api/tutor/home')).json().students.map((x: { id: string }) => x.id)).toEqual([s.id]);

    expect((await s.call('GET', '/api/tutors/ZZZZZZ')).statusCode).toBe(404);
    expect((await s.call('GET', `/api/tutors/${t.code.toLowerCase()}`)).json()).toMatchObject({
      name: 'Mr Emeka Bello',
      verified: true,
      subjects: ['Maths', 'Physics', 'Chemistry'],
    });
    mine = (await s.call('POST', '/api/student/tutor', { code: t.code })).json();
    expect(mine.tutor).toMatchObject({ name: 'Mr Emeka Bello', isDefault: false });

    expect((await admin.call('GET', '/api/tutor/home')).json().students).toEqual([]);
    const home = (await t.call('GET', '/api/tutor/home')).json();
    expect(home.students).toMatchObject([{ id: s.id, name: 'Tobi Okafor', exams: ['WAEC', 'JAMB'], week: { done: 0, of: 7 } }]);
    // The parent hears about it, with a link to change the test themselves.
    expect(mailer.sent.at(-1)).toMatchObject({ to: 'ngozi@example.test', subject: 'Tobi added a tutor on linkedIt' });
    expect(parentLink()).toBeTruthy();

    // Another tutor can't see this student.
    const other = await tutor('Funmi Ade');
    expect((await other.call('GET', `/api/tutor/students/${s.id}`)).statusCode).toBe(404);

    // Removing the tutor goes back to the default.
    expect((await s.call('DELETE', '/api/student/tutor')).json().tutor.isDefault).toBe(true);

    // Switching back and forth doesn't email the parent again the same day.
    const emails = mailer.sent.length;
    await s.call('POST', '/api/student/tutor', { code: t.code });
    await s.call('DELETE', '/api/student/tutor');
    await s.call('POST', '/api/student/tutor', { code: other.code });
    expect(mailer.sent.length).toBe(emails);
  });

  it("doesn't send the parent's link for an 18 to 20 year old, whose parent email nobody checked", async () => {
    const s = student('Ada Obi');
    store.students.rows.find((x) => x.userId === s.id)!.consentNeeded = false;
    const t = await tutor();
    expect((await s.call('POST', '/api/student/tutor', { code: t.code })).statusCode).toBe(200);
    expect(mailer.sent).toHaveLength(0);
  });

  it('lets the tutor approve a request with changes, which the next test uses', async () => {
    const s = student();
    const t = await tutor();
    await s.call('POST', '/api/student/tutor', { code: t.code });

    const sent = (await s.call('POST', '/api/student/requests', ask)).json();
    expect(sent.request).toMatchObject({ status: 'pending', questionsPerDay: 40, reason: ask.reason });
    expect(settingsOf(s.id).questionsPerDay).toBe(60); // unchanged until decided

    const home = (await t.call('GET', '/api/tutor/home')).json();
    expect(home.pending).toHaveLength(1);
    const id = home.pending[0].id;
    const detail = (await t.call('GET', `/api/tutor/requests/${id}`)).json();
    expect(detail.now.split.map((x: { count: number }) => x.count)).toEqual([20, 20, 20]);
    expect(detail.minTestDays).toBe(4);

    const decided = await t.call('POST', `/api/tutor/requests/${id}`, {
      decision: 'approve',
      questionsPerDay: 30,
      focusSubjectIds: ['mathematics'],
      testDays: 'school',
    });
    expect(decided.json().request).toMatchObject({ status: 'approved', applied: { questionsPerDay: 30, testDays: 'school' } });
    expect(settingsOf(s.id)).toMatchObject({ questionsPerDay: 30, focusSubjectIds: ['mathematics'], testDays: 'school' });
    expect((await t.call('POST', `/api/tutor/requests/${id}`, { decision: 'decline' })).statusCode).toBe(409);

    // Friday's test: 30 questions, Maths with twice the share.
    vi.setSystemTime(new Date(THURSDAY.getTime() + 24 * HOUR));
    const today = (await s.call('GET', '/api/student/today')).json();
    expect(today.test.total).toBe(30);
    expect(today.test.split.map((x: { count: number }) => x.count)).toEqual([15, 8, 7]);
    expect(today.week.of).toBe(5);

    // Saturday: a day off on school days only.
    vi.setSystemTime(new Date(THURSDAY.getTime() + 48 * HOUR));
    expect((await s.call('GET', '/api/student/today')).json()).toMatchObject({ test: null, dayOff: true });
  });

  it('applies a request the tutor leaves for 48 hours, and keeps only the latest request', async () => {
    const admin = account('Daniel Ugege', 'admin');
    const s = student();
    await s.call('POST', '/api/student/requests', { ...ask, questionsPerDay: 90 });
    const latest = (await s.call('POST', '/api/student/requests', ask)).json().request;
    expect(store.requests.rows.filter((r) => r.status === 'pending')).toHaveLength(1);

    vi.setSystemTime(new Date(THURSDAY.getTime() + 47 * HOUR));
    expect((await admin.call('GET', '/api/tutor/home')).json().pending).toHaveLength(1);
    vi.setSystemTime(new Date(THURSDAY.getTime() + 49 * HOUR));
    const view = (await s.call('GET', '/api/student/tutor')).json();
    expect(view.request).toMatchObject({ id: latest.id, status: 'auto' });
    expect(settingsOf(s.id)).toMatchObject({ questionsPerDay: 40, focusSubjectIds: ['mathematics', 'chemistry'] });
  });

  it('turns down changes outside the choices', async () => {
    const s = student();
    for (const bad of [
      { ...ask, questionsPerDay: 45 },
      { ...ask, focusSubjectIds: ['biology'] },
      { ...ask, focusSubjectIds: ['mathematics', 'physics', 'chemistry', 'mathematics', 'x'] },
      { ...ask, reason: 'see https://example.test' },
      { ...ask, reason: 'go to example.com/x' },
    ])
      expect((await s.call('POST', '/api/student/requests', bad)).statusCode).toBe(400);
  });

  it("applies the parent's change at once and lets it stand over the tutor's for 7 days", async () => {
    const s = student();
    const t = await tutor();
    await s.call('POST', '/api/student/tutor', { code: t.code });
    const token = parentLink()!;
    await s.call('POST', '/api/student/requests', ask);
    const pendingId = store.requests.rows.find((r) => r.status === 'pending')!.id;

    const page = await app.inject({ method: 'GET', url: `/api/parent/${token}` });
    expect(page.json()).toMatchObject({ firstName: 'Tobi', tutorName: 'Mr Emeka Bello', test: { questionsPerDay: 60 } });
    const done = await app.inject({
      method: 'POST',
      url: `/api/parent/${token}`,
      payload: { questionsPerDay: 30, focusSubjectIds: ['physics'], note: 'Exams start in March' },
    });
    expect(done.statusCode).toBe(200);
    expect(settingsOf(s.id)).toMatchObject({ questionsPerDay: 30, focusSubjectIds: ['physics'] });
    // The student's request gives way, the tutor is told, and can't change it back this week.
    expect(store.requests.rows.find((r) => r.id === pendingId)!.status).toBe('superseded');
    expect(mailer.sent.at(-1)).toMatchObject({ to: 'emeka@example.test', subject: 'Ngozi Okafor changed Tobi’s daily test' });
    expect((await t.call('PUT', `/api/tutor/students/${s.id}/test`, { questionsPerDay: 60, focusSubjectIds: [], testDays: 'every' })).json()).toEqual({
      error: 'parent_choice_stands',
    });
    expect((await s.call('POST', '/api/student/requests', ask)).json()).toEqual({ error: 'parent_choice_stands' });

    vi.setSystemTime(new Date(THURSDAY.getTime() + 7 * 24 * HOUR + HOUR));
    expect((await t.call('PUT', `/api/tutor/students/${s.id}/test`, { questionsPerDay: 60, focusSubjectIds: [], testDays: 'every' })).statusCode).toBe(200);
  });

  it("stops the parent's link working when it expires or the parent changes", async () => {
    const s = student();
    const t = await tutor();
    await s.call('POST', '/api/student/tutor', { code: t.code });
    const token = parentLink()!;
    expect((await app.inject({ method: 'GET', url: `/api/parent/${token}x` })).statusCode).toBe(404);

    const row = store.students.rows.find((x) => x.userId === s.id)!;
    row.parentEmail = 'someone-else@example.test';
    expect((await app.inject({ method: 'GET', url: `/api/parent/${token}` })).statusCode).toBe(404);
    row.parentEmail = 'ngozi@example.test';
    expect((await app.inject({ method: 'GET', url: `/api/parent/${token}` })).statusCode).toBe(200);

    vi.setSystemTime(new Date(THURSDAY.getTime() + 9 * 24 * HOUR));
    expect((await app.inject({ method: 'GET', url: `/api/parent/${token}` })).statusCode).toBe(410);
  });

  it('records a tutor changing a test directly, for the Saturday report', async () => {
    const s = student();
    const t = await tutor();
    await s.call('POST', '/api/student/tutor', { code: t.code });
    expect((await t.call('PUT', `/api/tutor/students/${s.id}/test`, { questionsPerDay: 40, focusSubjectIds: ['chemistry'], testDays: 'school' })).statusCode).toBe(200);
    expect(store.testChanges.rows).toEqual([
      { id: expect.any(String), studentId: s.id, by: t.id, summary: '40 questions on school days, more Chemistry', at: THURSDAY },
    ]);
  });

  it('removes a deleted student’s sends, test changes and email times', async () => {
    const s = student();
    const t = await tutor();
    await s.call('POST', '/api/student/tutor', { code: t.code });
    await t.call('PUT', `/api/tutor/students/${s.id}/test`, { questionsPerDay: 40, focusSubjectIds: [], testDays: 'every' });
    store.sends.insert({ kind: 'morning', userId: s.id, forDate: '2026-12-17', key: '', at: THURSDAY });
    store.emailTimes.insert({ userId: s.id, morningHour: 6, morningDays: 'every', eveningHour: 19, eveningDays: 'every', reportDay: 'sat', reportHour: 9, setBy: t.id, setAt: THURSDAY });
    expect((await s.call('DELETE', '/api/me')).statusCode).toBe(200);
    expect(store.testChanges.rows).toEqual([]);
    expect(store.sends.rows).toEqual([]);
    expect(store.emailTimes.rows).toEqual([]);
  });

  it("gives a deleted tutor's students back to the default tutor", async () => {
    const s = student();
    const t = await tutor();
    await s.call('POST', '/api/student/tutor', { code: t.code });
    expect((await t.call('DELETE', '/api/me')).statusCode).toBe(200);
    expect(store.students.rows.find((x) => x.userId === s.id)!.tutorId).toBeNull();
    expect(store.tutors.rows).toHaveLength(0);
  });
});
