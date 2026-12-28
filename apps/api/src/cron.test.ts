import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';
import { addSettings, addUser, REPO } from './test-fixtures.js';

// The free host sleeps after 15 quiet minutes. An outside scheduler (cron-job.org) calls this every 10 minutes:
// that keeps the server awake and sends any emails that came due, even right after a restart.

const base = {
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
};
const CRON_SECRET = 'c'.repeat(40);

describe('POST /api/cron/emails', () => {
  let store: Store;
  let mailer: MemoryMailer;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T06:05:00Z')); // Thursday 07:05 in Lagos: the morning reminder is due
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    mailer = new MemoryMailer();
    addSettings(store, addUser(store, 'Bola Ade').id);
  });

  afterEach(() => vi.useRealTimers());

  async function appWith(env: Record<string, string>, m: MemoryMailer | null = mailer) {
    const app = buildApp(loadConfig({ ...base, ...env }), store, m);
    await app.ready();
    return app;
  }
  const run = (app: Awaited<ReturnType<typeof appWith>>, auth?: string) =>
    app.inject({ method: 'POST', url: '/api/cron/emails', headers: auth ? { authorization: auth } : {} });

  it('answers at once, then sends the emails that are due, once, with the right secret', async () => {
    // cron-job.org gives up after 30 seconds, and a big batch can take longer, so the call doesn't wait for the sending.
    const app = await appWith({ CRON_SECRET });
    const res = await run(app, `Bearer ${CRON_SECRET}`);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ started: true });
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    await run(app, `Bearer ${CRON_SECRET}`);
    await new Promise((r) => setTimeout(r, 50));
    expect(mailer.sent.map((e) => e.to)).toEqual(['bola@example.test']);
  });

  it('ignores whatever body the scheduler sends, of any type', async () => {
    // cron-job.org's POST arrives with a form content type, which the server can't parse and used to refuse (415).
    const app = await appWith({ CRON_SECRET });
    for (const [type, payload] of [
      ['application/x-www-form-urlencoded', 'a=1'],
      ['application/x-www-form-urlencoded', ''],
      ['text/html', '<p>hi</p>'],
    ]) {
      const res = await app.inject({ method: 'POST', url: '/api/cron/emails', headers: { authorization: `Bearer ${CRON_SECRET}`, 'content-type': type! }, payload });
      expect(res.statusCode).toBe(202);
    }
    const wrong = await app.inject({ method: 'POST', url: '/api/cron/emails', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: 'a=1' });
    expect(wrong.statusCode).toBe(401);
  });

  it('refuses a missing or wrong secret, and sends nothing', async () => {
    const app = await appWith({ CRON_SECRET });
    expect((await run(app)).statusCode).toBe(401);
    expect((await run(app, `Bearer ${'d'.repeat(40)}`)).statusCode).toBe(401);
    expect((await run(app, CRON_SECRET)).statusCode).toBe(401);
    expect(mailer.sent).toEqual([]);
  });

  it('does not exist where no secret is set', async () => {
    const app = await appWith({});
    expect((await run(app, 'Bearer ')).statusCode).toBe(404);
  });

  it('says so when there is no way to send email', async () => {
    const app = await appWith({ CRON_SECRET }, null);
    const res = await run(app, `Bearer ${CRON_SECRET}`);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: 'no_mailer' });
  });

  it('will not start with a short secret', () => {
    expect(() => loadConfig({ ...base, CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/);
  });
});
