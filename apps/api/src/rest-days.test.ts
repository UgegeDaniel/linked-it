import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { addSettings, addTest, addUser, REPO } from './test-fixtures.js';

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});

describe('an adult’s rest days', () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    app = buildApp(config, store, null);
    await app.ready();
  });

  afterEach(() => vi.useRealTimers());

  it('has no quiz on a rest day, and rest days don’t break the streak', async () => {
    const ada = addUser(store, 'Ada Obi', { dateOfBirth: '1990-01-01' });
    addSettings(store, ada.id, { testDays: 'mon,tue,wed,thu' });
    for (const day of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']) addTest(store, ada.id, day, 7);
    const today = () => app.inject({ method: 'GET', url: '/api/today', headers: { cookie: `sid=${app.signCookie(`${ada.id}:0`)}` } });

    vi.setSystemTime(new Date('2026-12-18T09:00:00Z')); // Friday, 10:00 in Lagos
    const friday = (await today()).json();
    expect(friday).toMatchObject({ quiz: null, restDay: true, streak: 4 });
    expect(store.quizzes.rows.some((q) => q.forDate === '2026-12-18')).toBe(false);

    vi.setSystemTime(new Date('2026-12-21T09:00:00Z')); // Monday
    const monday = (await today()).json();
    expect(monday).toMatchObject({ restDay: false, streak: 4 });
  });
});
