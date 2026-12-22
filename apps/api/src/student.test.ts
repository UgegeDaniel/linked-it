import { MemorySheetClient, Store } from '@linkedit/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, hideConsentLink } from './app.js';
import { loadConfig } from './config.js';
import { consentToken } from './consent.js';
import { MemoryMailer } from './mailer.js';

// Student sign-up (S2–S5) and the parent's approval (P1), against an in-memory sheet and mailbox.

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});

/** A date of birth that makes someone `years` old today, give or take a day. */
function bornYearsAgo(years: number) {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() - 2);
  return d.toISOString().slice(0, 10);
}

const details = (over: object = {}) => ({
  country: 'Nigeria',
  region: null,
  classId: 'ss3',
  examIds: ['waec', 'jamb'],
  subjectIds: ['english-language', 'mathematics', 'physics'],
  firstName: 'Tobi',
  parent: {
    name: 'Ngozi Okafor',
    email: 'ngozi@example.test',
    phone: '0803 000 0000',
  },
  timeZone: 'Africa/Lagos',
  ...over,
});

describe('student sign-up', () => {
  let store: Store;
  let mailer: MemoryMailer;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    store = new Store(new MemorySheetClient(), { minWriteGapMs: 0 });
    await store.open();
    mailer = new MemoryMailer();
    app = buildApp(config, store, mailer);
    await app.ready();
  });

  function newUser(email: string, epoch = 0) {
    const id = store.newId();
    store.users.insert({
      id,
      googleId: `g-${email}`,
      email,
      name: 'Tobi Okafor',
      pictureUrl: null,
      role: 'learner',
      ageBand: null,
      onboardedAt: null,
      createdAt: new Date(),
      dateOfBirth: null,
      sessionEpoch: 0,
      lastSignInAt: null,
      lastSeenAt: null,
    });
    const cookie = `sid=${app.signCookie(`${id}:${epoch}`)}`;
    const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, payload?: object) =>
      app.inject({
        method,
        url: path,
        headers: { cookie },
        ...(payload ? { payload } : {}),
      });
    return { id, call };
  }

  const linkIn = (text: string) => /\/consent\/(\S+)/.exec(text)?.[1];
  const publicCall = (method: 'GET' | 'POST', token: string, payload?: object) =>
    app.inject({
      method,
      url: `/api/consent/${token}`,
      ...(payload ? { payload } : {}),
    });

  async function waitingStudent(email = 'tobi@example.test') {
    const u = newUser(email);
    expect(
      (
        await u.call('POST', '/api/onboarding/age', {
          dateOfBirth: bornYearsAgo(15),
        })
      ).json(),
    ).toEqual({ route: 'student' });
    const res = await u.call('POST', '/api/student/details', details());
    expect(res.statusCode).toBe(200);
    const token = linkIn(mailer.sent.at(-1)!.text)!;
    return { ...u, token };
  }

  it('asks an under-18’s parent by email, and opens the account when they approve', async () => {
    const u = newUser('tobi@example.test');
    await u.call('POST', '/api/onboarding/age', {
      dateOfBirth: bornYearsAgo(15),
    });
    expect((await u.call('GET', '/api/me')).json().student).toEqual({
      stage: 'details',
    });

    expect((await u.call('POST', '/api/student/details', details({ parent: null }))).json().error).toBe('parent_required');
    expect((await u.call('POST', '/api/student/details', details({ parent: { name: 'Me', email: 'TOBI@example.test' } }))).json().error).toBe(
      'parent_email_is_yours',
    );
    expect((await u.call('POST', '/api/student/details', details({ subjectIds: ['physics'] }))).json().error).toBe('missing_required');
    expect((await u.call('POST', '/api/student/details', details({ region: 'Alberta' }))).json().error).toBe('unknown_region');
    expect((await u.call('POST', '/api/student/details', details({ classId: 'jss1' }))).json().error).toBe('unknown_exam');
    expect((await u.call('POST', '/api/student/details', details({ country: 'United Kingdom', region: null, examIds: ['gcse-aqa'] }))).json().error).toBe(
      'region_needed',
    );
    expect(
      (
        await u.call(
          'POST',
          '/api/student/details',
          details({
            parent: { name: '<b>Ngozi</b>', email: 'n@example.test' },
          }),
        )
      ).statusCode,
    ).toBe(400);
    expect(mailer.sent).toHaveLength(0);

    const res = await u.call('POST', '/api/student/details', details());
    expect(res.json().status).toBe('waiting');
    expect(mailer.sent).toHaveLength(1);
    const sent = mailer.sent[0]!;
    expect(sent.to).toBe('ngozi@example.test');
    expect(sent.subject).toBe('Tobi wants to practise for WAEC and JAMB on linkedIt');
    expect(sent.text).toContain('Because Tobi is under 18');
    // The report day can be changed, so the email doesn't promise Saturday.
    expect(sent.text).toContain('A progress email to you every week');
    expect(sent.text).not.toContain('Saturday');
    const token = linkIn(sent.text)!;
    expect(token).toBeTruthy();

    // The student sees what their parent got, but never the link that approves it.
    const mine = (await u.call('GET', '/api/student')).json().student;
    expect(mine.emailPreview.subject).toBe(sent.subject);
    expect(mine.emailPreview.text).not.toContain('/consent/');
    expect(JSON.stringify(mine)).not.toContain(token);
    expect((await u.call('GET', '/api/me')).json().student).toEqual({
      stage: 'waiting',
    });
    expect((await u.call('GET', '/api/settings')).statusCode).toBe(403);
    // Once the parent has been asked, a new date of birth can't skip their approval.
    expect(
      (
        await u.call('POST', '/api/onboarding/age', {
          dateOfBirth: '1990-01-01',
        })
      ).statusCode,
    ).toBe(409);

    const page = await publicCall('GET', token);
    expect(page.json()).toMatchObject({
      status: 'pending',
      firstName: 'Tobi',
      parentName: 'Ngozi Okafor',
      exams: ['WAEC (WASSCE)', 'JAMB (UTME)'],
      subjects: ['English Language', 'Mathematics', 'Physics'],
    });
    expect((await publicCall('POST', token, { decision: 'approve' })).json()).toEqual({ status: 'approved' });
    // Used once: the link stops working, so it can't show the child's details later.
    expect((await publicCall('GET', token)).statusCode).toBe(404);
    await new Promise((r) => setTimeout(r, 0));
    expect(mailer.sent.at(-1)).toMatchObject({
      to: 'tobi@example.test',
      subject: 'Your linkedIt account is open',
    });

    const me = (await u.call('GET', '/api/me')).json();
    expect(me).toMatchObject({ onboarded: true, student: { stage: 'open' } });
    // Adult screens stay closed to students; settings show exam subjects, and only the look can change.
    expect((await u.call('GET', '/api/today')).json().error).toBe('student_account');
    expect((await u.call('GET', '/api/settings')).json()).toMatchObject({
      questionsPerDay: 60,
      subjects: [{ id: 'english-language' }, { id: 'mathematics' }, { id: 'physics' }],
    });
    expect((await u.call('PATCH', '/api/settings', { questionsPerDay: 10 })).json().error).toBe('ask_your_tutor');
    expect((await u.call('PATCH', '/api/settings', { theme: 'forest' })).statusCode).toBe(200);
    // Their data export has the sign-up details but not the approval secret.
    const exported = (await u.call('GET', '/api/me/export')).json();
    expect(exported.student).toMatchObject({
      parentEmail: 'ngozi@example.test',
    });
    expect(exported.student.consentNonce).toBeUndefined();
  });

  it('deletes everything when the parent says it isn’t their child', async () => {
    const u = await waitingStudent();
    expect((await publicCall('POST', u.token, { decision: 'reject' })).json()).toEqual({ status: 'rejected' });
    expect(store.users.rows.find((x) => x.id === u.id)).toBeUndefined();
    expect(store.students.rows).toHaveLength(0);
    expect(store.settings.rows).toHaveLength(0);
    expect((await publicCall('GET', u.token)).statusCode).toBe(404);
  });

  it('refuses tampered, expired and replaced links', async () => {
    const u = await waitingStudent();
    expect((await publicCall('GET', `${u.token}x`)).statusCode).toBe(404);
    expect((await publicCall('GET', 'bm90LmEudG9rZW4.c2lnbmF0dXJl')).statusCode).toBe(404);

    const student = store.students.rows[0]!;
    const old = consentToken(config.SESSION_SECRET, u.id, student.consentNonce!, new Date(Date.now() - 8 * 24 * 3600 * 1000));
    expect((await publicCall('GET', old)).statusCode).toBe(410);

    // Too soon to send again; a minute later, a new parent email replaces the link.
    expect((await u.call('POST', '/api/student/resend', {})).statusCode).toBe(429);
    student.consentSentAt = new Date(Date.now() - 2 * 60_000);
    const resent = await u.call('POST', '/api/student/resend', {
      parent: { name: 'Ada Okafor', email: 'ada@example.test' },
    });
    expect(resent.statusCode).toBe(200);
    expect(mailer.sent.at(-1)!.to).toBe('ada@example.test');
    expect((await publicCall('GET', u.token)).statusCode).toBe(404);
    expect((await publicCall('GET', linkIn(mailer.sent.at(-1)!.text)!)).json().parentName).toBe('Ada Okafor');
  });

  it('opens an 18 to 20 year old’s account straight away, with the parent optional', async () => {
    const u = newUser('sade@example.test');
    expect(
      (
        await u.call('POST', '/api/onboarding/age', {
          dateOfBirth: bornYearsAgo(19),
        })
      ).json(),
    ).toEqual({ route: 'student' });
    expect((await u.call('POST', '/api/student/details', details({ parent: null }))).json()).toEqual({ status: 'open' });
    expect(mailer.sent).toHaveLength(0);
    expect((await u.call('GET', '/api/me')).json()).toMatchObject({
      onboarded: true,
      student: { stage: 'open' },
    });
    expect((await u.call('POST', '/api/student/details', details())).statusCode).toBe(409);
  });

  it('keeps the region and class a student gives at sign-up', async () => {
    const u = newUser('amy@example.test');
    await u.call('POST', '/api/onboarding/age', { dateOfBirth: bornYearsAgo(19) });
    const uk = { country: 'United Kingdom', region: 'England', classId: 'left-school', examIds: ['gcse-aqa'], parent: null };
    expect((await u.call('POST', '/api/student/details', details(uk))).json()).toEqual({ status: 'open' });
    expect(store.students.rows[0]).toMatchObject({ region: 'England', classId: 'left-school', examIds: ['gcse-aqa'] });
    expect((await u.call('GET', '/api/student')).json().student).toMatchObject({ region: 'England', classId: 'left-school' });
  });

  it('keeps the details and says so when email isn’t set up', async () => {
    const noMail = buildApp(config, store, null);
    await noMail.ready();
    const id = store.newId();
    store.users.insert({
      id,
      googleId: 'g-x',
      email: 'x@example.test',
      name: 'X',
      pictureUrl: null,
      role: 'learner',
      ageBand: null,
      onboardedAt: null,
      createdAt: new Date(),
      dateOfBirth: null,
      sessionEpoch: 0,
      lastSignInAt: null,
      lastSeenAt: null,
    });
    const cookie = `sid=${noMail.signCookie(id)}`;
    await noMail.inject({
      method: 'POST',
      url: '/api/onboarding/age',
      headers: { cookie },
      payload: { dateOfBirth: bornYearsAgo(14) },
    });
    const res = await noMail.inject({
      method: 'POST',
      url: '/api/student/details',
      headers: { cookie },
      payload: details(),
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toBe('email_unavailable');
    expect(store.students.rows[0]).toMatchObject({
      parentEmail: 'ngozi@example.test',
      consentSentAt: null,
    });
  });

  it('never asks a parent again once they say it isn’t their child', async () => {
    const u = await waitingStudent();
    await publicCall('POST', u.token, { decision: 'reject' });
    const again = newUser('tobi@example.test');
    await again.call('POST', '/api/onboarding/age', { dateOfBirth: bornYearsAgo(15) });
    expect((await again.call('POST', '/api/student/details', details())).json().error).toBe('parent_declined');
    expect(store.emailLog.rows.some((e) => e.key.includes('ngozi'))).toBe(false);
  });

  it('limits emails to one address even across deleted accounts', async () => {
    for (let i = 0; i < 3; i++) {
      const u = await waitingStudent(`kid${i}@example.test`);
      expect((await u.call('DELETE', '/api/me')).statusCode).toBe(200);
    }
    const fourth = newUser('kid9@example.test');
    await fourth.call('POST', '/api/onboarding/age', { dateOfBirth: bornYearsAgo(15) });
    expect((await fourth.call('POST', '/api/student/details', details())).statusCode).toBe(429);
    expect(mailer.sent).toHaveLength(3);
  });

  it('sends one email when asked twice at once', async () => {
    const u = await waitingStudent();
    store.students.rows[0]!.consentSentAt = new Date(Date.now() - 2 * 60_000);
    const [a, b] = await Promise.all([u.call('POST', '/api/student/resend', {}), u.call('POST', '/api/student/resend', {})]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 429]);
    expect(mailer.sent).toHaveLength(2);
  });

  it('lets a student withdraw the request to fix their date of birth, and keeps a waiting student’s details fixed', async () => {
    const u = await waitingStudent();
    expect((await u.call('POST', '/api/student/details', details({ firstName: 'Changed' }))).json().error).toBe('awaiting_approval');
    expect((await u.call('POST', '/api/student/restart', {})).statusCode).toBe(200);
    expect((await publicCall('GET', u.token)).statusCode).toBe(404);
    expect((await u.call('GET', '/api/me')).json().student).toEqual({ stage: 'details' });
    expect((await u.call('POST', '/api/onboarding/age', { dateOfBirth: bornYearsAgo(16) })).statusCode).toBe(200);
  });

  it('takes names as letters only, so emails can’t carry links', async () => {
    const u = newUser('names@example.test');
    await u.call('POST', '/api/onboarding/age', { dateOfBirth: bornYearsAgo(15) });
    expect((await u.call('POST', '/api/student/details', details({ firstName: 'Visit evil.example' }))).statusCode).toBe(400);
    expect((await u.call('POST', '/api/student/details', details({ firstName: 'Chí-Ọma O’Neil' }))).statusCode).toBe(200);
    expect(mailer.sent[0]!.html).toContain('O’Neil');
  });

  it('hides approval links in logs', () => {
    expect(hideConsentLink('/api/consent/abc.def?x=1')).toBe('/api/consent/[hidden]?x=1');
    expect(hideConsentLink('/consent/abc.def')).toBe('/consent/[hidden]');
  });

  it('signs an account out everywhere at sign-out', async () => {
    const a = newUser('two-phones@example.test');
    const cookie = `sid=${app.signCookie(`${a.id}:0`)}`;
    expect((await a.call('GET', '/api/me')).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/auth/logout',
          headers: { cookie },
        })
      ).statusCode,
    ).toBe(200);
    expect((await a.call('GET', '/api/me')).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/me',
          headers: { cookie: `sid=${app.signCookie(a.id)}` },
        })
      ).statusCode,
    ).toBe(401);
  });
});
