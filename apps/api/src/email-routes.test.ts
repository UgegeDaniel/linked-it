import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { reportLinkToken, stopToken } from './email-links.js';
import { MemoryMailer } from './mailer.js';
import { emailKey } from './parent-link.js';
import { addSettings, addStudent, addTest, addUser, REPO } from './test-fixtures.js';

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});
const secret = config.SESSION_SECRET;
const SATURDAY = new Date('2026-12-19T08:30:00Z');

describe('email links', () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;
  const call = (method: 'GET' | 'POST', url: string) => app.inject({ method, url });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SATURDAY);
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    app = buildApp(config, store, null);
    await app.ready();
  });

  afterEach(() => vi.useRealTimers());

  describe('stopping reminders', () => {
    it('turns the morning reminder off, once or twice', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      const url = `/api/stop/${stopToken(secret, 'morning', ada.id)}`;
      expect((await call('GET', url)).json()).toEqual({ kind: 'morning', firstName: 'Ada', stopped: false });
      expect((await call('POST', url)).json()).toEqual({ ok: true });
      expect((await call('POST', url)).statusCode).toBe(200);
      const s = store.settings.rows.find((x) => x.userId === ada.id)!;
      expect(s.morningReminder).toBe(false);
      expect(s.eveningNudge).toBe(true);
      expect((await call('GET', url)).json()).toMatchObject({ stopped: true });
    });

    it('turns the evening nudge off', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      await call('POST', `/api/stop/${stopToken(secret, 'evening', ada.id)}`);
      expect(store.settings.rows.find((x) => x.userId === ada.id)!.eveningNudge).toBe(false);
    });

    it('stops the report for this parent only, once', async () => {
      const s = addStudent(store, 'Tobi Okafor');
      const url = `/api/stop/${stopToken(secret, 'report', s.id, 'ngozi@example.test')}`;
      expect((await call('GET', url)).json()).toEqual({ kind: 'report', firstName: 'Tobi', stopped: false });
      await call('POST', url);
      await call('POST', url);
      expect(store.sends.rows).toMatchObject([{ kind: 'report-stopped', userId: s.id, key: emailKey(secret, 'ngozi@example.test') }]);
      expect((await call('GET', url)).json()).toMatchObject({ stopped: true });
    });

    it('refuses a forged link or a deleted account', async () => {
      expect((await call('GET', '/api/stop/not-a-real-token')).json()).toEqual({ error: 'invalid_link' });
      expect((await call('POST', `/api/stop/${stopToken('y'.repeat(32), 'morning', 'u1')}`)).statusCode).toBe(404);
      expect((await call('GET', `/api/stop/${stopToken(secret, 'morning', 'gone')}`)).statusCode).toBe(404);
    });
  });

  describe('sending due emails now', () => {
    const signedIn = (id: string) => ({ cookie: `sid=${app.signCookie(id)}` });

    it('lets an admin run the check once, and nobody else', async () => {
      const mailer = new MemoryMailer();
      app = buildApp(config, store, mailer);
      await app.ready();
      vi.setSystemTime(new Date('2026-12-17T06:05:00Z')); // Thursday 07:05 in Lagos
      const admin = addUser(store, 'Ada Obi', { role: 'admin' });
      const ada = addUser(store, 'Bola Ade');
      addSettings(store, ada.id);
      expect((await app.inject({ method: 'POST', url: '/api/admin/emails/run', headers: signedIn(ada.id) })).statusCode).toBe(403);
      const res = await app.inject({ method: 'POST', url: '/api/admin/emails/run', headers: signedIn(admin.id) });
      expect(res.json()).toEqual({ sent: 1, failed: 0 });
      expect(mailer.sent.map((e) => e.to)).toEqual(['bola@example.test']);
    });

    it('says so when there is no way to send email', async () => {
      const admin = addUser(store, 'Ada Obi', { role: 'admin' });
      const res = await app.inject({ method: 'POST', url: '/api/admin/emails/run', headers: signedIn(admin.id) });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ error: 'no_mailer' });
    });
  });

  describe('the full report page', () => {
    it('shows the week and the four weeks before', async () => {
      const s = addStudent(store, 'Tobi Okafor');
      addTest(store, s.id, '2026-12-14', 7);
      const res = await call('GET', `/api/report/${reportLinkToken(secret, s.id, 'ngozi@example.test', SATURDAY)}`);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.report).toMatchObject({ firstName: 'Tobi', done: 1, average: 70 });
      expect(body.history).toHaveLength(4);
    });

    it('expires after 8 days and dies when the parent email changes', async () => {
      const s = addStudent(store, 'Tobi Okafor');
      const token = reportLinkToken(secret, s.id, 'ngozi@example.test', new Date(SATURDAY.getTime() - 9 * 86_400_000));
      expect(await call('GET', `/api/report/${token}`)).toMatchObject({ statusCode: 410 });
      const fresh = reportLinkToken(secret, s.id, 'ngozi@example.test', SATURDAY);
      store.students.rows.find((x) => x.userId === s.id)!.parentEmail = 'emeka@example.test';
      expect((await call('GET', `/api/report/${fresh}`)).statusCode).toBe(404);
      expect((await call('GET', '/api/report/forged.token-value')).json()).toEqual({ error: 'invalid_link' });
    });
  });
});
