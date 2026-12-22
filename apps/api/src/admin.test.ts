import { MemorySheetClient, Store, type User } from '@linkedit/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { defaultTutor } from './tutor-service.js';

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

    it('counts scheduled emails sent in the last 7 days', async () => {
      const a = admin();
      const at = (days: number) => new Date(Date.now() - days * DAY);
      store.sends.insertMany([
        { kind: 'report', userId: 'x', forDate: '', key: '', at: at(1) },
        { kind: 'morning', userId: 'x', forDate: '', key: '', at: at(2) },
        { kind: 'morning', userId: 'y', forDate: '', key: '', at: at(3) },
        { kind: 'evening', userId: 'x', forDate: '', key: '', at: at(9) },
        { kind: 'report-stopped', userId: 'x', forDate: '', key: 'k', at: at(1) },
      ]);
      const o = (await a.call('GET', '/api/admin/overview')).json();
      expect(o.emails7d).toEqual({ report: 1, morning: 2, evening: 0 });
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

  describe('changing', () => {
    /** A date of birth for someone who turned `age` about a month ago. */
    const bornAgo = (age: number) => {
      const d = new Date();
      d.setUTCFullYear(d.getUTCFullYear() - age);
      d.setUTCMonth(d.getUTCMonth() - 1);
      return d.toISOString().slice(0, 10);
    };

    function student(name: string, age: number, over: { consentNeeded?: boolean; approved?: boolean } = {}) {
      const p = person(name, { ageBand: 'student', dateOfBirth: bornAgo(age) });
      const consentNeeded = over.consentNeeded ?? age < 18;
      store.students.insert({
        userId: p.user.id,
        firstName: name,
        country: 'NG',
        examIds: [],
        parentName: 'Parent',
        parentEmail: 'parent@example.test',
        parentPhone: null,
        consentNeeded,
        consentNonce: 'nonce-1',
        consentSentAt: new Date(),
        consentSends: 1,
        approvedAt: over.approved === false ? null : consentNeeded ? new Date() : null,
        createdAt: new Date(),
        tutorId: null,
        region: null,
        classId: null,
      });
      return p;
    }

    function tutor(name: string) {
      const p = person(name, { role: 'tutor', ageBand: null });
      store.tutors.insert({
        userId: p.user.id,
        fullName: `${name} Full`,
        phone: null,
        subjectIds: [],
        examIds: [],
        code: `C${name}`,
        verifiedAt: new Date(),
        createdAt: new Date(),
      });
      return p;
    }

    const edit = (a: ReturnType<typeof admin>, id: string, body: object) => a.call('PATCH', `/api/admin/users/${id}`, body);
    const log = () => store.adminLog.rows;

    it('makes an adult an admin and logs the change', async () => {
      const a = admin();
      const b = person('Bola');
      const res = await edit(a, b.user.id, { admin: true });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ role: 'admin', type: 'admin' });
      expect(log()).toEqual([expect.objectContaining({ adminId: a.user.id, userId: b.user.id, action: 'edit' })]);
      expect(JSON.parse(log()[0]!.details)).toEqual({ role: ['learner', 'admin'] });
    });

    it('never makes a student an admin', async () => {
      const a = admin();
      const s = student('Kid', 16);
      expect((await edit(a, s.user.id, { admin: true })).json()).toEqual({ error: 'not_for_students' });
      expect(s.user.role).toBe('learner');
    });

    it('returns a tutor who loses admin to being a tutor', async () => {
      const a = admin();
      const t = tutor('Tee');
      t.user.role = 'admin';
      expect((await edit(a, t.user.id, { admin: false })).json()).toMatchObject({ role: 'tutor' });
    });

    it('refuses to remove admin when the account could not be used afterwards', async () => {
      const a = admin();
      const b = person('Bare', { role: 'admin', ageBand: null });
      expect((await edit(a, b.user.id, { admin: false })).json()).toEqual({ error: 'unusable_account' });
      expect(b.user.role).toBe('admin');
    });

    it('does not let an admin change or delete their own account here', async () => {
      const a = admin();
      expect((await edit(a, a.user.id, { admin: false })).json()).toEqual({ error: 'cannot_change_self' });
      expect((await a.call('DELETE', `/api/admin/users/${a.user.id}`)).json()).toEqual({ error: 'cannot_change_self' });
      expect(a.user.role).toBe('admin');
    });

    it('changes an adult date of birth only within the adult age group', async () => {
      const a = admin();
      const b = person('Bola');
      expect((await edit(a, b.user.id, { dateOfBirth: bornAgo(40) })).statusCode).toBe(200);
      expect(b.user.dateOfBirth).toBe(bornAgo(40));
      expect((await edit(a, b.user.id, { dateOfBirth: bornAgo(16) })).json()).toEqual({ error: 'age_group_change' });
      expect(b.user.dateOfBirth).toBe(bornAgo(40));
    });

    it('refuses a student date of birth that changes whether a parent must approve', async () => {
      const a = admin();
      const s = student('Nineteen', 19);
      expect((await edit(a, s.user.id, { dateOfBirth: bornAgo(17) })).json()).toEqual({ error: 'age_group_change' });
      expect((await edit(a, s.user.id, { dateOfBirth: bornAgo(20) })).statusCode).toBe(200);
    });

    it('cancels the old approval link when a waiting student’s parent email changes', async () => {
      const a = admin();
      const s = student('Wait', 15, { approved: false });
      const res = await edit(a, s.user.id, { parentEmail: 'New.Parent@Example.test' });
      expect(res.statusCode).toBe(200);
      const row = store.students.rows.find((x) => x.userId === s.user.id)!;
      expect(row).toMatchObject({ parentEmail: 'new.parent@example.test', consentNonce: null });
    });

    it('changes a daily test only for adults', async () => {
      const a = admin();
      const s = student('Kid', 16);
      expect((await edit(a, s.user.id, { questionsPerDay: 10 })).json()).toEqual({ error: 'adults_only' });
      const b = person('Bola');
      expect((await edit(a, b.user.id, { firstName: 'B' })).json()).toEqual({ error: 'students_only' });
    });

    it('saves nothing when one field is wrong', async () => {
      const a = admin();
      const b = person('Bola');
      adultSettings(b.user.id);
      expect((await edit(a, b.user.id, { name: 'Changed', subjectIds: ['no-such-subject'] })).json()).toEqual({ error: 'unknown_subjects' });
      expect(b.user.name).toBe('Bola');
      expect(log()).toHaveLength(0);
      expect((await edit(a, b.user.id, { questionsPerDay: 7, subjectIds: ['data-analysis'] })).json()).toMatchObject({ settings: { questionsPerDay: 7 } });
    });

    it('renames a tutor where students see it too', async () => {
      const a = admin();
      const t = tutor('Tee');
      await edit(a, t.user.id, { name: 'Mrs Tee' });
      expect(t.user.name).toBe('Mrs Tee');
      expect(store.tutors.rows.find((x) => x.userId === t.user.id)!.fullName).toBe('Mrs Tee');
    });

    it('lets a tutor made admin keep their own students', async () => {
      const a = admin();
      const t = tutor('Tee');
      const kid = student('Kid', 16);
      store.students.rows.find((x) => x.userId === kid.user.id)!.tutorId = t.user.id;
      expect((await edit(a, t.user.id, { admin: true })).statusCode).toBe(200);
      const home = (await t.call('GET', '/api/tutor/home')).json();
      expect(home.students.map((x: { id: string }) => x.id)).toContain(kid.user.id);
    });

    it('keeps the admin set in the sheet as the default tutor when someone older is made admin', async () => {
      const friend = person('Friend', { createdAt: new Date(Date.now() - 30 * DAY) });
      const a = admin();
      expect(defaultTutor(store)?.id).toBe(a.user.id);
      expect((await edit(a, friend.user.id, { admin: true })).statusCode).toBe(200);
      expect(defaultTutor(store)?.id).toBe(a.user.id);
    });

    it('corrects the date of birth of a student who has turned 18 since signing up', async () => {
      const a = admin();
      const s = student('Grown', 19, { consentNeeded: true });
      const d = new Date(`${s.user.dateOfBirth}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 3);
      const fixed = d.toISOString().slice(0, 10);
      expect((await edit(a, s.user.id, { dateOfBirth: fixed })).statusCode).toBe(200);
      expect((await edit(a, s.user.id, { dateOfBirth: bornAgo(17) })).json()).toEqual({ error: 'age_group_change' });
    });

    it('deletes an account with everything it owns, and logs who it was', async () => {
      const a = admin();
      const b = person('Bola');
      submitted(b.user.id, 1, 2, 1);
      store.signIns.insert({ id: 's1', userId: b.user.id, at: new Date(), device: 'iPhone, Safari', place: 'Lagos, Nigeria' });
      expect((await a.call('DELETE', `/api/admin/users/${b.user.id}`)).json()).toEqual({ ok: true });
      expect(store.users.rows.some((u) => u.id === b.user.id)).toBe(false);
      expect(store.quizzes.rows.some((q) => q.userId === b.user.id)).toBe(false);
      expect(store.signIns.rows.some((x) => x.userId === b.user.id)).toBe(false);
      expect(log()).toEqual([expect.objectContaining({ action: 'delete', userId: b.user.id })]);
      expect(JSON.parse(log()[0]!.details)).toEqual({ name: 'Bola', email: 'bola@example.test' });
    });
  });
});
